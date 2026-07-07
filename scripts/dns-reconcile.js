/**
 * dns-reconcile — daily CronJob that repairs drift between the panel's
 * dns_records table (source of truth) and the live PowerDNS zone.
 *
 *  - record in DB but missing/wrong in PowerDNS → re-create it
 *  - A record in PowerDNS zone with no DB row   → delete it (orphan)
 *
 * Required env: DATABASE_URL, PDNS_API_URL, PDNS_API_KEY
 * Optional env: PDNS_ZONE, PDNS_REVERSE_ZONE, DRY_RUN=1
 */

'use strict'

const { Pool } = require('pg')

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 })
const PDNS_API_URL = process.env.PDNS_API_URL
const PDNS_API_KEY = process.env.PDNS_API_KEY
const PDNS_ZONE = process.env.PDNS_ZONE || 'vm.nuol.edu.la'
const PDNS_REVERSE_ZONE = process.env.PDNS_REVERSE_ZONE || '30.0.10.in-addr.arpa'
const DRY_RUN = process.env.DRY_RUN === '1'

const reverseName = (ip) => `${ip.split('.').reverse().join('.')}.in-addr.arpa.`

async function pdnsPatch(zone, rrsets) {
  if (DRY_RUN) return
  const res = await fetch(`${PDNS_API_URL}/api/v1/servers/localhost/zones/${zone}.`, {
    method: 'PATCH',
    headers: { 'X-API-Key': PDNS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rrsets }),
  })
  if (!res.ok) throw new Error(`PowerDNS PATCH ${zone} → ${res.status}: ${await res.text()}`)
}

async function main() {
  const { rows: dbRecords } = await pool.query(
    `SELECT fqdn, content FROM dns_records WHERE record_type = 'A'`,
  )
  const wanted = new Map(dbRecords.map((r) => [r.fqdn, r.content]))

  const res = await fetch(
    `${PDNS_API_URL}/api/v1/servers/localhost/zones/${PDNS_ZONE}.`,
    { headers: { 'X-API-Key': PDNS_API_KEY } },
  )
  if (!res.ok) throw new Error(`PowerDNS GET zone → ${res.status}`)
  const zone = await res.json()

  const live = new Map()
  for (const rrset of zone.rrsets) {
    if (rrset.type !== 'A') continue
    const fqdn = rrset.name.replace(/\.$/, '')
    if (fqdn === PDNS_ZONE) continue // apex
    live.set(fqdn, rrset.records[0]?.content)
  }

  let fixed = 0
  let removed = 0

  for (const [fqdn, ip] of wanted) {
    if (live.get(fqdn) !== ip) {
      console.log(`FIX   ${fqdn} → ${ip} (was ${live.get(fqdn) ?? 'missing'})`)
      await pdnsPatch(PDNS_ZONE, [{
        name: `${fqdn}.`, type: 'A', ttl: 300, changetype: 'REPLACE',
        records: [{ content: ip, disabled: false }],
      }])
      await pdnsPatch(PDNS_REVERSE_ZONE, [{
        name: reverseName(ip), type: 'PTR', ttl: 300, changetype: 'REPLACE',
        records: [{ content: `${fqdn}.`, disabled: false }],
      }])
      fixed++
    }
  }

  for (const [fqdn, ip] of live) {
    if (!wanted.has(fqdn)) {
      console.log(`ORPHAN ${fqdn} (${ip}) — deleting`)
      await pdnsPatch(PDNS_ZONE, [{ name: `${fqdn}.`, type: 'A', changetype: 'DELETE' }])
      if (ip) {
        await pdnsPatch(PDNS_REVERSE_ZONE, [{
          name: reverseName(ip), type: 'PTR', changetype: 'DELETE',
        }])
      }
      removed++
    }
  }

  console.log(`dns-reconcile done: ${wanted.size} records checked, ${fixed} fixed, ${removed} orphans removed${DRY_RUN ? ' (dry-run)' : ''}`)
  await pool.end()
}

main().catch((err) => {
  console.error('fatal:', err)
  process.exit(1)
})
