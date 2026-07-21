# Phase 1 · Chapter 2 — Physical Server

ສະເປັກ ແລະ ການກຽມເຄື່ອງແທ້ທຸກເຄື່ອງ ກ່ອນຕິດຕັ້ງ software ໃດໆ

## 1. Server Inventory

| # | Hostname | ບົດບາດ | ສະເປັກອ້າງອີງ |
|---|----------|--------|--------------|
| 1 | nuol-pve01 | Proxmox VE + Ceph | 2× Xeon/EPYC ≥16C, 256 GB, 2×960 GB NVMe (OS), 4×4 TB NVMe (OSD) |
| 2 | nuol-pve02 | Proxmox VE + Ceph | ຄືກັບ pve01 |
| 3 | nuol-pve03 | Proxmox VE + Ceph | ຄືກັບ pve01 |
| 4 | nuol-pbs01 | Proxmox Backup Server | 8C, 32 GB, 2×480 GB SSD (OS), ≥20 TB HDD (datastore) |
| 5 | nuol-mgmt01 | Management / jump host | ເຄື່ອງນ້ອຍ 4C/16 GB (VM ເທິງເຄື່ອງອື່ນກໍໄດ້ ແຕ່ແນະນຳ physical ແຍກ) |

> VM ທັງໝົດ (DNS, CA, K8s, Identity, DB, …) ຢູ່ເທິງ Proxmox cluster —
> ບໍ່ມີ service ຕິດຕັ້ງ bare metal ນອກຈາກຕາຕະລາງນີ້

## 2. BIOS / Firmware Baseline

ຕັ້ງຄ່າຄືກັນທຸກເຄື່ອງ ບັນທຶກຮູບໜ້າຈໍເກັບໃນ Git (docs/evidence/):

- [ ] Update BIOS/BMC firmware ເປັນ stable ຫຼ້າສຸດ
- [ ] ເປີດ Virtualization (VT-x/AMD-V) ແລະ IOMMU (VT-d/AMD-Vi)
- [ ] Power profile: Performance, ເປີດ restore-on-AC-loss = last state
- [ ] Boot mode: UEFI, Secure Boot ປິດ (Proxmox/DKMS)
- [ ] ຕັ້ງລະຫັດ BIOS admin ແລະ BMC (IPMI/iDRAC/iLO) — ເກັບໃນ password manager

## 3. Out-of-Band Management (BMC)

- BMC ທຸກເຄື່ອງສຽບ **VLAN 10 (Management)** ເທົ່ານັ້ນ
- IP: `10.0.10.2x` ຕາມ inventory, ປິດ default account
- ທົດສອບ: ເປີດ/ປິດເຄື່ອງຜ່ານ BMC ແລະ ເຂົ້າ remote console ໄດ້

## 4. Disk Layout

| ເຄື່ອງ | Disk | ໃຊ້ເປັນ |
|---------|------|---------|
| pve01–03 | 2× NVMe (mirror ZFS RAID1) | Proxmox OS |
| pve01–03 | 4× NVMe (ບໍ່ເຮັດ RAID — ໃຫ້ Ceph ຈັດການ) | Ceph OSD |
| pbs01 | 2× SSD (ZFS RAID1) | PBS OS |
| pbs01 | HDD pool (ZFS RAIDZ2) | PBS datastore |

> ຫ້າມໃຊ້ hardware RAID ກັບ disk Ceph OSD — ໃຫ້ Ceph ເຫັນ disk ໂດຍກົງ
> (HBA/IT mode)

## 5. Burn-in Test

ກ່ອນຂຶ້ນ production ແລ່ນທົດສອບທຸກເຄື່ອງ ≥ 24 ຊມ.:

```bash
# 📍 ແລ່ນເທິງ: ທຸກເຄື່ອງ (boot ຈາກ live USB)
apt install -y stress-ng smartmontools nvme-cli
stress-ng --cpu 0 --vm 4 --vm-bytes 80% --timeout 24h --metrics
smartctl -a /dev/nvme0n1        # ກວດທຸກໜ່ວຍ — ຕ້ອງບໍ່ມີ media error
nvme smart-log /dev/nvme0n1
echo "✅ burn-in ຜ່ານ: $(hostname)"
```

---

## ✅ Checklist ປິດ Chapter 2

- [ ] ເຄື່ອງຄົບຕາມ inventory, serial number ບັນທຶກແລ້ວ
- [ ] BIOS baseline ກົງກັນທຸກເຄື່ອງ, BMC ເຂົ້າໄດ້ຜ່ານ VLAN 10
- [ ] Disk layout ຖືກຕາມຕາຕະລາງ, disk OSD ເປັນ IT mode
- [ ] Burn-in 24 ຊມ. ຜ່ານທຸກເຄື່ອງ ບໍ່ມີ error

→ ຕໍ່ໄປ: [Chapter 3 — Rack Layout](chapter-03-rack-layout.md)
