import { NextRequest, NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query } from '@/lib/db'
import { MOCK_INVOICES } from '@/lib/mockData'

export async function GET(req: NextRequest) {
  const user = await getServerUser()
  if (!user || user.role !== 'admin')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const status = req.nextUrl.searchParams.get('status')

  try {
    const invoices = await query(
      `SELECT i.*, u.name as user_name, u.email as user_email
       FROM invoices i JOIN users u ON u.id = i.user_id
       ${status ? 'WHERE i.status = $1' : ''}
       ORDER BY i.issued_at DESC`,
      status ? [status] : [],
    )
    return NextResponse.json({ invoices })
  } catch {
    return NextResponse.json({ invoices: MOCK_INVOICES })
  }
}
