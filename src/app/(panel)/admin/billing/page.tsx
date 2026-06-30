'use client'

import { useEffect, useState } from 'react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { InvoiceDetailModal } from '@/components/billing/InvoiceDetailModal'
import { formatCurrency, formatDate } from '@/lib/utils'
import type { Invoice } from '@/types'
import { MOCK_INVOICES } from '@/lib/mockData'

const statusVariant = (s: string): 'success'|'warning'|'error'|'default' =>
  ({ paid:'success', overdue:'error', pending:'warning' }[s] as 'success'|'warning'|'error') ?? 'default'

const ALL_INVOICES: Invoice[] = [
  ...MOCK_INVOICES,
  { ...MOCK_INVOICES[0], id:'inv-003', invoiceNumber:'INV-2026-06-002', userId:'u2', userEmail:'bounmy@nuol.edu.la', userName:'Bounmy T.',  total:98.20,  subtotal:89.27, taxAmount:8.93, status:'paid',    paidAt:'2026-06-15T10:00:00Z' },
  { ...MOCK_INVOICES[0], id:'inv-004', invoiceNumber:'INV-2026-06-003', userId:'u3', userEmail:'khamla@nuol.edu.la',  userName:'Khamla V.', total:67.80,  subtotal:61.64, taxAmount:6.16, status:'overdue' },
  { ...MOCK_INVOICES[1], id:'inv-005', invoiceNumber:'INV-2026-05-002', userId:'u2', userEmail:'bounmy@nuol.edu.la', userName:'Bounmy T.',  total:91.40,  subtotal:83.09, taxAmount:8.31, status:'paid',    paidAt:'2026-06-12T08:00:00Z' },
]

const STATUSES = ['all','pending','paid','overdue','draft','cancelled'] as const

export default function AdminBillingPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Invoice | null>(null)

  useEffect(() => { setInvoices(ALL_INVOICES) }, [])

  const filtered = invoices
    .filter((i) => statusFilter === 'all' || i.status === statusFilter)
    .filter((i) => !search || i.userEmail.includes(search) || i.userName.toLowerCase().includes(search.toLowerCase()) || i.invoiceNumber.includes(search))

  const totalRevenue = invoices.filter(i=>i.status==='paid').reduce((s,i)=>s+i.total,0)
  const outstanding  = invoices.filter(i=>i.status==='pending'||i.status==='overdue').reduce((s,i)=>s+i.total,0)
  const overdueCount = invoices.filter(i=>i.status==='overdue').length

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar title="All Billing" subtitle="Invoices and payments across all users" />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          {[
            { label:'Total Revenue (paid)',  value:formatCurrency(totalRevenue), color:'text-green-600' },
            { label:'Outstanding',           value:formatCurrency(outstanding),  color:outstanding>0?'text-red-600':'text-gray-900' },
            { label:'Overdue Invoices',      value:String(overdueCount),         color:overdueCount>0?'text-red-600':'text-gray-900' },
            { label:'Total Invoices',        value:String(invoices.length),      color:'text-gray-900' },
          ].map(s=>(
            <div key={s.label} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <p className="text-xs text-gray-500 mb-1">{s.label}</p>
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 items-center">
          <input type="text" placeholder="Search user or invoice #…" value={search} onChange={e=>setSearch(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <div className="flex gap-2 flex-wrap">
            {STATUSES.map(s=>(
              <button key={s} onClick={()=>setStatusFilter(s)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${statusFilter===s?'bg-blue-600 text-white':'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <Card>
          <CardHeader><CardTitle>Invoices ({filtered.length})</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Invoice #','User','Period','Issued','Due','Total','Status',''].map(h=><th key={h} className="px-4 py-3">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {filtered.map(inv=>(
                  <tr key={inv.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3"><p className="font-medium">{inv.userName}</p><p className="text-xs text-gray-500">{inv.userEmail}</p></td>
                    <td className="px-4 py-3 text-xs text-gray-600">{formatDate(inv.periodStart)} – {formatDate(inv.periodEnd)}</td>
                    <td className="px-4 py-3 text-xs text-gray-600">{formatDate(inv.issuedAt)}</td>
                    <td className="px-4 py-3 text-xs text-gray-600">{formatDate(inv.dueAt)}</td>
                    <td className="px-4 py-3 font-semibold">{formatCurrency(inv.total, inv.currency)}</td>
                    <td className="px-4 py-3"><Badge variant={statusVariant(inv.status)}>{inv.status}</Badge></td>
                    <td className="px-4 py-3"><button onClick={()=>setSelected(inv)} className="text-xs text-blue-600 hover:underline">View</button></td>
                  </tr>
                ))}
                {!filtered.length && <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">No invoices found</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
        {selected && <InvoiceDetailModal invoice={selected} onClose={()=>setSelected(null)} />}
      </div>
    </div>
  )
}
