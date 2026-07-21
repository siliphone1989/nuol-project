# Phase 15 — AI

ລະບົບ AI agent ຊ່ວຍປະຕິບັດການ — ທີມນ້ອຍເບິ່ງແຍງລະບົບໃຫຍ່ໄດ້ດ້ວຍຜູ້ຊ່ວຍອັດຕະໂນມັດ

```
                    Master Agent
                         │  (ມອບໝາຍວຽກ + ລວມຜົນ + ລົມກັບມະນຸດ)
   ┌──────────┬──────────┼──────────┬─────────────┐
   ↓          ↓          ↓          ↓             ↓
Kubernetes  Monitoring  FreeRADIUS  Shibboleth   eduGAIN
  Agent       Agent       Agent       Agent       Agent
   ↓          ↓
Google      Documentation
Workspace     Agent
 Agent
```

## ຫຼັກການ (ອ່ານກ່ອນສ້າງ agent ໂຕທຳອິດ)

1. **ອ່ານກ່ອນ ຂຽນທີຫຼັງ** — ທຸກ agent ເລີ່ມດ້ວຍສິດ read-only
   ການແກ້ໄຂໃດໆ ຕ້ອງອອກມາເປັນ **ຂໍ້ສະເໜີ** (PR ໃນ GitOps repo /
   ຂໍ້ຄວາມໃຫ້ມະນຸດກົດ approve) — ສອດຄ່ອງກັບກົດ Phase 8:
   ລະບົບປ່ຽນໄດ້ທາງ Git ເທົ່ານັ້ນ agent ກໍບໍ່ມີຂໍ້ຍົກເວັ້ນ
2. **Credential ຕໍ່ agent ແຍກກັນ** — ອອກຈາກ Vault (Phase 13), ສິດ
   ແຄບທີ່ສຸດ, audit ທຸກການເອີ້ນ
3. **Human-in-the-loop** ສຳລັບ: ການປ່ຽນ config, ການຈັດການບັນຊີຜູ້ໃຊ້,
   ທຸກຢ່າງທີ່ແຕະ production — agent ອັດຕະໂນມັດເຕັມຮູບແບບໄດ້ສະເພາະວຽກອ່ານ/
   ວິເຄາະ/ຮ່າງເອກະສານ
4. ເລີ່ມຈາກ agent ດຽວ (Monitoring) ໃຫ້ໝັ້ນຄົງກ່ອນ ແລ້ວຄ່ອຍເພີ່ມເທື່ອລະໂຕ

## ສະຖາປັດຕະຍະກຳ

- Runtime: **Claude Agent SDK** (ຫຼື framework ທຽບເທົ່າ) ແລ່ນໃນ
  namespace `ai-ops` ເທິງ K8s
- ເຄື່ອງມືຂອງ agent = **MCP servers** ຕໍ່ລະບົບ (ແຕ່ລະໂຕ wrap API
  ຂອງລະບົບນັ້ນດ້ວຍ read-only token ຈາກ Vault)
- ຊ່ອງທາງລົມກັບທີມ: ແຊັດຂອງທີມ + Helpdesk (Zammad) — Master Agent
  ເປີດ/ອັບເດດ ticket ໄດ້
- ທຸກບົດສົນທະນາ/ການກະທຳ log ເຂົ້າ Loki (audit — Phase 13)

## Agent ທັງ 8 ໂຕ

### 1. Master Agent
- ຮັບຄຳສັ່ງຈາກທີມຜ່ານແຊັດ/ticket → ແຕກວຽກໃຫ້ agent ລູກ → ລວມຜົນຕອບ
- ຖື "runbook index" (Phase 16) — ພົບເຫດການແບບໃດເອີ້ນ agent ໃດ
- ບໍ່ມີສິດແຕະລະບົບເອງ — ເຮັດວຽກຜ່ານ agent ລູກເທົ່ານັ້ນ

### 2. Kubernetes Agent
- Read-only kubeconfig (ServiceAccount `ai-viewer` + RBAC view)
- ວຽກ: ວິນິດໄສ pod crash/pending, ອ່ານ events + logs, ທຽບສະຖານະກັບ Git,
  ຮ່າງ PR ແກ້ values (ມະນຸດ review)

### 3. Monitoring Agent
- ອ່ານ Prometheus/Loki/Tempo API + ຮັບ webhook ຈາກ Alertmanager
- ວຽກ: alert ເດັ້ງ → ລວບລວມ context (metrics + logs ຊ່ວງເວລານັ້ນ) →
  ວິເຄາະສາເຫດ → ຄັດຕິດສະຫຼຸບເຂົ້າ ticket ກ່ອນມະນຸດເປີດເບິ່ງ
- ວຽກປະຈຳ: ລາຍງານສຸຂະພາບລະບົບເຊົ້າວັນຈັນ

### 4. FreeRADIUS Agent
- ອ່ານ radlog + radius_exporter metrics
- ວຽກ: ຕອບຄຳຖາມ "ເປັນຫຍັງ user X ຕໍ່ WiFi ບໍ່ໄດ້" (ໄລ່ log EAP ໃຫ້),
  ກວດ pattern auth fail ຜິດປົກກະຕິ, ເຕືອນ cert RADIUS ໃກ້ໝົດອາຍຸ

### 5. Shibboleth Agent
- ອ່ານ idp-process.log + metadata
- ວຽກ: ວິນິດໄສ SAML flow ລົ້ມເຫຼວ (attribute ບໍ່ປ່ອຍ, clock skew,
  metadata ໝົດອາຍຸ), ກວດ metadata SP ທີ່ຜູ້ໃຊ້ລາຍງານບັນຫາ

### 6. eduGAIN Agent
- ອ່ານ eduGAIN metadata aggregate + validator ສາທາລະນະ
- ວຽກ: ກວດວ່າ metadata ຂອງເຮົາຍັງ valid ໃນ federation, ເຕືອນ signing
  cert/agreement ໃກ້ຄົບກຳນົດ, ສະຫຼຸບການປ່ຽນແປງຂອງ federation ທີ່ກະທົບເຮົາ

### 7. Google Workspace Agent
- Admin SDK ແບບ read-only (reports/audit API)
- ວຽກ: ກະທົບຍອດບັນຊີ LDAP ↔ Google (ໃຜມີໃນລະບົບດຽວ), ລາຍງານ login
  ຜິດປົກກະຕິ, ຮ່າງລາຍຊື່ບັນຊີທີ່ຄວນປິດ (ຄົນພົ້ນສະພາບ) → ມະນຸດອະນຸມັດ

### 8. Documentation Agent
- ອ່ານທຸກຢ່າງທີ່ agent ອື່ນເຫັນ + repo ເອກະສານ
- ວຽກ: ປິດ incident ແລ້ວຮ່າງ postmortem, ອັບເດດ runbook ຈາກເຫດການແທ້,
  ກວດເອກະສານທີ່ເກົ່າເກີນ (ທຽບ version ແທ້ກັບທີ່ຂຽນໄວ້) — ສົ່ງເປັນ PR ສະເໝີ

## ລຳດັບການສ້າງ

```
1. namespace ai-ops + Vault path secret/ai/* + RBAC read-only
2. Monitoring Agent (ຄຸ້ມສຸດ ສ່ຽງຕໍ່າສຸດ) → ໃຊ້ແທ້ 1 ເດືອນ
3. Kubernetes Agent + Documentation Agent
4. Master Agent (ເມື່ອມີ agent ລູກ ≥ 3 ໂຕໃຫ້ຄຸມ)
5. FreeRADIUS / Shibboleth / eduGAIN / Google Workspace Agent
```

## ✅ ກວດສອບ

- [ ] Alert ທົດສອບ → Monitoring Agent ຄັດຕິດການວິເຄາະໃນ ticket ພາຍໃນ 2 ນາທີ
- [ ] ຖາມ Master Agent "ເປັນຫຍັງ moodle ຊ້າ" → ໄດ້ຄຳຕອບພ້ອມຫຼັກຖານ metrics/logs
- [ ] ກວດ audit: ທຸກ API call ຂອງ agent ປາກົດໃນ Loki ພ້ອມ identity
- [ ] ພິສູດວ່າ agent ຂຽນລະບົບໂດຍກົງບໍ່ໄດ້ (token ເປັນ read-only ແທ້)
- [ ] PR ທີ່ agent ຮ່າງ ຜ່ານ review ມະນຸດກ່ອນ merge ສະເໝີ (branch protection)

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- Vault path ຂອງ credential ຕໍ່ agent + ຂອບເຂດສິດທີ່ໃຫ້
- Model/version ທີ່ໃຊ້ຕໍ່ agent (pin ໄວ້ — ປ່ຽນຜ່ານ PR)

---

## ✅ Checklist ປິດ Phase 15

- [ ] Agent ຄົບຕາມແຜນ (ຢ່າງໜ້ອຍ Master + Monitoring + K8s + Docs)
- [ ] ກົດ read-only + human-in-the-loop ບັງຄັບດ້ວຍສິດແທ້ ບໍ່ແມ່ນພຽງ prompt
- [ ] ທີມໃຊ້ງານແທ້ໃນວຽກປະຈຳວັນ ≥ 1 ເດືອນ ແລະ ພໍໃຈ
- [ ] Postmortem/runbook ຢ່າງໜ້ອຍ 3 ສະບັບຖືກຮ່າງໂດຍ Documentation Agent

→ ຕໍ່ໄປ: [Phase 16 — Operations](../phase-16-operations/README.md)
