import { NextRequest, NextResponse } from 'next/server'
import { signToken, setCookieHeader } from '@/lib/auth'
import { exchangeCode, verifyIdToken } from '@/lib/oidc'
import { query } from '@/lib/db'
import { AuthUser } from '@/types'

function clearTxnCookie(name: string) {
  return `${name}=; HttpOnly; Path=/api/auth/sso; Max-Age=0`
}

function loginError(req: NextRequest, reason: string) {
  const url = new URL('/login', req.url)
  url.searchParams.set('sso_error', reason)
  const res = NextResponse.redirect(url)
  for (const c of ['sso_state', 'sso_nonce', 'sso_verifier']) {
    res.headers.append('Set-Cookie', clearTxnCookie(c))
  }
  return res
}

/** Keep the panel's user table in sync with SSO logins (best-effort). */
async function upsertSsoUser(user: AuthUser): Promise<void> {
  try {
    await query(
      `INSERT INTO users (id, email, name, role, proxmox_username, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, '', TRUE)
       ON CONFLICT (email) DO UPDATE SET name = $3, role = $4`,
      [user.id, user.email, user.name, user.role, user.proxmoxUsername],
    )
  } catch {
    // DB not available (dev mode) — the session works without persistence
  }
}

/** Finish the SSO login: validate state, exchange the code, mint the panel session. */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams
  if (params.get('error')) return loginError(req, params.get('error') ?? 'sso_failed')

  const code = params.get('code')
  const state = params.get('state')
  const expectedState = req.cookies.get('sso_state')?.value
  const nonce = req.cookies.get('sso_nonce')?.value
  const verifier = req.cookies.get('sso_verifier')?.value

  if (!code || !state || !expectedState || !nonce || !verifier) {
    return loginError(req, 'missing_sso_transaction')
  }
  if (state !== expectedState) return loginError(req, 'state_mismatch')

  let user: AuthUser
  let idToken: string
  try {
    const tokens = await exchangeCode(code, verifier)
    idToken = tokens.id_token
    user = await verifyIdToken(idToken, nonce)
  } catch {
    return loginError(req, 'token_exchange_failed')
  }

  await upsertSsoUser(user)

  const token = await signToken(user)
  const res = NextResponse.redirect(
    new URL(user.role === 'admin' ? '/admin/dashboard' : '/dashboard', req.url),
  )
  res.headers.append('Set-Cookie', setCookieHeader(token))
  // Kept for RP-initiated logout (id_token_hint)
  res.headers.append(
    'Set-Cookie',
    `sso_id_token=${idToken}; HttpOnly; Path=/; Max-Age=${60 * 60 * 8}; SameSite=Lax${
      process.env.NODE_ENV === 'production' ? '; Secure' : ''
    }`,
  )
  for (const c of ['sso_state', 'sso_nonce', 'sso_verifier']) {
    res.headers.append('Set-Cookie', clearTxnCookie(c))
  }
  return res
}
