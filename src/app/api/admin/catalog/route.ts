import { NextRequest, NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query, queryOne } from '@/lib/db'

async function requireAdmin() {
  const user = await getServerUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (user.role !== 'admin')
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  return { user }
}

/** Full catalog including inactive rows (admin management view). */
export async function GET() {
  const { user, error } = await requireAdmin()
  if (!user) return error

  const [templates, plans] = await Promise.all([
    query(
      `SELECT id, name, os_family AS "osFamily", tpl_vmid AS "tplVmid",
              tpl_node AS "tplNode", min_disk_gb AS "minDiskGb",
              os_surcharge_per_hour::float AS "osSurchargePerHour",
              is_active AS "isActive"
         FROM os_templates ORDER BY tpl_vmid`,
    ),
    query(
      `SELECT id, name, vcpu, ram_gb AS "ramGb", disk_gb AS "diskGb",
              is_active AS "isActive"
         FROM plans ORDER BY vcpu, ram_gb`,
    ),
  ])
  return NextResponse.json({ data: { templates, plans } })
}

interface UpsertBody {
  kind: 'template' | 'plan'
  id?: string
  isActive?: boolean
  // template fields
  name?: string
  osFamily?: string
  tplVmid?: number
  tplNode?: string
  minDiskGb?: number
  osSurchargePerHour?: number
  // plan fields
  vcpu?: number
  ramGb?: number
  diskGb?: number
}

/** Create a template or plan. */
export async function POST(request: NextRequest) {
  const { user, error } = await requireAdmin()
  if (!user) return error

  let body: UpsertBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  try {
    if (body.kind === 'template') {
      if (!body.name || !body.osFamily || !body.tplVmid || !body.tplNode)
        return NextResponse.json(
          { error: 'name, osFamily, tplVmid, tplNode are required' }, { status: 400 })
      const row = await queryOne(
        `INSERT INTO os_templates
           (name, os_family, tpl_vmid, tpl_node, min_disk_gb, os_surcharge_per_hour)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [body.name, body.osFamily, body.tplVmid, body.tplNode,
         body.minDiskGb ?? 20, body.osSurchargePerHour ?? 0],
      )
      return NextResponse.json({ data: row }, { status: 201 })
    }
    if (body.kind === 'plan') {
      if (!body.name || !body.vcpu || !body.ramGb || !body.diskGb)
        return NextResponse.json(
          { error: 'name, vcpu, ramGb, diskGb are required' }, { status: 400 })
      const row = await queryOne(
        `INSERT INTO plans (name, vcpu, ram_gb, disk_gb)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [body.name, body.vcpu, body.ramGb, body.diskGb],
      )
      return NextResponse.json({ data: row }, { status: 201 })
    }
    return NextResponse.json({ error: 'kind must be "template" or "plan"' }, { status: 400 })
  } catch (err) {
    if ((err as { code?: string }).code === '23505')
      return NextResponse.json({ error: 'Duplicate name or VMID' }, { status: 409 })
    console.error('catalog create error:', err)
    return NextResponse.json({ error: 'Failed to create' }, { status: 500 })
  }
}

/** Enable/disable a template or plan: { kind, id, isActive } */
export async function PATCH(request: NextRequest) {
  const { user, error } = await requireAdmin()
  if (!user) return error

  let body: UpsertBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  if (!body.id || typeof body.isActive !== 'boolean' ||
      (body.kind !== 'template' && body.kind !== 'plan'))
    return NextResponse.json({ error: 'kind, id and isActive are required' }, { status: 400 })

  const table = body.kind === 'template' ? 'os_templates' : 'plans'
  const row = await queryOne(
    `UPDATE ${table} SET is_active = $2 WHERE id = $1 RETURNING id`,
    [body.id, body.isActive],
  )
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ data: row })
}
