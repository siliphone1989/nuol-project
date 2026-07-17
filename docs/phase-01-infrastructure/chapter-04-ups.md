# Phase 1 · Chapter 4 — UPS

ไฟฟ้าคือ failure mode อันดับหนึ่ง — UPS ต้องออกแบบก่อนเปิดเครื่องแรก

## 1. Sizing

คำนวณจากโหลดจริง (วัดหลัง burn-in):

```
โหลดประมาณการ:
  3× Proxmox node     ~ 3 × 600 W = 1,800 W
  1× PBS              ~   300 W
  Network + firewall  ~   400 W
  สำรอง 30 %          ~   750 W
  ─────────────────────────────────
  รวม                 ~ 3,250 W  →  UPS ≥ 5 kVA / 4 kW
```

| ข้อกำหนด | ค่า |
|-----------|-----|
| ชนิด | Online double-conversion เท่านั้น |
| จำนวน | 2 ตัว (UPS1 → PDU-A, UPS2 → PDU-B) |
| Runtime ที่โหลดเต็ม | ≥ 15 นาที (พอให้ graceful shutdown) |
| Network card | ต้องมี — SNMP/NUT ผ่าน VLAN 10 |
| Bypass | มี maintenance bypass switch |

## 2. Network UPS Tools (NUT)

ให้ทุกเครื่อง shutdown อัตโนมัติเมื่อแบตต่ำ — nuol-mgmt01 เป็น NUT server:

```bash
# 📍 รันบน: nuol-mgmt01 (10.0.10.10)
apt install -y nut
cat > /etc/nut/ups.conf << 'EOF'
[ups1]
  driver = usbhid-ups          # หรือ snmp-ups ถ้าต่อผ่าน network card
  port = auto
[ups2]
  driver = snmp-ups
  port = 10.0.10.31
  community = <SNMP_COMMUNITY>
EOF
# mode=netserver ใน /etc/nut/nut.conf แล้ว start service
systemctl enable --now nut-server
echo "✅ NUT server พร้อม"
```

```bash
# 📍 รันบน: nuol-pve01..03, nuol-pbs01 (NUT client)
apt install -y nut-client
# upsmon.conf ชี้ MONITOR ups1@10.0.10.10 + ups2@10.0.10.10
# ตั้ง SHUTDOWNCMD ให้สั่ง shutdown VM ก่อนแล้วค่อยปิด host
systemctl enable --now nut-monitor
echo "✅ NUT client พร้อม: $(hostname)"
```

## 3. Shutdown / Startup Order

```
ไฟดับ → UPS on battery → แจ้งเตือน (Phase 9 Alertmanager)
  ↓ แบตเหลือ < 50 % หรือ < 8 นาที
1. K8s: cordon + drain ไม่จำเป็น — VM ทั้ง cluster จะถูก shutdown ระดับ PVE
2. PVE: shutdown VM ทั้งหมด (บังคับลำดับ: apps → DB → identity → DNS)
3. PBS ปิดตัวเอง
4. PVE node ปิดตัวเอง
ไฟกลับมา:
1. เปิด network → PVE nodes (auto power-on จาก BIOS)
2. VM ตาม start order ใน PVE: DNS → DB → identity → K8s → apps
```

กำหนด **Start/Shutdown order** ของทุก VM ใน Proxmox (Phase 4) ให้ตรงกับลำดับนี้

## 4. การทดสอบ

- ทดสอบดึงปลั๊ก UPS ทีละตัว (เครื่อง PSU คู่ต้องไม่ดับ)
- ทดสอบ full battery test นอกเวลาทำการ — จับเวลา runtime จริง
- ทดสอบ NUT: จำลอง `upsmon -c fsd` ใน lab ก่อน
- ทำซ้ำทุก 6 เดือน (ใส่ในตาราง maintenance Phase 16)

---

## ✅ Checklist ปิด Chapter 4

- [ ] UPS 2 ตัว online double-conversion, sizing ≥ โหลดจริง + 30 %
- [ ] NUT server/client ติดตั้งครบ ทดสอบ shutdown อัตโนมัติแล้ว
- [ ] ตั้ง start order VM ตามลำดับ (จะ config จริงใน Phase 4)
- [ ] จับเวลา runtime จริงและบันทึกผลใน Git

→ ต่อไป: [Chapter 5 — Network](chapter-05-network.md)
