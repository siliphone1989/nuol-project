/**
 * collect-usage — hourly billing CronJob.
 *
 * For every active customer VM (vm_ownership.deleted_at IS NULL) it reads the
 * last hour of Proxmox RRD data and writes one resource_usage row. Users whose
 * billing_exempt_until is in the future (free_access voucher) are still
 * recorded, but the row can be zero-priced at invoicing time.
 *
 * Required env: DATABASE_URL, PROXMOX_HOST, PROXMOX_TOKEN_ID, PROXMOX_TOKEN_SECRET
 * Optional env: PROXMOX_INSECURE_TLS=1
 */

'use strict'

if (process.env.PROXMOX_INSECURE_TLS === '1') {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
}

const { Pool } = require('pg')

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 })
const PROXMOX_HOST = process.env.PROXMOX_HOST
const PROXMOX_AUTH = `PVEAPIToken ${process.env.PROXMOX_TOKEN_ID}=${process.env.PROXMOX_TOKEN_SECRET}`

async function pve(path) {
  const res = await fetch(`${PROXMOX_HOST}/api2/json${path}`, {
    headers: { Authorization: PROXMOX_AUTH },
  })
  if (!res.ok) throw new Error(`Proxmox GET ${path} → ${res.status}`)
  return (await res.json()).data
}

async function main() {
  const periodEnd = new Date()
  const periodStart = new Date(periodEnd.getTime() - 60 * 60 * 1000)

  const { rows: vms } = await pool.query(
    `SELECT vo.vmid, vo.node, vo.vm_name, vo.owner_id
       FROM vm_ownership vo
      WHERE vo.deleted_at IS NULL`,
  )

  let written = 0
  for (const vm of vms) {
    let rrd
    try {
      rrd = await pve(`/nodes/${vm.node}/qemu/${vm.vmid}/rrddata?timeframe=hour&cf=AVERAGE`)
    } catch (err) {
      console.log(`skip ${vm.vm_name} (${vm.vmid}): ${err.message}`)
      continue
    }
    const points = (rrd ?? []).filter((p) => p.cpu !== undefined)
    if (points.length === 0) continue

    const avg = (key) => points.reduce((s, p) => s + (p[key] ?? 0), 0) / points.length
    const maxcpu = points[points.length - 1].maxcpu ?? 1
    const avgCpuCores = avg('cpu') * maxcpu
    const avgRamGB = avg('mem') / 1024 ** 3
    const avgDiskGB = (points[points.length - 1].disk ?? 0) / 1024 ** 3
    // netin/netout are bytes/sec averages → GB transferred over the hour
    const netInGB = (avg('netin') * 3600) / 1024 ** 3
    const netOutGB = (avg('netout') * 3600) / 1024 ** 3
    const uptimeHours = points.filter((p) => (p.cpu ?? 0) >= 0 && p.maxcpu).length / points.length

    await pool.query(
      `INSERT INTO resource_usage
         (user_id, vmid, vm_name, node, period_start, period_end,
          avg_cpu_cores, avg_ram_gb, avg_disk_gb, network_in_gb, network_out_gb, uptime_hours)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [vm.owner_id, vm.vmid, vm.vm_name, vm.node, periodStart, periodEnd,
       avgCpuCores.toFixed(4), avgRamGB.toFixed(4), avgDiskGB.toFixed(4),
       netInGB.toFixed(4), netOutGB.toFixed(4), uptimeHours.toFixed(2)],
    )
    written++
  }

  console.log(`collect-usage done: ${written}/${vms.length} VMs recorded for ${periodStart.toISOString()} – ${periodEnd.toISOString()}`)
  await pool.end()
}

main().catch((err) => {
  console.error('fatal:', err)
  process.exit(1)
})
