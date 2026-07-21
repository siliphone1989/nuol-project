import { NextResponse } from 'next/server'
import { clearCookieHeader } from '@/lib/auth'

export async function POST() {
  const res = NextResponse.json({ ok: true })
  res.headers.append('Set-Cookie', clearCookieHeader())
  // Also drop the SSO id-token cookie; full Keycloak logout is at /api/auth/sso/logout
  res.headers.append('Set-Cookie', 'sso_id_token=; HttpOnly; Path=/; Max-Age=0')
  return res
}
