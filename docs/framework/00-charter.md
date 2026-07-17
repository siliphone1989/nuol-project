# OHEIF-LAOS — Project Charter

**Open Source Higher Education Infrastructure Framework for Laos**

## Mission

Give every higher-education institution in Lao PDR a complete, free,
self-hostable IT infrastructure stack — with documentation good enough that
a small campus IT team can deploy and operate it independently.

## Problem

Universities and colleges in Laos face a common set of constraints:

- **Budget** — commercial licenses (virtualization, identity, LMS hosting,
  network access control) are priced far beyond institutional budgets.
- **Staffing** — IT teams are small; institutional knowledge is fragile and
  often leaves with a single person.
- **Sovereignty** — student records, credentials, and academic data should
  stay on campus, under institutional control, on local infrastructure.
- **Connectivity** — international bandwidth is limited and unreliable;
  cloud-first architectures degrade badly.
- **Duplication** — each institution currently solves these same problems
  alone, from scratch.

## Approach

1. **Blueprint, not product.** OHEIF-LAOS is primarily a documented,
   reproducible architecture: exact VMs, exact commands, exact verification
   steps. Software is upstream open source; the framework's value is the
   integration and the documentation.
2. **Reference implementation first.** The National University of Laos
   (NUOL) deployment (the Phase 0–16 roadmap) is the living proof.
   Generalization into institution-agnostic templates follows from real
   deployments, not ahead of them.
3. **HA by default, cheap by design.** Everything critical is redundant
   (DNS pairs, RADIUS pairs, HAProxy + Keepalived VIPs, 3-node K8s control
   plane) — but sized to run on a modest Proxmox cluster.
4. **Own your identity.** Keycloak + FreeRADIUS + SAML portal give each
   institution campus SSO and WiFi authentication, and open the path to
   inter-university federation (eduroam-style roaming inside Laos).
5. **Operable by few.** The control panel, monitoring (Grafana/Jaeger), and
   backup (PBS + MinIO) exist so that day-2 operations don't require the
   person who did the installation.

## Scope

**In scope:** virtualization layer, core network services (DNS, edge
load-balancing), identity and WiFi auth, Kubernetes application platform,
core academic services (LMS, automation), observability, backup, and the
management panel — plus all documentation to install and operate them.

**Out of scope (for now):** student information systems, finance/HR ERP,
physical network design (switching/routing hardware), and internet uplink
provisioning. These may become integration guides later.

## Stakeholders

- **Maintainers** — NUOL IT infrastructure team (initial).
- **Adopters** — Lao universities, colleges, and technical institutes.
- **Upstream** — the open-source projects the framework integrates
  (Proxmox, Kubernetes, Keycloak, FreeRADIUS, PowerDNS, Moodle, …).

## Licensing

All framework documentation and control panel code: **Apache License 2.0**.
Integrated upstream components keep their own licenses.
