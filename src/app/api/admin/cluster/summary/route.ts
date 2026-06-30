import { NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { getClusterResources, getNodes } from '@/lib/proxmox'
import { NUOL_NODES, NUOL_VMS } from '@/lib/mockData'

export async function GET() {
  const user = await getServerUser()
  if (!user || user.role !== 'admin')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const [proxmoxNodes] = await Promise.all([getNodes()])
    const vms = await Promise.all(proxmoxNodes.map((n) =>
      import('@/lib/proxmox').then(m => m.getVMs(n.node)).catch(() => [])
    ))
    const allVMs = vms.flat()
    const nodes = proxmoxNodes.map(n => ({
      node: n.node, status: n.status, cpu: n.cpu, maxcpu: n.maxcpu,
      mem: n.mem, maxmem: n.maxmem, disk: n.disk, maxdisk: n.maxdisk, uptime: n.uptime,
    }))
    return NextResponse.json({ nodes, vms: allVMs })
  } catch {
    // Fallback to mock when Proxmox is not reachable
    return NextResponse.json({ nodes: NUOL_NODES, vms: NUOL_VMS })
  }
}
