# Phase 1 · Chapter 5 — Network

Physical network topology ແລະ ການຕັ້ງຄ່າ switch/firewall ລະດັບ blueprint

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
          2×10G Ceph  2×10G Ceph  2×10G Ceph   (ແຍກ port, ແຍກ VLAN 30)
              │
           MgmtSW (1G) ── BMC ທຸກເຄື່ອງ + mgmt NIC (VLAN 10)
```

## 2. ຫຼັກການ

1. **ແຍກ traffic 3 ລະນາບ**: Management (VLAN 10) / Ceph storage (VLAN 30)
   / VM traffic (trunk VLAN ທີ່ເຫຼືອ) — ຄົນລະ physical port
2. **ທຸກ link ສຳຄັນເປັນຄູ່** — LACP ໄປ switch ຄົນລະໂຕ (MLAG)
3. **L3 gateway ຢູ່ທີ່ core switch** (SVI ຕໍ່ VLAN) ຍົກເວັ້ນ VLAN 70 DMZ
   ທີ່ gateway ຢູ່ທີ່ firewall
4. **Inter-VLAN ຕ້ອງຜ່ານ ACL/firewall rule** — default deny ລະຫວ່າງ VLAN,
   ເປີດສະເພາະ flow ທີ່ລະບຸໃນ Chapter 6

## 3. Switch Port Plan (ຕໍ່ Proxmox node)

| NIC | ຕໍ່ໄປ | Mode | VLAN |
|-----|--------|------|------|
| eno1 (1G) | MgmtSW | access | 10 |
| ens1f0+ens1f1 (10G) | CoreSW1+2 | LACP trunk | 20,40,50,60,70,80,90 |
| ens2f0+ens2f1 (10G) | CoreSW1+2 | LACP access | 30 (Ceph) |
| BMC | MgmtSW | access | 10 |

## 4. Firewall Zones

| Zone | VLAN | ນະໂຍບາຍຂາອອກ |
|------|------|--------------|
| WAN | — | — |
| DMZ | 70 | ອອກ internet ໄດ້, ເຂົ້າ internal ສະເພາະ port ທີ່ປະກາດ |
| SERVER | 20,40,80,90 | ອອກ internet ຜ່ານ proxy/NAT, ບໍ່ຮັບ inbound ຈາກ WAN |
| CLIENT | 50,60 | ອອກ internet ໄດ້, ເຂົ້າ SERVER ສະເພາະ DNS/RADIUS/HTTP(S) |
| MGMT | 10 | ບໍ່ອອກ internet (ຍົກເວັ້ນ NTP/apt ຜ່ານ proxy), ເຂົ້າໄດ້ຈາກ jump host ເທົ່ານັ້ນ |

Inbound ຈາກ internet: ເປີດສະເພາະ 80/443 → edge LB (VLAN 70)
ແລະ UDP 1812/1813 → RADIUS VIP (ສຳລັບ eduroam roaming — Phase 11)

## 5. Out-of-Band Access

- Jump host: `nuol-mgmt01` (10.0.10.10) — ທາງດຽວທີ່ SSH ເຂົ້າ VLAN 10 ໄດ້
- ແນະນຳ VPN (WireGuard) ເທິງ firewall ສຳລັບ admin ເຮັດວຽກນອກສະຖານທີ່
  → ເຂົ້າໄດ້ສະເພາະ VLAN 10

---

## ✅ Checklist ປິດ Chapter 5

- [ ] Core switch ຄູ່ MLAG/stack, ທົດສອບດຶງສາຍ LACP ແລ້ວ traffic ບໍ່ຂາດ
- [ ] Firewall HA ເຮັດວຽກ (failover ທົດສອບແລ້ວ)
- [ ] Port plan ຕາມຕາຕະລາງ, trunk/access ຖືກຕ້ອງທຸກ port
- [ ] Inter-VLAN default deny + rule ຕາມ zone ແລ້ວ
- [ ] ເຂົ້າ BMC ທຸກເຄື່ອງຜ່ານ jump host ໄດ້

→ ຕໍ່ໄປ: [Chapter 6 — VLAN Design](chapter-06-vlan-design.md)
