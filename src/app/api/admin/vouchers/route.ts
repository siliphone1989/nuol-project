import { NextRequest, NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query, queryOne } from '@/lib/db'
import { generateVoucherCode } from '@/lib/vouchers'

async function requireAdmin() {
  const user = await getServerUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (user.role !== 'admin')
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  return { user }
}

export async function GET() {
  const { user, error } = await requireAdmin()
  if (!user) return error

  const vouchers = await query(
    `SELECT id, code, description, type,
            credit_amount::float AS "creditAmount", free_days AS "freeDays",
            max_redemptions AS "maxRedemptions", redeemed_count AS "redeemedCount",
            per_user_once AS "perUserOnce", expires_at AS "expiresAt",
            is_active AS "isActive", created_at AS "createdAt"
       FROM vouchers ORDER BY created_at DESC`,
  )
  return NextResponse.json({ data: vouchers })
}

interface CreateVoucherBody {
  code?: string
  description?: string
  type: 'credit' | 'free_access'
  creditAmount?: number
  freeDays?: number
  maxRedemptions?: number | null
  perUserOnce?: boolean
  expiresAt?: string | null
}

export async function POST(request: NextRequest) {
  const { user, error } = await requireAdmin()
  if (!user) return error

  let body: CreateVoucherBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (body.type === 'credit' && !(Number(body.creditAmount) > 0))
    return NextResponse.json({ error: 'creditAmount must be > 0' }, { status: 400 })
  if (body.type === 'free_access' && !(Number(body.freeDays) > 0))
    return NextResponse.json({ error: 'freeDays must be > 0' }, { status: 400 })
  if (body.type !== 'credit' && body.type !== 'free_access')
    return NextResponse.json({ error: 'type must be "credit" or "free_access"' }, { status: 400 })

  const code = (body.code?.trim().toUpperCase()) || generateVoucherCode()

  try {
    const voucher = await queryOne(
      `INSERT INTO vouchers
         (code, description, type, credit_amount, free_days,
          max_redemptions, per_user_once, expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, code, type,
                 credit_amount::float AS "creditAmount", free_days AS "freeDays",
                 max_redemptions AS "maxRedemptions", expires_at AS "expiresAt"`,
      [
        code, body.description ?? null, body.type,
        body.type === 'credit' ? body.creditAmount : null,
        body.type === 'free_access' ? body.freeDays : null,
        body.maxRedemptions ?? null,
        body.perUserOnce ?? true,
        body.expiresAt ?? null,
        user.id,
      ],
    )
    return NextResponse.json({ data: voucher }, { status: 201 })
  } catch (err) {
    if ((err as { code?: string }).code === '23505')
      return NextResponse.json({ error: 'Voucher code already exists' }, { status: 409 })
    console.error('voucher create error:', err)
    return NextResponse.json({ error: 'Failed to create voucher' }, { status: 500 })
  }
}

/** Toggle a voucher on/off: { id, isActive } */
export async function PATCH(request: NextRequest) {
  const { user, error } = await requireAdmin()
  if (!user) return error

  let body: { id?: string; isActive?: boolean }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  if (!body.id || typeof body.isActive !== 'boolean')
    return NextResponse.json({ error: 'id and isActive are required' }, { status: 400 })

  const updated = await queryOne(
    `UPDATE vouchers SET is_active = $2 WHERE id = $1 RETURNING id, is_active AS "isActive"`,
    [body.id, body.isActive],
  )
  if (!updated) return NextResponse.json({ error: 'Voucher not found' }, { status: 404 })
  return NextResponse.json({ data: updated })
}
