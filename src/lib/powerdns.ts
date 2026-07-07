/**
 * PowerDNS API Client
 *
 * Talks to the PowerDNS authoritative server API on dns1 (primary only —
 * dns2 syncs via AXFR/NOTIFY). Used by the provisioning flow to create and
 * delete A/PTR records automatically for every customer VM.
 */

const PDNS_API_URL = process.env.PDNS_API_URL ?? 'http://10.0.21.53:8081'
const PDNS_API_KEY = process.env.PDNS_API_KEY ?? ''
export const PDNS_ZONE = process.env.PDNS_ZONE ?? 'vm.nuol.edu.la'
export const PDNS_REVERSE_ZONE = process.env.PDNS_REVERSE_ZONE ?? '30.0.10.in-addr.arpa'

interface RRSet {
  name: string
  type: string
  ttl?: number
  changetype: 'REPLACE' | 'DELETE'
  records?: Array<{ content: string; disabled: boolean }>
}

async function patchZone(zone: string, rrsets: RRSet[]): Promise<void> {
  const res = await fetch(
    `${PDNS_API_URL}/api/v1/servers/localhost/zones/${zone}.`,
    {
      method: 'PATCH',
      headers: {
        'X-API-Key': PDNS_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ rrsets }),
    },
  )
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`PowerDNS PATCH ${zone} → ${res.status}: ${text}`)
  }
}

/** "10.0.30.15" → "15.30.0.10.in-addr.arpa." */
export function reverseName(ip: string): string {
  return `${ip.split('.').reverse().join('.')}.in-addr.arpa.`
}

export function fqdnFor(vmName: string): string {
  return `${vmName}.${PDNS_ZONE}`
}

/** Create (or overwrite) the A + PTR records for a VM. */
export async function createVMRecords(vmName: string, ip: string): Promise<string> {
  const fqdn = fqdnFor(vmName)
  await patchZone(PDNS_ZONE, [{
    name: `${fqdn}.`,
    type: 'A',
    ttl: 300,
    changetype: 'REPLACE',
    records: [{ content: ip, disabled: false }],
  }])
  await patchZone(PDNS_REVERSE_ZONE, [{
    name: reverseName(ip),
    type: 'PTR',
    ttl: 300,
    changetype: 'REPLACE',
    records: [{ content: `${fqdn}.`, disabled: false }],
  }])
  return fqdn
}

/** Delete the A + PTR records for a VM. Missing records are not an error. */
export async function deleteVMRecords(vmName: string, ip: string): Promise<void> {
  const fqdn = fqdnFor(vmName)
  await patchZone(PDNS_ZONE, [{ name: `${fqdn}.`, type: 'A', changetype: 'DELETE' }])
  await patchZone(PDNS_REVERSE_ZONE, [{ name: reverseName(ip), type: 'PTR', changetype: 'DELETE' }])
}

/** List all A records currently in the VM zone (for reconciliation). */
export async function listZoneARecords(): Promise<Array<{ fqdn: string; ip: string }>> {
  const res = await fetch(
    `${PDNS_API_URL}/api/v1/servers/localhost/zones/${PDNS_ZONE}.`,
    { headers: { 'X-API-Key': PDNS_API_KEY } },
  )
  if (!res.ok) throw new Error(`PowerDNS GET zone → ${res.status}`)
  const zone = await res.json() as {
    rrsets: Array<{ name: string; type: string; records: Array<{ content: string }> }>
  }
  return zone.rrsets
    .filter((r) => r.type === 'A')
    .flatMap((r) => r.records.map((rec) => ({
      fqdn: r.name.replace(/\.$/, ''),
      ip: rec.content,
    })))
}
