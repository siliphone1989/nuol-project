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

// ─── Provisioning (API-token auth — used by the hosting flow) ────────────────

export interface CloudInitConfig {
  cores: number
  memoryMB: number
  /** e.g. "ip=10.0.30.15/24,gw=10.0.30.1" */
  ipconfig0: string
  nameserver: string
  searchdomain: string
  ciuser?: string
  cipassword?: string
  /** One SSH public key per line (URL-encoded by this client) */
  sshkeys?: string
}

/** Clone a template into a new VM. Returns the Proxmox task UPID. */
export async function cloneVM(
  node: string,
  templateVmid: number,
  newVmid: number,
  name: string,
): Promise<string> {
  return proxmoxFetch<string>(`/nodes/${node}/qemu/${templateVmid}/clone`, {
    method: 'POST',
    body: { newid: newVmid, name, full: 1 },
  })
}

export async function setVMCloudInit(node: string, vmid: number, cfg: CloudInitConfig) {
  const body: Record<string, unknown> = {
    cores: cfg.cores,
    memory: cfg.memoryMB,
    ipconfig0: cfg.ipconfig0,
    nameserver: cfg.nameserver,
    searchdomain: cfg.searchdomain,
  }
  if (cfg.ciuser) body.ciuser = cfg.ciuser
  if (cfg.cipassword) body.cipassword = cfg.cipassword
  // Proxmox requires sshkeys to be URI-encoded inside the JSON payload
  if (cfg.sshkeys) body.sshkeys = encodeURIComponent(cfg.sshkeys.trim())
  return proxmoxFetch(`/nodes/${node}/qemu/${vmid}/config`, { method: 'PUT', body })
}

/** Grow a disk, e.g. resizeVMDisk(node, vmid, 'scsi0', '+40G') */
export async function resizeVMDisk(node: string, vmid: number, disk: string, size: string) {
  return proxmoxFetch(`/nodes/${node}/qemu/${vmid}/resize`, {
    method: 'PUT',
    body: { disk, size },
  })
}

export async function startVMByToken(node: string, vmid: number): Promise<string> {
  return proxmoxFetch<string>(`/nodes/${node}/qemu/${vmid}/status/start`, { method: 'POST' })
}

export async function stopVMByToken(node: string, vmid: number): Promise<string> {
  return proxmoxFetch<string>(`/nodes/${node}/qemu/${vmid}/status/stop`, { method: 'POST' })
}

/** Destroy a VM and all its disks. */
export async function destroyVM(node: string, vmid: number): Promise<string> {
  return proxmoxFetch<string>(
    `/nodes/${node}/qemu/${vmid}?purge=1&destroy-unreferenced-disks=1`,
    { method: 'DELETE' },
  )
}

export interface ProxmoxTaskStatus {
  status: 'running' | 'stopped'
  exitstatus?: string
}

export async function getTaskStatus(node: string, upid: string): Promise<ProxmoxTaskStatus> {
  return proxmoxFetch<ProxmoxTaskStatus>(
    `/nodes/${node}/tasks/${encodeURIComponent(upid)}/status`,
  )
}

/** Poll a Proxmox task until it finishes; throws if it did not exit OK. */
export async function waitForTask(
  node: string,
  upid: string,
  timeoutMs = 10 * 60_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const task = await getTaskStatus(node, upid)
    if (task.status === 'stopped') {
      if (task.exitstatus !== 'OK') {
        throw new Error(`Proxmox task ${upid} failed: ${task.exitstatus}`)
      }
      return
    }
    if (Date.now() > deadline) throw new Error(`Proxmox task ${upid} timed out`)
    await new Promise((r) => setTimeout(r, 2000))
  }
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
