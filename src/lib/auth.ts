import { SignJWT, jwtVerify } from 'jose'
import { cookies, headers } from 'next/headers'
import { AuthUser } from '@/types'
import { verifyBearerToken } from '@/lib/oidc'

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'dev-secret-change-in-production-32chars!',
)
const COOKIE = 'nuol_cloud_token'
const EXPIRES = 60 * 60 * 8 // 8 hours

export async function signToken(user: AuthUser): Promise<string> {
  return new SignJWT({ user })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(`${EXPIRES}s`)
    .setIssuedAt()
    .sign(SECRET)
}

export async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET)
    return (payload as { user: AuthUser }).user
  } catch {
    return null
  }
}

/**
 * Resolve the authenticated user for a server request.
 * Order: panel session cookie first, then an SSO bearer token
 * (`Authorization: Bearer …` from Keycloak) — the API-connector path
 * used by external programs integrating with the panel API.
 */
export async function getServerUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE)?.value
  if (token) {
    const user = await verifyToken(token)
    if (user) return user
  }

  const auth = (await headers()).get('authorization')
  if (auth?.startsWith('Bearer ')) {
    return verifyBearerToken(auth.slice('Bearer '.length))
  }
  return null
}

export function setCookieHeader(token: string) {
  return `${COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${EXPIRES}; SameSite=Lax${
    process.env.NODE_ENV === 'production' ? '; Secure' : ''
  }`
}

export function clearCookieHeader() {
  return `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`
}
