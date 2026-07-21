import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'dev-secret-change-in-production-32chars!',
)

const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/auth/sso']
const ADMIN_PATHS = ['/admin', '/api/admin']

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl
  const isApi = pathname.startsWith('/api')

  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) return NextResponse.next()

  // API connector: bearer-token requests pass through — the route handler
  // verifies the token against the SSO realm JWKS (see lib/oidc.ts).
  if (isApi && req.headers.get('authorization')?.startsWith('Bearer ')) {
    return NextResponse.next()
  }

  const token = req.cookies.get('nuol_cloud_token')?.value
  if (!token) {
    if (isApi) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.redirect(new URL('/login', req.url))
  }

  try {
    const { payload } = await jwtVerify(token, SECRET)
    const user = (payload as { user: { role: string } }).user

    if (ADMIN_PATHS.some((p) => pathname.startsWith(p)) && user.role !== 'admin') {
      if (isApi) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      return NextResponse.redirect(new URL('/dashboard', req.url))
    }

    return NextResponse.next()
  } catch {
    if (isApi) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const res = NextResponse.redirect(new URL('/login', req.url))
    res.cookies.delete('nuol_cloud_token')
    return res
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|public).*)'],
}
