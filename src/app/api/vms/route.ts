import { NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { getNodes, getVMs } from '@/lib/proxmox'
import { NUOL_VMS } from '@/lib/mockData'

export async function GET() {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const nodes = await getNodes()
    const allVMs = (await Promise.all(
      nodes.map((n) => getVMs(n.node).catch(() => []))
    )).flat()

    // Filter by ownership unless admin
    const vms = user.role === 'admin'
      ? allVMs
      : allVMs.filter((v: { name: string }) =>
          NUOL_VMS.find(m => m.name === v.name)?.ownerId === user.id
        )

    return NextResponse.json({ data: vms })
  } catch {
    const vms = user.role === 'admin'
      ? NUOL_VMS
      : NUOL_VMS.filter((v) => v.ownerId === user.id).slice(0, 2)
    return NextResponse.json({ data: vms })
  }
}
