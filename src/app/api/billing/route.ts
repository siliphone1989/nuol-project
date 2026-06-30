import { NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query } from '@/lib/db'
import { MOCK_INVOICES, MOCK_MONTHLY_SPEND } from '@/lib/mockData'

export async function GET() {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const invoices = await query(
      `SELECT i.*, u.name as user_name, u.email as user_email
       FROM invoices i JOIN users u ON u.id = i.user_id
       WHERE i.user_id = $1
       ORDER BY i.issued_at DESC`,
      [user.id],
    )
    return NextResponse.json({ invoices, monthlySpend: MOCK_MONTHLY_SPEND })
  } catch {
    return NextResponse.json({ invoices: MOCK_INVOICES, monthlySpend: MOCK_MONTHLY_SPEND })
  }
}
