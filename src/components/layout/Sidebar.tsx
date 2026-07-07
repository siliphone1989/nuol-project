'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Server, CreditCard, Users, Settings,
  HardDrive, Shield, LogOut, ChevronRight, Ticket, Layers,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'

interface NavItem {
  label: string
  href: string
  icon: React.ElementType
  adminOnly?: boolean
  badge?: string
}

const navItems: NavItem[] = [
  { label: 'Dashboard',      href: '/dashboard',       icon: LayoutDashboard },
  { label: 'My VMs',         href: '/vms',             icon: Server },
  { label: 'Billing',        href: '/billing',         icon: CreditCard },
  { label: 'Settings',       href: '/settings',        icon: Settings },
  // Admin-only section
  { label: 'Admin Dashboard',href: '/admin/dashboard', icon: Shield,       adminOnly: true },
  { label: 'All VMs',        href: '/admin/nodes',     icon: Server,       adminOnly: true },
  { label: 'All Billing',    href: '/admin/billing',   icon: CreditCard,   adminOnly: true },
  { label: 'Users',          href: '/admin/users',     icon: Users,        adminOnly: true },
  { label: 'Vouchers',       href: '/admin/vouchers',  icon: Ticket,       adminOnly: true },
  { label: 'Catalog',        href: '/admin/catalog',   icon: Layers,       adminOnly: true },
]

export function Sidebar() {
  const pathname = usePathname()
  const { session, clearSession, isAdmin } = useAuthStore()
  const admin = isAdmin()

  const userItems = navItems.filter((i) => !i.adminOnly)
  const adminItems = navItems.filter((i) => i.adminOnly)

  function NavLink({ item }: { item: NavItem }) {
    const active = pathname === item.href || pathname.startsWith(item.href + '/')
    const Icon = item.icon
    return (
      <Link
        href={item.href}
        className={cn(
          'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all',
          active
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-gray-400 hover:bg-gray-800 hover:text-white',
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="flex-1">{item.label}</span>
        {active && <ChevronRight className="h-3 w-3 opacity-70" />}
      </Link>
    )
  }

  return (
    <aside className="flex h-screen w-60 flex-col bg-gray-900 text-white">
      {/* Logo */}
      <div className="flex h-16 items-center gap-3 border-b border-gray-800 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600">
          <HardDrive className="h-4 w-4 text-white" />
        </div>
        <div className="leading-tight">
          <p className="text-sm font-bold text-white">NUOL Cloud</p>
          <p className="text-xs text-gray-500">Proxmox Panel</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {userItems.map((item) => (
          <NavLink key={item.href} item={item} />
        ))}

        {admin && (
          <>
            <div className="my-3 border-t border-gray-800" />
            <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-widest text-gray-600">
              Admin
            </p>
            {adminItems.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </>
        )}
      </nav>

      {/* User profile */}
      <div className="border-t border-gray-800 px-3 py-3">
        <div className="mb-2 flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold">
            {session?.user.name.slice(0, 2).toUpperCase() ?? 'U'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{session?.user.name}</p>
            <p className="truncate text-xs text-gray-500">{session?.user.role}</p>
          </div>
        </div>
        <button
          onClick={() => clearSession()}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-400 hover:bg-gray-800 hover:text-white transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </aside>
  )
}
