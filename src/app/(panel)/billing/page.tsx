'use client'

import { useCallback, useEffect, useState } from 'react'
import { Gift } from 'lucide-react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { MonthlySpendChart } from '@/components/billing/MonthlySpendChart'
import { InvoiceDetailModal } from '@/components/billing/InvoiceDetailModal'
import { formatCurrency, formatDate } from '@/lib/utils'
import type { CreditInfo, Invoice, MonthlySpend } from '@/types'
import { MOCK_INVOICES, MOCK_MONTHLY_SPEND } from '@/lib/mockData'

const statusVariant = (s: string) =>
  s === 'paid' ? 'success' : s === 'overdue' ? 'error' : s === 'pending' ? 'warning' : 'default'

export default function BillingPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [spend, setSpend] = useState<MonthlySpend[]>([])
  const [selected, setSelected] = useState<Invoice | null>(null)
  const [credit, setCredit] = useState<CreditInfo | null>(null)
  const [voucherCode, setVoucherCode] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [redeemMsg, setRedeemMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const loadCredit = useCallback(async () => {
    try {
      const res = await fetch('/api/billing/credit')
      if (res.ok) setCredit((await res.json()).data)
    } catch { /* panel still works without credit info */ }
  }, [])

  useEffect(() => {
    setInvoices(MOCK_INVOICES)
    setSpend(MOCK_MONTHLY_SPEND)
    loadCredit()
  }, [loadCredit])

  async function redeem() {
    setRedeeming(true)
    setRedeemMsg(null)
    try {
      const res = await fetch('/api/vouchers/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: voucherCode }),
      })
      const json = await res.json()
      if (res.ok) {
        setRedeemMsg({ ok: true, text: json.message })
        setVoucherCode('')
        loadCredit()
      } else {
        setRedeemMsg({ ok: false, text: json.error ?? 'Redemption failed' })
      }
    } catch {
      setRedeemMsg({ ok: false, text: 'Network error' })
    } finally {
      setRedeeming(false)
    }
  }

  const exemptActive = credit?.billingExemptUntil &&
    new Date(credit.billingExemptUntil) > new Date()

  const balance = invoices.filter((i) => i.status === 'pending' || i.status === 'overdue').reduce((s, i) => s + i.total, 0)

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar title="Billing" subtitle="Invoices and payment history" />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Outstanding Balance', value: formatCurrency(balance), color: balance > 0 ? 'text-red-600' : 'text-green-600' },
            { label: 'Credit Balance', value: formatCurrency(credit?.creditBalance ?? 0), color: 'text-blue-600' },
            { label: 'This Month (Est.)', value: formatCurrency(spend[spend.length - 1]?.total ?? 0), color: 'text-gray-900' },
            { label: 'Total (6 mo)', value: formatCurrency(spend.reduce((s, m) => s + m.total, 0)), color: 'text-gray-900' },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <p className="text-xs text-gray-500 mb-1">{s.label}</p>
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-blue-600" /> Redeem Voucher
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {exemptActive && (
              <Badge variant="success">
                🎁 Free cloud hosting active until {formatDate(credit!.billingExemptUntil!)}
              </Badge>
            )}
            <div className="flex max-w-md gap-2">
              <input
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                placeholder="NUOL-XXXX-XXXX"
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <Button onClick={redeem} loading={redeeming} disabled={!voucherCode.trim()}>
                Redeem
              </Button>
            </div>
            {redeemMsg && (
              <p className={`text-sm ${redeemMsg.ok ? 'text-green-600' : 'text-red-600'}`}>
                {redeemMsg.text}
              </p>
            )}
            <p className="text-xs text-gray-400">
              Voucher codes add free credit or grant free cloud hosting for a period —
              no payment required while active.
            </p>
          </CardContent>
        </Card>

        <MonthlySpendChart data={spend} />
        <Card>
          <CardHeader><CardTitle>Invoices</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Invoice #','Period','Issued','Due','Total','Status',''].map((h) => (
                    <th key={h} className="px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(inv.periodStart)} – {formatDate(inv.periodEnd)}</td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(inv.issuedAt)}</td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(inv.dueAt)}</td>
                    <td className="px-4 py-3 font-semibold">{formatCurrency(inv.total, inv.currency)}</td>
                    <td className="px-4 py-3"><Badge variant={statusVariant(inv.status) as 'success' | 'warning' | 'error' | 'default'}>{inv.status}</Badge></td>
                    <td className="px-4 py-3">
                      <button onClick={() => setSelected(inv)} className="text-xs text-blue-600 hover:underline">View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        {selected && <InvoiceDetailModal invoice={selected} onClose={() => setSelected(null)} />}
      </div>
    </div>
  )
}
