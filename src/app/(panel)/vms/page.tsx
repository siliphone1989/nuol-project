'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Topbar } from '@/components/layout/Topbar'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { formatGB, formatBytes, formatPercent } from '@/lib/utils'
import type { ProxmoxVM } from '@/types'
import { NUOL_VMS, VM_IP_MAP, VM_SERVICE_MAP } from '@/lib/mockData'

const statusVariant = (s: string) =>
  s === 'running' ? 'success' : s === 'paused' ? 'warning' : 'default'

export default function VMsPage() {
  const [vms, setVms] = useState<ProxmoxVM[]>([])
  const [loading, setLoading] = useState(true)

  async function refresh() {
    setLoading(true)
    await new Promise((r) => setTimeout(r, 400))
    setVms(NUOL_VMS.slice(0, 4)) // user sees only their VMs
    setLoading(false)
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar
        title="My VMs"
        subtitle="Virtual machines assigned to your account"
        onRefresh={refresh}
        action={
          <Link href="/vms/create" className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition">
            <Plus className="h-4 w-4" /> New VM
          </Link>
        }
      />
      <div className="flex-1 overflow-y-auto p-6">
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['ID', 'Name', 'IP Address', 'Status', 'CPU', 'RAM', 'Disk', 'Services'].map((h) => (
                    <th key={h} className="px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">Loading…</td></tr>
                ) : vms.map((vm) => (
                  <tr key={vm.vmid} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">{vm.vmid}</td>
                    <td className="px-4 py-3 font-medium text-gray-900">{vm.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-blue-600">{VM_IP_MAP[vm.name] ?? '—'}</td>
                    <td className="px-4 py-3"><Badge variant={statusVariant(vm.status)}>{vm.status}</Badge></td>
                    <td className="px-4 py-3 text-gray-700">{formatPercent(vm.cpu)} / {vm.cpus}c</td>
                    <td className="px-4 py-3 text-gray-700">{formatGB(vm.mem)} / {formatGB(vm.maxmem)}</td>
                    <td className="px-4 py-3 text-gray-700">{formatGB(vm.disk)} / {formatGB(vm.maxdisk)}</td>
                    <td className="px-4 py-3 max-w-xs truncate text-xs text-gray-500">{VM_SERVICE_MAP[vm.name] ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  )
}
