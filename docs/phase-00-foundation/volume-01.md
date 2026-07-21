# Phase 0 — Project Foundation (Volume 01)

ຮາກຖານຂອງໂປຣເຈັກທັງໝົດ — ອ່ານ ແລະ ຕົກລົງຮ່ວມກັນກ່ອນຈັບ hardware ຫຼື ຂຽນ config ໃດໆ

---

## 1. Vision

> ສະຖາບັນການສຶກສາຊັ້ນສູງໃນລາວທຸກແຫ່ງ ສາມາດເປັນເຈົ້າຂອງ, ຕິດຕັ້ງ ແລະ ເບິ່ງແຍງ
> ໂຄງສ້າງພື້ນຖານໄອທີລະດັບ production ໄດ້ດ້ວຍຕົນເອງ
> ໂດຍໃຊ້ open source ທັງໝົດ — ບໍ່ມີຄ່າ license, ບໍ່ມີ vendor lock-in,
> ຂໍ້ມູນຢູ່ໃນສະຖາບັນ 100%

## 2. Objectives

1. **ທົດແທນລະບົບ commercial** — virtualization, identity, WiFi auth, LMS,
   storage, monitoring ດ້ວຍ open source ທຽບເທົ່າ ຫຼື ດີກວ່າ
2. **High availability ແທ້ຈິງ** — ທຸກ service ສຳຄັນບໍ່ມີ single point of failure
3. **ເຂົ້າຮ່ວມ eduroam / eduGAIN** — ນັກສຶກສາ ແລະ ພະນັກງານໃຊ້ WiFi ແລະ SSO
   ຂ້າມສະຖາບັນໄດ້ທົ່ວໂລກ
4. **ທີມນ້ອຍເບິ່ງແຍງໄດ້** — ທຸກຢ່າງມີເອກະສານ, runbook ແລະ automation
   (GitOps + AI agents) ຈົນຄົນໃໝ່ຮັບຊ່ວງຕໍ່ໄດ້
5. **ເຮັດຊ້ຳໄດ້** — ສະຖາບັນອື່ນນຳ framework ນີ້ໄປ deploy ໄດ້ໂດຍປ່ຽນສະເພາະ
   ຕົວແປ (domain, IP, ຊື່ສະຖາບັນ)

## 3. Scope

### In scope

| ດ້ານ | ກວມເອົາ |
|------|----------|
| Physical | server, rack, UPS, network switching (ລະດັບ blueprint) |
| Virtualization | Proxmox VE cluster + Ceph + PBS |
| Platform | Kubernetes (kubeadm), Longhorn, Ingress, GitOps (ArgoCD) |
| Network services | DNS (internal/external/split), ແນວທາງ DHCP, VLAN design |
| Identity | Google Workspace federation, Keycloak, LDAP, FreeRADIUS, Shibboleth, eduGAIN |
| WiFi | NUOL-WiFi + eduroam (EAP-TTLS / EAP-TLS) |
| PKI | Root CA → Intermediate → Server/Client CA ແຍກສາຍ WiFi/eduroam |
| Applications | Moodle, Nextcloud, GitLab, Wiki, Helpdesk |
| Security | Vault, OPA, RBAC, NetworkPolicy, Audit |
| Backup & DR | Velero, database backup, Longhorn backup, Git backup |
| Observability | Prometheus, Grafana, Loki, Tempo, Alertmanager |
| AI Operations | Master Agent + specialized agents |
| Operations | Runbook, SOP, incident, maintenance, upgrade |

### Out of scope (v1.0)

- Student Information System / ERP (ຈະເປັນ integration guide ພາຍຫຼັງ)
- ISP uplink provisioning
- ລະບົບໂທລະສັບ / CCTV

## 4. Standards

| ດ້ານ | ມາດຕະຖານທີ່ຍຶດ |
|------|----------------|
| OS | Ubuntu Server 24.04 LTS (ຍົກເວັ້ນ appliance ເຊັ່ນ PBS) |
| Time | ທຸກເຄື່ອງ sync NTP, timezone `Asia/Vientiane` |
| Locale | `en_US.UTF-8` |
| SSH | key-only, no root password login, no password auth |
| TLS | TLS 1.2 ຂັ້ນຕໍ່າ, cert ອອກຈາກ PKI ພາຍໃນ (Phase 3) ຫຼື Let's Encrypt ສຳລັບ public |
| Config | ທຸກ config ຢູ່ໃນ Git — "ຖ້າບໍ່ຢູ່ໃນ Git ຖືວ່າບໍ່ມີຢູ່ຈິງ" |
| Deploy ເທິງ K8s | ຜ່ານ ArgoCD + Helm ເທົ່ານັ້ນ (ຫຼັງ Phase 8) ຫ້າມ `kubectl apply` ດ້ວຍມື |
| Secrets | ຢູ່ໃນ Vault (Phase 13) — ຫ້າມ commit secret ລົງ Git ເດັດຂາດ |
| Federation | eduroam (RADIUS/EAP), eduGAIN (SAML 2.0 ຜ່ານ Shibboleth) |

## 5. Naming Convention

### Hostname

```
<site>-<role><nn>            ຕົວຢ່າງ site = nuol
```

| Role | ຕົວຢ່າງ | ຄວາມໝາຍ |
|------|----------|-----------|
| pve | nuol-pve01..03 | Proxmox VE node |
| pbs | nuol-pbs01 | Proxmox Backup Server |
| dns | nuol-dns01..02 | DNS server |
| ca | nuol-ca01 | Intermediate CA (online) |
| k8s-cp | nuol-k8s-cp01..03 | Kubernetes control plane |
| k8s-w | nuol-k8s-w01..NN | Kubernetes worker |
| lb | nuol-lb01..02 | HAProxy edge |
| idp | nuol-idp01 | Shibboleth IdP |
| ldap | nuol-ldap01..02 | OpenLDAP |
| rad | nuol-rad01..02 | FreeRADIUS |
| db | nuol-db01..NN | PostgreSQL |
| mon | nuol-mon01 | Monitoring (ຖ້າຢູ່ນອກ K8s) |

### DNS

- Internal zone: `int.nuol.edu.la` — ທຸກເຄື່ອງມີ A record ຊື່ດຽວກັບ hostname
- Service (public): `<service>.nuol.edu.la` ເຊັ່ນ `moodle.nuol.edu.la`
- Service (internal-only): `<service>.int.nuol.edu.la`

### IP Addressing

ຜູກກັບ VLAN ໂດຍກົງ: **VLAN NN → 10.0.NN.0/24** (ເບິ່ງ Phase 1 Chapter 6)

| ຊ່ວງໃນ subnet | ໃຊ້ສຳລັບ |
|---------------|-----------|
| .1 | Gateway |
| .2–.9 | Network equipment |
| .10–.99 | Static — servers/VMs |
| .100–.199 | VIP / LB pool |
| .200–.254 | DHCP (ສະເພາະ VLAN client) |

### Kubernetes

- Namespace ຕໍ່ service: `moodle`, `nextcloud`, `gitlab`, `monitoring`, …
- Release name = ຊື່ service, label ມາດຕະຖານ `app.kubernetes.io/*`

### Git

- Branch: `main` (protected), feature branch `feat/<topic>`, fix `fix/<topic>`
- Commit: imperative mood, ອະທິບາຍ "ເປັນຫຍັງ" ບໍ່ແມ່ນພຽງ "ເຮັດຫຍັງ"

## 6. Repository Structure

```
oheif-laos/
├── README.md                  ໜ້າທຳອິດຂອງໂປຣເຈັກ
├── LICENSE                    Apache-2.0
├── CONTRIBUTING.md
├── docs/
│   ├── README.md              Installation Roadmap v1.0 (index)
│   ├── phase-00-foundation/   ← ເອກະສານສະບັບນີ້
│   ├── phase-01-infrastructure/
│   ├── phase-02-dns/  …  phase-16-operations/
│   ├── framework/             charter, architecture, adoption guide
│   └── legacy/                ເອກະສານກ່ອນ v1.0 (ອ້າງອີງເທົ່ານັ້ນ)
├── src/                       OHEIF Control Panel (Next.js)
├── schema.sql
└── (ພາຍຫຼັງ) gitops/          ArgoCD app-of-apps + Helm values (Phase 8)
```

## 7. Version Policy

- Roadmap ແລະ ເອກະສານໃຊ້ **Semantic Versioning**: `MAJOR.MINOR.PATCH`
  - **MAJOR** — ປ່ຽນສະຖາປັດຕະຍະກຳ/ລຳດັບ Phase (ເອກະສານເກົ່າໃຊ້ຕໍ່ບໍ່ໄດ້)
  - **MINOR** — ເພີ່ມ Phase/Chapter ຫຼື ເນື້ອໃນໃໝ່ທີ່ບໍ່ຂັດຂອງເກົ່າ
  - **PATCH** — ແກ້ຄຳຜິດ, ແກ້ຄຳສັ່ງ, ປັບ version software
- ສະບັບປັດຈຸບັນ: **1.0**
- ທຸກ release ຕິດ git tag `docs-v<version>`
- Software versions ລະບຸ pin ໃນແຕ່ລະ Phase — upgrade ຕາມ SOP ໃນ Phase 16
  ເທົ່ານັ້ນ ຫ້າມ upgrade ນອກຮອບ

## 8. Documentation Standard

ທຸກເອກະສານຕິດຕັ້ງ (Phase 2 ຂຶ້ນໄປ) ຕ້ອງມີຮູບແບບດຽວກັນ:

1. **Prerequisites** — ຕ້ອງຜ່ານ Phase/step ໃດມາກ່ອນ
2. **`⚙️ ກຳນົດຄ່າກ່ອນເລີ່ມ`** — block ທຳອິດສ້າງໄຟລ໌ຕົວແປ + secrets ສຸ່ມ:
   ```bash
   cat > /root/<phase>-vars.env << EOF
   MY_SECRET="$(openssl rand -base64 24)"
   EOF
   chmod 600 /root/<phase>-vars.env
   ```
3. **`📍 ແລ່ນເທິງ: <hostname> (<IP>)`** — ທຸກ code block ລະບຸເຄື່ອງ
4. **`✅ echo`** — ທຸກ step ຈົບດ້ວຍ confirmation
5. **`✅ ກວດສອບ`** — section ທົດສອບທ້າຍເອກະສານ ຕ້ອງຜ່ານທຸກຂໍ້
6. **`❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ`** — ລາຍການ secrets ເກັບເຂົ້າ password manager
   (ແລະ ເຂົ້າ Vault ຫຼັງ Phase 13)
7. **Checklist ປິດ Phase** — ຜ່ານຄົບຈຶ່ງຂຶ້ນ Phase ຕໍ່ໄປ

ພາສາ: ອະທິບາຍເປັນພາສາລາວ, ສັບເຕັກນິກ ແລະ ຄຳສັ່ງເປັນພາສາອັງກິດ
ຫ້າມໃສ່ secret ແທ້, IP public ແທ້ ຫຼື ຊື່ບຸກຄົນໃນເອກະສານ

---

## ✅ Checklist ປິດ Phase 0

- [ ] ທີມອ່ານ ແລະ ເຫັນດີ Vision / Objectives / Scope
- [ ] ຕົກລົງ Naming Convention ແລະ IP plan (ຜູກ VLAN NN → 10.0.NN.0/24)
- [ ] ສ້າງ Git repository ຕາມໂຄງສ້າງຂໍ້ 6, ຕັ້ງ branch protection ເທິງ `main`
- [ ] ປະກາດ Version Policy ແລະ ຕິດ tag `docs-v1.0`
- [ ] ທຸກຄົນທີ່ຈະຂຽນເອກະສານອ່ານ Documentation Standard ແລ້ວ

→ ຕໍ່ໄປ: [Phase 1 — Infrastructure Blueprint](../phase-01-infrastructure/chapter-01-requirement.md)
