/**
 * Proxmox API Client
 *
 * Wraps calls to the Proxmox VE REST API.
 * All requests are made server-side (Next.js Route Handlers) so that
 * credentials never reach the browser.
 *
 * Proxmox base URL comes from PROXMOX_HOST env var.
 * Auth ticket is stored in the session and forwarded per-request.
 */

const PROXMOX_HOST = process.env.PROXMOX_HOST ?? 'https://pve.example.com:8006'
const PROXMOX_TOKEN_ID = process.env.PROXMOX_TOKEN_ID ?? ''       // e.g. "root@pam!mytoken"
const PROXMOX_TOKEN_SECRET = process.env.PROXMOX_TOKEN_SECRET ?? ''

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: Record<string, unknown>
  /** Override the auth header (for user-specific tickets) */
  ticket?: string
  csrfToken?: string
}

async function proxmoxFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, ticket, csrfToken } = options

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  }

  // Prefer user ticket when available (for scoped access), otherwise use API token
  if (ticket) {
    headers['Cookie'] = `PVEAuthCookie=${ticket}`
    if (csrfToken) headers['CSRFPreventionToken'] = csrfToken
  } else {
    headers['Authorization'] = `PVEAPIToken ${PROXMOX_TOKEN_ID}=${PROXMOX_TOKEN_SECRET}`
  }

  const res = await fetch(`${PROXMOX_HOST}/api2/json${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    // In production, ensure your CA cert is trusted; disable rejectUnauthorized only in dev.
    // @ts-expect-error node-fetch option
    agent: process.env.NODE_ENV === 'development'
      ? new (await import('https')).Agent({ rejectUnauthorized: false })
      : undefined,
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Proxmox API ${method} ${path} → ${res.status}: ${text}`)
  }

  const json = await res.json()
  return json.data as T
}

// ─── Authentication ───────────────────────────────────────────────────────────

export interface ProxmoxTicketResponse {
  ticket: string
  CSRFPreventionToken: string
  username: string
}

export async function loginProxmox(
  username: string,
  password: string,
  realm = 'pam',
): Promise<ProxmoxTicketResponse> {
  const res = await fetch(`${PROXMOX_HOST}/api2/json/access/ticket`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: `${username}@${realm}`, password }),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.errors?.join(', ') ?? 'Login failed')
  return json.data
}

// ─── Nodes ───────────────────────────────────────────────────────────────────

export async function getNodes() {
  return proxmoxFetch<Array<{
    node: string; status: string; cpu: number; maxcpu: number
    mem: number; maxmem: number; disk: number; maxdisk: number; uptime: number
  }>>('/nodes')
}

export async function getNodeStatus(node: string) {
  return proxmoxFetch<{
    cpu: number; cpuinfo: { cores: number; sockets: number }
    memory: { used: number; total: number }
    rootfs: { used: number; total: number }
    uptime: number
  }>(`/nodes/${node}/status`)
}

// ─── VMs (QEMU) ──────────────────────────────────────────────────────────────

export async function getVMs(node: string) {
  return proxmoxFetch<Array<{
    vmid: number; name: string; status: string
    cpu: number; cpus: number; mem: number; maxmem: number
    disk: number; maxdisk: number; netin: number; netout: number; uptime: number
  }>>(`/nodes/${node}/qemu`)
}

export async function getVMStatus(node: string, vmid: number) {
  return proxmoxFetch<{
    status: string; cpu: number; cpus: number
    mem: number; maxmem: number; disk: number; maxdisk: number
    netin: number; netout: number; uptime: number
  }>(`/nodes/${node}/qemu/${vmid}/status/current`)
}

/** Fetch RRD timeseries data for resource usage over time */
export async function getVMRRDData(
  node: string,
  vmid: number,
  timeframe: 'hour' | 'day' | 'week' | 'month' | 'year' = 'month',
) {
  return proxmoxFetch<Array<{
    time: number; cpu: number; mem: number
    netin: number; netout: number; diskread: number; diskwrite: number
  }>>(`/nodes/${node}/qemu/${vmid}/rrddata?timeframe=${timeframe}&cf=AVERAGE`)
}

export async function startVM(node: string, vmid: number, ticket: string, csrfToken: string) {
  return proxmoxFetch(`/nodes/${node}/qemu/${vmid}/status/start`, {
    method: 'POST', ticket, csrfToken,
  })
}

export async function stopVM(node: string, vmid: number, ticket: string, csrfToken: string) {
  return proxmoxFetch(`/nodes/${node}/qemu/${vmid}/status/stop`, {
    method: 'POST', ticket, csrfToken,
  })
}

export async function getVNCProxy(node: string, vmid: number, ticket: string, csrfToken: string) {
  return proxmoxFetch<{ ticket: string; port: number; upid: string }>(
    `/nodes/${node}/qemu/${vmid}/vncproxy`,
    { method: 'POST', ticket, csrfToken, body: { websocket: 1 } },
  )
}

// ─── Storage ─────────────────────────────────────────────────────────────────

export async function getStorage(node: string) {
  return proxmoxFetch<Array<{
    storage: string; type: string; content: string
    used: number; avail: number; total: number; active: number
  }>>(`/nodes/${node}/storage`)
}

// ─── Cluster ─────────────────────────────────────────────────────────────────

export async function getClusterResources() {
  return proxmoxFetch<Array<{
    id: string; type: 'node' | 'qemu' | 'lxc' | 'storage'
    node?: string; name?: string; status?: string
    cpu?: number; maxcpu?: number; mem?: number; maxmem?: number
    disk?: number; maxdisk?: number; uptime?: number
  }>>('/cluster/resources')
}
