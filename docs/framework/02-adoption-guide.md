# OHEIF-LAOS — Adoption Guide

How to deploy this framework at an institution **other than NUOL**.

The installation guides (docs/01–09) are written against the NUOL reference
deployment. Until the guides are fully parameterized (see roadmap), adopting
institutions substitute their own values while following them. This page
lists everything that must change.

## 1. Decide your values first

Work through this table before opening any guide, and keep it beside you —
every occurrence of a reference value in docs/01–09 must be replaced by
yours.

| Reference value (NUOL) | Yours | Notes |
|------------------------|-------|-------|
| `nuol.edu.la` | `<your domain>` | All service URLs, DNS zones, TLS certs |
| `10.0.20.0/24` (VLAN 20) | | Database subnet |
| `10.0.21.0/24` (VLAN 21) | | Kubernetes / core subnet |
| `10.0.70.0/24` (VLAN 70) | | Edge / portal subnet |
| `10.0.71.0/24` (VLAN 71) | | RADIUS / WiFi subnet |
| `10.0.80.0/24` (VLAN 80) | | Backup subnet |
| `10.0.21.100` | | Kubernetes API VIP (kube-vip) |
| `10.0.21.200–220` | | MetalLB address pool |
| `10.0.70.100` | | Edge VIP (Keepalived) — DNS records point here |
| `10.0.71.20` | | RADIUS VIP (Keepalived) — APs point here |
| `NUOL-db`, `nuol_db` | | Institutional database VM / DB names |
| `Asia/Vientiane` | | Timezone (probably keep) |

You may keep the reference subnets as-is if they don't collide with your
existing network — that makes following the guides copy-paste safe.

## 2. Size your hardware

Minimum for the full stack (reference deployment: ~21 VMs):

- A Proxmox VE cluster with capacity for roughly **40+ vCPU, 96+ GB RAM,
  1.5+ TB storage** across all VMs, plus a backup host for PBS.
- VLAN-capable switching between Proxmox nodes.

Smaller institutions can shrink the footprint: 1 worker instead of 3,
single control plane (losing K8s HA), consolidated PostgreSQL VMs. The
HA pairs (DNS, RADIUS, edge) are cheap — keep them.

## 3. What you need before starting

- A registered domain and control of its public DNS.
- Public IP(s) NATed/routed to your edge VIP for externally reachable
  services, or accept internal-only access.
- Ubuntu 22.04 LTS installation media (Debian 12 / PBS ISO for backup host).
- An institutional decision on the user directory: the guides provision
  PostgreSQL-backed FreeRADIUS and Keycloak; if you have an existing LDAP/AD,
  plan to federate Keycloak to it instead of creating users directly.

## 4. Follow the guides in order

Deploy exactly in the order given in
[../00-overview.md](../00-overview.md) — the dependency graph is real
(e.g. RADIUS needs the institutional DB; edge needs MetalLB IPs).

Conventions the guides rely on:

- Each guide starts by generating a `/root/xxx-vars.env` secrets file —
  **never skip it**, later steps `source` it.
- Every code block says which VM it runs on (`📍 รันบน:`).
- Run the final `✅ ตรวจสอบ` section before moving to the next guide.
- Record every secret listed in `❗ สรุปค่าที่ต้องบันทึก` in your password
  manager.

## 5. Rebrand the control panel

The control panel is institution-neutral apart from configuration:

1. Copy `.env.example` → `.env`, set your database, Proxmox API, and auth
   values.
2. Load `schema.sql` into your panel database.
3. Deploy per [../08-cpanel.md](../08-cpanel.md).

## 6. Report back

Adoption reports are the most valuable contribution an institution can
make — they tell us which steps were unclear and drive the roadmap toward
fully parameterized, institution-agnostic guides. Open an issue titled
`adoption: <institution>` describing what you deployed and what you had to
change. See [CONTRIBUTING.md](../../CONTRIBUTING.md).
