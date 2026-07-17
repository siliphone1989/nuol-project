# Phase 0 — Project Foundation (Volume 01)

รากฐานของโปรเจกต์ทั้งหมด — อ่านและตกลงร่วมกันก่อนแตะ hardware หรือเขียน config ใดๆ

---

## 1. Vision

> สถาบันอุดมศึกษาในลาวทุกแห่งสามารถเป็นเจ้าของ ติดตั้ง และดูแล
> โครงสร้างพื้นฐานไอทีระดับ production ได้ด้วยตัวเอง
> โดยใช้ open source ทั้งหมด — ไม่มีค่า license, ไม่มี vendor lock-in,
> ข้อมูลอยู่ในสถาบัน 100%

## 2. Objectives

1. **ทดแทนระบบ commercial** — virtualization, identity, WiFi auth, LMS,
   storage, monitoring ด้วย open source เทียบเท่าหรือดีกว่า
2. **High availability จริง** — ทุก service สำคัญไม่มี single point of failure
3. **เข้าร่วม eduroam / eduGAIN** — นักศึกษาและบุคลากรใช้ WiFi และ SSO
   ข้ามสถาบันได้ทั่วโลก
4. **ทีมเล็กดูแลได้** — ทุกอย่างมีเอกสาร, runbook, และ automation
   (GitOps + AI agents) จนคนใหม่รับช่วงต่อได้
5. **ทำซ้ำได้** — สถาบันอื่นนำ framework นี้ไป deploy ได้โดยเปลี่ยนเฉพาะ
   ตัวแปร (domain, IP, ชื่อสถาบัน)

## 3. Scope

### In scope

| ด้าน | ครอบคลุม |
|------|----------|
| Physical | server, rack, UPS, network switching (ระดับ blueprint) |
| Virtualization | Proxmox VE cluster + Ceph + PBS |
| Platform | Kubernetes (kubeadm), Longhorn, Ingress, GitOps (ArgoCD) |
| Network services | DNS (internal/external/split), DHCP แนวทาง, VLAN design |
| Identity | Google Workspace federation, Keycloak, LDAP, FreeRADIUS, Shibboleth, eduGAIN |
| WiFi | NUOL-WiFi + eduroam (EAP-TTLS / EAP-TLS) |
| PKI | Root CA → Intermediate → Server/Client CA แยกสาย WiFi/eduroam |
| Applications | Moodle, Nextcloud, GitLab, Wiki, Helpdesk |
| Security | Vault, OPA, RBAC, NetworkPolicy, Audit |
| Backup & DR | Velero, database backup, Longhorn backup, Git backup |
| Observability | Prometheus, Grafana, Loki, Tempo, Alertmanager |
| AI Operations | Master Agent + specialized agents |
| Operations | Runbook, SOP, incident, maintenance, upgrade |

### Out of scope (v1.0)

- Student Information System / ERP (จะเป็น integration guide ภายหลัง)
- ISP uplink provisioning
- ระบบโทรศัพท์ / CCTV

## 4. Standards

| ด้าน | มาตรฐานที่ยึด |
|------|----------------|
| OS | Ubuntu Server 24.04 LTS (ยกเว้น appliance เช่น PBS) |
| Time | ทุกเครื่อง sync NTP, timezone `Asia/Vientiane` |
| Locale | `en_US.UTF-8` |
| SSH | key-only, no root password login, no password auth |
| TLS | TLS 1.2 ขั้นต่ำ, cert ออกจาก PKI ภายใน (Phase 3) หรือ Let's Encrypt สำหรับ public |
| Config | ทุก config อยู่ใน Git — "ถ้าไม่อยู่ใน Git ถือว่าไม่มีอยู่จริง" |
| Deploy บน K8s | ผ่าน ArgoCD + Helm เท่านั้น (หลัง Phase 8) ห้าม `kubectl apply` มือ |
| Secrets | อยู่ใน Vault (Phase 13) — ห้าม commit secret ลง Git เด็ดขาด |
| Federation | eduroam (RADIUS/EAP), eduGAIN (SAML 2.0 ผ่าน Shibboleth) |

## 5. Naming Convention

### Hostname

```
<site>-<role><nn>            ตัวอย่าง site = nuol
```

| Role | ตัวอย่าง | ความหมาย |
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
| mon | nuol-mon01 | Monitoring (ถ้าอยู่นอก K8s) |

### DNS

- Internal zone: `int.nuol.edu.la` — ทุกเครื่องมี A record ชื่อเดียวกับ hostname
- Service (public): `<service>.nuol.edu.la` เช่น `moodle.nuol.edu.la`
- Service (internal-only): `<service>.int.nuol.edu.la`

### IP Addressing

ผูกกับ VLAN ตรงๆ: **VLAN NN → 10.0.NN.0/24** (ดู Phase 1 Chapter 6)

| ช่วงใน subnet | ใช้สำหรับ |
|---------------|-----------|
| .1 | Gateway |
| .2–.9 | Network equipment |
| .10–.99 | Static — servers/VMs |
| .100–.199 | VIP / LB pool |
| .200–.254 | DHCP (เฉพาะ VLAN client) |

### Kubernetes

- Namespace ต่อ service: `moodle`, `nextcloud`, `gitlab`, `monitoring`, …
- Release name = ชื่อ service, label มาตรฐาน `app.kubernetes.io/*`

### Git

- Branch: `main` (protected), feature branch `feat/<topic>`, fix `fix/<topic>`
- Commit: imperative mood, อธิบาย "ทำไม" ไม่ใช่แค่ "ทำอะไร"

## 6. Repository Structure

```
oheif-laos/
├── README.md                  หน้าแรกโปรเจกต์
├── LICENSE                    Apache-2.0
├── CONTRIBUTING.md
├── docs/
│   ├── README.md              Installation Roadmap v1.0 (index)
│   ├── phase-00-foundation/   ← เอกสารฉบับนี้
│   ├── phase-01-infrastructure/
│   ├── phase-02-dns/  …  phase-16-operations/
│   ├── framework/             charter, architecture, adoption guide
│   └── legacy/                เอกสารก่อน v1.0 (อ้างอิงเท่านั้น)
├── src/                       OHEIF Control Panel (Next.js)
├── schema.sql
└── (ภายหลัง) gitops/          ArgoCD app-of-apps + Helm values (Phase 8)
```

## 7. Version Policy

- Roadmap และเอกสารใช้ **Semantic Versioning**: `MAJOR.MINOR.PATCH`
  - **MAJOR** — เปลี่ยนสถาปัตยกรรม/ลำดับ Phase (เอกสารเดิมใช้ต่อไม่ได้)
  - **MINOR** — เพิ่ม Phase/Chapter หรือเนื้อหาใหม่ที่ไม่ขัดของเดิม
  - **PATCH** — แก้คำผิด, แก้คำสั่ง, ปรับ version software
- ฉบับปัจจุบัน: **1.0**
- ทุก release ติด git tag `docs-v<version>`
- Software versions ระบุ pin ในแต่ละ Phase — upgrade ตาม SOP ใน Phase 16
  เท่านั้น ห้าม upgrade นอกรอบ

## 8. Documentation Standard

ทุกเอกสารติดตั้ง (Phase 2 ขึ้นไป) ต้องมีรูปแบบเดียวกัน:

1. **Prerequisites** — ต้องผ่าน Phase/step ไหนมาก่อน
2. **`⚙️ กำหนดค่าก่อนเริ่ม`** — บล็อกแรกสร้างไฟล์ตัวแปร + secrets สุ่ม:
   ```bash
   cat > /root/<phase>-vars.env << EOF
   MY_SECRET="$(openssl rand -base64 24)"
   EOF
   chmod 600 /root/<phase>-vars.env
   ```
3. **`📍 รันบน: <hostname> (<IP>)`** — ทุก code block ระบุเครื่อง
4. **`✅ echo`** — ทุก step จบด้วย confirmation
5. **`✅ ตรวจสอบ`** — section ทดสอบท้ายเอกสาร ต้องผ่านทุกข้อ
6. **`❗ สรุปค่าที่ต้องบันทึก`** — รายการ secrets เก็บเข้า password manager
   (และเข้า Vault หลัง Phase 13)
7. **Checklist ปิด Phase** — ผ่านครบจึงขึ้น Phase ถัดไป

ภาษา: อธิบายเป็นภาษาไทย/ลาว, ศัพท์เทคนิคและคำสั่งเป็นภาษาอังกฤษ
ห้ามใส่ secret จริง, IP public จริง, หรือชื่อบุคคลในเอกสาร

---

## ✅ Checklist ปิด Phase 0

- [ ] ทีมอ่านและเห็นชอบ Vision / Objectives / Scope
- [ ] ตกลง Naming Convention และ IP plan (ผูก VLAN NN → 10.0.NN.0/24)
- [ ] สร้าง Git repository ตามโครงสร้างข้อ 6, ตั้ง branch protection บน `main`
- [ ] ประกาศ Version Policy และติด tag `docs-v1.0`
- [ ] ทุกคนที่จะเขียนเอกสารอ่าน Documentation Standard แล้ว

→ ต่อไป: [Phase 1 — Infrastructure Blueprint](../phase-01-infrastructure/chapter-01-requirement.md)
