import { NextRequest, NextResponse } from 'next/server'

/**
 * GET /api/billing/invoices
 *
 * Returns invoices for the authenticated user.
 * Admin role sees all users; user role sees only their own.
 *
 * Query params:
 *   userId  — filter by userId (admin only)
 *   status  — filter by invoice status
 *   page    — pagination
 *   pageSize
 *
 * In production this queries your database.
 * Here we return a mock response to illustrate the contract.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const userId   = searchParams.get('userId')
  const status   = searchParams.get('status')
  const page     = Number(searchParams.get('page') ?? 1)
  const pageSize = Number(searchParams.get('pageSize') ?? 20)

  // TODO:
  // 1. Extract & verify JWT from Authorization header
  // 2. If role === 'user', force userId = session.user.id
  // 3. Query DB: SELECT * FROM invoices WHERE userId = ? AND status = ? LIMIT ? OFFSET ?
  // 4. Return paginated results

  return NextResponse.json({
    data: [],          // replace with DB results
    total: 0,
    page,
    pageSize,
  })
}

/**
 * POST /api/billing/invoices
 * Admin only — generate invoice for a user's usage in a given period.
 *
 * Body: { userId, periodStart, periodEnd }
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, periodStart, periodEnd } = await req.json()

    // TODO:
    // 1. Pull VMResourceUsage records for userId in period from DB
    // 2. Fetch pricing config
    // 3. Call calculateLineItems() for each VM usage record
    // 4. Build and persist Invoice record
    // 5. Return the new invoice

    return NextResponse.json({ data: { message: 'Invoice generation not yet implemented' } }, { status: 501 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
