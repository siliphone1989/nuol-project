'use client'

import { X, Download } from 'lucide-react'
import { formatCurrency, formatDate } from '@/lib/utils'
import { InvoiceStatusBadge } from './InvoiceStatusBadge'
import { Button } from '@/components/ui/Button'
import type { Invoice, InvoiceLineItem } from '@/types'

const resourceIcon: Record<InvoiceLineItem['resourceType'], string> = {
  cpu:     '🖥',
  ram:     '🧠',
  disk:    '💾',
  network: '🌐',
}

interface InvoiceDetailModalProps {
  invoice: Invoice
  onClose: () => void
}

export function InvoiceDetailModal({ invoice, onClose }: InvoiceDetailModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">{invoice.invoiceNumber}</h2>
            <p className="text-xs text-gray-500">
              {formatDate(invoice.periodStart)} – {formatDate(invoice.periodEnd)}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <InvoiceStatusBadge status={invoice.status} />
            <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-gray-100">
              <X className="h-4 w-4 text-gray-500" />
            </button>
          </div>
        </div>

        {/* Billing address */}
        <div className="px-6 pt-4 pb-2">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-gray-500">Bill To</p>
              <p className="font-medium text-gray-900">{invoice.userName}</p>
              <p className="text-gray-600">{invoice.userEmail}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-500">Issued / Due</p>
              <p className="text-gray-700">{formatDate(invoice.issuedAt)}</p>
              <p className="text-gray-700">{formatDate(invoice.dueAt)}</p>
            </div>
          </div>
        </div>

        {/* Line items */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-xs uppercase text-gray-500">
                <th className="pb-2 text-left">Description</th>
                <th className="pb-2 text-right">Qty</th>
                <th className="pb-2 text-right">Unit Price</th>
                <th className="pb-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {invoice.lineItems.map((item, i) => (
                <tr key={i}>
                  <td className="py-2.5 pr-4 text-gray-700">
                    <span className="mr-1.5">{resourceIcon[item.resourceType]}</span>
                    {item.description}
                  </td>
                  <td className="py-2.5 text-right text-gray-600">
                    {item.quantity.toFixed(2)} {item.unit}
                  </td>
                  <td className="py-2.5 text-right text-gray-600">
                    {formatCurrency(item.unitPrice, invoice.currency)}
                  </td>
                  <td className="py-2.5 text-right font-medium text-gray-900">
                    {formatCurrency(item.total, invoice.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="border-t border-gray-100 px-6 py-4 space-y-1.5">
          <div className="flex justify-between text-sm text-gray-600">
            <span>Subtotal</span>
            <span>{formatCurrency(invoice.subtotal, invoice.currency)}</span>
          </div>
          <div className="flex justify-between text-sm text-gray-600">
            <span>Tax ({invoice.tax}%)</span>
            <span>{formatCurrency(invoice.taxAmount, invoice.currency)}</span>
          </div>
          <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-bold text-gray-900">
            <span>Total</span>
            <span>{formatCurrency(invoice.total, invoice.currency)}</span>
          </div>
          {invoice.paidAt && (
            <p className="text-right text-xs text-green-600">
              Paid on {formatDate(invoice.paidAt)}
            </p>
          )}
        </div>

        {/* Footer actions */}
        <div className="border-t border-gray-100 flex justify-end gap-3 px-6 py-4">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button
            variant="primary"
            icon={<Download className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            Download PDF
          </Button>
        </div>
      </div>
    </div>
  )
}
