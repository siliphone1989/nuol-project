import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { PricingConfig, VMResourceUsage, InvoiceLineItem } from '@/types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// ─── Formatting helpers ───────────────────────────────────────────────────────

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`
}

export function formatGB(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`
}

export function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount)
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatMonthLabel(yearMonth: string): string {
  // "2026-06" → "Jun 2026"
  const [year, month] = yearMonth.split('-')
  const date = new Date(Number(year), Number(month) - 1)
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

// ─── Billing calculation ──────────────────────────────────────────────────────

/**
 * Given a VM's usage record and the current pricing config,
 * return the list of line items and their subtotal.
 */
export function calculateLineItems(
  usage: VMResourceUsage,
  pricing: PricingConfig,
): { lineItems: InvoiceLineItem[]; subtotal: number } {
  const cpuCoreHours = usage.avgCpuCores * usage.uptimeHours
  const ramGBHours = usage.avgRamGB * usage.uptimeHours
  const diskGBHours = usage.avgDiskGB * usage.uptimeHours
  const networkGB = usage.networkInGB + usage.networkOutGB

  const lineItems: InvoiceLineItem[] = [
    {
      description: `${usage.vmName} — ${usage.avgCpuCores} vCPU × ${usage.uptimeHours.toFixed(0)} hrs`,
      resourceType: 'cpu',
      quantity: cpuCoreHours,
      unit: 'core-hours',
      unitPrice: pricing.cpuCorePerHour,
      total: cpuCoreHours * pricing.cpuCorePerHour,
    },
    {
      description: `${usage.vmName} — ${usage.avgRamGB.toFixed(1)} GB RAM × ${usage.uptimeHours.toFixed(0)} hrs`,
      resourceType: 'ram',
      quantity: ramGBHours,
      unit: 'GB-hours',
      unitPrice: pricing.ramGBPerHour,
      total: ramGBHours * pricing.ramGBPerHour,
    },
    {
      description: `${usage.vmName} — ${usage.avgDiskGB.toFixed(1)} GB Disk × ${usage.uptimeHours.toFixed(0)} hrs`,
      resourceType: 'disk',
      quantity: diskGBHours,
      unit: 'GB-hours',
      unitPrice: pricing.diskGBPerHour,
      total: diskGBHours * pricing.diskGBPerHour,
    },
    {
      description: `${usage.vmName} — Network transfer ${networkGB.toFixed(2)} GB`,
      resourceType: 'network',
      quantity: networkGB,
      unit: 'GB',
      unitPrice: pricing.networkGBPerGB,
      total: networkGB * pricing.networkGBPerGB,
    },
  ]

  const subtotal = lineItems.reduce((sum, item) => sum + item.total, 0)
  return { lineItems, subtotal }
}

// ─── Resource colour helpers ──────────────────────────────────────────────────

export function usageColor(ratio: number): string {
  if (ratio >= 0.9) return 'text-red-500'
  if (ratio >= 0.7) return 'text-yellow-500'
  return 'text-green-500'
}

export function usageBarColor(ratio: number): string {
  if (ratio >= 0.9) return 'bg-red-500'
  if (ratio >= 0.7) return 'bg-yellow-500'
  return 'bg-green-500'
}
