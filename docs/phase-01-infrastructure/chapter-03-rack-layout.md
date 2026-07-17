# Phase 1 · Chapter 3 — Rack Layout

ผังตู้ rack 42U อ้างอิง — ปรับตามอุปกรณ์จริงได้ แต่หลักการต้องคงไว้:
network อยู่บน, compute อยู่กลาง, UPS/ของหนักอยู่ล่างสุด

## Rack Diagram (42U)

```
U42  ┌──────────────────────────────┐
U41  │  Patch panel (uplink/ISP)    │
U40  │  Firewall 1  /  Firewall 2   │
U39  │  Core switch 1               │
U38  │  Core switch 2               │
U37  │  Management switch (1G)      │
U36  │  Patch panel (server)        │
U35  │  ── blank / cable manager ── │
U33  │  nuol-mgmt01 (1U)            │
U32  │  ── blank ──                 │
U30  │  nuol-pve01 (2U)             │
U28  │  ── airflow gap ──           │
U27  │  nuol-pve02 (2U)             │
U25  │  ── airflow gap ──           │
U24  │  nuol-pve03 (2U)             │
U22  │  ── blank ──                 │
U20  │  nuol-pbs01 (2U)             │
U18  │  ── expansion (pve04/05) ──  │
U10  │  ── blank ──                 │
U06  │  PDU management / ATS        │
U05  │  UPS batteries               │
U01  │  UPS 1 / UPS 2 (3U each)     │
     └──────────────────────────────┘
```

## กติกา

1. **น้ำหนัก** — UPS และ battery อยู่ U1–U6 เสมอ
2. **Airflow** — ทุกเครื่องเป่าหน้า-ไปหลัง (cold aisle หน้า rack),
   ช่องว่างปิดด้วย blanking panel
3. **ไฟสองสาย** — PDU A (ซ้าย) จาก UPS1, PDU B (ขวา) จาก UPS2;
   เครื่องที่มี PSU คู่เสียบทั้ง A และ B
4. **สายสัญญาณ** — สายไฟลงข้างซ้าย, สาย network ลงข้างขวา,
   ทุกสายติด label สองปลาย (`<จาก>--<ไป>` เช่น `pve01-nic1--sw1-p12`)
5. **สี patch cable** — Management = เหลือง, Ceph = แดง,
   VM/LACP = น้ำเงิน, Uplink/DMZ = เขียว
6. เว้นที่ว่าง ≥ 8U สำหรับขยาย (pve04/05, storage เพิ่ม)

## เอกสารที่ต้องผลิต

- ผัง rack ตามจริง (แก้จาก diagram ข้างบน) เก็บใน `docs/evidence/rack.md`
- ตาราง port mapping: switch port ↔ เครื่อง/NIC ↔ VLAN
- รูปถ่ายหน้า/หลัง rack หลังจัดสายเสร็จ

---

## ✅ Checklist ปิด Chapter 3

- [ ] ติดตั้งอุปกรณ์ตามผัง, blanking panel ครบ
- [ ] ไฟ A/B feed แยก UPS, เครื่อง PSU คู่เสียบครบสองข้าง
- [ ] สายทุกเส้นติด label สองปลาย, สีตามกติกา
- [ ] Port mapping + รูปถ่าย commit เข้า Git แล้ว

→ ต่อไป: [Chapter 4 — UPS](chapter-04-ups.md)
