import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { AuthUser } from '@/types'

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

export async function getServerUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE)?.value
  if (!token) return null
  return verifyToken(token)
}

export function setCookieHeader(token: string) {
  return `${COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${EXPIRES}; SameSite=Lax${
    process.env.NODE_ENV === 'production' ? '; Secure' : ''
  }`
}

export function clearCookieHeader() {
  return `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`
}
