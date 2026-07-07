import { NextRequest, NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query, withTransaction } from '@/lib/db'
import { allocateIp } from '@/lib/ipam'
import {
  allocateVmid, checkQuota, generateVmPassword, validateVmName,
} from '@/lib/provisioning'
import { fqdnFor } from '@/lib/powerdns'

/** List the caller's provisioning requests (most recent first). */
export async function GET() {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const requests = await query(
    `SELECT pr.id, pr.action, pr.vm_name AS "vmName", pr.vmid,
            host(pr.ip) AS ip, pr.fqdn, pr.status, pr.last_step AS "lastStep",
            pr.error, pr.created_at AS "createdAt",
            t.name AS "templateName", p.name AS "planName"
       FROM provision_requests pr
       LEFT JOIN os_templates t ON t.id = pr.template_id
       LEFT JOIN plans p ON p.id = pr.plan_id
      WHERE pr.user_id = $1
      ORDER BY pr.created_at DESC
      LIMIT 50`,
    [user.id],
  )
  return NextResponse.json({ data: requests })
}

interface CreateBody {
  action: 'create' | 'destroy'
  vmName?: string
  templateId?: string
  planId?: string
  sshKeys?: string
  vmid?: number
}

/**
 * Enqueue a provisioning job. The provision-worker (K8s Deployment) picks it
 * up, drives Proxmox + PowerDNS, and flips status to ready/failed.
 */
export async function POST(request: NextRequest) {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: CreateBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (body.action === 'destroy') return handleDestroy(user.id, user.role, body)
  if (body.action !== 'create') {
    return NextResponse.json({ error: 'action must be "create" or "destroy"' }, { status: 400 })
  }

  const { vmName, templateId, planId, sshKeys } = body
  if (!vmName || !templateId || !planId) {
    return NextResponse.json(
      { error: 'vmName, templateId and planId are required' }, { status: 400 })
  }
  const nameError = validateVmName(vmName)
  if (nameError) return NextResponse.json({ error: nameError }, { status: 400 })

  try {
    const result = await withTransaction(async (client) => {
      const { rows: [template] } = await client.query<{
        id: string; os_family: string; tpl_node: string; min_disk_gb: number
      }>(
        `SELECT id, os_family, tpl_node, min_disk_gb
           FROM os_templates WHERE id = $1 AND is_active`, [templateId])
      if (!template) throw new ApiError('Unknown OS template', 400)

      const { rows: [plan] } = await client.query<{
        id: string; vcpu: number; ram_gb: number; disk_gb: number
      }>(`SELECT id, vcpu, ram_gb, disk_gb FROM plans WHERE id = $1 AND is_active`, [planId])
      if (!plan) throw new ApiError('Unknown plan', 400)

      if (plan.disk_gb < template.min_disk_gb)
        throw new ApiError(`Plan disk too small for this OS (min ${template.min_disk_gb} GB)`, 400)

      const isWindows = template.os_family === 'windows'
      if (!isWindows && !sshKeys?.trim())
        throw new ApiError('An SSH public key is required for Linux instances', 400)

      const quotaViolation = await checkQuota(client, user.id, plan)
      if (quotaViolation) throw new ApiError(quotaViolation.message, 403)

      const { rows: [dup] } = await client.query(
        `SELECT 1 FROM provision_requests
          WHERE vm_name = $1 AND action = 'create'
            AND status IN ('pending','provisioning','ready')`,
        [vmName],
      )
      if (dup) throw new ApiError('VM name already in use', 409)

      const vmid = await allocateVmid(client)
      const ip = await allocateIp(client, vmid)
      const fqdn = fqdnFor(vmName)
      const password = isWindows ? generateVmPassword() : null

      const { rows: [req] } = await client.query<{ id: string }>(
        `INSERT INTO provision_requests
           (user_id, action, vm_name, vmid, node, template_id, plan_id, ip, fqdn,
            ssh_keys, cipassword)
         VALUES ($1, 'create', $2, $3, $4, $5, $6, $7::inet, $8, $9, $10)
         RETURNING id`,
        [user.id, vmName, vmid, template.tpl_node, template.id, plan.id, ip, fqdn,
         sshKeys?.trim() ?? null, password],
      )

      return { requestId: req.id, vmid, ip, fqdn, password }
    })

    return NextResponse.json({
      data: result,
      message: result.password
        ? 'Save the administrator password now — it is shown only once.'
        : 'Provisioning started.',
    }, { status: 202 })
  } catch (err) {
    if (err instanceof ApiError)
      return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('provision error:', err)
    return NextResponse.json({ error: 'Provisioning failed' }, { status: 500 })
  }
}

async function handleDestroy(userId: string, role: string, body: CreateBody) {
  if (!body.vmid) return NextResponse.json({ error: 'vmid is required' }, { status: 400 })

  try {
    const result = await withTransaction(async (client) => {
      const { rows: [vm] } = await client.query<{
        vmid: number; node: string; vm_name: string; owner_id: string
        ip: string | null; fqdn: string | null
      }>(
        `SELECT vmid, node, vm_name, owner_id, host(ip) AS ip, fqdn
           FROM vm_ownership
          WHERE vmid = $1 AND deleted_at IS NULL FOR UPDATE`,
        [body.vmid],
      )
      if (!vm) throw new ApiError('VM not found', 404)
      if (role !== 'admin' && vm.owner_id !== userId)
        throw new ApiError('Not your VM', 403)

      const { rows: [pending] } = await client.query(
        `SELECT 1 FROM provision_requests
          WHERE vmid = $1 AND action = 'destroy'
            AND status IN ('pending','provisioning')`,
        [body.vmid],
      )
      if (pending) throw new ApiError('Destroy already in progress', 409)

      const { rows: [req] } = await client.query<{ id: string }>(
        `INSERT INTO provision_requests
           (user_id, action, vm_name, vmid, node, ip, fqdn)
         VALUES ($1, 'destroy', $2, $3, $4, $5::inet, $6)
         RETURNING id`,
        [userId, vm.vm_name, vm.vmid, vm.node, vm.ip, vm.fqdn],
      )
      return { requestId: req.id }
    })
    return NextResponse.json({ data: result, message: 'Destroy queued.' }, { status: 202 })
  } catch (err) {
    if (err instanceof ApiError)
      return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('destroy error:', err)
    return NextResponse.json({ error: 'Destroy failed' }, { status: 500 })
  }
}

class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}
