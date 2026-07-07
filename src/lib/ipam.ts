/**
 * IPAM — IP allocation from the VLAN 30 pool (ip_pool table).
 *
 * Allocation uses SELECT … FOR UPDATE SKIP LOCKED so concurrent requests
 * (multiple cPanel replicas / workers) never hand out the same IP.
 */

import type { PoolClient } from 'pg'

/** Reserve the lowest free IP inside an existing transaction. */
export async function allocateIp(client: PoolClient, vmid: number): Promise<string> {
  const result = await client.query<{ ip: string }>(
    `UPDATE ip_pool
        SET status = 'assigned', vmid = $1, assigned_at = NOW()
      WHERE ip = (
        SELECT ip FROM ip_pool
         WHERE status = 'free'
         ORDER BY ip
         LIMIT 1
         FOR UPDATE SKIP LOCKED
      )
      RETURNING host(ip) AS ip`,
    [vmid],
  )
  const ip = result.rows[0]?.ip
  if (!ip) throw new Error('IP pool exhausted — no free address in VLAN 30')
  return ip
}

/** Return an IP to the pool (VM destroyed or provisioning rolled back). */
export async function releaseIp(client: PoolClient, ip: string): Promise<void> {
  await client.query(
    `UPDATE ip_pool
        SET status = 'free', vmid = NULL, assigned_at = NULL
      WHERE ip = $1::inet`,
    [ip],
  )
}
