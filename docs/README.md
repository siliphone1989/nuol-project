# OHEIF-LAOS — Installation Roadmap (Version 1.0)

**Open Source Higher Education Infrastructure Framework for Laos**

ແຜນການຕິດຕັ້ງທັງໝົດແບ່ງເປັນ 17 Phase — ເຮັດຕາມລຳດັບ Phase 0 → 16
ແຕ່ລະ Phase ມີ checklist ປິດທ້າຍ ຕ້ອງຜ່ານຄົບກ່ອນຂຶ້ນ Phase ຕໍ່ໄປ

| Phase | ຫົວຂໍ້ | ເນື້ອໃນ | ເອກະສານ |
|-------|--------|---------|--------|
| 0 | Project Foundation | Vision, Objectives, Scope, Standards, Naming, Repo Structure, Version Policy, Doc Standard | [phase-00](phase-00-foundation/volume-01.md) |
| 1 | Infrastructure Blueprint | Requirement, Physical Server, Rack, UPS, Network, VLAN Design | [phase-01](phase-01-infrastructure/) |
| 2 | DNS | Internal DNS, External DNS, Split DNS | [phase-02](phase-02-dns/README.md) |
| 3 | PKI | Offline Root CA, Intermediate CA, Server CA, Client CA — ແຍກ NUOL WiFi / eduroam | [phase-03](phase-03-pki/README.md) |
| 4 | Proxmox | Cluster, Storage, Ceph, HA, Backup + [ຂັ້ນຕອນຕິດຕັ້ງ VM ທຸກໂຕ](phase-04-proxmox/vm-installation.md) | [phase-04](phase-04-proxmox/README.md) |
| 5 | Kubernetes | Ubuntu, containerd, kubeadm, CNI, CoreDNS, Metrics, MetalLB | [phase-05](phase-05-kubernetes/README.md) |
| 6 | Storage | Longhorn, CSI, Snapshot, Backup | [phase-06](phase-06-storage/README.md) |
| 7 | Ingress | NGINX, HAProxy, Keepalived | [phase-07](phase-07-ingress/README.md) |
| 8 | GitOps | GitHub → ArgoCD → Helm → Kubernetes | [phase-08](phase-08-gitops/README.md) |
| 9 | Monitoring | Prometheus, Grafana, Loki, Tempo, Alertmanager | [phase-09](phase-09-monitoring/README.md) |
| 10 | Identity | Google Workspace → Keycloak → LDAP → FreeRADIUS → Shibboleth → eduGAIN | [phase-10](phase-10-identity/README.md) |
| 11 | WiFi | SSID NUOL-WiFi + eduroam, EAP-TTLS/EAP-TLS, ແຍກ Cert/Policy/Realm | [phase-11](phase-11-wifi/README.md) |
| 12 | Applications | Moodle, Nextcloud, GitLab, Wiki, Helpdesk | [phase-12](phase-12-applications/README.md) |
| 13 | Security | Vault, OPA, RBAC, Network Policy, Audit | [phase-13](phase-13-security/README.md) |
| 14 | Backup | Velero, Database, Longhorn, Git | [phase-14](phase-14-backup/README.md) |
| 15 | AI | Master Agent + Specialized Agents | [phase-15](phase-15-ai/README.md) |
| 16 | Operations | Runbook, SOP, Incident, Maintenance, Upgrade, Checklist | [phase-16](phase-16-operations/README.md) |

## Dependency Graph

```
Phase 0  Foundation
   ↓
Phase 1  Infrastructure Blueprint (hardware, network, VLAN)
   ↓
Phase 2  DNS ──── Phase 3  PKI          ← ສອງອັນນີ້ເຮັດຂະໜານກັນໄດ້
   ↓                 ↓
Phase 4  Proxmox ────┘
   ↓
Phase 5  Kubernetes
   ↓
Phase 6  Storage (Longhorn)
   ↓
Phase 7  Ingress
   ↓
Phase 8  GitOps                          ← ຕັ້ງແຕ່ຈຸດນີ້ deploy ທຸກຢ່າງຜ່ານ ArgoCD
   ↓
Phase 9  Monitoring
   ↓
Phase 10 Identity ──► Phase 11 WiFi
   ↓
Phase 12 Applications
   ↓
Phase 13 Security ──► Phase 14 Backup
   ↓
Phase 15 AI
   ↓
Phase 16 Operations (ຕໍ່ເນື່ອງຕະຫຼອດອາຍຸລະບົບ)
```

## ເອກະສານປະກອບ

- [Framework Charter / Architecture / Adoption Guide](framework/)
- [Legacy guides (ໂຄງສ້າງເກົ່າກ່ອນ v1.0)](legacy/) — ເກັບໄວ້ອ້າງອີງເທົ່ານັ້ນ ຫ້າມໃຊ້ຕິດຕັ້ງ
