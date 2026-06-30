import { NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query } from '@/lib/db'

export async function GET() {
  const user = await getServerUser()
  if (!user || user.role !== 'admin')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const users = await query(
      `SELECT id, email, name, role, proxmox_username, is_active, created_at FROM users ORDER BY created_at DESC`
    )
    return NextResponse.json({ users })
  } catch {
    return NextResponse.json({ users: [] })
  }
}

export async function POST(req: Request) {
  const admin = await getServerUser()
  if (!admin || admin.role !== 'admin')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { email, name, role, proxmoxUsername } = await req.json()
  if (!email || !name) return NextResponse.json({ error: 'email and name required' }, { status: 400 })

  try {
    const bcrypt = await import('bcryptjs')
    const tempPassword = Math.random().toString(36).slice(-10)
    const hash = await bcrypt.hash(tempPassword, 12)

    const [newUser] = await query(
      `INSERT INTO users (email, name, role, proxmox_username, password_hash)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, email, name, role`,
      [email, name, role ?? 'user', proxmoxUsername ?? '', hash],
    )
    return NextResponse.json({ user: newUser, tempPassword })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
