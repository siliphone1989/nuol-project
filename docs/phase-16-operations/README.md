# Phase 16 — Operations

ระบบเดินได้ไม่พอ — ต้อง **ดูแลต่อได้โดยไม่พึ่งใครคนเดียว**:
Runbook · SOP · Incident · Maintenance · Upgrade · Checklist

Phase นี้ไม่มีวัน "เสร็จ" — เป็นวงจรถาวรของทีม

## 1. Runbook

เอกสาร "เจอ X ทำอย่างนี้" — เก็บใน Git (`docs/runbooks/`) + sync ขึ้น
Wiki.js ให้ค้นง่าย, Documentation Agent (Phase 15) ช่วยอัปเดต

Runbook ขั้นต่ำที่ต้องมีก่อนประกาศ production:

| # | Runbook |
|---|---------|
| RB-01 | ไฟดับ / UPS on battery (ลำดับ shutdown-startup — จาก Phase 1 Ch.4) |
| RB-02 | Proxmox node เสีย 1 เครื่อง |
| RB-03 | Ceph HEALTH_ERR / OSD ดับ |
| RB-04 | K8s node NotReady / control plane เสียงข้างมากหาย |
| RB-05 | WiFi auth ล่มทั้งมหาวิทยาลัย (RADIUS/LDAP ไล่ทีละชั้น) |
| RB-06 | SSO ล่ม (Keycloak/LDAP) — ผลกระทบทุกแอป |
| RB-07 | Restore ต่อชั้น: VM / namespace / DB PITR / PVC (จาก Phase 14) |
| RB-08 | Vault sealed หลัง restart (พิธี unseal — ผู้ถือ key 3 ใน 5) |
| RB-09 | Cert หมดอายุฉุกเฉิน (internal / public / RADIUS) |
| RB-10 | เว็บโดน deface / สงสัยถูกเจาะ (แยกเครื่อง เก็บหลักฐาน แจ้งใคร) |

รูปแบบทุก runbook: อาการ → ตรวจยืนยัน → แก้ทีละขั้น (copy-paste ได้) →
ตรวจว่าหายจริง → ต้อง escalate เมื่อไหร่/หาใคร

## 2. SOP (งานประจำที่ทำเหมือนกันทุกครั้ง)

| SOP | รอบ |
|-----|-----|
| เพิ่ม/ปิดบัญชีผู้ใช้ (LDAP → ทุกระบบตาม) | ตามรอบทะเบียน |
| ออก/เพิกถอน client cert (EAP-TLS) | ตามคำขอ |
| เพิ่มแอปใหม่เข้า platform (DB → Keycloak → GitOps → backup → monitor) | ตามโครงการ |
| เพิ่ม SP ใหม่ให้ Shibboleth | ตามคำขอ |
| Patch OS ทุก VM (unattended-upgrades + รอบ reboot) | รายเดือน |
| ทดสอบ UPS + restore drill | รายไตรมาส (Phase 14) |
| ทบทวนสิทธิ์ (กลุ่ม LDAP, RBAC, Vault policy) | รายไตรมาส |
| หมุน secret ตามอายุ | ตามนโยบาย (≤ 1 ปี) |

## 3. Incident Management

- ช่องทางแจ้ง: Helpdesk (Zammad) + Alertmanager เปิด ticket อัตโนมัติ
- ระดับความรุนแรง:

| Sev | นิยาม | ตอบสนอง |
|-----|-------|---------|
| 1 | บริการหลักล่มทั้งสถาบัน (SSO, WiFi, LMS ช่วงสอบ) | ทันที ทุกคน, แจ้งผู้บริหาร |
| 2 | บริการเดียวล่ม / ความเสี่ยงข้อมูล | ≤ 30 นาที ในเวลาทำการ + on-call |
| 3 | เสื่อมประสิทธิภาพ, HA เหลือขาเดียว | วันทำการถัดไป |
| 4 | รบกวนรายบุคคล | คิวปกติ |

- ทุก Sev 1–2 ต้องมี **postmortem แบบ blameless** ภายใน 5 วันทำการ
  (Documentation Agent ร่าง, ทีม review) → action item เข้า backlog จริง

## 4. Maintenance

- **หน้าต่างบำรุงรักษา**: ประกาศล่วงหน้า ≥ 3 วัน, เลี่ยงช่วงสอบ/ลงทะเบียน
  (ปฏิทินวิชาการแขวนใน wiki)
- รายเดือน: patch OS, ตรวจ backup verify, ตรวจ capacity (CPU/RAM/disk
  ต้องไม่เกิน 70 % เฉลี่ย — เกินให้เปิดเรื่องขยาย)
- รายไตรมาส: restore drill, ทดสอบ failover (ดับ node จริง), ทบทวนสิทธิ์,
  ทดสอบ UPS
- รายปี: Full DR drill (Phase 14), ทบทวนสถาปัตยกรรม + roadmap,
  key ceremony ตรวจนับ Root CA (Phase 3)

## 5. Upgrade

กติกากลาง: **pin ทุก version → อ่าน release notes → ทดสอบ → PR → ทำใน
หน้าต่างบำรุงรักษา → มีทาง rollback เสมอ**

| ระบบ | แนวทาง |
|------|--------|
| Ubuntu | security อัตโนมัติ (unattended), non-security รอบเดือน; ห้าม dist-upgrade นอกแผนปี |
| Proxmox/Ceph | minor รายไตรมาส node-by-node (migrate VM หนีก่อน), major วางแผนเฉพาะ |
| Kubernetes | 1 minor ต่อครั้ง (kubeadm upgrade cp01→02→03→workers drain ทีละตัว), ไม่ข้ามเวอร์ชัน, ทำปีละ ~2 ครั้งกันตกรุ่น supported |
| Helm charts | Renovate bot เปิด PR อัตโนมัติ → review → merge ทีละตัว |
| Keycloak/Shibboleth/FreeRADIUS | อ่าน migration guide ทุกครั้ง, snapshot VM ก่อน, มี rollback point |

ทุก upgrade บันทึกใน `docs/evidence/upgrades.md`: วันที่ เวอร์ชัน ผู้ทำ ผล

## 6. Checklist

### Production Go-Live (ประกาศเปิดใช้อย่างเป็นทางการ)

- [ ] Phase 1–14 ปิด checklist ครบทุกข้อ
- [ ] Runbook RB-01…10 ครบและมีคนทดลองทำตามแล้วอย่างน้อย 1 รอบ
- [ ] On-call rotation ประกาศ (อย่างน้อย 2 คนสลับ), ช่องทางติดต่อชัดเจน
- [ ] Status page / ช่องทางประกาศเหตุขัดข้องถึงผู้ใช้
- [ ] ผู้บริหารเซ็นรับทราบ RPO/RTO และ maintenance window
- [ ] เอกสารทั้งหมด version ตรงกับระบบจริง (Documentation Agent ตรวจ)

### รายวัน (เช้า — มนุษย์หรือ Monitoring Agent สรุปให้)

- [ ] Alert ค้างคืนมีอะไร, จัดการหรือยัง
- [ ] Backup เมื่อคืนเขียว 4 ชั้น (PBS/Velero/pgBackRest/Longhorn)
- [ ] Ceph HEALTH_OK, ArgoCD ทุกแอป Synced, cert ใกล้หมด (<14 วัน) = 0

### รายสัปดาห์

- [ ] ทบทวน ticket ค้าง + capacity trend ใน Grafana
- [ ] PR ค้างใน repo gitops (รวมของ Renovate + AI agents) เคลียร์

---

## ✅ Checklist ปิด Phase 16 (= เปิดระบบอย่างเป็นทางการ)

- [ ] Go-Live checklist ด้านบนผ่านครบ
- [ ] วงจร maintenance รอบแรกหมุนครบ (เดือน+ไตรมาส)
- [ ] Incident จริงอย่างน้อย 1 ครั้งผ่านกระบวนการเต็ม (ticket → แก้ →
      postmortem → runbook อัปเดต)
- [ ] คนใหม่ 1 คน ใช้เอกสารอย่างเดียว ทำ SOP พื้นฐานได้โดยไม่ต้องถามใคร
      — นี่คือบทพิสูจน์สุดท้ายของ OHEIF-LAOS

🎓 **จบ Roadmap v1.0** — กลับไปหน้า [Installation Roadmap](../README.md)
