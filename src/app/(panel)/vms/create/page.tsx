'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Copy, Rocket, Server } from 'lucide-react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import type { InstancePlan, OsTemplate, ProvisionRequest } from '@/types'

const statusVariant = (s: string) =>
  s === 'ready' ? 'success'
  : s === 'failed' || s === 'rolled_back' ? 'error'
  : s === 'provisioning' ? 'info' : 'warning'

const OS_ICONS: Record<string, string> = {
  ubuntu: '🟠', debian: '🔴', rhel: '🔵', windows: '🪟', other: '💿',
}

export default function CreateInstancePage() {
  const [templates, setTemplates] = useState<OsTemplate[]>([])
  const [plans, setPlans] = useState<InstancePlan[]>([])
  const [requests, setRequests] = useState<ProvisionRequest[]>([])

  const [vmName, setVmName] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [planId, setPlanId] = useState('')
  const [sshKeys, setSshKeys] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{
    fqdn: string; ip: string; vmid: number; password?: string
  } | null>(null)

  const selectedTemplate = templates.find((t) => t.id === templateId)
  const isWindows = selectedTemplate?.osFamily === 'windows'
  const eligiblePlans = plans.filter(
    (p) => !selectedTemplate || p.diskGb >= selectedTemplate.minDiskGb,
  )

  const loadRequests = useCallback(async () => {
    const res = await fetch('/api/vms/provision')
    if (res.ok) setRequests((await res.json()).data)
  }, [])

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then(({ data }) => {
        setTemplates(data.templates)
        setPlans(data.plans)
      })
      .catch(() => setError('Failed to load catalog'))
    loadRequests()
  }, [loadRequests])

  // Poll while any request is still in flight
  useEffect(() => {
    if (!requests.some((r) => r.status === 'pending' || r.status === 'provisioning')) return
    const t = setInterval(loadRequests, 5000)
    return () => clearInterval(t)
  }, [requests, loadRequests])

  async function submit() {
    setSubmitting(true)
    setError(null)
    setResult(null)
    try {
      const res = await fetch('/api/vms/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create', vmName, templateId, planId,
          sshKeys: isWindows ? undefined : sshKeys,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Provisioning failed')
        return
      }
      setResult(json.data)
      setVmName('')
      loadRequests()
    } catch {
      setError('Network error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar
        title="Create Instance"
        subtitle="Launch a new VM — DNS is registered automatically"
        action={
          <Link href="/vms" className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition">
            <ArrowLeft className="h-4 w-4" /> Back to My VMs
          </Link>
        }
      />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {result && (
          <Card className="border-green-300 bg-green-50">
            <CardContent>
              <p className="font-semibold text-green-800">🎉 Instance is being provisioned</p>
              <p className="mt-1 text-sm text-green-700">
                <span className="font-mono">{result.fqdn}</span> → <span className="font-mono">{result.ip}</span> (VMID {result.vmid})
              </p>
              {result.password && (
                <div className="mt-3 rounded-lg border border-yellow-300 bg-yellow-50 p-3">
                  <p className="text-xs font-semibold text-yellow-800">
                    Administrator password — shown ONCE, save it now:
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="rounded bg-white px-2 py-1 text-sm">{result.password}</code>
                    <button
                      onClick={() => navigator.clipboard.writeText(result.password!)}
                      className="text-yellow-700 hover:text-yellow-900"
                      title="Copy"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Step 1 — OS */}
          <Card>
            <CardHeader><CardTitle>1 · Choose operating system</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {templates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTemplateId(t.id)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg border p-3 text-left text-sm transition',
                    templateId === t.id
                      ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50',
                  )}
                >
                  <span className="text-xl">{OS_ICONS[t.osFamily] ?? '💿'}</span>
                  <span>
                    <span className="block font-medium text-gray-900">{t.name}</span>
                    <span className="text-xs text-gray-500">
                      min {t.minDiskGb} GB disk
                      {t.osSurchargePerHour > 0 && ` · +$${t.osSurchargePerHour}/hr license`}
                    </span>
                  </span>
                </button>
              ))}
            </CardContent>
          </Card>

          {/* Step 2 — Plan */}
          <Card>
            <CardHeader><CardTitle>2 · Choose instance plan</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {eligiblePlans.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPlanId(p.id)}
                  className={cn(
                    'rounded-lg border p-3 text-left text-sm transition',
                    planId === p.id
                      ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50',
                  )}
                >
                  <span className="block font-semibold text-gray-900">{p.name}</span>
                  <span className="text-xs text-gray-500">
                    {p.vcpu} vCPU · {p.ramGb} GB RAM · {p.diskGb} GB disk
                  </span>
                </button>
              ))}
              {eligiblePlans.length === 0 && (
                <p className="text-sm text-gray-400">Select an OS first</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Step 3 — Details */}
        <Card>
          <CardHeader><CardTitle>3 · Instance details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">
                Instance name (becomes <span className="font-mono">name.vm.nuol.edu.la</span>)
              </label>
              <input
                value={vmName}
                onChange={(e) => setVmName(e.target.value.toLowerCase())}
                placeholder="web01"
                className="w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            {!isWindows && (
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  SSH public key (required for Linux — password login is disabled)
                </label>
                <textarea
                  value={sshKeys}
                  onChange={(e) => setSshKeys(e.target.value)}
                  placeholder="ssh-ed25519 AAAA… user@laptop"
                  rows={3}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            )}
            {isWindows && (
              <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
                A random Administrator password will be generated and shown once after you launch.
                Connect via RDP to <span className="font-mono">{vmName || 'name'}.vm.nuol.edu.la</span>.
              </p>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button
              onClick={submit}
              loading={submitting}
              disabled={!vmName || !templateId || !planId || (!isWindows && !sshKeys.trim())}
              icon={<Rocket className="h-4 w-4" />}
            >
              Launch Instance
            </Button>
          </CardContent>
        </Card>

        {/* Recent requests */}
        <Card>
          <CardHeader><CardTitle>Provisioning activity</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Action', 'Name', 'FQDN', 'IP', 'OS / Plan', 'Status', 'Detail'].map((h) => (
                    <th key={h} className="px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {requests.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                      <Server className="mx-auto mb-2 h-6 w-6" /> No instances yet
                    </td>
                  </tr>
                )}
                {requests.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 text-xs uppercase text-gray-500">{r.action}</td>
                    <td className="px-4 py-3 font-medium text-gray-900">{r.vmName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-blue-600">{r.fqdn ?? '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.ip ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {r.templateName ?? '—'} / {r.planName ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-gray-500">
                      {r.error ?? r.lastStep ?? '—'}
                    </td>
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
