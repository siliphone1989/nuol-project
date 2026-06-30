'use client'

import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { formatMonthLabel, formatCurrency } from '@/lib/utils'
import type { MonthlySpend } from '@/types'

interface MonthlySpendChartProps {
  data: MonthlySpend[]
  currency?: string
}

const COLORS = {
  cpu:     '#3b82f6',
  ram:     '#8b5cf6',
  disk:    '#f59e0b',
  network: '#10b981',
}

export function MonthlySpendChart({ data, currency = 'USD' }: MonthlySpendChartProps) {
  const formatted = data.map((d) => ({
    ...d,
    month: formatMonthLabel(d.month),
  }))

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="mb-4 text-sm font-semibold text-gray-900">Monthly Spend</h3>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={formatted} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 11, fill: '#6b7280' }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tickFormatter={(v) => `$${v}`}
            tick={{ fontSize: 11, fill: '#6b7280' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            formatter={(value, name) => [
              formatCurrency(Number(value ?? 0), currency),
              String(name).charAt(0).toUpperCase() + String(name).slice(1),
            ]}
            contentStyle={{ border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="breakdown.cpu"     name="CPU"     stackId="a" fill={COLORS.cpu}     radius={[0,0,0,0]} />
          <Bar dataKey="breakdown.ram"     name="RAM"     stackId="a" fill={COLORS.ram}     radius={[0,0,0,0]} />
          <Bar dataKey="breakdown.disk"    name="Disk"    stackId="a" fill={COLORS.disk}    radius={[0,0,0,0]} />
          <Bar dataKey="breakdown.network" name="Network" stackId="a" fill={COLORS.network} radius={[4,4,0,0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
