import { Badge } from '@/components/ui/Badge'
import type { InvoiceStatus } from '@/types'

const statusMap: Record<InvoiceStatus, { variant: 'success' | 'warning' | 'error' | 'neutral' | 'info'; label: string }> = {
  draft:     { variant: 'neutral', label: 'Draft' },
  pending:   { variant: 'warning', label: 'Pending' },
  paid:      { variant: 'success', label: 'Paid' },
  overdue:   { variant: 'error',   label: 'Overdue' },
  cancelled: { variant: 'neutral', label: 'Cancelled' },
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const { variant, label } = statusMap[status]
  return <Badge variant={variant}>{label}</Badge>
}
