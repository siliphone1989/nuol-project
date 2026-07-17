# Phase 1 · Chapter 2 — Physical Server

สเปกและการเตรียมเครื่องจริงทุกเครื่องก่อนติดตั้ง software ใดๆ

## 1. Server Inventory

| # | Hostname | บทบาท | สเปกอ้างอิง |
|---|----------|--------|--------------|
| 1 | nuol-pve01 | Proxmox VE + Ceph | 2× Xeon/EPYC ≥16C, 256 GB, 2×960 GB NVMe (OS), 4×4 TB NVMe (OSD) |
| 2 | nuol-pve02 | Proxmox VE + Ceph | เหมือน pve01 |
| 3 | nuol-pve03 | Proxmox VE + Ceph | เหมือน pve01 |
| 4 | nuol-pbs01 | Proxmox Backup Server | 8C, 32 GB, 2×480 GB SSD (OS), ≥20 TB HDD (datastore) |
| 5 | nuol-mgmt01 | Management / jump host | เครื่องเล็ก 4C/16 GB (VM บนเครื่องอื่นก็ได้ แต่แนะนำ physical แยก) |

> VM ทั้งหมด (DNS, CA, K8s, Identity, DB, …) อยู่บน Proxmox cluster —
> ไม่มี service ติดตั้ง bare metal นอกจากตารางนี้

## 2. BIOS / Firmware Baseline

ตั้งค่าเหมือนกันทุกเครื่อง บันทึกรูปหน้าจอเก็บใน Git (docs/evidence/):

- [ ] Update BIOS/BMC firmware เป็น stable ล่าสุด
- [ ] เปิด Virtualization (VT-x/AMD-V) และ IOMMU (VT-d/AMD-Vi)
- [ ] Power profile: Performance, เปิด restore-on-AC-loss = last state
- [ ] Boot mode: UEFI, Secure Boot ปิด (Proxmox/DKMS)
- [ ] ตั้งรหัส BIOS admin และ BMC (IPMI/iDRAC/iLO) — เก็บใน password manager

## 3. Out-of-Band Management (BMC)

- BMC ทุกเครื่องเสียบ **VLAN 10 (Management)** เท่านั้น
- IP: `10.0.10.2x` ตาม inventory, ปิด default account
- ทดสอบ: เปิด/ปิดเครื่องผ่าน BMC และเข้าถึง remote console ได้

## 4. Disk Layout

| เครื่อง | Disk | ใช้เป็น |
|---------|------|---------|
| pve01–03 | 2× NVMe (mirror ZFS RAID1) | Proxmox OS |
| pve01–03 | 4× NVMe (ไม่ทำ RAID — ให้ Ceph จัดการ) | Ceph OSD |
| pbs01 | 2× SSD (ZFS RAID1) | PBS OS |
| pbs01 | HDD pool (ZFS RAIDZ2) | PBS datastore |

> ห้ามใช้ hardware RAID กับดิสก์ Ceph OSD — ให้ Ceph เห็น disk ตรงๆ
> (HBA/IT mode)

## 5. Burn-in Test

ก่อนขึ้น production รันทดสอบทุกเครื่อง ≥ 24 ชม.:

```bash
# 📍 รันบน: ทุกเครื่อง (boot จาก live USB)
apt install -y stress-ng smartmontools nvme-cli
stress-ng --cpu 0 --vm 4 --vm-bytes 80% --timeout 24h --metrics
smartctl -a /dev/nvme0n1        # ตรวจทุกลูก — ต้องไม่มี media error
nvme smart-log /dev/nvme0n1
echo "✅ burn-in ผ่าน: $(hostname)"
```

---

## ✅ Checklist ปิด Chapter 2

- [ ] เครื่องครบตาม inventory, serial number บันทึกแล้ว
- [ ] BIOS baseline ตรงกันทุกเครื่อง, BMC เข้าได้ผ่าน VLAN 10
- [ ] Disk layout ตรงตามตาราง, ดิสก์ OSD เป็น IT mode
- [ ] Burn-in 24 ชม. ผ่านทุกเครื่อง ไม่มี error

→ ต่อไป: [Chapter 3 — Rack Layout](chapter-03-rack-layout.md)
