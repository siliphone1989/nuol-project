# Phase 1 · Chapter 4 — UPS

ໄຟຟ້າຄື failure mode ອັນດັບໜຶ່ງ — UPS ຕ້ອງອອກແບບກ່ອນເປີດເຄື່ອງທຳອິດ

## 1. Sizing

ຄິດໄລ່ຈາກ load ແທ້ (ວັດແທກຫຼັງ burn-in):

```
load ປະມານການ:
  3× Proxmox node     ~ 3 × 600 W = 1,800 W
  1× PBS              ~   300 W
  Network + firewall  ~   400 W
  ສຳຮອງ 30 %          ~   750 W
  ─────────────────────────────────
  ລວມ                 ~ 3,250 W  →  UPS ≥ 5 kVA / 4 kW
```

| ຂໍ້ກຳນົດ | ຄ່າ |
|-----------|-----|
| ຊະນິດ | Online double-conversion ເທົ່ານັ້ນ |
| ຈຳນວນ | 2 ໂຕ (UPS1 → PDU-A, UPS2 → PDU-B) |
| Runtime ທີ່ load ເຕັມ | ≥ 15 ນາທີ (ພໍໃຫ້ graceful shutdown) |
| Network card | ຕ້ອງມີ — SNMP/NUT ຜ່ານ VLAN 10 |
| Bypass | ມີ maintenance bypass switch |

## 2. Network UPS Tools (NUT)

ໃຫ້ທຸກເຄື່ອງ shutdown ອັດຕະໂນມັດເມື່ອແບັດເຕີຣີຕໍ່າ — nuol-mgmt01 ເປັນ NUT server:

```bash
# 📍 ແລ່ນເທິງ: nuol-mgmt01 (10.0.10.10)
apt install -y nut
cat > /etc/nut/ups.conf << 'EOF'
[ups1]
  driver = usbhid-ups          # ຫຼື snmp-ups ຖ້າຕໍ່ຜ່ານ network card
  port = auto
[ups2]
  driver = snmp-ups
  port = 10.0.10.31
  community = <SNMP_COMMUNITY>
EOF
# mode=netserver ໃນ /etc/nut/nut.conf ແລ້ວ start service
systemctl enable --now nut-server
echo "✅ NUT server ພ້ອມ"
```

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01..03, nuol-pbs01 (NUT client)
apt install -y nut-client
# upsmon.conf ຊີ້ MONITOR ups1@10.0.10.10 + ups2@10.0.10.10
# ຕັ້ງ SHUTDOWNCMD ໃຫ້ສັ່ງ shutdown VM ກ່ອນ ແລ້ວຈຶ່ງປິດ host
systemctl enable --now nut-monitor
echo "✅ NUT client ພ້ອມ: $(hostname)"
```

## 3. Shutdown / Startup Order

```
ໄຟດັບ → UPS on battery → ແຈ້ງເຕືອນ (Phase 9 Alertmanager)
  ↓ ແບັດເຫຼືອ < 50 % ຫຼື < 8 ນາທີ
1. K8s: cordon + drain ບໍ່ຈຳເປັນ — VM ທັງ cluster ຈະຖືກ shutdown ລະດັບ PVE
2. PVE: shutdown VM ທັງໝົດ (ບັງຄັບລຳດັບ: apps → DB → identity → DNS)
3. PBS ປິດຕົນເອງ
4. PVE node ປິດຕົນເອງ
ໄຟກັບມາ:
1. ເປີດ network → PVE nodes (auto power-on ຈາກ BIOS)
2. VM ຕາມ start order ໃນ PVE: DNS → DB → identity → K8s → apps
```

ກຳນົດ **Start/Shutdown order** ຂອງທຸກ VM ໃນ Proxmox (Phase 4) ໃຫ້ກົງກັບລຳດັບນີ້

## 4. ການທົດສອບ

- ທົດສອບດຶງປລັກ UPS ເທື່ອລະໂຕ (ເຄື່ອງ PSU ຄູ່ຕ້ອງບໍ່ດັບ)
- ທົດສອບ full battery test ນອກເວລາການ — ຈັບເວລາ runtime ແທ້
- ທົດສອບ NUT: ຈຳລອງ `upsmon -c fsd` ໃນ lab ກ່ອນ
- ເຮັດຊ້ຳທຸກ 6 ເດືອນ (ໃສ່ໃນຕາຕະລາງ maintenance Phase 16)

---

## ✅ Checklist ປິດ Chapter 4

- [ ] UPS 2 ໂຕ online double-conversion, sizing ≥ load ແທ້ + 30 %
- [ ] NUT server/client ຕິດຕັ້ງຄົບ ທົດສອບ shutdown ອັດຕະໂນມັດແລ້ວ
- [ ] ຕັ້ງ start order VM ຕາມລຳດັບ (ຈະ config ແທ້ໃນ Phase 4)
- [ ] ຈັບເວລາ runtime ແທ້ ແລະ ບັນທຶກຜົນໃນ Git

→ ຕໍ່ໄປ: [Chapter 5 — Network](chapter-05-network.md)
