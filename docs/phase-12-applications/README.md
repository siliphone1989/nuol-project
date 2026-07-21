# Phase 12 — Applications

Deploy ແອັບຫຼັກທັງໝົດຜ່ານ GitOps: **Moodle · Nextcloud · GitLab ·
Wiki · Helpdesk**

## Prerequisites

- Phase 8 (GitOps), Phase 10 (Keycloak SSO), Phase 6 (Longhorn)
- PostgreSQL VM ພ້ອມ (ສ້າງ database ແຍກຕໍ່ແອັບ — 1 db ຕໍ່ 1 ແອັບ)

## ກົດຮ່ວມທຸກແອັບ

| ເລື່ອງ | ມາດຕະຖານ |
|--------|----------|
| Deploy | Application CR ໃນ `gitops/apps/` + values pin version |
| Database | PostgreSQL ເທິງ VM (nuol-db0x) — **ບໍ່ແມ່ນໃນ K8s** |
| ໄຟລ໌/ສື່ | PVC Longhorn (+ S3 MinIO ຖ້າແອັບຮອງຮັບ) |
| Auth | SSO ຜ່ານ Keycloak (OIDC ຖ້າມີ, SAML ຖ້າບໍ່ມີ) — ປິດ local signup |
| Ingress | `<app>.nuol.edu.la`, TLS letsencrypt (public) ຫຼື internal-ca |
| Backup | ຢູ່ໃນ scope Velero + pgBackRest (Phase 14) |
| Monitoring | ເປີດ metrics endpoint + ServiceMonitor (Phase 9) |

## ລາຍການແອັບ

### 1. Moodle (LMS)

- Chart: `bitnami/moodle` (ຫຼື image official + chart ທີ່ທີມ maintain)
- DB `moodle` ເທິງ nuol-db02, PVC `moodledata` 200 Gi
- SSO: plugin OpenID Connect → Keycloak client `moodle`
  - Mapping: `eduPersonAffiliation` → role (student/teacher)
- Cron: `CronJob` ທຸກ 1 ນາທີ (ຢ່າລືມ — Moodle ເພເງິບໆຖ້າບໍ່ມີ cron)
- URL: `moodle.nuol.edu.la` (public)

### 2. Nextcloud (ໄຟລ໌/ເຮັດວຽກຮ່ວມກັນ)

- Chart: `nextcloud/helm`
- DB `nextcloud` ເທິງ nuol-db03, PVC 500 Gi + external storage S3 (MinIO)
- SSO: ແອັບ `user_oidc` → Keycloak; ປິດ registration
- ເປີດ Collabora/OnlyOffice ພາຍຫຼັງໄດ້ (ຕ້ອງການ RAM ເພີ່ມ)
- URL: `cloud.nuol.edu.la` (public)

### 3. GitLab CE (code + CI ພາຍໃນ)

- Chart: `gitlab/gitlab` (CE) — ປິດ component ທີ່ບໍ່ໃຊ້ (registry ເປີດ,
  pages ປິດກ່ອນ)
- DB `gitlab` ເທິງ nuol-db04, Redis ໃນຕົວ chart, PVC ຕາມ sizing ທີມ
- SSO: OmniAuth OIDC → Keycloak, ປິດ local signup, ກຸ່ມ `staff` ເທົ່ານັ້ນ
  ທີ່ສ້າງ project ໄດ້ (ນັກສຶກສາຜ່ານຄຳຂໍ)
- GitLab Runner: deploy ໃນ namespace ແຍກ, ຈຳກັດ resource quota
- URL: `gitlab.nuol.edu.la` (public), SSH clone ຜ່ານ MetalLB IP ແຍກ
- ໝາຍເຫດ: repo GitOps ຫຼັກຍັງຢູ່ GitHub (Phase 8) — GitLab ນີ້ສຳລັບ
  ວຽກພາຍໃນ/ການຮຽນການສອນ ແລະ ເປັນ mirror ສຳຮອງຂອງ GitHub (Phase 14)

### 4. Wiki (Wiki.js)

- Chart: `requarks/wiki`
- DB `wiki` ເທິງ nuol-db05
- SSO: OIDC → Keycloak; ສິດແກ້ໄຂຕາມກຸ່ມ LDAP
- ໃຊ້ເປັນ **ຄັງເອກະສານ operations** — runbook/SOP ຈາກ Phase 16 sync
  ມາທີ່ນີ້ໃຫ້ຄົນຄົ້ນງ່າຍ (source of truth ຍັງເປັນ Git)
- URL: `wiki.nuol.edu.la`

### 5. Helpdesk (Zammad)

- Chart: `zammad/zammad`
- DB `zammad` ເທິງ nuol-db06 + Elasticsearch ໃນຕົວ chart (ໃຫ້ RAM ≥ 4 Gi)
- SSO: OIDC/SAML → Keycloak; agent = ກຸ່ມ `staff-it`
- ຊ່ອງທາງຮັບ: email `help@nuol.edu.la` + web form
- URL: `helpdesk.nuol.edu.la`

### (ຂອງເດີມ) OHEIF Control Panel

- ແອັບ Next.js ໃນ repo ນີ້ (`src/`) — build image ຜ່ານ CI, deploy ຜ່ານ
  GitOps ຄືແອັບອື່ນ, auth ຍ້າຍໄປ Keycloak client `panel`
- URL: `panel.nuol.edu.la` (internal-only ກໍໄດ້: `panel.int.nuol.edu.la`)
- ການເຊື່ອມ SSO + ການໃຫ້ໂປຣແກຣມພາຍນອກເອີ້ນ API ດ້ວຍ token ຈາກ Keycloak:
  ເບິ່ງ **[SSO & API Connector](sso-api-connector.md)**

## ລຳດັບການ deploy

```
DB provision (ສ້າງ db+user ຕໍ່ແອັບ, pg_hba ຈຳກັດ source)
  → Keycloak client ຕໍ່ແອັບ
  → gitops/apps/<app>.yaml + values (PR → review → merge)
  → ກວດ Synced/Healthy → ທົດສອບ SSO login → ເປີດ ServiceMonitor
  → ເພີ່ມເຂົ້າ backup scope (Phase 14 checklist)
ເທື່ອລະແອັບ: Moodle → Nextcloud → Wiki → Helpdesk → GitLab → Panel
```

## ✅ ກວດສອບ (ຕໍ່ແອັບ)

- [ ] Login ດ້ວຍບັນຊີ LDAP ຜ່ານ Keycloak ໄດ້, local login ປິດແລ້ວ
- [ ] ສິດຕາມກຸ່ມ (student ≠ staff ≠ admin) ຖືກຕ້ອງ
- [ ] ຂໍ້ມູນລົງ DB ເທິງ VM + ໄຟລ໌ລົງ PVC Longhorn ແທ້
- [ ] Dashboard + alert ຂອງແອັບຂຶ້ນໃນ Grafana
- [ ] Restore ທົດສອບ: ລຶບ pod ຖິ້ມ → ກັບມາເອງພ້ອມຂໍ້ມູນຄົບ

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- DB password ຕໍ່ແອັບ (ເຂົ້າ Vault ໃນ Phase 13)
- Keycloak client secret ຕໍ່ແອັບ
- SMTP credential ກາງ (ແອັບທຸກໂຕສົ່ງເມລຜ່ານ relay ດຽວ)

---

## ✅ Checklist ປິດ Phase 12

- [ ] ແອັບຄົບ 5 + control panel, ທຸກໂຕ Synced/Healthy ໃນ ArgoCD
- [ ] SSO ທຸກແອັບ, ບໍ່ມີ local account ຄ້າງ (ຍົກເວັ້ນ break-glass admin)
- [ ] Email ອອກຈາກທຸກແອັບເຮັດວຽກ (ທົດສອບ reset password)
- [ ] ປະກາດ URL ຢ່າງເປັນທາງການ + ເພີ່ມເຂົ້າ status page/wiki

→ ຕໍ່ໄປ: [Phase 13 — Security](../phase-13-security/README.md)
