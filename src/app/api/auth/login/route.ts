import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { signToken, setCookieHeader } from '@/lib/auth'
import { queryOne } from '@/lib/db'
import { AuthUser } from '@/types'

interface UserRow {
  id: string; email: string; name: string; role: string
  proxmox_username: string; password_hash: string; created_at: string
}

// Dev fallback — used when DB is not yet connected
const DEV_USERS = [
  { id: '00000000-0000-0000-0000-000000000001', email: 'admin@nuol.edu.la', name: 'NUOL Admin',
    role: 'admin', proxmox_username: 'root', password: 'admin1234', password_hash: '', created_at: new Date().toISOString() },
  { id: '00000000-0000-0000-0000-000000000002', email: 'user@nuol.edu.la', name: 'Test User',
    role: 'user', proxmox_username: 'testuser', password: 'user1234', password_hash: '', created_at: new Date().toISOString() },
]

export async function POST(req: NextRequest) {
  const { email, password } = await req.json()
  if (!email || !password)
    return NextResponse.json({ error: 'Email and password required' }, { status: 400 })

  let userRow: UserRow | null = null
  let passwordValid = false

  try {
    userRow = await queryOne<UserRow>(
      'SELECT * FROM users WHERE email = $1 AND is_active = TRUE', [email],
    )
    if (userRow) passwordValid = await bcrypt.compare(password, userRow.password_hash)
  } catch {
    // DB not available — use dev fallback
    const dev = DEV_USERS.find((u) => u.email === email)
    if (dev && dev.password === password) { userRow = dev as UserRow; passwordValid = true }
  }

  if (!userRow || !passwordValid)
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })

  const authUser: AuthUser = {
    id: userRow.id, email: userRow.email, name: userRow.name,
    role: userRow.role as 'admin' | 'user',
    proxmoxUsername: userRow.proxmox_username, createdAt: userRow.created_at,
  }
  const token = await signToken(authUser)
  const session = {
    user: authUser, ticket: '', csrfToken: '',
    expiresAt: new Date(Date.now() + 8 * 3600_000).toISOString(),
  }
  return NextResponse.json({ session }, { status: 200, headers: { 'Set-Cookie': setCookieHeader(token) } })
}
