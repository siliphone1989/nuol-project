import { LucideIcon } from 'lucide-react'
import { cn, usageBarColor } from '@/lib/utils'
import { Card, CardContent } from './Card'

interface StatCardProps {
  title: string
  value: string
  subtitle?: string
  icon: LucideIcon
  iconColor?: string
  /** 0–1 ratio; renders a progress bar if provided */
  usage?: number
  trend?: { value: string; up: boolean }
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  iconColor = 'text-blue-500',
  usage,
  trend,
}: StatCardProps) {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{title}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 truncate">{value}</p>
            {subtitle && <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>}
            {trend && (
              <p
                className={cn(
                  'mt-1 text-xs font-medium',
                  trend.up ? 'text-green-600' : 'text-red-600',
                )}
              >
                {trend.up ? '↑' : '↓'} {trend.value}
              </p>
            )}
          </div>
          <div className={cn('ml-4 rounded-lg bg-gray-50 p-2', iconColor)}>
            <Icon className="h-5 w-5" />
          </div>
        </div>

        {usage !== undefined && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Usage</span>
              <span>{(usage * 100).toFixed(1)}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-gray-100">
              <div
                className={cn('h-1.5 rounded-full transition-all', usageBarColor(usage))}
                style={{ width: `${Math.min(usage * 100, 100)}%` }}
              />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
