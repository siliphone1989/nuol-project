'use client'

import { useEffect, useState } from 'react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatCard } from '@/components/ui/StatCard'
import { NodeResourceRow } from '@/components/dashboard/NodeResourceRow'
import { formatPercent, formatGB } from '@/lib/utils'
import { Server, Cpu, MemoryStick } from 'lucide-react'
import type { ProxmoxNode, ProxmoxVM } from '@/types'
import { NUOL_VMS, NUOL_NODES, VM_IP_MAP, VM_SERVICE_MAP } from '@/lib/mockData'

const statusVariant = (s: string) =>
  s === 'running' ? 'success' : s === 'paused' ? 'warning' : 'default'

const nodeGroups: Record<string, string[]> = {
  'K8s Cluster': ['k8s-cp1','k8s-cp2','k8s-cp3','k8s-w1','k8s-w2','k8s-w3'],
  'Radius / WiFi': ['radius1','radius2'],
  'Databases': ['NUOL-db','N8n-db','keycloak-db','NRO-db','Moodle-db','Panel-db'],
  'Edge / Proxy': ['edge-proxy1','edge-proxy2'],
  'Backup': ['pbs-server'],
  'Portal / DNS': ['Portal-Server','dns1-Server','dns2-Server'],
}

export default function AdminNodesPage() {
  const [nodes, setNodes] = useState<ProxmoxNode[]>([])
  const [vms, setVms] = useState<ProxmoxVM[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('')

  async function refresh() {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/cluster/summary')
      if (res.ok) {
        const data = await res.json()
        setNodes(data.nodes ?? NUOL_NODES)
        setVms(data.vms ?? NUOL_VMS)
      } else {
        setNodes(NUOL_NODES)
        setVms(NUOL_VMS)
      }
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { refresh() }, [])

  const filteredVMs = filter
    ? vms.filter((v) => v.name.toLowerCase().includes(filter.toLowerCase()) || (VM_IP_MAP[v.name] ?? '').includes(filter))
    : vms

  const totalCores = nodes.reduce((s, n) => s + n.maxcpu, 0)
  const usedCores = Math.round(nodes.reduce((s, n) => s + n.cpu * n.maxcpu, 0))
  const totalRAM = nodes.reduce((s, n) => s + n.maxmem, 0)
  const usedRAM = nodes.reduce((s, n) => s + n.mem, 0)

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar title="All Servers" subtitle="Complete NUOL infrastructure view" onRefresh={refresh} />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">

        {/* KPI */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard title="Physical Nodes" value={`${nodes.filter(n=>n.status==='online').length} / ${nodes.length}`} icon={Server} iconColor="text-blue-500" subtitle="Online" />
          <StatCard title="Total VMs" value={`${vms.filter(v=>v.status==='running').length} / ${vms.length}`} icon={Server} iconColor="text-green-500" subtitle="Running" />
          <StatCard title="CPU Cluster" value={`${usedCores} / ${totalCores} cores`} icon={Cpu} iconColor="text-purple-500" usage={usedCores / totalCores} />
          <StatCard title="RAM Cluster" value={`${formatGB(usedRAM)} / ${formatGB(totalRAM)}`} icon={MemoryStick} iconColor="text-orange-500" usage={usedRAM / totalRAM} />
        </div>

        {/* Physical nodes */}
        <Card>
          <CardHeader><CardTitle>Physical Proxmox Nodes</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Node','Status','CPU','RAM','Disk','Uptime'].map(h=><th key={h} className="px-4 py-2.5">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {nodes.map((n) => <NodeResourceRow key={n.node} node={n} />)}
              </tbody>
            </table>
          </div>
        </Card>

        {/* VIP / Network info */}
        <Card>
          <CardHeader><CardTitle>Virtual IPs & Network</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Name','VIP','Purpose'].map(h=><th key={h} className="px-4 py-2.5">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {[
                  { name: 'HA-Radius-VIP',      ip: '10.0.71.20',               purpose: 'FreeRADIUS High-Availability VIP (Keepalived)' },
                  { name: 'HA-Edge-Proxy-VIP',   ip: '10.0.70.100',              purpose: 'Multi-node Ingress / True HA entry point' },
                  { name: 'k8s-VIP',             ip: '10.0.21.100',              purpose: 'Kubernetes API Server VIP (kube-vip)' },
                  { name: 'MetalLB Pool',         ip: '10.0.21.200 – 10.0.21.220', purpose: 'LoadBalancer IPs for K8s services' },
                ].map(r=>(
                  <tr key={r.name} className="border-t border-gray-100">
                    <td className="px-4 py-3 font-medium text-gray-900">{r.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-blue-600">{r.ip}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs">{r.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* All VMs grouped */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <CardTitle>All VMs by Service Group</CardTitle>
              <input
                type="text"
                placeholder="Filter by name or IP…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Group','VM ID','Name','IP','Node','Status','CPU','RAM','Services'].map(h=>(
                    <th key={h} className="px-3 py-2.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(nodeGroups).map(([group, names]) => {
                  const groupVMs = filteredVMs.filter((v) => names.includes(v.name))
                  if (!groupVMs.length) return null
                  return groupVMs.map((vm, i) => (
                    <tr key={vm.vmid} className="border-t border-gray-100 hover:bg-gray-50">
                      <td className="px-3 py-2.5 text-xs font-semibold text-gray-400 whitespace-nowrap">
                        {i === 0 ? group : ''}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-gray-500">{vm.vmid}</td>
                      <td className="px-3 py-2.5 font-medium text-gray-900 whitespace-nowrap">{vm.name}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-blue-600">{VM_IP_MAP[vm.name] ?? '—'}</td>
                      <td className="px-3 py-2.5 text-xs text-gray-500">{vm.node}</td>
                      <td className="px-3 py-2.5"><Badge variant={statusVariant(vm.status)}>{vm.status}</Badge></td>
                      <td className="px-3 py-2.5 text-xs text-gray-600">{formatPercent(vm.cpu)}/{vm.cpus}c</td>
                      <td className="px-3 py-2.5 text-xs text-gray-600 whitespace-nowrap">{formatGB(vm.mem)}/{formatGB(vm.maxmem)}</td>
                      <td className="px-3 py-2.5 text-xs text-gray-500 max-w-xs truncate">{VM_SERVICE_MAP[vm.name] ?? '—'}</td>
                    </tr>
                  ))
                })}
              </tbody>
            </table>
          </div>
        </Card>

      </div>
    </div>
  )
}
