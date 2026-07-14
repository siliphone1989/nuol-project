import { NextResponse } from 'next/server'
import { getServerUser } from '@/lib/auth'
import { getNodes } from '@/lib/proxmox'
import { NUOL_NODES } from '@/lib/mockData'

export async function GET() {
  const user = await getServerUser()
  if (!user || user.role !== 'admin')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const nodes = await getNodes()
    return NextResponse.json({ data: nodes })
  } catch (err: unknown) {
    return NextResponse.json({ data: NUOL_NODES })
  }
}
