import { NextRequest, NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query } from '@/lib/db'
import type { Invoice } from '@/types'

export async function GET(req: NextRequest) {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const statusFilter = searchParams.get('status')
  const page     = Math.max(1, Number(searchParams.get('page') ?? 1))
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize') ?? 20)))
  const offset   = (page - 1) * pageSize

  const targetUserId = user.role === 'admin'
    ? (searchParams.get('userId') ?? null)
    : user.id

  const conditions: string[] = []
  const params: unknown[] = []

  if (targetUserId) {
    params.push(targetUserId)
    conditions.push(`i.user_id = $${params.length}`)
  }
  if (statusFilter) {
    params.push(statusFilter)
    conditions.push(`i.status = $${params.length}`)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  try {
    const countRes = await query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM invoices i ${where}`,
      params,
    )
    const total = Number(countRes[0]?.count ?? 0)

    params.push(pageSize, offset)
    const rows = await query<Invoice>(
      `SELECT i.id, i.invoice_number AS "invoiceNumber", i.user_id AS "userId",
              u.email AS "userEmail", u.name AS "userName",
              i.status, i.subtotal, i.tax_amount AS "taxAmount", i.total, i.currency,
              i.period_start AS "periodStart", i.period_end AS "periodEnd",
              i.issued_at AS "issuedAt", i.due_at AS "dueAt", i.paid_at AS "paidAt"
       FROM invoices i JOIN users u ON u.id = i.user_id
       ${where}
       ORDER BY i.issued_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    )

    return NextResponse.json({ data: rows, total, page, pageSize })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const user = await getServerUser()
  if (!user || user.role !== 'admin')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const { userId, periodStart, periodEnd } = await req.json()
    if (!userId || !periodStart || !periodEnd)
      return NextResponse.json({ error: 'userId, periodStart, periodEnd are required' }, { status: 400 })

    return NextResponse.json(
      { error: 'Invoice generation must be triggered via the billing worker' },
      { status: 501 },
    )
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
