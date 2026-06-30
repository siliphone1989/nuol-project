'use client'

import { Bell, RefreshCw } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'

interface TopbarProps {
  title: string
  subtitle?: string
  action?: React.ReactNode
  onRefresh?: () => void
}

export function Topbar({ title, subtitle, action, onRefresh }: TopbarProps) {
  const { session } = useAuthStore()

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-gray-200 bg-white px-6">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
        {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-3">
        {onRefresh && (
          <button
            onClick={onRefresh}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 transition-colors"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        )}
        <button className="relative rounded-lg p-2 text-gray-500 hover:bg-gray-100 transition-colors">
          <Bell className="h-4 w-4" />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500" />
        </button>
        {action}
      </div>
    </header>
  )
}
