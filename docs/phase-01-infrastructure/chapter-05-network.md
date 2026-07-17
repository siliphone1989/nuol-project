# Phase 1 · Chapter 5 — Network

Physical network topology และการตั้งค่า switch/firewall ระดับ blueprint

## 1. Topology

```
                    Internet (ISP)
                         │
                 ┌───────┴───────┐
                 │  FW1 ══ FW2   │   HA pair (CARP/VRRP)
                 └───────┬───────┘
                         │ trunk (VLAN 70 DMZ + transit)
              ┌──────────┴──────────┐
              │  CoreSW1 ══ CoreSW2 │   L3, MLAG/stack
              └──┬───────┬───────┬──┘
          LACP 2×10G  LACP 2×10G  LACP 2×10G
              │          │          │
           pve01       pve02      pve03
              │          │          │
          2×10G Ceph  2×10G Ceph  2×10G Ceph   (แยก port, แยก VLAN 30)
              │
           MgmtSW (1G) ── BMC ทุกเครื่อง + mgmt NIC (VLAN 10)
```

## 2. หลักการ

1. **แยก traffic 3 ระนาบ**: Management (VLAN 10) / Ceph storage (VLAN 30)
   / VM traffic (trunk VLAN ที่เหลือ) — คนละ physical port
2. **ทุก link สำคัญเป็นคู่** — LACP ไป switch คนละตัว (MLAG)
3. **L3 gateway อยู่ที่ core switch** (SVI ต่อ VLAN) ยกเว้น VLAN 70 DMZ
   ที่ gateway อยู่ที่ firewall
4. **Inter-VLAN ต้องผ่าน ACL/firewall rule** — default deny ระหว่าง VLAN,
   เปิดเฉพาะ flow ที่ระบุใน Chapter 6

## 3. Switch Port Plan (ต่อ Proxmox node)

| NIC | ต่อไป | Mode | VLAN |
|-----|--------|------|------|
| eno1 (1G) | MgmtSW | access | 10 |
| ens1f0+ens1f1 (10G) | CoreSW1+2 | LACP trunk | 20,40,50,60,70,80,90 |
| ens2f0+ens2f1 (10G) | CoreSW1+2 | LACP access | 30 (Ceph) |
| BMC | MgmtSW | access | 10 |

## 4. Firewall Zones

| Zone | VLAN | นโยบายขาออก |
|------|------|--------------|
| WAN | — | — |
| DMZ | 70 | ออก internet ได้, เข้า internal เฉพาะ port ที่ประกาศ |
| SERVER | 20,40,80,90 | ออก internet ผ่าน proxy/NAT, ไม่รับ inbound จาก WAN |
| CLIENT | 50,60 | ออก internet ได้, เข้า SERVER เฉพาะ DNS/RADIUS/HTTP(S) |
| MGMT | 10 | ไม่ออก internet (ยกเว้น NTP/apt ผ่าน proxy), เข้าได้จาก jump host เท่านั้น |

Inbound จาก internet: เปิดเฉพาะ 80/443 → edge LB (VLAN 70)
และ UDP 1812/1813 → RADIUS VIP (สำหรับ eduroam roaming — Phase 11)

## 5. Out-of-Band Access

- Jump host: `nuol-mgmt01` (10.0.10.10) — ทางเดียวที่ SSH เข้า VLAN 10 ได้
- แนะนำ VPN (WireGuard) บน firewall สำหรับ admin ทำงานนอกสถานที่
  → เข้าได้เฉพาะ VLAN 10

---

## ✅ Checklist ปิด Chapter 5

- [ ] Core switch คู่ MLAG/stack, ทดสอบดึงสาย LACP แล้ว traffic ไม่ขาด
- [ ] Firewall HA ทำงาน (failover ทดสอบแล้ว)
- [ ] Port plan ตามตาราง, trunk/access ถูกต้องทุก port
- [ ] Inter-VLAN default deny + rule ตาม zone แล้ว
- [ ] เข้า BMC ทุกเครื่องผ่าน jump host ได้

→ ต่อไป: [Chapter 6 — VLAN Design](chapter-06-vlan-design.md)
