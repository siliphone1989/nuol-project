'use client'

import { useEffect, useState } from 'react'
import { Server, CreditCard, Activity, Cpu } from 'lucide-react'
import { Topbar } from '@/components/layout/Topbar'
import { StatCard } from '@/components/ui/StatCard'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { MonthlySpendChart } from '@/components/billing/MonthlySpendChart'
import { formatCurrency, formatGB } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type { ProxmoxVM, MonthlySpend } from '@/types'
import { NUOL_VMS, MOCK_MONTHLY_SPEND } from '@/lib/mockData'

export default function UserDashboardPage() {
  const { session } = useAuthStore()
  const [vms, setVms] = useState<ProxmoxVM[]>([])
  const [spend, setSpend] = useState<MonthlySpend[]>(MOCK_MONTHLY_SPEND)

  useEffect(() => {
    setVms(NUOL_VMS.slice(0, 2))
  }, [session])

  const runningVMs = vms.filter((v) => v.status === 'running').length
  const currentMonthSpend = spend[spend.length - 1]?.total ?? 0

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar title="My Dashboard" subtitle={`Welcome back, ${session?.user.name}`} />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard title="My VMs" value={`${vms.length}`} icon={Server} iconColor="text-blue-500" subtitle={`${runningVMs} running`} />
          <StatCard title="Running" value={`${runningVMs}`} icon={Activity} iconColor="text-green-500" usage={vms.length ? runningVMs / vms.length : 0} />
          <StatCard title="This Month" value={formatCurrency(currentMonthSpend)} icon={CreditCard} iconColor="text-purple-500" subtitle="Estimated bill" />
          <StatCard title="CPU Allocated" value={`${vms.reduce((s, v) => s + v.cpus, 0)} cores`} icon={Cpu} iconColor="text-orange-500" />
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2"><MonthlySpendChart data={spend} /></div>
          <Card>
            <CardHeader><CardTitle>My VMs</CardTitle></CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-gray-100">
                {vms.map((vm) => (
                  <li key={vm.vmid} className="flex items-center gap-3 px-5 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{vm.name}</p>
                      <p className="text-xs text-gray-500">{vm.cpus} vCPU · {formatGB(vm.maxmem)} RAM</p>
                    </div>
                    <Badge variant={vm.status === 'running' ? 'success' : 'default'}>{vm.status}</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
