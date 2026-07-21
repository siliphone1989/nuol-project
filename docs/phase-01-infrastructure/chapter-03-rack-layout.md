# Phase 1 · Chapter 3 — Rack Layout

ຜັງຕູ້ rack 42U ອ້າງອີງ — ປັບຕາມອຸປະກອນແທ້ໄດ້ ແຕ່ຫຼັກການຕ້ອງຄົງໄວ້:
network ຢູ່ເທິງ, compute ຢູ່ກາງ, UPS/ຂອງໜັກຢູ່ລຸ່ມສຸດ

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

## ກົດກະຕິກາ

1. **ນ້ຳໜັກ** — UPS ແລະ battery ຢູ່ U1–U6 ສະເໝີ
2. **Airflow** — ທຸກເຄື່ອງເປົ່າໜ້າ-ໄປຫຼັງ (cold aisle ໜ້າ rack),
   ຊ່ອງຫວ່າງປິດດ້ວຍ blanking panel
3. **ໄຟສອງສາຍ** — PDU A (ຊ້າຍ) ຈາກ UPS1, PDU B (ຂວາ) ຈາກ UPS2;
   ເຄື່ອງທີ່ມີ PSU ຄູ່ສຽບທັງ A ແລະ B
4. **ສາຍສັນຍານ** — ສາຍໄຟລົງຂ້າງຊ້າຍ, ສາຍ network ລົງຂ້າງຂວາ,
   ທຸກສາຍຕິດ label ສອງປາຍ (`<ຈາກ>--<ໄປ>` ເຊັ່ນ `pve01-nic1--sw1-p12`)
5. **ສີ patch cable** — Management = ເຫຼືອງ, Ceph = ແດງ,
   VM/LACP = ຟ້າ, Uplink/DMZ = ຂຽວ
6. ເວັ້ນບ່ອນຫວ່າງ ≥ 8U ສຳລັບຂະຫຍາຍ (pve04/05, storage ເພີ່ມ)

## ເອກະສານທີ່ຕ້ອງຜະລິດ

- ຜັງ rack ຕາມຕົວຈິງ (ແກ້ຈາກ diagram ຂ້າງເທິງ) ເກັບໃນ `docs/evidence/rack.md`
- ຕາຕະລາງ port mapping: switch port ↔ ເຄື່ອງ/NIC ↔ VLAN
- ຮູບຖ່າຍໜ້າ/ຫຼັງ rack ຫຼັງຈັດສາຍສຳເລັດ

---

## ✅ Checklist ປິດ Chapter 3

- [ ] ຕິດຕັ້ງອຸປະກອນຕາມຜັງ, blanking panel ຄົບ
- [ ] ໄຟ A/B feed ແຍກ UPS, ເຄື່ອງ PSU ຄູ່ສຽບຄົບສອງຂ້າງ
- [ ] ສາຍທຸກເສັ້ນຕິດ label ສອງປາຍ, ສີຕາມກະຕິກາ
- [ ] Port mapping + ຮູບຖ່າຍ commit ເຂົ້າ Git ແລ້ວ

→ ຕໍ່ໄປ: [Chapter 4 — UPS](chapter-04-ups.md)
