# OHEIF-LAOS — Architecture

This document describes the framework architecture and the reasoning behind
it. The concrete values (IPs, VM names, domains) shown here are from the
NUOL reference deployment; the [adoption guide](02-adoption-guide.md)
explains how to substitute your own.

## Layer model

```
┌──────────────────────────────────────────────────────────────┐
│  AI Operations       Master Agent + specialized agents       │
├──────────────────────────────────────────────────────────────┤
│  Applications        Moodle · Nextcloud · GitLab · Wiki ·    │
│  (on Kubernetes)     Helpdesk · OHEIF Control Panel          │
├──────────────────────────────────────────────────────────────┤
│  Observability &     Prometheus · Grafana · Loki · Tempo ·   │
│  Security            Alertmanager · Vault · OPA              │
├──────────────────────────────────────────────────────────────┤
│  Platform            Kubernetes (kubeadm, 3× control plane)  │
│                      Cilium · MetalLB · Longhorn · Ingress   │
│                      GitOps: GitHub → ArgoCD → Helm          │
├──────────────────────────────┬───────────────────────────────┤
│  Identity & WiFi             │  Data                         │
│  Google Workspace → Keycloak │  PostgreSQL                   │
│  → LDAP → FreeRADIUS →       │  (one VM per service DB)      │
│  Shibboleth → eduGAIN        │                               │
├──────────────────────────────┴───────────────────────────────┤
│  Core Network & PKI  BIND ×2 (split DNS) · HAProxy+          │
│                      Keepalived ×2 · Root→Intermediate→      │
│                      Server/WiFi/eduroam CA                  │
├──────────────────────────────────────────────────────────────┤
│  Virtualization      Proxmox VE cluster + Ceph ·             │
│  & Backup            Proxmox Backup Server · MinIO · Velero  │
└──────────────────────────────────────────────────────────────┘
```

## Design decisions

### Everything on one Proxmox cluster

All infrastructure runs as VMs on Proxmox VE. This gives snapshot-based
backups (PBS), live migration, and a single management surface — with zero
licensing cost. The framework deliberately avoids bare-metal service
installs so that every component can be rebuilt from its guide.

### Network segmentation by VLAN

Services are isolated into subnets by function. The rule is
**VLAN NN → 10.0.NN.0/24**:

| VLAN | Subnet | Purpose |
|------|--------|---------|
| 10 | 10.0.10.0/24 | Management (BMC, PVE, jump host) |
| 20 | 10.0.20.0/24 | Server (DNS, CA, LDAP, DB, identity) |
| 30 | 10.0.30.0/24 | Storage (Ceph) |
| 40 | 10.0.40.0/24 | Kubernetes |
| 50 | 10.0.50.0/24 | WiFi (SSID NUOL-WiFi) |
| 60 | 10.0.60.0/24 | eduroam (SSID eduroam) |
| 70 | 10.0.70.0/24 | DMZ (edge load balancers) |
| 80 | 10.0.80.0/24 | Monitoring |
| 90 | 10.0.90.0/24 | Backup |

Databases are never exposed outside their VLAN; only the edge proxies face
users.

### High availability without expensive hardware

Every critical path has a redundant pair and a virtual IP:

- **DNS** — BIND primary/secondary with split views.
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

OpenLDAP is the source of truth for accounts; Keycloak federates it as the
single SSO (OIDC/SAML) for every web service, with Google Workspace as an
upstream login option. FreeRADIUS (against the same LDAP) authenticates
campus WiFi on two strictly separated SSIDs — NUOL-WiFi and eduroam, each
with its own CA chain, policy, and realm. Shibboleth IdP exposes the same
identities to the eduGAIN federation, so students and staff roam globally.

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

## Installation order

Installation follows the 17-phase roadmap (v1.0):

```
Phase 0  Foundation → Phase 1 Blueprint → Phase 2 DNS ∥ Phase 3 PKI
  → Phase 4 Proxmox → Phase 5 Kubernetes → Phase 6 Storage
  → Phase 7 Ingress → Phase 8 GitOps → Phase 9 Monitoring
  → Phase 10 Identity → Phase 11 WiFi → Phase 12 Applications
  → Phase 13 Security → Phase 14 Backup → Phase 15 AI
  → Phase 16 Operations (ongoing)
```

Full index, dependency graph, and conventions: [../README.md](../README.md).
