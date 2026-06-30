'use client'

import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from 'recharts'

// Mock data shape — in production fetch from /api/admin/cluster/history
interface DataPoint {
  time: string
  cpu: number    // 0–100 percent
  ram: number
  disk: number
}

const COLORS = {
  cpu:  '#3b82f6',
  ram:  '#8b5cf6',
  disk: '#f59e0b',
}

interface ClusterResourceChartProps {
  data: DataPoint[]
  title?: string
}

export function ClusterResourceChart({
  data,
  title = 'Cluster Resource Usage (24h)',
}: ClusterResourceChartProps) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="mb-4 text-sm font-semibold text-gray-900">{title}</h3>
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={data} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <defs>
            {(['cpu', 'ram', 'disk'] as const).map((key) => (
              <linearGradient key={key} id={`grad-${key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor={COLORS[key]} stopOpacity={0.3} />
                <stop offset="95%" stopColor={COLORS[key]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
          <XAxis
            dataKey="time"
            tick={{ fontSize: 11, fill: '#6b7280' }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fontSize: 11, fill: '#6b7280' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            formatter={(value) => [`${Number(value ?? 0).toFixed(1)}%`]}
            contentStyle={{
              border: '1px solid #e5e7eb',
              borderRadius: 8,
              fontSize: 12,
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: 12, paddingTop: 8 }}
            formatter={(value) => value.toUpperCase()}
          />
          <Area type="monotone" dataKey="cpu"  stroke={COLORS.cpu}  fill={`url(#grad-cpu)`}  strokeWidth={2} />
          <Area type="monotone" dataKey="ram"  stroke={COLORS.ram}  fill={`url(#grad-ram)`}  strokeWidth={2} />
          <Area type="monotone" dataKey="disk" stroke={COLORS.disk} fill={`url(#grad-disk)`} strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
