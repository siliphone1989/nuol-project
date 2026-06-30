'use client'

import { useEffect, useState } from 'react'
import {
  Server, Cpu, MemoryStick, HardDrive,
  Activity, Users, DollarSign,
} from 'lucide-react'
import { Topbar } from '@/components/layout/Topbar'
import { StatCard } from '@/components/ui/StatCard'
import { NodeResourceRow } from '@/components/dashboard/NodeResourceRow'
import { ClusterResourceChart } from '@/components/dashboard/ClusterResourceChart'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { formatCurrency, formatGB } from '@/lib/utils'
import type { ProxmoxNode, ClusterSummary } from '@/types'

// ─── Mock data (replace with API calls) ──────────────────────────────────────

const MOCK_NODES: ProxmoxNode[] = [
  {
    node: 'pve-node-01', status: 'online',
    cpu: 0.62, maxcpu: 32, mem: 42949672960, maxmem: 68719476736,
    disk: 107374182400, maxdisk: 536870912000, uptime: 864000,
  },
  {
    node: 'pve-node-02', status: 'online',
    cpu: 0.35, maxcpu: 32, mem: 21474836480, maxmem: 68719476736,
    disk: 53687091200, maxdisk: 536870912000, uptime: 432000,
  },
  {
    node: 'pve-node-03', status: 'offline',
    cpu: 0, maxcpu: 16, mem: 0, maxmem: 34359738368,
    disk: 0, maxdisk: 268435456000, uptime: 0,
  },
]

const MOCK_SUMMARY: ClusterSummary = {
  totalNodes: 3,   onlineNodes: 2,
  totalVMs: 24,    runningVMs: 18,
  totalCpuCores: 80, usedCpuCores: 31,
  totalRamGB: 160,   usedRamGB: 60,
  totalDiskGB: 1280, usedDiskGB: 153,
}

const MOCK_CHART_DATA = Array.from({ length: 24 }, (_, i) => ({
  time: `${String(i).padStart(2, '0')}:00`,
  cpu:  20 + Math.random() * 50,
  ram:  30 + Math.random() * 40,
  disk: 10 + Math.random() * 20,
}))

const MOCK_TOP_USERS = [
  { name: 'Siliphone K.', email: 'siliphone@nuol.edu.la', vms: 6, spend: 142.5 },
  { name: 'Bounmy T.',     email: 'bounmy@nuol.edu.la',   vms: 4, spend: 98.2  },
  { name: 'Khamla V.',     email: 'khamla@nuol.edu.la',   vms: 3, spend: 67.8  },
]

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminDashboardPage() {
  const [nodes, setNodes] = useState<ProxmoxNode[]>(MOCK_NODES)
  const [summary, setSummary] = useState<ClusterSummary>(MOCK_SUMMARY)
  const [loading, setLoading] = useState(false)

  async function refresh() {
    setLoading(true)
    try {
      // Replace with: const res = await fetch('/api/admin/cluster/summary')
      // const data = await res.json()
      // setNodes(data.nodes); setSummary(data.summary)
      await new Promise((r) => setTimeout(r, 600))  // simulate delay
      setNodes(MOCK_NODES)
      setSummary(MOCK_SUMMARY)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar
        title="Admin Dashboard"
        subtitle="Cluster-wide resource overview"
        onRefresh={refresh}
      />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            title="Nodes Online"
            value={`${summary.onlineNodes} / ${summary.totalNodes}`}
            icon={Server}
            iconColor="text-blue-500"
            subtitle="Physical hosts"
          />
          <StatCard
            title="VMs Running"
            value={`${summary.runningVMs} / ${summary.totalVMs}`}
            icon={Activity}
            iconColor="text-green-500"
            subtitle="Virtual machines"
          />
          <StatCard
            title="CPU Usage"
            value={`${summary.usedCpuCores} / ${summary.totalCpuCores} cores`}
            icon={Cpu}
            iconColor="text-purple-500"
            usage={summary.usedCpuCores / summary.totalCpuCores}
          />
          <StatCard
            title="RAM Usage"
            value={`${summary.usedRamGB} / ${summary.totalRamGB} GB`}
            icon={MemoryStick}
            iconColor="text-orange-500"
            usage={summary.usedRamGB / summary.totalRamGB}
          />
        </div>

        {/* ── Chart + Top Users ── */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <ClusterResourceChart data={MOCK_CHART_DATA} />
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Top Users by Spend</CardTitle>
                <DollarSign className="h-4 w-4 text-gray-400" />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-gray-100">
                {MOCK_TOP_USERS.map((u, i) => (
                  <li key={u.email} className="flex items-center gap-3 px-5 py-3">
                    <span className="text-xs font-bold text-gray-400 w-4">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{u.name}</p>
                      <p className="truncate text-xs text-gray-500">{u.vms} VMs</p>
                    </div>
                    <span className="text-sm font-semibold text-gray-900">
                      {formatCurrency(u.spend)}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        {/* ── Node Table ── */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>All Nodes</CardTitle>
              <Badge variant={loading ? 'warning' : 'success'}>
                {loading ? 'Refreshing…' : 'Live'}
              </Badge>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Node', 'Status', 'CPU', 'RAM', 'Disk', 'Uptime'].map((h) => (
                    <th key={h} className="px-4 py-2.5">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {nodes.map((n) => (
                  <NodeResourceRow key={n.node} node={n} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>

      </div>
    </div>
  )
}
