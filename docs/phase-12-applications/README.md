# Phase 12 — Applications

Deploy แอปหลักทั้งหมดผ่าน GitOps: **Moodle · Nextcloud · GitLab ·
Wiki · Helpdesk**

## Prerequisites

- Phase 8 (GitOps), Phase 10 (Keycloak SSO), Phase 6 (Longhorn)
- PostgreSQL VM พร้อม (สร้าง database แยกต่อแอป — 1 db ต่อ 1 แอป)

## กติการ่วมทุกแอป

| เรื่อง | มาตรฐาน |
|--------|----------|
| Deploy | Application CR ใน `gitops/apps/` + values pin version |
| Database | PostgreSQL บน VM (nuol-db0x) — **ไม่ใช่ใน K8s** |
| ไฟล์/สื่อ | PVC Longhorn (+ S3 MinIO ถ้าแอปรองรับ) |
| Auth | SSO ผ่าน Keycloak (OIDC ถ้ามี, SAML ถ้าไม่มี) — ปิด local signup |
| Ingress | `<app>.nuol.edu.la`, TLS letsencrypt (public) หรือ internal-ca |
| Backup | อยู่ใน scope Velero + pgBackRest (Phase 14) |
| Monitoring | เปิด metrics endpoint + ServiceMonitor (Phase 9) |

## รายการแอป

### 1. Moodle (LMS)

- Chart: `bitnami/moodle` (หรือ image official + chart ที่ทีม maintain)
- DB `moodle` บน nuol-db02, PVC `moodledata` 200 Gi
- SSO: ปลั๊กอิน OpenID Connect → Keycloak client `moodle`
  - Mapping: `eduPersonAffiliation` → role (student/teacher)
- Cron: `CronJob` ทุก 1 นาที (อย่าลืม — Moodle พังเงียบถ้าไม่มี cron)
- URL: `moodle.nuol.edu.la` (public)

### 2. Nextcloud (ไฟล์/ทำงานร่วม)

- Chart: `nextcloud/helm`
- DB `nextcloud` บน nuol-db03, PVC 500 Gi + external storage S3 (MinIO)
- SSO: แอป `user_oidc` → Keycloak; ปิด registration
- เปิด Collabora/OnlyOffice ภายหลังได้ (ต้องการ RAM เพิ่ม)
- URL: `cloud.nuol.edu.la` (public)

### 3. GitLab CE (โค้ด + CI ภายใน)

- Chart: `gitlab/gitlab` (CE) — ปิด component ที่ไม่ใช้ (registry เปิด,
  pages ปิดก่อน)
- DB `gitlab` บน nuol-db04, Redis ในตัว chart, PVC ตาม sizing ทีม
- SSO: OmniAuth OIDC → Keycloak, ปิด local signup, กลุ่ม `staff` เท่านั้น
  ที่สร้าง project ได้ (นักศึกษาผ่านคำขอ)
- GitLab Runner: deploy ใน namespace แยก, จำกัด resource quota
- URL: `gitlab.nuol.edu.la` (public), SSH clone ผ่าน MetalLB IP แยก
- หมายเหตุ: repo GitOps หลักยังอยู่ GitHub (Phase 8) — GitLab นี้สำหรับ
  งานภายใน/การเรียนการสอน และเป็น mirror สำรองของ GitHub (Phase 14)

### 4. Wiki (Wiki.js)

- Chart: `requarks/wiki`
- DB `wiki` บน nuol-db05
- SSO: OIDC → Keycloak; สิทธิ์แก้ไขตามกลุ่ม LDAP
- ใช้เป็น **คลังเอกสาร operations** — runbook/SOP จาก Phase 16 sync
  มาที่นี่ให้คนค้นง่าย (source of truth ยังเป็น Git)
- URL: `wiki.nuol.edu.la`

### 5. Helpdesk (Zammad)

- Chart: `zammad/zammad`
- DB `zammad` บน nuol-db06 + Elasticsearch ในตัว chart (ให้ RAM ≥ 4 Gi)
- SSO: OIDC/SAML → Keycloak; agent = กลุ่ม `staff-it`
- ช่องทางรับ: email `help@nuol.edu.la` + web form
- URL: `helpdesk.nuol.edu.la`

### (ของเดิม) OHEIF Control Panel

- แอป Next.js ใน repo นี้ (`src/`) — build image ผ่าน CI, deploy ผ่าน
  GitOps เหมือนแอปอื่น, auth ย้ายไป Keycloak client `panel`
- URL: `panel.nuol.edu.la` (internal-only ก็ได้: `panel.int.nuol.edu.la`)

## ลำดับการ deploy

```
DB provision (สร้าง db+user ต่อแอป, pg_hba จำกัด source)
  → Keycloak client ต่อแอป
  → gitops/apps/<app>.yaml + values (PR → review → merge)
  → ตรวจ Synced/Healthy → ทดสอบ SSO login → เปิด ServiceMonitor
  → เพิ่มเข้า backup scope (Phase 14 checklist)
ทีละแอป: Moodle → Nextcloud → Wiki → Helpdesk → GitLab → Panel
```

## ✅ ตรวจสอบ (ต่อแอป)

- [ ] Login ด้วยบัญชี LDAP ผ่าน Keycloak ได้, local login ปิดแล้ว
- [ ] สิทธิ์ตามกลุ่ม (student ≠ staff ≠ admin) ถูกต้อง
- [ ] ข้อมูลลง DB บน VM + ไฟล์ลง PVC Longhorn จริง
- [ ] Dashboard + alert ของแอปขึ้นใน Grafana
- [ ] Restore ทดสอบ: ลบ pod ทิ้ง → กลับมาเองพร้อมข้อมูลครบ

## ❗ สรุปค่าที่ต้องบันทึก

- DB password ต่อแอป (เข้า Vault ใน Phase 13)
- Keycloak client secret ต่อแอป
- SMTP credential กลาง (แอปทุกตัวส่งเมลผ่าน relay เดียว)

---

## ✅ Checklist ปิด Phase 12

- [ ] แอปครบ 5 + control panel, ทุกตัว Synced/Healthy ใน ArgoCD
- [ ] SSO ทุกแอป, ไม่มี local account ค้าง (ยกเว้น break-glass admin)
- [ ] Email ออกจากทุกแอปทำงาน (ทดสอบ reset password)
- [ ] ประกาศ URL อย่างเป็นทางการ + เพิ่มเข้า status page/wiki

→ ต่อไป: [Phase 13 — Security](../phase-13-security/README.md)
