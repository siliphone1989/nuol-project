# Phase 15 — AI

ระบบ AI agent ช่วยปฏิบัติการ — ทีมเล็กดูแลระบบใหญ่ได้ด้วยผู้ช่วยอัตโนมัติ

```
                    Master Agent
                         │  (มอบหมายงาน + รวมผล + คุยกับมนุษย์)
   ┌──────────┬──────────┼──────────┬─────────────┐
   ↓          ↓          ↓          ↓             ↓
Kubernetes  Monitoring  FreeRADIUS  Shibboleth   eduGAIN
  Agent       Agent       Agent       Agent       Agent
   ↓          ↓
Google      Documentation
Workspace     Agent
 Agent
```

## หลักการ (อ่านก่อนสร้าง agent ตัวแรก)

1. **อ่านก่อน เขียนทีหลัง** — ทุก agent เริ่มด้วยสิทธิ์ read-only
   การแก้ไขใดๆ ต้องออกมาเป็น **ข้อเสนอ** (PR ใน GitOps repo /
   ข้อความให้มนุษย์กด approve) — สอดคล้องกับกติกา Phase 8:
   ระบบเปลี่ยนได้ทาง Git เท่านั้น agent ก็ไม่มีข้อยกเว้น
2. **Credential ต่อ agent แยกกัน** — ออกจาก Vault (Phase 13), สิทธิ์
   แคบที่สุด, audit ทุกการเรียก
3. **Human-in-the-loop** สำหรับ: การเปลี่ยน config, การจัดการบัญชีผู้ใช้,
   ทุกอย่างที่แตะ production — agent อัตโนมัติเต็มรูปแบบได้เฉพาะงานอ่าน/
   วิเคราะห์/ร่างเอกสาร
4. เริ่มจาก agent เดียว (Monitoring) ให้เสถียรก่อน แล้วค่อยเพิ่มทีละตัว

## สถาปัตยกรรม

- Runtime: **Claude Agent SDK** (หรือ framework เทียบเท่า) รันใน
  namespace `ai-ops` บน K8s
- เครื่องมือของ agent = **MCP servers** ต่อระบบ (แต่ละตัว wrap API
  ของระบบนั้นด้วย read-only token จาก Vault)
- ช่องทางคุยกับทีม: แชทของทีม + Helpdesk (Zammad) — Master Agent
  เปิด/อัปเดต ticket ได้
- ทุกบทสนทนา/การกระทำ log เข้า Loki (audit — Phase 13)

## Agent ทั้ง 8 ตัว

### 1. Master Agent
- รับคำสั่งจากทีมผ่านแชท/ticket → แตกงานให้ agent ลูก → รวมผลตอบ
- ถือ "runbook index" (Phase 16) — เจอเหตุการณ์แบบไหนเรียก agent ไหน
- ไม่มีสิทธิ์แตะระบบเอง — ทำงานผ่าน agent ลูกเท่านั้น

### 2. Kubernetes Agent
- Read-only kubeconfig (ServiceAccount `ai-viewer` + RBAC view)
- งาน: วินิจฉัย pod crash/pending, อ่าน events + logs, เทียบสถานะกับ Git,
  ร่าง PR แก้ values (มนุษย์ review)

### 3. Monitoring Agent
- อ่าน Prometheus/Loki/Tempo API + รับ webhook จาก Alertmanager
- งาน: alert เด้ง → รวบรวม context (metrics + logs ช่วงเวลานั้น) →
  วิเคราะห์สาเหตุ → แนบสรุปเข้า ticket ก่อนมนุษย์เปิดดู
- งานประจำ: รายงานสุขภาพระบบเช้าวันจันทร์

### 4. FreeRADIUS Agent
- อ่าน radlog + radius_exporter metrics
- งาน: ตอบคำถาม "ทำไม user X ต่อ WiFi ไม่ได้" (ไล่ log EAP ให้),
  ตรวจ pattern auth fail ผิดปกติ, เตือน cert RADIUS ใกล้หมดอายุ

### 5. Shibboleth Agent
- อ่าน idp-process.log + metadata
- งาน: วินิจฉัย SAML flow ล้มเหลว (attribute ไม่ปล่อย, clock skew,
  metadata หมดอายุ), ตรวจ metadata SP ที่ผู้ใช้รายงานปัญหา

### 6. eduGAIN Agent
- อ่าน eduGAIN metadata aggregate + validator สาธารณะ
- งาน: ตรวจว่า metadata ของเรายัง valid ใน federation, เตือน signing
  cert/agreement ใกล้ครบกำหนด, สรุปการเปลี่ยนแปลงของ federation ที่กระทบเรา

### 7. Google Workspace Agent
- Admin SDK แบบ read-only (reports/audit API)
- งาน: กระทบยอดบัญชี LDAP ↔ Google (ใครมีในระบบเดียว), รายงาน login
  ผิดปกติ, ร่างรายชื่อบัญชีที่ควรปิด (คนพ้นสภาพ) → มนุษย์อนุมัติ

### 8. Documentation Agent
- อ่านทุกอย่างที่ agent อื่นเห็น + repo เอกสาร
- งาน: ปิด incident แล้วร่าง postmortem, อัปเดต runbook จากเหตุการณ์จริง,
  ตรวจเอกสารที่ล้าสมัย (เทียบ version จริงกับที่เขียนไว้) — ส่งเป็น PR เสมอ

## ลำดับการสร้าง

```
1. namespace ai-ops + Vault path secret/ai/* + RBAC read-only
2. Monitoring Agent (คุ้มสุด เสี่ยงต่ำสุด) → ใช้จริง 1 เดือน
3. Kubernetes Agent + Documentation Agent
4. Master Agent (เมื่อมี agent ลูก ≥ 3 ตัวให้คุม)
5. FreeRADIUS / Shibboleth / eduGAIN / Google Workspace Agent
```

## ✅ ตรวจสอบ

- [ ] Alert ทดสอบ → Monitoring Agent แนบการวิเคราะห์ใน ticket ภายใน 2 นาที
- [ ] ถาม Master Agent "ทำไม moodle ช้า" → ได้คำตอบพร้อมหลักฐาน metrics/logs
- [ ] ตรวจ audit: ทุก API call ของ agent ปรากฏใน Loki พร้อม identity
- [ ] พิสูจน์ว่า agent เขียนระบบตรงไม่ได้ (token เป็น read-only จริง)
- [ ] PR ที่ agent ร่าง ผ่าน review มนุษย์ก่อน merge เสมอ (branch protection)

## ❗ สรุปค่าที่ต้องบันทึก

- Vault path ของ credential ต่อ agent + ขอบเขตสิทธิ์ที่ให้
- Model/version ที่ใช้ต่อ agent (pin ไว้ — เปลี่ยนผ่าน PR)

---

## ✅ Checklist ปิด Phase 15

- [ ] Agent ครบตามแผน (อย่างน้อย Master + Monitoring + K8s + Docs)
- [ ] กติกา read-only + human-in-the-loop บังคับด้วยสิทธิ์จริง ไม่ใช่แค่ prompt
- [ ] ทีมใช้งานจริงในงานประจำวัน ≥ 1 เดือน และพอใจ
- [ ] Postmortem/runbook อย่างน้อย 3 ฉบับถูกร่างโดย Documentation Agent

→ ต่อไป: [Phase 16 — Operations](../phase-16-operations/README.md)
