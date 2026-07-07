/**
 * Voucher redemption + credit ledger.
 *
 * Two voucher types:
 *  - 'credit'      → adds credit_amount (USD) to users.credit_balance;
 *                    invoices draw from this balance before charging.
 *  - 'free_access' → extends users.billing_exempt_until by free_days;
 *                    while exempt the user pays nothing for cloud hosting.
 */

import { withTransaction } from '@/lib/db'

export interface RedeemResult {
  type: 'credit' | 'free_access'
  creditGranted: number
  freeDays: number
  creditBalance: number
  billingExemptUntil: string | null
}

export class VoucherError extends Error {}

export async function redeemVoucher(userId: string, rawCode: string): Promise<RedeemResult> {
  const code = rawCode.trim().toUpperCase()
  if (!code) throw new VoucherError('Voucher code is required')

  return withTransaction(async (client) => {
    const { rows: [voucher] } = await client.query<{
      id: string; type: 'credit' | 'free_access'
      credit_amount: string | null; free_days: number | null
      max_redemptions: number | null; redeemed_count: number
      per_user_once: boolean; expires_at: string | null; is_active: boolean
    }>(
      `SELECT id, type, credit_amount, free_days, max_redemptions,
              redeemed_count, per_user_once, expires_at, is_active
         FROM vouchers WHERE code = $1 FOR UPDATE`,
      [code],
    )

    if (!voucher || !voucher.is_active) throw new VoucherError('Invalid voucher code')
    if (voucher.expires_at && new Date(voucher.expires_at) < new Date())
      throw new VoucherError('This voucher has expired')
    if (voucher.max_redemptions !== null && voucher.redeemed_count >= voucher.max_redemptions)
      throw new VoucherError('This voucher has reached its redemption limit')

    if (voucher.per_user_once) {
      const { rows: [existing] } = await client.query(
        `SELECT 1 FROM voucher_redemptions WHERE voucher_id = $1 AND user_id = $2`,
        [voucher.id, userId],
      )
      if (existing) throw new VoucherError('You have already redeemed this voucher')
    }

    const creditGranted = voucher.type === 'credit' ? Number(voucher.credit_amount) : 0
    const freeDays = voucher.type === 'free_access' ? Number(voucher.free_days) : 0

    await client.query(
      `INSERT INTO voucher_redemptions (voucher_id, user_id, credit_granted, free_days)
       VALUES ($1, $2, $3, $4)`,
      [voucher.id, userId, creditGranted, freeDays],
    )
    await client.query(
      `UPDATE vouchers SET redeemed_count = redeemed_count + 1 WHERE id = $1`,
      [voucher.id],
    )

    let creditBalance = 0
    let billingExemptUntil: string | null = null

    if (voucher.type === 'credit') {
      const { rows: [u] } = await client.query<{ credit_balance: string }>(
        `UPDATE users SET credit_balance = credit_balance + $1
          WHERE id = $2 RETURNING credit_balance`,
        [creditGranted, userId],
      )
      creditBalance = Number(u.credit_balance)
      await client.query(
        `INSERT INTO credit_transactions (user_id, amount, reason, ref_id)
         VALUES ($1, $2, 'voucher', $3)`,
        [userId, creditGranted, voucher.id],
      )
    } else {
      // free_access stacks: extend from the later of now / current exemption end
      const { rows: [u] } = await client.query<{
        billing_exempt_until: string; credit_balance: string
      }>(
        `UPDATE users
            SET billing_exempt_until =
                GREATEST(COALESCE(billing_exempt_until, NOW()), NOW())
                + make_interval(days => $1)
          WHERE id = $2
          RETURNING billing_exempt_until, credit_balance`,
        [freeDays, userId],
      )
      billingExemptUntil = u.billing_exempt_until
      creditBalance = Number(u.credit_balance)
    }

    return { type: voucher.type, creditGranted, freeDays, creditBalance, billingExemptUntil }
  })
}

/** Random human-friendly voucher code, e.g. NUOL-7K2M-9QX4 */
export function generateVoucherCode(prefix = 'NUOL'): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const block = () =>
    Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
  return `${prefix}-${block()}-${block()}`
}
