# OHEIF-LAOS — Adoption Guide

How to deploy this framework at an institution **other than NUOL**.

The installation roadmap (Phase 0–16) is written against the NUOL reference
deployment. Until the guides are fully parameterized (see roadmap), adopting
institutions substitute their own values while following them. This page
lists everything that must change.

## 1. Decide your values first

Work through this table before opening any guide, and keep it beside you —
every occurrence of a reference value in docs/01–09 must be replaced by
yours.

| Reference value (NUOL) | Yours | Notes |
|------------------------|-------|-------|
| `nuol.edu.la` | `<your domain>` | All service URLs, DNS zones, TLS certs, realms |
| `nuol-` hostname prefix | | Naming convention (Phase 0) |
| VLAN 10–90 → `10.0.NN.0/24` | | Keep the VLAN NN → 10.0.NN.0/24 rule if possible |
| `10.0.40.100` | | Kubernetes API VIP (kube-vip) |
| `10.0.40.101–150` | | MetalLB address pool |
| `10.0.70.100` | | Edge VIP (Keepalived) — DNS records point here |
| `10.0.20.100` | | RADIUS VIP (Keepalived) — APs point here |
| `NUOL-WiFi` SSID | | Your institution's SSID (eduroam stays `eduroam`) |
| CA names (`NUOL Root CA`, …) | | Your institution's name in every CA subject |
| `Asia/Vientiane` | | Timezone (probably keep) |

You may keep the reference subnets as-is if they don't collide with your
existing network — that makes following the guides copy-paste safe.

## 2. Size your hardware

See [Phase 1 Chapter 1 — Requirement](../phase-01-infrastructure/chapter-01-requirement.md)
for the full sizing tables (3× Proxmox/Ceph nodes, backup host, network).

Smaller institutions can shrink the footprint: fewer workers, consolidated
PostgreSQL VMs, single UPS. Keep Ceph at 3 nodes and keep the HA pairs
(DNS, LDAP, RADIUS, edge) — they are cheap and carry the whole design.

## 3. What you need before starting

- A registered domain and control of its public DNS.
- Public IP(s) NATed/routed to your edge VIP for externally reachable
  services, or accept internal-only access.
- Ubuntu Server 24.04 LTS installation media (Proxmox VE / PBS ISOs for
  the hypervisor and backup hosts).
- A Google Workspace for Education tenant if you want the Google login
  path (Phase 10) — otherwise skip that identity provider; LDAP remains
  the source of truth either way.
- Early contact with your national/regional eduroam and eduGAIN
  coordinators — the application process takes months (Phase 1 checklist).

## 4. Follow the roadmap in order

Deploy exactly in the order given in the
[Installation Roadmap](../README.md) (Phase 0 → 16) — the dependency
graph is real (e.g. WiFi needs PKI and LDAP; GitOps needs Ingress).

Conventions the guides rely on:

- Each guide starts by generating a `/root/xxx-vars.env` secrets file —
  **never skip it**, later steps `source` it.
- Every code block says which VM it runs on (`📍 ແລ່ນເທິງ:`).
- Run the final `✅ ກວດສອບ` section and the phase-closing checklist
  before moving to the next phase.
- Record every secret listed in `❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ` in your password
  manager (and migrate them into Vault at Phase 13).

## 5. Rebrand the control panel

The control panel is institution-neutral apart from configuration:

1. Copy `.env.example` → `.env`, set your database, Proxmox API, and auth
   values.
2. Load `schema.sql` into your panel database.
3. Deploy through GitOps like every other application
   ([Phase 12](../phase-12-applications/README.md)).

## 6. Report back

Adoption reports are the most valuable contribution an institution can
make — they tell us which steps were unclear and drive the roadmap toward
fully parameterized, institution-agnostic guides. Open an issue titled
`adoption: <institution>` describing what you deployed and what you had to
change. See [CONTRIBUTING.md](../../CONTRIBUTING.md).
