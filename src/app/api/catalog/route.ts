import { NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { query } from '@/lib/db'

/** OS templates + instance plans shown in the Create Instance wizard. */
export async function GET() {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [templates, plans] = await Promise.all([
    query(
      `SELECT id, name, os_family AS "osFamily", tpl_vmid AS "tplVmid",
              min_disk_gb AS "minDiskGb",
              os_surcharge_per_hour::float AS "osSurchargePerHour",
              is_active AS "isActive"
         FROM os_templates WHERE is_active ORDER BY os_family, name`,
    ),
    query(
      `SELECT id, name, vcpu, ram_gb AS "ramGb", disk_gb AS "diskGb",
              is_active AS "isActive"
         FROM plans WHERE is_active ORDER BY vcpu, ram_gb`,
    ),
  ])

  return NextResponse.json({ data: { templates, plans } })
}
