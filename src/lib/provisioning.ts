/**
 * Provisioning helpers shared by the /api/vms/provision route:
 * VM-name validation, VMID allocation, quota checks, and Windows
 * password generation.
 */

import { randomBytes, randomInt } from 'crypto'
import type { PoolClient } from 'pg'

const VMID_RANGE_START = Number(process.env.VMID_RANGE_START ?? 2000)

const NAME_RE = /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/

/** ชื่อ VM ต้องเป็น lowercase a-z0-9 และ '-' (กลายเป็น subdomain ใน vm.nuol.edu.la) */
export function validateVmName(name: string): string | null {
  if (!NAME_RE.test(name)) {
    return 'VM name must be 1-40 chars: lowercase letters, digits and "-" (no leading/trailing "-")'
  }
  return null
}

/** Allocate the next customer VMID (2000+) inside a transaction. */
export async function allocateVmid(client: PoolClient): Promise<number> {
  const result = await client.query<{ next: number }>(
    `SELECT GREATEST(
        $1::int,
        COALESCE((SELECT MAX(vmid) + 1 FROM vm_ownership   WHERE vmid >= $1), $1),
        COALESCE((SELECT MAX(vmid) + 1 FROM provision_requests WHERE vmid >= $1), $1)
      ) AS next`,
    [VMID_RANGE_START],
  )
  return result.rows[0].next
}

export interface QuotaViolation {
  message: string
}

/**
 * Check the user's quota against currently active VMs plus the requested plan.
 * Active = provision_requests create rows not failed/rolled_back whose VM has
 * not been destroyed (vm_ownership.deleted_at is null).
 */
export async function checkQuota(
  client: PoolClient,
  userId: string,
  plan: { vcpu: number; ram_gb: number; disk_gb: number },
): Promise<QuotaViolation | null> {
  const { rows: [usage] } = await client.query<{
    vm_count: string; vcpu: string; ram_gb: string; disk_gb: string
    quota_vms: number; quota_vcpu: number; quota_ram_gb: number; quota_disk_gb: number
  }>(
    `SELECT
        COUNT(pr.id)                 AS vm_count,
        COALESCE(SUM(p.vcpu), 0)     AS vcpu,
        COALESCE(SUM(p.ram_gb), 0)   AS ram_gb,
        COALESCE(SUM(p.disk_gb), 0)  AS disk_gb,
        u.quota_vms, u.quota_vcpu, u.quota_ram_gb, u.quota_disk_gb
      FROM users u
      LEFT JOIN provision_requests pr
             ON pr.user_id = u.id
            AND pr.action = 'create'
            AND pr.status IN ('pending', 'provisioning', 'ready')
            AND NOT EXISTS (
              SELECT 1 FROM vm_ownership vo
               WHERE vo.vmid = pr.vmid AND vo.deleted_at IS NOT NULL
            )
      LEFT JOIN plans p ON p.id = pr.plan_id
      WHERE u.id = $1
      GROUP BY u.quota_vms, u.quota_vcpu, u.quota_ram_gb, u.quota_disk_gb`,
    [userId],
  )
  if (!usage) return { message: 'User not found' }

  if (Number(usage.vm_count) + 1 > usage.quota_vms)
    return { message: `VM quota exceeded (${usage.quota_vms} VMs max)` }
  if (Number(usage.vcpu) + plan.vcpu > usage.quota_vcpu)
    return { message: `vCPU quota exceeded (${usage.quota_vcpu} cores max)` }
  if (Number(usage.ram_gb) + plan.ram_gb > usage.quota_ram_gb)
    return { message: `RAM quota exceeded (${usage.quota_ram_gb} GB max)` }
  if (Number(usage.disk_gb) + plan.disk_gb > usage.quota_disk_gb)
    return { message: `Disk quota exceeded (${usage.quota_disk_gb} GB max)` }
  return null
}

/**
 * Random password for Windows VMs (Cloudbase-Init cipassword), shown to the
 * user exactly once in the provision response — never persisted after the
 * worker applies it.
 */
export function generateVmPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghjkmnpqrstuvwxyz'
  const digits = '23456789'
  const pick = (set: string) => set[randomInt(set.length)]
  const body = randomBytes(12).toString('base64url').replace(/[-_]/g, '')
  return `${pick(upper)}${pick(lower)}${pick(digits)}!${body}`
}
