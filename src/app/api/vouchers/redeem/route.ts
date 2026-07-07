import { NextRequest, NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { redeemVoucher, VoucherError } from '@/lib/vouchers'

export async function POST(request: NextRequest) {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let code: string
  try {
    ({ code } = await request.json())
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  if (!code) return NextResponse.json({ error: 'code is required' }, { status: 400 })

  try {
    const result = await redeemVoucher(user.id, code)
    const message = result.type === 'credit'
      ? `Added $${result.creditGranted.toFixed(2)} credit to your account.`
      : `Free cloud hosting until ${new Date(result.billingExemptUntil!).toLocaleDateString()}.`
    return NextResponse.json({ data: result, message })
  } catch (err) {
    if (err instanceof VoucherError)
      return NextResponse.json({ error: err.message }, { status: 400 })
    console.error('voucher redeem error:', err)
    return NextResponse.json({ error: 'Redemption failed' }, { status: 500 })
  }
}
