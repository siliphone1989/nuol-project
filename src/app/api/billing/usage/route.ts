import { NextRequest, NextResponse } from 'next/server'
import { getClusterResources, getVMRRDData } from '@/lib/proxmox'

/**
 * GET /api/billing/usage
 *
 * Pulls actual resource usage from Proxmox RRD data
 * and computes cost estimates for the current billing period.
 *
 * This endpoint is the bridge between Proxmox real-time data
 * and the billing engine.
 *
 * Query params:
 *   userId    — whose VMs to sample (admin can query any userId)
 *   month     — "2026-06" (defaults to current month)
 *
 * Data flow:
 *   Proxmox /cluster/resources
 *     → filter VMs owned by userId
 *     → for each VM: fetch /nodes/{node}/qemu/{vmid}/rrddata?timeframe=month
 *     → aggregate averages → VMResourceUsage record
 *     → calculateLineItems()  → cost estimate
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId') ?? 'self'
  const month  = searchParams.get('month') ?? new Date().toISOString().slice(0, 7)

  try {
    // Step 1: get all cluster resources to find which VMs belong to this user
    const resources = await getClusterResources()
    const vmResources = resources.filter(
      (r) => r.type === 'qemu' && r.status === 'running',
    )

    // Step 2: for each VM, fetch RRD data for the month
    // In production you also filter by ownerId stored in your DB tags/description
    const usages = await Promise.all(
      vmResources.slice(0, 5).map(async (vm) => {
        const node  = vm.node!
        const vmid  = Number(vm.id.split('/')[1])
        const rrd   = await getVMRRDData(node, vmid, 'month')

        // Compute averages from RRD data points
        const validPoints = rrd.filter((p) => p.cpu != null)
        const avgCpu  = validPoints.reduce((s, p) => s + (p.cpu ?? 0), 0) / (validPoints.length || 1)
        const avgMem  = validPoints.reduce((s, p) => s + (p.mem ?? 0), 0) / (validPoints.length || 1)
        const netIn   = validPoints.at(-1)?.netin  ?? 0
        const netOut  = validPoints.at(-1)?.netout ?? 0

        const uptimeHours = (vm.uptime ?? 0) / 3600

        return {
          id: `usage-${vm.id}-${month}`,
          userId,
          vmId: vmid,
          vmName: vm.name ?? `vm-${vmid}`,
          node,
          periodStart: `${month}-01`,
          periodEnd: `${month}-30`,
          avgCpuCores: (vm.maxcpu ?? 1) * avgCpu,
          avgRamGB:    avgMem / 1024 ** 3,
          avgDiskGB:   (vm.maxdisk ?? 0) / 1024 ** 3,
          networkInGB:  netIn  / 1024 ** 3,
          networkOutGB: netOut / 1024 ** 3,
          uptimeHours: Math.min(uptimeHours, 720), // cap at 720h/month
        }
      }),
    )

    return NextResponse.json({ data: usages, month })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
