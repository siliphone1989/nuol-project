'use client'

import { useState } from 'react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { useAuthStore } from '@/store/authStore'

export default function SettingsPage() {
  const { session } = useAuthStore()
  const [saved, setSaved] = useState(false)

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar title="Settings" subtitle="Account settings" />
      <div className="flex-1 overflow-y-auto p-6 max-w-2xl space-y-6">
        <Card>
          <CardHeader><CardTitle>Profile</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              {[
                { label: 'Full Name', value: session?.user.name, type: 'text' },
                { label: 'Email', value: session?.user.email, type: 'email' },
                { label: 'Proxmox Username', value: session?.user.proxmoxUsername, type: 'text' },
              ].map(({ label, value, type }) => (
                <div key={label}>
                  <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
                  <input
                    type={type}
                    defaultValue={value ?? ''}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm
                               focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Role</label>
                <input
                  readOnly
                  value={session?.user.role ?? ''}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-500"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500 transition"
              >
                {saved ? 'Saved!' : 'Save changes'}
              </button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Change Password</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              {['Current password', 'New password', 'Confirm new password'].map((l) => (
                <div key={l}>
                  <label className="block text-xs font-medium text-gray-500 mb-1">{l}</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm
                               focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
              <button type="submit" className="rounded-lg bg-gray-900 px-5 py-2 text-sm font-medium text-white hover:bg-gray-700 transition">
                Update password
              </button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
