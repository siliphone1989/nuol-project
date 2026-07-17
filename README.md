# OHEIF-LAOS

**Open Source Higher Education Infrastructure Framework for Laos**

ກອບໂຄງສ້າງພື້ນຖານໄອທີແບບໂອເພນຊອສ ສຳລັບສະຖາບັນການສຶກສາຊັ້ນສູງ ສປປ ລາວ

---

## What is OHEIF-LAOS?

OHEIF-LAOS is a complete, reproducible blueprint for running the core IT
infrastructure of a university or higher-education institution entirely on
open-source software — designed for the realities of institutions in Lao PDR:
limited budgets, small IT teams, and the need to own and operate everything
on-premises.

It packages a production-grade stack — virtualization, DNS, identity,
campus WiFi authentication, an HA Kubernetes platform, LMS, workflow
automation, monitoring, and backups — as a set of step-by-step installation
guides plus a self-service management panel, so that a small team can deploy
and operate the whole platform without vendor lock-in or licensing costs.

The **National University of Laos (NUOL)** deployment is the reference
implementation of this framework.

## Architecture

The framework is organized in layers, each fully open source:

| Layer | Components | Guides |
|-------|-----------|--------|
| Virtualization & Backup | Proxmox VE, Proxmox Backup Server, MinIO | [docs/07](docs/07-pbs-backup.md) |
| Core Network | PowerDNS (primary/secondary), HAProxy + Keepalived edge (HA VIPs) | [docs/01](docs/01-dns-servers.md), [docs/05](docs/05-edge-proxy.md) |
| Data | PostgreSQL (one VM per service database) | [docs/02](docs/02-databases.md) |
| Identity & WiFi | Keycloak (SSO/OIDC/SAML), FreeRADIUS HA pair, SimpleSAMLphp portal, eduroam-style onboarding | [docs/03](docs/03-radius-servers.md), [docs/06](docs/06-portal-server.md) |
| Application Platform | Kubernetes (3 control planes + workers, kube-vip, MetalLB, Ingress NGINX) | [docs/04](docs/04-kubernetes.md) |
| Services | Moodle (LMS), n8n (automation), Grafana + Jaeger (observability) | [docs/04](docs/04-kubernetes.md) |
| Management | OHEIF Control Panel (Next.js + PostgreSQL + Proxmox API) — this repository's `src/` | [docs/08](docs/08-cpanel.md) |

See [docs/framework/01-architecture.md](docs/framework/01-architecture.md) for
the full architecture description and design rationale.

## Repository layout

```
docs/                  Step-by-step installation guides (deploy in order 01 → 09)
docs/framework/        Framework charter, architecture, and adoption guide
src/                   OHEIF Control Panel — self-service management web app
schema.sql             Control panel database schema
Dockerfile,
docker-compose.yml     Container build/deploy for the control panel
```

## Getting started

### Deploying the infrastructure

Follow the guides in order — each one states exactly which VM every command
runs on and generates its own secrets:

1. [docs/00-overview.md](docs/00-overview.md) — network layout, VM inventory, conventions
2. [docs/01](docs/01-dns-servers.md) → [docs/09](docs/09-checklist.md) — DNS, databases, RADIUS, Kubernetes, edge, portal, backup, panel, go-live checklist

Adopting this framework at an institution other than NUOL? Start with the
[adoption guide](docs/framework/02-adoption-guide.md) — it lists everything
you need to change (domain, subnets, institution naming) before you begin.

### Running the control panel locally

```bash
cp .env.example .env   # fill in your values
npm install
npm run dev            # http://localhost:3000
```

## Roadmap

- [x] Reference deployment guides (NUOL) — DNS, DB, RADIUS, K8s, edge, identity, backup
- [x] Control panel: authentication, dashboard, VM management via Proxmox API
- [ ] Parameterize guides into reusable templates (institution-agnostic variables)
- [ ] Ansible/IaC automation of the manual installation steps
- [ ] Multi-institution federation (shared identity / eduroam roaming between Lao universities)
- [ ] Lao-language documentation set

## Contributing

Contributions from universities, colleges, and IT staff across Laos (and
beyond) are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
