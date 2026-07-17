# Phase 1 · Chapter 1 — Requirement

ข้อกำหนดขั้นต่ำของระบบทั้งหมด รวบรวมจากทุก Phase ที่ตามมา
ใช้เป็นเกณฑ์จัดซื้อและตรวจรับ

## 1. Compute Requirement

สรุปจากบริการทั้งหมด (Proxmox + Ceph + K8s + Identity + Applications):

| รายการ | ขั้นต่ำ | แนะนำ |
|--------|---------|--------|
| Proxmox node | 3 เครื่อง | 3–5 เครื่อง |
| CPU ต่อ node | 16 cores | 24–32 cores |
| RAM ต่อ node | 128 GB | 256 GB |
| OS disk ต่อ node | 2× 480 GB SSD (RAID1) | 2× 960 GB NVMe |
| Ceph OSD ต่อ node | 2× 2 TB SSD | 4× 4 TB NVMe |
| Backup server (PBS) | 1 เครื่อง, 8 cores / 32 GB / 20 TB HDD | + off-site replica |

> Ceph ต้องมีอย่างน้อย 3 node (replica 3) — ห้ามลดต่ำกว่านี้

## 2. Network Requirement

| รายการ | ขั้นต่ำ |
|--------|---------|
| Core switch | L3, รองรับ VLAN, LACP — 2 ตัว (stack/MLAG) |
| Uplink ต่อ Proxmox node | 2× 10 GbE (LACP) สำหรับ VM traffic |
| Ceph network ต่อ node | 2× 10 GbE แยกจาก VM traffic |
| Management | 1 GbE ต่อเครื่อง + IPMI/iDRAC/iLO |
| Internet uplink | ≥ 200 Mbps, static public IP ≥ 8 ดวง (/29) |
| Firewall | 2 ตัว HA (opensource: OPNsense/pfSense หรือ hardware เดิมที่มี) |

## 3. Facility Requirement

| รายการ | ข้อกำหนด |
|--------|-----------|
| Rack | 42U อย่างน้อย 1 ตู้ (ดู Chapter 3) |
| ไฟฟ้า | 2 เฟสแยกกัน (A/B feed) ถ้าเป็นไปได้ |
| UPS | รับโหลดเต็ม rack ≥ 15 นาที (ดู Chapter 4) |
| เครื่องปรับอากาศ | รักษา 18–27 °C, ความชื้น 40–60 % |
| Access control | ห้อง server ล็อก + บันทึกการเข้าออก |

## 4. Software Requirement (ทั้งหมด open source / free)

| ชั้น | Software |
|------|----------|
| Virtualization | Proxmox VE 8.x, Proxmox Backup Server 3.x |
| Storage | Ceph (ผ่าน PVE), Longhorn 1.7+ |
| OS | Ubuntu Server 24.04 LTS |
| Kubernetes | kubeadm v1.31+, containerd, Cilium/Calico, MetalLB |
| DNS | BIND 9.18+ |
| PKI | OpenSSL / step-ca |
| Identity | Keycloak 26+, OpenLDAP 2.6+, FreeRADIUS 3.2+, Shibboleth IdP 5+ |
| GitOps | ArgoCD 2.13+, Helm 3.16+ |
| Monitoring | kube-prometheus-stack, Loki, Tempo |
| Apps | Moodle, Nextcloud, GitLab CE, Wiki.js, Zammad |
| Security | Vault, OPA Gatekeeper |
| Backup | Velero, pgBackRest |

## 5. External Requirement

- โดเมน `nuol.edu.la` และสิทธิ์แก้ public DNS (หรือ delegate มาที่ Phase 2)
- Google Workspace for Education tenant (สำหรับ Phase 10)
- ติดต่อ NREN/หน่วยงานประสาน eduroam & eduGAIN ระดับประเทศ/ภูมิภาค
  (เริ่มเรื่องแต่เนิ่นๆ — กระบวนการสมัครใช้เวลาหลายเดือน)

## 6. Team Requirement

| บทบาท | จำนวนขั้นต่ำ | หน้าที่ |
|--------|---------------|---------|
| Infrastructure lead | 1 | สถาปัตยกรรม, ตัดสินใจ, review |
| System engineer | 2 | ติดตั้งและดูแล Phase 2–9 |
| Identity engineer | 1 | Phase 10–11 (สำคัญที่สุด — federation) |
| Developer | 1 | Control panel, GitOps, Phase 15 |

คนเดียวรับหลายบทบาทได้ แต่ทุกบทบาทต้องมีคนสำรอง (bus factor ≥ 2)

---

## ✅ Checklist ปิด Chapter 1

- [ ] ยืนยันงบประมาณครอบคลุม compute/network/facility ตามตาราง
- [ ] ได้ public IP block และสิทธิ์จัดการโดเมนแล้ว
- [ ] เริ่มกระบวนการสมัคร eduroam/eduGAIN กับหน่วยงานประสานแล้ว
- [ ] กำหนดทีมและคนสำรองครบทุกบทบาท

→ ต่อไป: [Chapter 2 — Physical Server](chapter-02-physical-server.md)
