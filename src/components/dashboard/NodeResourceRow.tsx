import { ProxmoxNode } from '@/types'
import { formatGB, formatPercent, usageBarColor, cn } from '@/lib/utils'
import { Badge } from '@/components/ui/Badge'

interface NodeResourceRowProps {
  node: ProxmoxNode
}

function MiniBar({ ratio }: { ratio: number }) {
  return (
    <div className="h-1.5 w-24 rounded-full bg-gray-100">
      <div
        className={cn('h-1.5 rounded-full', usageBarColor(ratio))}
        style={{ width: `${Math.min(ratio * 100, 100)}%` }}
      />
    </div>
  )
}

export function NodeResourceRow({ node }: NodeResourceRowProps) {
  const cpuRatio = node.cpu
  const ramRatio = node.mem / node.maxmem
  const diskRatio = node.disk / node.maxdisk

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
      <td className="py-3 px-4">
        <div className="flex items-center gap-2">
          <div
            className={cn(
              'h-2 w-2 rounded-full',
              node.status === 'online' ? 'bg-green-500' : 'bg-gray-400',
            )}
          />
          <span className="font-medium text-gray-900">{node.node}</span>
        </div>
      </td>
      <td className="py-3 px-4">
        <Badge variant={node.status === 'online' ? 'success' : 'neutral'}>
          {node.status}
        </Badge>
      </td>

      {/* CPU */}
      <td className="py-3 px-4">
        <div className="flex items-center gap-2">
          <MiniBar ratio={cpuRatio} />
          <span className="text-xs text-gray-600 w-12">{formatPercent(cpuRatio)}</span>
        </div>
        <p className="text-xs text-gray-400 mt-0.5">{node.maxcpu} cores</p>
      </td>

      {/* RAM */}
      <td className="py-3 px-4">
        <div className="flex items-center gap-2">
          <MiniBar ratio={ramRatio} />
          <span className="text-xs text-gray-600 w-12">{formatPercent(ramRatio)}</span>
        </div>
        <p className="text-xs text-gray-400 mt-0.5">
          {formatGB(node.mem)} / {formatGB(node.maxmem)}
        </p>
      </td>

      {/* Disk */}
      <td className="py-3 px-4">
        <div className="flex items-center gap-2">
          <MiniBar ratio={diskRatio} />
          <span className="text-xs text-gray-600 w-12">{formatPercent(diskRatio)}</span>
        </div>
        <p className="text-xs text-gray-400 mt-0.5">
          {formatGB(node.disk)} / {formatGB(node.maxdisk)}
        </p>
      </td>

      {/* Uptime */}
      <td className="py-3 px-4 text-xs text-gray-600">
        {Math.floor(node.uptime / 3600)}h {Math.floor((node.uptime % 3600) / 60)}m
      </td>
    </tr>
  )
}
