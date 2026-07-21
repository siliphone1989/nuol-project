import { NextResponse } from 'next/server'
import { buildAuthorizationUrl, pkceChallenge, randomToken, ssoEnabled } from '@/lib/oidc'

const TXN_MAX_AGE = 600 // 10 minutes to complete the SSO round-trip

function txnCookie(name: string, value: string) {
  return `${name}=${value}; HttpOnly; Path=/api/auth/sso; Max-Age=${TXN_MAX_AGE}; SameSite=Lax${
    process.env.NODE_ENV === 'production' ? '; Secure' : ''
  }`
}

/** Start the SSO login: remember state/nonce/PKCE, redirect to Keycloak. */
export async function GET() {
  if (!ssoEnabled()) {
    return NextResponse.json({ error: 'SSO is not configured' }, { status: 501 })
  }

  const state = randomToken()
  const nonce = randomToken()
  const verifier = randomToken(48)
  const url = await buildAuthorizationUrl({
    state,
    nonce,
    codeChallenge: await pkceChallenge(verifier),
  })

  const res = NextResponse.redirect(url)
  res.headers.append('Set-Cookie', txnCookie('sso_state', state))
  res.headers.append('Set-Cookie', txnCookie('sso_nonce', nonce))
  res.headers.append('Set-Cookie', txnCookie('sso_verifier', verifier))
  return res
}
