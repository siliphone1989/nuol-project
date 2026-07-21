import { NextRequest, NextResponse } from 'next/server'
import { clearCookieHeader } from '@/lib/auth'
import { buildEndSessionUrl, ssoEnabled } from '@/lib/oidc'

/** Clear the panel session and end the Keycloak session (RP-initiated logout). */
export async function GET(req: NextRequest) {
  const idToken = req.cookies.get('sso_id_token')?.value

  let redirectTo = new URL('/login', req.url).toString()
  if (ssoEnabled()) {
    try {
      const endSession = await buildEndSessionUrl(idToken)
      if (endSession) redirectTo = endSession
    } catch {
      // Keycloak unreachable — still clear the local session
    }
  }

  const res = NextResponse.redirect(redirectTo)
  res.headers.append('Set-Cookie', clearCookieHeader())
  res.headers.append('Set-Cookie', 'sso_id_token=; HttpOnly; Path=/; Max-Age=0')
  return res
}
