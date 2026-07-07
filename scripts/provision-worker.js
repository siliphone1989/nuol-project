/**
 * provision-worker — drains the provision_requests queue.
 *
 * Runs as a K8s Deployment (see k8s/provision-worker.yaml). Each job is
 * claimed with FOR UPDATE SKIP LOCKED so multiple replicas never collide.
 *
 * create : clone → config → resize → start → dns → done
 * destroy: stop → destroy → dns delete → release IP → done
 *
 * Steps are recorded in provision_requests.last_step so a crashed worker
 * resumes (or rolls back) instead of duplicating work.
 *
 * Required env: DATABASE_URL, PROXMOX_HOST, PROXMOX_TOKEN_ID,
 * PROXMOX_TOKEN_SECRET, PDNS_API_URL, PDNS_API_KEY
 * Optional env: PDNS_ZONE, PDNS_REVERSE_ZONE, VM_GATEWAY, VM_BRIDGE,
 * VM_NAMESERVERS, CI_USER, PROXMOX_INSECURE_TLS=1, POLL_INTERVAL_MS
 */

'use strict'

if (process.env.PROXMOX_INSECURE_TLS === '1') {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
}

const { Pool } = require('pg')

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 })

const PROXMOX_HOST = process.env.PROXMOX_HOST
const PROXMOX_AUTH = `PVEAPIToken ${process.env.PROXMOX_TOKEN_ID}=${process.env.PROXMOX_TOKEN_SECRET}`
const PDNS_API_URL = process.env.PDNS_API_URL
const PDNS_API_KEY = process.env.PDNS_API_KEY
const PDNS_ZONE = process.env.PDNS_ZONE || 'vm.nuol.edu.la'
const PDNS_REVERSE_ZONE = process.env.PDNS_REVERSE_ZONE || '30.0.10.in-addr.arpa'
const VM_GATEWAY = process.env.VM_GATEWAY || '10.0.30.1'
const VM_BRIDGE = process.env.VM_BRIDGE || 'vmbr30'
const VM_NAMESERVERS = process.env.VM_NAMESERVERS || '10.0.21.53 10.0.21.54'
const CI_USER = process.env.CI_USER || 'nuol'
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS || 5000)

const STEPS = ['clone', 'config', 'resize', 'start', 'dns', 'done']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...args) => console.log(new Date().toISOString(), ...args)

// ─── Proxmox helpers ──────────────────────────────────────────────────────────

async function pve(path, method = 'GET', body) {
  const res = await fetch(`${PROXMOX_HOST}/api2/json${path}`, {
    method,
    headers: { Authorization: PROXMOX_AUTH, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    throw new Error(`Proxmox ${method} ${path} → ${res.status}: ${await res.text()}`)
  }
  return (await res.json()).data
}

async function waitTask(node, upid, timeoutMs = 10 * 60000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const task = await pve(`/nodes/${node}/tasks/${encodeURIComponent(upid)}/status`)
    if (task.status === 'stopped') {
      if (task.exitstatus !== 'OK') throw new Error(`task ${upid} failed: ${task.exitstatus}`)
      return
    }
    if (Date.now() > deadline) throw new Error(`task ${upid} timed out`)
    await sleep(2000)
  }
}

async function vmExists(node, vmid) {
  try {
    await pve(`/nodes/${node}/qemu/${vmid}/status/current`)
    return true
  } catch {
    return false
  }
}

// ─── PowerDNS helpers ─────────────────────────────────────────────────────────

async function pdnsPatch(zone, rrsets) {
  const res = await fetch(`${PDNS_API_URL}/api/v1/servers/localhost/zones/${zone}.`, {
    method: 'PATCH',
    headers: { 'X-API-Key': PDNS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rrsets }),
  })
  if (!res.ok) throw new Error(`PowerDNS PATCH ${zone} → ${res.status}: ${await res.text()}`)
}

const reverseName = (ip) => `${ip.split('.').reverse().join('.')}.in-addr.arpa.`

async function dnsCreate(fqdn, ip) {
  await pdnsPatch(PDNS_ZONE, [{
    name: `${fqdn}.`, type: 'A', ttl: 300, changetype: 'REPLACE',
    records: [{ content: ip, disabled: false }],
  }])
  await pdnsPatch(PDNS_REVERSE_ZONE, [{
    name: reverseName(ip), type: 'PTR', ttl: 300, changetype: 'REPLACE',
    records: [{ content: `${fqdn}.`, disabled: false }],
  }])
}

async function dnsDelete(fqdn, ip) {
  await pdnsPatch(PDNS_ZONE, [{ name: `${fqdn}.`, type: 'A', changetype: 'DELETE' }])
  if (ip) {
    await pdnsPatch(PDNS_REVERSE_ZONE, [{ name: reverseName(ip), type: 'PTR', changetype: 'DELETE' }])
  }
}

// ─── Queue ───────────────────────────────────────────────────────────────────

async function claimJob() {
  const { rows } = await pool.query(
    `UPDATE provision_requests SET status = 'provisioning', updated_at = NOW()
      WHERE id = (
        SELECT id FROM provision_requests
         WHERE status = 'pending'
            OR (status = 'provisioning' AND updated_at < NOW() - INTERVAL '15 minutes')
         ORDER BY created_at
         LIMIT 1
         FOR UPDATE SKIP LOCKED
      )
      RETURNING *, host(ip) AS ip_text`,
  )
  return rows[0] ?? null
}

async function setStep(id, step) {
  await pool.query(
    `UPDATE provision_requests SET last_step = $2, updated_at = NOW() WHERE id = $1`,
    [id, step],
  )
}

async function finish(id, status, error) {
  await pool.query(
    `UPDATE provision_requests
        SET status = $2, error = $3, cipassword = NULL, updated_at = NOW()
      WHERE id = $1`,
    [id, status, error ?? null],
  )
}

// ─── Create flow ─────────────────────────────────────────────────────────────

async function processCreate(job) {
  const { rows: [meta] } = await pool.query(
    `SELECT t.tpl_vmid, t.tpl_node, t.os_family, p.vcpu, p.ram_gb, p.disk_gb
       FROM provision_requests pr
       JOIN os_templates t ON t.id = pr.template_id
       JOIN plans p ON p.id = pr.plan_id
      WHERE pr.id = $1`,
    [job.id],
  )
  if (!meta) throw new Error('template/plan metadata missing')

  const node = job.node
  const vmid = job.vmid
  const ip = job.ip_text
  const doneIdx = job.last_step ? STEPS.indexOf(job.last_step) : -1
  const pending = (step) => STEPS.indexOf(step) > doneIdx

  if (pending('clone')) {
    // resume-safe: a crashed worker may have cloned without recording the step
    if (!(await vmExists(node, vmid))) {
      const upid = await pve(`/nodes/${node}/qemu/${meta.tpl_vmid}/clone`, 'POST', {
        newid: vmid, name: job.vm_name, full: 1,
      })
      await waitTask(node, upid, 30 * 60000)
    }
    await setStep(job.id, 'clone')
  }

  if (pending('config')) {
    const isWindows = meta.os_family === 'windows'
    const body = {
      cores: meta.vcpu,
      memory: meta.ram_gb * 1024,
      net0: `virtio,bridge=${VM_BRIDGE}`,
      ipconfig0: `ip=${ip}/24,gw=${VM_GATEWAY}`,
      nameserver: VM_NAMESERVERS,
      searchdomain: PDNS_ZONE,
      ciuser: isWindows ? 'Administrator' : CI_USER,
    }
    if (job.cipassword) body.cipassword = job.cipassword
    if (job.ssh_keys) body.sshkeys = encodeURIComponent(job.ssh_keys.trim())
    await pve(`/nodes/${node}/qemu/${vmid}/config`, 'PUT', body)
    // password has been applied to the VM — remove it from the queue row
    await pool.query(
      `UPDATE provision_requests SET cipassword = NULL WHERE id = $1`, [job.id])
    await setStep(job.id, 'config')
  }

  if (pending('resize')) {
    try {
      await pve(`/nodes/${node}/qemu/${vmid}/resize`, 'PUT', {
        disk: 'scsi0', size: `${meta.disk_gb}G`,
      })
    } catch (err) {
      // absolute size <= current disk (e.g. re-run) — not fatal
      if (!String(err.message).includes('shrinking')) throw err
    }
    await setStep(job.id, 'resize')
  }

  if (pending('start')) {
    const upid = await pve(`/nodes/${node}/qemu/${vmid}/status/start`, 'POST')
    await waitTask(node, upid)
    await setStep(job.id, 'start')
  }

  if (pending('dns')) {
    await dnsCreate(job.fqdn, ip)
    await pool.query(
      `INSERT INTO dns_records (vmid, fqdn, record_type, content)
       VALUES ($1, $2, 'A', $3)
       ON CONFLICT (fqdn) DO UPDATE SET content = EXCLUDED.content`,
      [vmid, job.fqdn, ip],
    )
    await setStep(job.id, 'dns')
  }

  await pool.query(
    `INSERT INTO vm_ownership (vmid, node, vm_name, owner_id, ip, fqdn, plan_id, template_id)
     VALUES ($1, $2, $3, $4, $5::inet, $6, $7, $8)
     ON CONFLICT (vmid, node) DO UPDATE
       SET vm_name = EXCLUDED.vm_name, ip = EXCLUDED.ip, fqdn = EXCLUDED.fqdn,
           plan_id = EXCLUDED.plan_id, template_id = EXCLUDED.template_id,
           deleted_at = NULL`,
    [vmid, node, job.vm_name, job.user_id, ip, job.fqdn, job.plan_id, job.template_id],
  )
  await setStep(job.id, 'done')
  await finish(job.id, 'ready')
  log(`✅ create ${job.vm_name} (vmid ${vmid}, ${ip}, ${job.fqdn})`)
}

async function rollbackCreate(job) {
  const ip = job.ip_text
  try {
    if (await vmExists(job.node, job.vmid)) {
      try {
        await pve(`/nodes/${job.node}/qemu/${job.vmid}/status/stop`, 'POST')
        await sleep(3000)
      } catch { /* already stopped */ }
      const upid = await pve(
        `/nodes/${job.node}/qemu/${job.vmid}?purge=1&destroy-unreferenced-disks=1`, 'DELETE')
      await waitTask(job.node, upid)
    }
    try { await dnsDelete(job.fqdn, ip) } catch { /* records may not exist yet */ }
    await pool.query(`DELETE FROM dns_records WHERE vmid = $1`, [job.vmid])
    if (ip) {
      await pool.query(
        `UPDATE ip_pool SET status='free', vmid=NULL, assigned_at=NULL WHERE ip = $1::inet`, [ip])
    }
    return true
  } catch (err) {
    log(`⚠️ rollback of ${job.vm_name} incomplete:`, err.message)
    return false
  }
}

// ─── Destroy flow ────────────────────────────────────────────────────────────

async function processDestroy(job) {
  const ip = job.ip_text

  if (await vmExists(job.node, job.vmid)) {
    try {
      const stopUpid = await pve(`/nodes/${job.node}/qemu/${job.vmid}/status/stop`, 'POST')
      await waitTask(job.node, stopUpid, 5 * 60000)
    } catch { /* already stopped */ }
    await setStep(job.id, 'stop')

    const upid = await pve(
      `/nodes/${job.node}/qemu/${job.vmid}?purge=1&destroy-unreferenced-disks=1`, 'DELETE')
    await waitTask(job.node, upid)
  }
  await setStep(job.id, 'destroy')

  if (job.fqdn) {
    try { await dnsDelete(job.fqdn, ip) } catch (err) { log('⚠️ dns delete:', err.message) }
  }
  await pool.query(`DELETE FROM dns_records WHERE vmid = $1`, [job.vmid])
  await setStep(job.id, 'dns')

  if (ip) {
    await pool.query(
      `UPDATE ip_pool SET status='free', vmid=NULL, assigned_at=NULL WHERE ip = $1::inet`, [ip])
  }
  await pool.query(
    `UPDATE vm_ownership SET deleted_at = NOW() WHERE vmid = $1 AND deleted_at IS NULL`,
    [job.vmid],
  )
  await setStep(job.id, 'done')
  await finish(job.id, 'ready')
  log(`🗑  destroyed ${job.vm_name} (vmid ${job.vmid})`)
}

// ─── Main loop ───────────────────────────────────────────────────────────────

async function main() {
  for (const name of ['DATABASE_URL', 'PROXMOX_HOST', 'PROXMOX_TOKEN_ID',
                      'PROXMOX_TOKEN_SECRET', 'PDNS_API_URL', 'PDNS_API_KEY']) {
    if (!process.env[name]) {
      console.error(`Missing required env: ${name}`)
      process.exit(1)
    }
  }
  log(`provision-worker started (zone ${PDNS_ZONE}, bridge ${VM_BRIDGE})`)

  for (;;) {
    let job
    try {
      job = await claimJob()
    } catch (err) {
      log('queue error:', err.message)
      await sleep(POLL_INTERVAL_MS)
      continue
    }
    if (!job) {
      await sleep(POLL_INTERVAL_MS)
      continue
    }

    log(`▶ ${job.action} ${job.vm_name} (request ${job.id}, resume from ${job.last_step ?? 'start'})`)
    try {
      if (job.action === 'create') await processCreate(job)
      else await processDestroy(job)
    } catch (err) {
      log(`❌ ${job.action} ${job.vm_name} failed:`, err.message)
      if (job.action === 'create') {
        const rolledBack = await rollbackCreate(job)
        await finish(job.id, rolledBack ? 'rolled_back' : 'failed', err.message)
      } else {
        await finish(job.id, 'failed', err.message)
      }
    }
  }
}

main().catch((err) => {
  console.error('fatal:', err)
  process.exit(1)
})
