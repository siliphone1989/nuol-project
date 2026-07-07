import { NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query, queryOne } from '@/lib/db'

/** Caller's credit balance, billing exemption and recent ledger entries. */
export async function GET() {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [account, transactions] = await Promise.all([
    queryOne<{ credit_balance: string; billing_exempt_until: string | null }>(
      `SELECT credit_balance, billing_exempt_until FROM users WHERE id = $1`,
      [user.id],
    ),
    query<{ id: string; amount: string; reason: string; created_at: string }>(
      `SELECT id, amount, reason, created_at
         FROM credit_transactions
        WHERE user_id = $1
        ORDER BY created_at DESC LIMIT 20`,
      [user.id],
    ),
  ])

  return NextResponse.json({
    data: {
      creditBalance: Number(account?.credit_balance ?? 0),
      billingExemptUntil: account?.billing_exempt_until ?? null,
      transactions: transactions.map((t) => ({
        id: t.id,
        amount: Number(t.amount),
        reason: t.reason,
        createdAt: t.created_at,
      })),
    },
  })
}
