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

It packages a production-grade stack — virtualization, DNS, PKI, identity
federation (eduroam / eduGAIN), an HA Kubernetes platform, GitOps, LMS,
collaboration tools, monitoring, security, backups, and AI-assisted
operations — as a phased installation roadmap, so that a small team can
deploy and operate the whole platform without vendor lock-in or licensing
costs.

The **National University of Laos (NUOL)** deployment is the reference
implementation of this framework.

## 📍 Installation Roadmap (Version 1.0)

ການຕິດຕັ້ງທັງໝົດແບ່ງເປັນ **17 Phase** — ເລີ່ມທີ່
[docs/README.md](docs/README.md)

| Phase | ຫົວຂໍ້ |
|-------|--------|
| 0 | [Project Foundation](docs/phase-00-foundation/volume-01.md) — Vision, Standards, Naming, Repo, Versioning |
| 1 | [Infrastructure Blueprint](docs/phase-01-infrastructure/) — Requirement, Server, Rack, UPS, Network, VLAN |
| 2 | [DNS](docs/phase-02-dns/README.md) — Internal / External / Split |
| 3 | [PKI](docs/phase-03-pki/README.md) — Offline Root CA → Intermediate → Server/Client CA (ແຍກ NUOL WiFi / eduroam) |
| 4 | [Proxmox](docs/phase-04-proxmox/README.md) — Cluster, Storage, Ceph, HA, Backup + [VM Installation](docs/phase-04-proxmox/vm-installation.md) |
| 5 | [Kubernetes](docs/phase-05-kubernetes/README.md) — kubeadm, containerd, CNI, CoreDNS, Metrics, MetalLB |
| 6 | [Storage](docs/phase-06-storage/README.md) — Longhorn, CSI, Snapshot, Backup |
| 7 | [Ingress](docs/phase-07-ingress/README.md) — NGINX, HAProxy, Keepalived |
| 8 | [GitOps](docs/phase-08-gitops/README.md) — GitHub → ArgoCD → Helm → Kubernetes |
| 9 | [Monitoring](docs/phase-09-monitoring/README.md) — Prometheus, Grafana, Loki, Tempo, Alertmanager |
| 10 | [Identity](docs/phase-10-identity/README.md) — Google Workspace → Keycloak → LDAP → FreeRADIUS → Shibboleth → eduGAIN |
| 11 | [WiFi](docs/phase-11-wifi/README.md) — NUOL-WiFi + eduroam (EAP-TTLS/TLS, ແຍກ Cert/Policy/Realm) |
| 12 | [Applications](docs/phase-12-applications/README.md) — Moodle, Nextcloud, GitLab, Wiki, Helpdesk |
| 13 | [Security](docs/phase-13-security/README.md) — Vault, OPA, RBAC, Network Policy, Audit |
| 14 | [Backup](docs/phase-14-backup/README.md) — Velero, Database, Longhorn, Git |
| 15 | [AI](docs/phase-15-ai/README.md) — Master Agent + Specialized Agents |
| 16 | [Operations](docs/phase-16-operations/README.md) — Runbook, SOP, Incident, Maintenance, Upgrade |

## VLAN Design

```
VLAN 10  Management      VLAN 50  WiFi          VLAN 80  Monitoring
VLAN 20  Server          VLAN 60  eduroam       VLAN 90  Backup
VLAN 30  Storage         VLAN 70  DMZ
VLAN 40  Kubernetes
```

ກົດ IP: **VLAN NN → 10.0.NN.0/24** — ລາຍລະອຽດໃນ
[Phase 1 Chapter 6](docs/phase-01-infrastructure/chapter-06-vlan-design.md)

## Repository layout

```
docs/
├── README.md                  Installation Roadmap v1.0 (index)
├── phase-00 … phase-16/       ເອກະສານຕິດຕັ້ງຕາມ Phase
├── framework/                 Charter, Architecture, Adoption Guide
└── legacy/                    ເອກະສານກ່ອນ v1.0 (ອ້າງອີງເທົ່ານັ້ນ)
src/                           OHEIF Control Panel (Next.js) — deploy ໃນ Phase 12
schema.sql                     Control panel database schema
```

## Running the control panel locally

```bash
cp .env.example .env   # fill in your values
npm install
npm run dev            # http://localhost:3000
```

## Contributing

Contributions from universities, colleges, and IT staff across Laos (and
beyond) are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
