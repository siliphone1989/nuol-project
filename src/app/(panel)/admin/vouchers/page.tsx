'use client'

import { useCallback, useEffect, useState } from 'react'
import { Copy, Plus, Ticket } from 'lucide-react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { formatDate } from '@/lib/utils'
import type { Voucher } from '@/types'

export default function AdminVouchersPage() {
  const [vouchers, setVouchers] = useState<Voucher[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // create form
  const [type, setType] = useState<'credit' | 'free_access'>('free_access')
  const [description, setDescription] = useState('')
  const [creditAmount, setCreditAmount] = useState('10')
  const [freeDays, setFreeDays] = useState('90')
  const [maxRedemptions, setMaxRedemptions] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/admin/vouchers')
    if (res.ok) setVouchers((await res.json()).data)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function create() {
    setCreating(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/vouchers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          description: description || undefined,
          creditAmount: type === 'credit' ? Number(creditAmount) : undefined,
          freeDays: type === 'free_access' ? Number(freeDays) : undefined,
          maxRedemptions: maxRedemptions ? Number(maxRedemptions) : null,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to create voucher')
        return
      }
      setDescription('')
      load()
    } finally {
      setCreating(false)
    }
  }

  async function toggle(v: Voucher) {
    await fetch('/api/admin/vouchers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: v.id, isActive: !v.isActive }),
    })
    load()
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar
        title="Vouchers"
        subtitle="Free-hosting and credit voucher codes"
        onRefresh={load}
      />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Ticket className="h-4 w-4 text-blue-600" /> Create voucher
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">Type</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'credit' | 'free_access')}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="free_access">Free access (no payment)</option>
                  <option value="credit">Credit (USD)</option>
                </select>
              </div>
              {type === 'credit' ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-600">Credit amount (USD)</label>
                  <input type="number" min="1" value={creditAmount}
                    onChange={(e) => setCreditAmount(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-600">Free days</label>
                  <input type="number" min="1" value={freeDays}
                    onChange={(e) => setFreeDays(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  Max redemptions (empty = unlimited)
                </label>
                <input type="number" min="1" value={maxRedemptions}
                  onChange={(e) => setMaxRedemptions(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  Expires (empty = never)
                </label>
                <input type="date" value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-gray-600">Description</label>
                <input value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Student free tier 2026"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
              </div>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button onClick={create} loading={creating} icon={<Plus className="h-4 w-4" />}>
              Generate code
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>All vouchers</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Code', 'Type', 'Value', 'Used', 'Expires', 'Status', ''].map((h) => (
                    <th key={h} className="px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Loading…</td></tr>
                ) : vouchers.map((v) => (
                  <tr key={v.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2">
                        <code className="rounded bg-gray-100 px-2 py-0.5 text-xs">{v.code}</code>
                        <button onClick={() => navigator.clipboard.writeText(v.code)}
                          className="text-gray-400 hover:text-gray-600" title="Copy code">
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </span>
                      {v.description && <p className="mt-0.5 text-xs text-gray-400">{v.description}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={v.type === 'free_access' ? 'success' : 'info'}>
                        {v.type === 'free_access' ? 'free access' : 'credit'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {v.type === 'credit' ? `$${v.creditAmount}` : `${v.freeDays} days free`}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {v.redeemedCount}{v.maxRedemptions ? ` / ${v.maxRedemptions}` : ''}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {v.expiresAt ? formatDate(v.expiresAt) : 'never'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={v.isActive ? 'success' : 'neutral'}>
                        {v.isActive ? 'active' : 'disabled'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => toggle(v)} className="text-xs text-blue-600 hover:underline">
                        {v.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  )
}
