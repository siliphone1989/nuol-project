/**
 * Mock data seeded with the real NUOL server list.
 * Swap each section with real API/DB calls in production.
 */
import type { ProxmoxNode, ProxmoxVM, Invoice, MonthlySpend } from '@/types'

// ─── NUOL Infrastructure VMs ────────────────────────────────────────────────

export const NUOL_VMS: ProxmoxVM[] = [
  // K8s Control Plane
  { vmid: 110, name: 'k8s-cp1',      status: 'running', node: 'pve-node-01', cpu: 0.45, cpus: 8,  mem: 8589934592,  maxmem: 17179869184, disk: 53687091200,  maxdisk: 107374182400, netIn: 1073741824, netOut: 2147483648, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 111, name: 'k8s-cp2',      status: 'running', node: 'pve-node-01', cpu: 0.38, cpus: 8,  mem: 7516192768,  maxmem: 17179869184, disk: 48318382080,  maxdisk: 107374182400, netIn: 858993459,  netOut: 1717986918, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 112, name: 'k8s-cp3',      status: 'running', node: 'pve-node-02', cpu: 0.42, cpus: 8,  mem: 8053063680,  maxmem: 17179869184, disk: 50466324480,  maxdisk: 107374182400, netIn: 966367641,  netOut: 1932735283, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  // K8s Workers
  { vmid: 120, name: 'k8s-w1',       status: 'running', node: 'pve-node-01', cpu: 0.62, cpus: 16, mem: 21474836480, maxmem: 34359738368, disk: 107374182400, maxdisk: 214748364800, netIn: 3221225472, netOut: 4294967296, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 121, name: 'k8s-w2',       status: 'running', node: 'pve-node-02', cpu: 0.58, cpus: 16, mem: 19327352832, maxmem: 34359738368, disk: 96636764160,  maxdisk: 214748364800, netIn: 2684354560, netOut: 4026531840, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 122, name: 'k8s-w3',       status: 'running', node: 'pve-node-03', cpu: 0.55, cpus: 16, mem: 18253611008, maxmem: 34359738368, disk: 85899345920,  maxdisk: 214748364800, netIn: 2415919104, netOut: 3758096384, uptime: 820800, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  // Radius
  { vmid: 200, name: 'radius1',       status: 'running', node: 'pve-node-01', cpu: 0.12, cpus: 4,  mem: 2147483648,  maxmem: 4294967296,  disk: 21474836480,  maxdisk: 53687091200,  netIn: 429496730,  netOut: 858993459,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 201, name: 'radius2',       status: 'running', node: 'pve-node-02', cpu: 0.08, cpus: 4,  mem: 1610612736,  maxmem: 4294967296,  disk: 18253611008,  maxdisk: 53687091200,  netIn: 322122547,  netOut: 644245094,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  // Databases
  { vmid: 300, name: 'NUOL-db',       status: 'running', node: 'pve-node-01', cpu: 0.22, cpus: 4,  mem: 4294967296,  maxmem: 8589934592,  disk: 107374182400, maxdisk: 214748364800, netIn: 214748365,  netOut: 429496730,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 301, name: 'N8n-db',        status: 'running', node: 'pve-node-01', cpu: 0.15, cpus: 2,  mem: 2147483648,  maxmem: 4294967296,  disk: 53687091200,  maxdisk: 107374182400, netIn: 107374182,  netOut: 214748365,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 302, name: 'keycloak-db',   status: 'running', node: 'pve-node-02', cpu: 0.18, cpus: 2,  mem: 2684354560,  maxmem: 4294967296,  disk: 53687091200,  maxdisk: 107374182400, netIn: 128849019,  netOut: 257698038,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 303, name: 'NRO-db',        status: 'running', node: 'pve-node-02', cpu: 0.10, cpus: 2,  mem: 1610612736,  maxmem: 4294967296,  disk: 53687091200,  maxdisk: 107374182400, netIn: 96636764,   netOut: 193273528,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 304, name: 'Moodle-db',     status: 'running', node: 'pve-node-03', cpu: 0.25, cpus: 4,  mem: 3221225472,  maxmem: 8589934592,  disk: 107374182400, maxdisk: 214748364800, netIn: 193273528,  netOut: 386547057,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 305, name: 'Panel-db',      status: 'running', node: 'pve-node-03', cpu: 0.08, cpus: 2,  mem: 1073741824,  maxmem: 4294967296,  disk: 32212254720,  maxdisk: 107374182400, netIn: 53687092,   netOut: 107374182,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  // Edge Proxies
  { vmid: 400, name: 'edge-proxy1',   status: 'running', node: 'pve-node-01', cpu: 0.30, cpus: 4,  mem: 2147483648,  maxmem: 4294967296,  disk: 21474836480,  maxdisk: 53687091200,  netIn: 5368709120, netOut: 10737418240, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 401, name: 'edge-proxy2',   status: 'running', node: 'pve-node-02', cpu: 0.28, cpus: 4,  mem: 2013265920,  maxmem: 4294967296,  disk: 19327352832,  maxdisk: 53687091200,  netIn: 4831838208, netOut: 9663676416, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  // PBS
  { vmid: 500, name: 'pbs-server',    status: 'running', node: 'pve-node-03', cpu: 0.15, cpus: 4,  mem: 4294967296,  maxmem: 8589934592,  disk: 536870912000, maxdisk: 1099511627776, netIn: 10737418240, netOut: 21474836480, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  // Portal & DNS
  { vmid: 600, name: 'Portal-Server', status: 'running', node: 'pve-node-01', cpu: 0.20, cpus: 4,  mem: 2684354560,  maxmem: 4294967296,  disk: 32212254720,  maxdisk: 107374182400, netIn: 2147483648, netOut: 4294967296, uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 601, name: 'dns1-Server',   status: 'running', node: 'pve-node-02', cpu: 0.05, cpus: 2,  mem: 536870912,   maxmem: 2147483648,  disk: 10737418240,  maxdisk: 32212254720,  netIn: 107374182,  netOut: 214748365,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
  { vmid: 602, name: 'dns2-Server',   status: 'running', node: 'pve-node-03', cpu: 0.04, cpus: 2,  mem: 402653184,   maxmem: 2147483648,  disk: 8589934592,   maxdisk: 32212254720,  netIn: 96636764,   netOut: 193273528,  uptime: 864000, ownerId: 'admin', ownerEmail: 'admin@nuol.edu.la' },
]

export const NUOL_NODES: ProxmoxNode[] = [
  { node: 'pve-node-01', status: 'online', cpu: 0.58, maxcpu: 64, mem: 53687091200,  maxmem: 137438953472, disk: 429496729600,  maxdisk: 2199023255552, uptime: 1296000 },
  { node: 'pve-node-02', status: 'online', cpu: 0.42, maxcpu: 64, mem: 42949672960,  maxmem: 137438953472, disk: 322122547200,  maxdisk: 2199023255552, uptime: 1296000 },
  { node: 'pve-node-03', status: 'online', cpu: 0.35, maxcpu: 32, mem: 21474836480,  maxmem: 68719476736,  disk: 214748364800,  maxdisk: 1099511627776, uptime: 1123200 },
]

export const VM_IP_MAP: Record<string, string> = {
  'k8s-cp1': '10.0.21.11', 'k8s-cp2': '10.0.21.12', 'k8s-cp3': '10.0.21.13',
  'k8s-w1': '10.0.21.21',  'k8s-w2': '10.0.21.22',  'k8s-w3': '10.0.21.23',
  'radius1': '10.0.71.11', 'radius2': '10.0.71.12',
  'NUOL-db': '10.0.20.41', 'N8n-db': '10.0.20.42', 'keycloak-db': '10.0.20.43',
  'NRO-db': '10.0.20.44',  'Moodle-db': '10.0.20.45', 'Panel-db': '10.0.20.46',
  'edge-proxy1': '10.0.70.11', 'edge-proxy2': '10.0.70.12',
  'pbs-server': '10.0.80.11', 'Portal-Server': '10.0.70.21',
  'dns1-Server': '10.0.21.53', 'dns2-Server': '10.0.21.54',
}

export const VM_SERVICE_MAP: Record<string, string> = {
  'k8s-cp1':  'Jaeger · N8N · cert-manager · Moodle · Longhorn · Redis · Grafana · Prometheus',
  'k8s-cp2':  'K8s Control Plane',
  'k8s-cp3':  'K8s Control Plane',
  'k8s-w1':   'K8s Worker Node',
  'k8s-w2':   'K8s Worker Node',
  'k8s-w3':   'K8s Worker Node',
  'radius1':  'FreeRADIUS · Eduroam · EAP-TLS',
  'radius2':  'FreeRADIUS · HA Standby',
  'NUOL-db':  'PostgreSQL · realm nuol.edu.la',
  'N8n-db':   'PostgreSQL · N8N workflows',
  'keycloak-db': 'PostgreSQL · Keycloak IAM',
  'NRO-db':   'PostgreSQL · foreign client realm',
  'Moodle-db':'PostgreSQL · Moodle LMS',
  'Panel-db': 'PostgreSQL · cPanel management',
  'edge-proxy1': 'HAProxy · Active-Active edge',
  'edge-proxy2': 'HAProxy · Active-Active edge',
  'pbs-server': 'Proxmox Backup Server',
  'Portal-Server': "Let's Wi-Fi · Eduroam · simpleSAML · Keycloak",
  'dns1-Server': 'PowerDNS-Admin · Authoritative Primary',
  'dns2-Server': 'PowerDNS-Admin · Authoritative Secondary',
}

export const MOCK_INVOICES: Invoice[] = [
  {
    id: 'inv-001', invoiceNumber: 'INV-2026-06-001',
    userId: '00000000-0000-0000-0000-000000000002',
    userEmail: 'user@nuol.edu.la', userName: 'Test User',
    periodStart: '2026-06-01T00:00:00Z', periodEnd: '2026-06-30T23:59:59Z',
    issuedAt: '2026-07-01T00:00:00Z', dueAt: '2026-07-15T00:00:00Z',
    status: 'pending', currency: 'USD', subtotal: 85.40, tax: 10, taxAmount: 8.54, total: 93.94,
    lineItems: [
      { description: 'VM-201 (dev-server) — 4 vCPU × 720 hrs', resourceType: 'cpu', quantity: 2880, unit: 'core-hours', unitPrice: 0.005, total: 14.40 },
      { description: 'VM-201 (dev-server) — 8 GB RAM × 720 hrs', resourceType: 'ram', quantity: 5760, unit: 'GB-hours', unitPrice: 0.003, total: 17.28 },
      { description: 'VM-201 (dev-server) — 100 GB Disk × 720 hrs', resourceType: 'disk', quantity: 72000, unit: 'GB-hours', unitPrice: 0.0001, total: 7.20 },
      { description: 'VM-201 (dev-server) — Network transfer 93.04 GB', resourceType: 'network', quantity: 93.04, unit: 'GB', unitPrice: 0.05, total: 4.65 },
    ],
  },
  {
    id: 'inv-002', invoiceNumber: 'INV-2026-05-001',
    userId: '00000000-0000-0000-0000-000000000002',
    userEmail: 'user@nuol.edu.la', userName: 'Test User',
    periodStart: '2026-05-01T00:00:00Z', periodEnd: '2026-05-31T23:59:59Z',
    issuedAt: '2026-06-01T00:00:00Z', dueAt: '2026-06-15T00:00:00Z', paidAt: '2026-06-10T09:00:00Z',
    status: 'paid', currency: 'USD', subtotal: 78.20, tax: 10, taxAmount: 7.82, total: 86.02,
    lineItems: [],
  },
]

export const MOCK_MONTHLY_SPEND: MonthlySpend[] = [
  { month: '2026-01', total: 62.5,  breakdown: { cpu: 20, ram: 18, disk: 12, network: 12.5 } },
  { month: '2026-02', total: 74.2,  breakdown: { cpu: 24, ram: 22, disk: 14, network: 14.2 } },
  { month: '2026-03', total: 68.8,  breakdown: { cpu: 22, ram: 20, disk: 13, network: 13.8 } },
  { month: '2026-04', total: 82.1,  breakdown: { cpu: 28, ram: 24, disk: 15, network: 15.1 } },
  { month: '2026-05', total: 78.2,  breakdown: { cpu: 25, ram: 23, disk: 14, network: 16.2 } },
  { month: '2026-06', total: 93.94, breakdown: { cpu: 30, ram: 26, disk: 16, network: 21.94 } },
]
