// ─── Auth & RBAC ─────────────────────────────────────────────────────────────

export type UserRole = 'admin' | 'user'

export interface AuthUser {
  id: string
  email: string
  name: string
  role: UserRole
  proxmoxUsername: string
  createdAt: string
}

export interface AuthSession {
  user: AuthUser
  ticket: string          // Proxmox auth ticket (PVEAuthCookie)
  csrfToken: string       // Proxmox CSRFPreventionToken
  expiresAt: string
}

// ─── Proxmox Node / Resource ──────────────────────────────────────────────────

export interface ProxmoxNode {
  node: string
  status: 'online' | 'offline' | 'unknown'
  cpu: number             // 0–1 utilization ratio
  maxcpu: number          // total vCPU count
  mem: number             // bytes used
  maxmem: number          // bytes total
  disk: number            // bytes used (root fs)
  maxdisk: number         // bytes total
  uptime: number          // seconds
}

export interface ProxmoxVM {
  vmid: number
  name: string
  status: 'running' | 'stopped' | 'paused'
  node: string
  cpu: number             // current utilization 0–1
  cpus: number            // allocated vCPUs
  mem: number             // bytes used
  maxmem: number          // bytes allocated
  disk: number            // bytes used
  maxdisk: number         // bytes allocated
  netIn: number           // bytes received (lifetime)
  netOut: number          // bytes sent (lifetime)
  uptime: number
  // extended — populated by our API layer
  ownerId?: string
  ownerEmail?: string
}

// ─── Billing Data Models ──────────────────────────────────────────────────────

/**
 * Pricing per resource unit per hour (in USD).
 * Stored in DB / config and used to calculate invoice line items.
 */
export interface PricingConfig {
  cpuCorePerHour: number    // e.g. 0.005
  ramGBPerHour: number      // e.g. 0.003
  diskGBPerHour: number     // e.g. 0.0001
  networkGBPerGB: number    // e.g. 0.05  (per GB transferred)
}

/**
 * Snapshot of resource usage for ONE VM during ONE billing period.
 * Collected hourly and aggregated into a monthly usage record.
 */
export interface VMResourceUsage {
  id: string
  userId: string
  vmId: number
  vmName: string
  node: string
  periodStart: string       // ISO date
  periodEnd: string
  // averages over the period
  avgCpuCores: number
  avgRamGB: number
  avgDiskGB: number
  networkInGB: number
  networkOutGB: number
  // hours the VM was running (not counting stopped time)
  uptimeHours: number
}

/**
 * A single line item inside an invoice.
 */
export interface InvoiceLineItem {
  description: string       // e.g. "VM-101 (web-server) — 4 vCPU × 720 hrs"
  resourceType: 'cpu' | 'ram' | 'disk' | 'network'
  quantity: number
  unit: string              // "core-hours" | "GB-hours" | "GB"
  unitPrice: number
  total: number
}

export type InvoiceStatus = 'draft' | 'pending' | 'paid' | 'overdue' | 'cancelled'

export interface Invoice {
  id: string
  invoiceNumber: string     // e.g. "INV-2026-06-001"
  userId: string
  userEmail: string
  userName: string
  periodStart: string
  periodEnd: string
  issuedAt: string
  dueAt: string
  paidAt?: string
  status: InvoiceStatus
  lineItems: InvoiceLineItem[]
  subtotal: number
  tax: number               // percentage (e.g. 10 = 10%)
  taxAmount: number
  total: number
  currency: string          // "USD" | "LAK" | "THB"
  notes?: string
}

/**
 * A payment record linked to one or more invoices.
 */
export type PaymentMethod = 'bank_transfer' | 'credit_card' | 'cash' | 'crypto'
export type PaymentStatus = 'pending' | 'completed' | 'failed' | 'refunded'

export interface Payment {
  id: string
  invoiceId: string
  userId: string
  amount: number
  currency: string
  method: PaymentMethod
  status: PaymentStatus
  reference: string         // bank ref / transaction ID
  paidAt: string
  notes?: string
}

// ─── Dashboard Summary Types ──────────────────────────────────────────────────

export interface ClusterSummary {
  totalNodes: number
  onlineNodes: number
  totalVMs: number
  runningVMs: number
  totalCpuCores: number
  usedCpuCores: number
  totalRamGB: number
  usedRamGB: number
  totalDiskGB: number
  usedDiskGB: number
}

export interface MonthlySpend {
  month: string             // "2026-01"
  total: number
  breakdown: {
    cpu: number
    ram: number
    disk: number
    network: number
  }
}

// ─── Cloud Hosting (self-service provisioning) ───────────────────────────────

export type OsFamily = 'ubuntu' | 'debian' | 'rhel' | 'windows' | 'other'

export interface OsTemplate {
  id: string
  name: string
  osFamily: OsFamily
  tplVmid: number
  minDiskGb: number
  osSurchargePerHour: number
  isActive: boolean
}

export interface InstancePlan {
  id: string
  name: string
  vcpu: number
  ramGb: number
  diskGb: number
  isActive: boolean
}

export type ProvisionStatus = 'pending' | 'provisioning' | 'ready' | 'failed' | 'rolled_back'

export interface ProvisionRequest {
  id: string
  action: 'create' | 'destroy'
  vmName: string
  vmid: number | null
  ip: string | null
  fqdn: string | null
  status: ProvisionStatus
  lastStep: string | null
  error: string | null
  templateName?: string
  planName?: string
  createdAt: string
}

// ─── Vouchers & Credit ────────────────────────────────────────────────────────

export type VoucherType = 'credit' | 'free_access'

export interface Voucher {
  id: string
  code: string
  description: string | null
  type: VoucherType
  creditAmount: number | null
  freeDays: number | null
  maxRedemptions: number | null
  redeemedCount: number
  perUserOnce: boolean
  expiresAt: string | null
  isActive: boolean
  createdAt: string
}

export interface CreditInfo {
  creditBalance: number
  billingExemptUntil: string | null
  transactions: Array<{
    id: string
    amount: number
    reason: string
    createdAt: string
  }>
}

// ─── API Response Wrappers ────────────────────────────────────────────────────

export interface ApiResponse<T> {
  data: T
  message?: string
  error?: string
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
}
