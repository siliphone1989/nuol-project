# Phase 16 — Operations

ລະບົບແລ່ນໄດ້ບໍ່ພໍ — ຕ້ອງ **ເບິ່ງແຍງຕໍ່ໄດ້ໂດຍບໍ່ເພິ່ງໃຜຄົນດຽວ**:
Runbook · SOP · Incident · Maintenance · Upgrade · Checklist

Phase ນີ້ບໍ່ມີມື້ "ສຳເລັດ" — ເປັນວົງຈອນຖາວອນຂອງທີມ

## 1. Runbook

ເອກະສານ "ພົບ X ເຮັດແບບນີ້" — ເກັບໃນ Git (`docs/runbooks/`) + sync ຂຶ້ນ
Wiki.js ໃຫ້ຄົ້ນງ່າຍ, Documentation Agent (Phase 15) ຊ່ວຍອັບເດດ

Runbook ຂັ້ນຕໍ່າທີ່ຕ້ອງມີກ່ອນປະກາດ production:

| # | Runbook |
|---|---------|
| RB-01 | ໄຟດັບ / UPS on battery (ລຳດັບ shutdown-startup — ຈາກ Phase 1 Ch.4) |
| RB-02 | Proxmox node ເສຍ 1 ເຄື່ອງ |
| RB-03 | Ceph HEALTH_ERR / OSD ດັບ |
| RB-04 | K8s node NotReady / control plane ສຽງສ່ວນຫຼາຍຫາຍ |
| RB-05 | WiFi auth ລົ້ມທັງມະຫາວິທະຍາໄລ (RADIUS/LDAP ໄລ່ເທື່ອລະຊັ້ນ) |
| RB-06 | SSO ລົ້ມ (Keycloak/LDAP) — ຜົນກະທົບທຸກແອັບ |
| RB-07 | Restore ຕໍ່ຊັ້ນ: VM / namespace / DB PITR / PVC (ຈາກ Phase 14) |
| RB-08 | Vault sealed ຫຼັງ restart (ພິທີ unseal — ຜູ້ຖື key 3 ໃນ 5) |
| RB-09 | Cert ໝົດອາຍຸສຸກເສີນ (internal / public / RADIUS) |
| RB-10 | Web ຖືກ deface / ສົງໄສຖືກເຈາະ (ແຍກເຄື່ອງ ເກັບຫຼັກຖານ ແຈ້ງໃຜ) |

ຮູບແບບທຸກ runbook: ອາການ → ກວດຢືນຢັນ → ແກ້ເທື່ອລະຂັ້ນ (copy-paste ໄດ້) →
ກວດວ່າດີແທ້ → ຕ້ອງ escalate ເມື່ອໃດ/ຫາໃຜ

## 2. SOP (ວຽກປະຈຳທີ່ເຮັດຄືກັນທຸກຄັ້ງ)

| SOP | ຮອບ |
|-----|-----|
| ເພີ່ມ/ປິດບັນຊີຜູ້ໃຊ້ (LDAP → ທຸກລະບົບຕາມ) | ຕາມຮອບທະບຽນ |
| ອອກ/ເພິກຖອນ client cert (EAP-TLS) | ຕາມຄຳຂໍ |
| ເພີ່ມແອັບໃໝ່ເຂົ້າ platform (DB → Keycloak → GitOps → backup → monitor) | ຕາມໂຄງການ |
| ເພີ່ມ SP ໃໝ່ໃຫ້ Shibboleth | ຕາມຄຳຂໍ |
| Patch OS ທຸກ VM (unattended-upgrades + ຮອບ reboot) | ລາຍເດືອນ |
| ທົດສອບ UPS + restore drill | ລາຍໄຕມາດ (Phase 14) |
| ທົບທວນສິດ (ກຸ່ມ LDAP, RBAC, Vault policy) | ລາຍໄຕມາດ |
| ໝູນ secret ຕາມອາຍຸ | ຕາມນະໂຍບາຍ (≤ 1 ປີ) |

## 3. Incident Management

- ຊ່ອງທາງແຈ້ງ: Helpdesk (Zammad) + Alertmanager ເປີດ ticket ອັດຕະໂນມັດ
- ລະດັບຄວາມຮ້າຍແຮງ:

| Sev | ນິຍາມ | ຕອບສະໜອງ |
|-----|-------|---------|
| 1 | ບໍລິການຫຼັກລົ້ມທັງສະຖາບັນ (SSO, WiFi, LMS ຊ່ວງເສັງ) | ທັນທີ ທຸກຄົນ, ແຈ້ງຜູ້ບໍລິຫານ |
| 2 | ບໍລິການດຽວລົ້ມ / ຄວາມສ່ຽງຂໍ້ມູນ | ≤ 30 ນາທີ ໃນເວລາການ + on-call |
| 3 | ເສື່ອມປະສິດທິພາບ, HA ເຫຼືອຂາດຽວ | ວັນເຮັດວຽກຖັດໄປ |
| 4 | ລົບກວນລາຍບຸກຄົນ | ຄິວປົກກະຕິ |

- ທຸກ Sev 1–2 ຕ້ອງມີ **postmortem ແບບ blameless** ພາຍໃນ 5 ວັນເຮັດວຽກ
  (Documentation Agent ຮ່າງ, ທີມ review) → action item ເຂົ້າ backlog ແທ້

## 4. Maintenance

- **ໜ້າຕ່າງບຳລຸງຮັກສາ**: ປະກາດລ່ວງໜ້າ ≥ 3 ວັນ, ຫຼີກຊ່ວງເສັງ/ລົງທະບຽນ
  (ປະຕິທິນວິຊາການແຂວນໃນ wiki)
- ລາຍເດືອນ: patch OS, ກວດ backup verify, ກວດ capacity (CPU/RAM/disk
  ຕ້ອງບໍ່ເກີນ 70 % ສະເລ່ຍ — ເກີນໃຫ້ເປີດເລື່ອງຂະຫຍາຍ)
- ລາຍໄຕມາດ: restore drill, ທົດສອບ failover (ດັບ node ແທ້), ທົບທວນສິດ,
  ທົດສອບ UPS
- ລາຍປີ: Full DR drill (Phase 14), ທົບທວນສະຖາປັດຕະຍະກຳ + roadmap,
  key ceremony ກວດນັບ Root CA (Phase 3)

## 5. Upgrade

ກົດກາງ: **pin ທຸກ version → ອ່ານ release notes → ທົດສອບ → PR → ເຮັດໃນ
ໜ້າຕ່າງບຳລຸງຮັກສາ → ມີທາງ rollback ສະເໝີ**

| ລະບົບ | ແນວທາງ |
|------|--------|
| Ubuntu | security ອັດຕະໂນມັດ (unattended), non-security ຮອບເດືອນ; ຫ້າມ dist-upgrade ນອກແຜນປີ |
| Proxmox/Ceph | minor ລາຍໄຕມາດ node-by-node (migrate VM ໜີກ່ອນ), major ວາງແຜນສະເພາະ |
| Kubernetes | 1 minor ຕໍ່ຄັ້ງ (kubeadm upgrade cp01→02→03→workers drain ເທື່ອລະໂຕ), ບໍ່ຂ້າມ version, ເຮັດປີລະ ~2 ຄັ້ງກັນຕົກຮຸ່ນ supported |
| Helm charts | Renovate bot ເປີດ PR ອັດຕະໂນມັດ → review → merge ເທື່ອລະໂຕ |
| Keycloak/Shibboleth/FreeRADIUS | ອ່ານ migration guide ທຸກຄັ້ງ, snapshot VM ກ່ອນ, ມີ rollback point |

ທຸກ upgrade ບັນທຶກໃນ `docs/evidence/upgrades.md`: ວັນທີ version ຜູ້ເຮັດ ຜົນ

## 6. Checklist

### Production Go-Live (ປະກາດເປີດໃຊ້ຢ່າງເປັນທາງການ)

- [ ] Phase 1–14 ປິດ checklist ຄົບທຸກຂໍ້
- [ ] Runbook RB-01…10 ຄົບ ແລະ ມີຄົນທົດລອງເຮັດຕາມແລ້ວຢ່າງໜ້ອຍ 1 ຮອບ
- [ ] On-call rotation ປະກາດ (ຢ່າງໜ້ອຍ 2 ຄົນສະຫຼັບ), ຊ່ອງທາງຕິດຕໍ່ຊັດເຈນ
- [ ] Status page / ຊ່ອງທາງປະກາດເຫດຂັດຂ້ອງເຖິງຜູ້ໃຊ້
- [ ] ຜູ້ບໍລິຫານເຊັນຮັບຊາບ RPO/RTO ແລະ maintenance window
- [ ] ເອກະສານທັງໝົດ version ກົງກັບລະບົບແທ້ (Documentation Agent ກວດ)

### ລາຍວັນ (ເຊົ້າ — ມະນຸດ ຫຼື Monitoring Agent ສະຫຼຸບໃຫ້)

- [ ] Alert ຄ້າງຄືນມີຫຍັງ, ຈັດການແລ້ວບໍ
- [ ] Backup ຄືນຜ່ານມາຂຽວ 4 ຊັ້ນ (PBS/Velero/pgBackRest/Longhorn)
- [ ] Ceph HEALTH_OK, ArgoCD ທຸກແອັບ Synced, cert ໃກ້ໝົດ (<14 ວັນ) = 0

### ລາຍອາທິດ

- [ ] ທົບທວນ ticket ຄ້າງ + capacity trend ໃນ Grafana
- [ ] PR ຄ້າງໃນ repo gitops (ລວມຂອງ Renovate + AI agents) ເຄຼຍ

---

## ✅ Checklist ປິດ Phase 16 (= ເປີດລະບົບຢ່າງເປັນທາງການ)

- [ ] Go-Live checklist ຂ້າງເທິງຜ່ານຄົບ
- [ ] ວົງຈອນ maintenance ຮອບທຳອິດໝູນຄົບ (ເດືອນ+ໄຕມາດ)
- [ ] Incident ແທ້ຢ່າງໜ້ອຍ 1 ຄັ້ງຜ່ານຂະບວນການເຕັມ (ticket → ແກ້ →
      postmortem → runbook ອັບເດດ)
- [ ] ຄົນໃໝ່ 1 ຄົນ ໃຊ້ເອກະສານຢ່າງດຽວ ເຮັດ SOP ພື້ນຖານໄດ້ໂດຍບໍ່ຕ້ອງຖາມໃຜ
      — ນີ້ຄືບົດພິສູດສຸດທ້າຍຂອງ OHEIF-LAOS

🎓 **ຈົບ Roadmap v1.0** — ກັບໄປໜ້າ [Installation Roadmap](../README.md)
