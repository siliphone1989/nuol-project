'use client'

import { useEffect, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { Topbar } from '@/components/layout/Topbar'
import { Card, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { formatDate, formatCurrency } from '@/lib/utils'

interface UserRow {
  id: string; name: string; email: string; role: 'admin' | 'user'
  proxmoxUsername: string; isActive: boolean; createdAt: string
  vmCount: number; totalSpend: number
}

const MOCK_USERS: UserRow[] = [
  { id: '1', name: 'NUOL Admin',  email: 'admin@nuol.edu.la',   role: 'admin', proxmoxUsername: 'root',     isActive: true,  createdAt: '2025-01-01T00:00:00Z', vmCount: 20, totalSpend: 0 },
  { id: '2', name: 'Test User',   email: 'user@nuol.edu.la',    role: 'user',  proxmoxUsername: 'testuser', isActive: true,  createdAt: '2025-03-15T00:00:00Z', vmCount: 2,  totalSpend: 180.0 },
  { id: '3', name: 'Bounmy T.',   email: 'bounmy@nuol.edu.la',  role: 'user',  proxmoxUsername: 'bounmy',   isActive: true,  createdAt: '2025-04-10T00:00:00Z', vmCount: 4,  totalSpend: 189.6 },
  { id: '4', name: 'Khamla V.',   email: 'khamla@nuol.edu.la',  role: 'user',  proxmoxUsername: 'khamla',   isActive: true,  createdAt: '2025-05-01T00:00:00Z', vmCount: 3,  totalSpend: 67.8 },
  { id: '5', name: 'Somphone L.', email: 'somphone@nuol.edu.la',role: 'user',  proxmoxUsername: 'somphone', isActive: false, createdAt: '2025-06-01T00:00:00Z', vmCount: 0,  totalSpend: 0 },
]

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [search, setSearch] = useState('')

  useEffect(() => { setUsers(MOCK_USERS) }, [])

  const filtered = users.filter((u) =>
    !search || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.includes(search)
  )

  function toggleActive(id: string) {
    setUsers((prev) => prev.map((u) => u.id === id ? { ...u, isActive: !u.isActive } : u))
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Topbar
        title="Users"
        subtitle="All registered users and their resource allocation"
        action={
          <button className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition">
            <Plus className="h-4 w-4" /> Add User
          </button>
        }
      />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">

        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: 'Total Users', value: users.length },
            { label: 'Active Users', value: users.filter(u=>u.isActive).length },
            { label: 'Admins', value: users.filter(u=>u.role==='admin').length },
            { label: 'Total Spend', value: formatCurrency(users.reduce((s,u)=>s+u.totalSpend,0)) },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-gray-500">{s.label}</p>
              <p className="text-xl font-bold text-gray-900 mt-1">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Table */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <CardTitle>All Users</CardTitle>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="rounded-lg border border-gray-300 pl-8 pr-3 py-1.5 text-sm w-52 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {['Name','Email','Role','Proxmox User','VMs','Total Spend','Status','Actions'].map(h=>(
                    <th key={h} className="px-4 py-3 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 shrink-0 flex items-center justify-center rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                          {u.name.slice(0,2).toUpperCase()}
                        </div>
                        <span className="font-medium text-gray-900">{u.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <Badge variant={u.role === 'admin' ? 'warning' : 'default'}>{u.role}</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">{u.proxmoxUsername}</td>
                    <td className="px-4 py-3 text-gray-700">{u.vmCount}</td>
                    <td className="px-4 py-3 font-semibold text-gray-900">{formatCurrency(u.totalSpend)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={u.isActive ? 'success' : 'default'}>{u.isActive ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-3">
                        <button className="text-xs text-blue-600 hover:underline">Edit</button>
                        <button onClick={() => toggleActive(u.id)} className="text-xs text-gray-500 hover:underline">
                          {u.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </div>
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
