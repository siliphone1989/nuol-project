# OHEIF-LAOS — Architecture

This document describes the framework architecture and the reasoning behind
it. The concrete values (IPs, VM names, domains) shown here are from the
NUOL reference deployment; the [adoption guide](02-adoption-guide.md)
explains how to substitute your own.

## Layer model

```
┌─────────────────────────────────────────────────────────────┐
│  Services            Moodle · n8n · Keycloak · Grafana ·    │
│  (on Kubernetes)     Jaeger · OHEIF Control Panel           │
├─────────────────────────────────────────────────────────────┤
│  Application         Kubernetes — 3× control plane +        │
│  Platform            workers, kube-vip, MetalLB, Ingress    │
├──────────────────────────────┬──────────────────────────────┤
│  Identity & WiFi             │  Data                        │
│  Keycloak · FreeRADIUS HA ·  │  PostgreSQL                  │
│  SimpleSAMLphp portal        │  (one VM per service DB)     │
├──────────────────────────────┴──────────────────────────────┤
│  Core Network        PowerDNS ×2 · HAProxy+Keepalived ×2    │
├─────────────────────────────────────────────────────────────┤
│  Virtualization      Proxmox VE cluster ·                   │
│  & Backup            Proxmox Backup Server · MinIO          │
└─────────────────────────────────────────────────────────────┘
```

## Design decisions

### Everything on one Proxmox cluster

All infrastructure runs as VMs on Proxmox VE. This gives snapshot-based
backups (PBS), live migration, and a single management surface — with zero
licensing cost. The framework deliberately avoids bare-metal service
installs so that every component can be rebuilt from its guide.

### Network segmentation by VLAN

Services are isolated into subnets by function (reference values):

| Subnet | VLAN | Purpose |
|--------|------|---------|
| 10.0.20.0/24 | 20 | Databases |
| 10.0.21.0/24 | 21 | Kubernetes / core |
| 10.0.70.0/24 | 70 | Edge / portal |
| 10.0.71.0/24 | 71 | RADIUS / WiFi |
| 10.0.80.0/24 | 80 | Backup |

Databases are never exposed outside their VLAN; only the edge proxies face
users.

### High availability without expensive hardware

Every critical path has a redundant pair and a virtual IP:

- **DNS** — PowerDNS primary/secondary.
- **Edge** — HAProxy ×2 with a Keepalived VIP; all public DNS records point
  at the VIP.
- **WiFi auth** — FreeRADIUS ×2 with a Keepalived VIP; access points target
  the VIP.
- **Kubernetes API** — 3 control-plane nodes behind a kube-vip VIP;
  MetalLB provides external IPs for Ingress.

A single VM (or a single Proxmox node, if VMs are spread) can fail without
a user-visible outage.

### Databases outside Kubernetes

PostgreSQL runs on dedicated VMs, one per service database, rather than
inside the cluster. Rationale: state management is the hardest part of K8s
operations for a small team; VM-level snapshots via PBS make backup and
restore trivial; and a cluster rebuild never threatens data.

### Identity as the integration point

Keycloak is the single source of authentication (OIDC/SAML) for every web
service. FreeRADIUS (backed by the institutional database) authenticates
campus WiFi. The SimpleSAMLphp portal handles device onboarding. Because
identity is standards-based, institutions running OHEIF-LAOS can later
federate — the technical basis for eduroam-style roaming between Lao
universities.

### Stateless, rebuildable services on Kubernetes

Web applications (LMS, automation, monitoring, the control panel) run on
K8s where they gain rolling updates, self-healing, and uniform ingress/TLS.
Since their state lives in the external databases, any of them can be
redeployed from manifests at will.

### Backups with an exit path

Proxmox Backup Server takes deduplicated VM backups; MinIO provides
S3-compatible object storage for application-level exports. Everything
needed to rebuild the institution's infrastructure exists in the backup
VLAN.

## The control panel

The OHEIF Control Panel (this repository's `src/`) is a Next.js application
giving staff a self-service surface over the platform: authentication,
dashboards, and VM lifecycle management through the Proxmox API. It runs on
the cluster like any other service, with its own PostgreSQL database
(`schema.sql`).

## Installation dependency graph

```
01 DNS ──► 02 Databases ──► 03 RADIUS
              │
              ├──► 04 Kubernetes ──► 05 Edge proxy
              │        │
              │        ├──► 06 Identity portal
              │        └──► 08 Control panel
              └──────────────────────────┘
07 Backup (independent — do any time)
09 Go-live checklist (last)
```

Full inventory and conventions: [../00-overview.md](../00-overview.md).
