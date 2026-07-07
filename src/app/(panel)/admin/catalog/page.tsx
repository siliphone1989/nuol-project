'use client'

import { useCallback, useEffect, useState } from 'react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import type { InstancePlan, OsTemplate } from '@/types'

interface AdminTemplate extends OsTemplate { tplNode: string }

export default function AdminCatalogPage() {
  const [templates, setTemplates] = useState<AdminTemplate[]>([])
  const [plans, setPlans] = useState<InstancePlan[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/admin/catalog')
    if (res.ok) {
      const { data } = await res.json()
      setTemplates(data.templates)
      setPlans(data.plans)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function toggle(kind: 'template' | 'plan', id: string, isActive: boolean) {
    await fetch('/api/admin/catalog', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, id, isActive: !isActive }),
    })
    load()
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar
        title="Hosting Catalog"
        subtitle="OS templates and instance plans offered to users"
        onRefresh={load}
      />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <Card>
          <CardHeader><CardTitle>OS Templates</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Name', 'Family', 'Template VMID', 'Node', 'Min Disk', 'License/hr', 'Status', ''].map((h) => (
                    <th key={h} className="px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">Loading…</td></tr>
                ) : templates.map((t) => (
                  <tr key={t.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{t.name}</td>
                    <td className="px-4 py-3 text-gray-600">{t.osFamily}</td>
                    <td className="px-4 py-3 font-mono text-xs">{t.tplVmid}</td>
                    <td className="px-4 py-3 text-gray-600">{t.tplNode}</td>
                    <td className="px-4 py-3 text-gray-600">{t.minDiskGb} GB</td>
                    <td className="px-4 py-3 text-gray-600">
                      {t.osSurchargePerHour > 0 ? `$${t.osSurchargePerHour}` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={t.isActive ? 'success' : 'neutral'}>
                        {t.isActive ? 'active' : 'disabled'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => toggle('template', t.id, t.isActive)}
                        className="text-xs text-blue-600 hover:underline">
                        {t.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader><CardTitle>Instance Plans</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Plan', 'vCPU', 'RAM', 'Disk', 'Status', ''].map((h) => (
                    <th key={h} className="px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Loading…</td></tr>
                ) : plans.map((p) => (
                  <tr key={p.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-semibold text-gray-900">{p.name}</td>
                    <td className="px-4 py-3 text-gray-600">{p.vcpu}</td>
                    <td className="px-4 py-3 text-gray-600">{p.ramGb} GB</td>
                    <td className="px-4 py-3 text-gray-600">{p.diskGb} GB</td>
                    <td className="px-4 py-3">
                      <Badge variant={p.isActive ? 'success' : 'neutral'}>
                        {p.isActive ? 'active' : 'disabled'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => toggle('plan', p.id, p.isActive)}
                        className="text-xs text-blue-600 hover:underline">
                        {p.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <p className="text-xs text-gray-400">
          เพิ่ม template/plan ใหม่ผ่าน <code className="rounded bg-gray-100 px-1">POST /api/admin/catalog</code> —
          template ต้องถูกสร้างใน Proxmox ก่อน (ดู scripts/infra/create-templates.sh)
        </p>
      </div>
    </div>
  )
}
