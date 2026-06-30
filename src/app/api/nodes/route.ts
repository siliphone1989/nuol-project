import { NextRequest, NextResponse } from 'next/server'
import { getNodes } from '@/lib/proxmox'

/**
 * GET /api/nodes
 * Admin only — returns all Proxmox nodes with resource stats.
 *
 * Auth: expects Authorization: Bearer <proxmox-ticket> header
 * (forwarded from the client session).
 */
export async function GET(req: NextRequest) {
  try {
    // In production: validate JWT, check role === 'admin'
    const nodes = await getNodes()
    return NextResponse.json({ data: nodes })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
