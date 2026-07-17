# Phase 4 — Proxmox

ติดตั้ง **Cluster · Storage · Ceph · HA · Backup** บนเครื่อง pve01–03

## Prerequisites

- Phase 1: network/VLAN พร้อม, เครื่องผ่าน burn-in
- Phase 2: DNS resolve `*.int.nuol.edu.la` ได้
- Phase 3: Root/Intermediate cert พร้อมแจก

## Step 1 — ติดตั้ง Proxmox VE (ทั้ง 3 เครื่อง)

- Boot จาก Proxmox VE 8.x ISO
- OS disk: ZFS RAID1 บน NVMe คู่แรก (**อย่าแตะดิสก์ OSD**)
- Management IP: `10.0.10.11–13/24`, gateway `10.0.10.1`, DNS `10.0.20.11`
- FQDN: `nuol-pve01.int.nuol.edu.la` (02, 03 ตามลำดับ)

หลังติดตั้งทุกเครื่อง:

```bash
# 📍 รันบน: nuol-pve01..03
# ปิด enterprise repo, เปิด no-subscription
sed -i 's/^deb/#deb/' /etc/apt/sources.list.d/pve-enterprise.list
echo "deb http://download.proxmox.com/debian/pve bookworm pve-no-subscription" \
  > /etc/apt/sources.list.d/pve-no-sub.list
apt update && apt full-upgrade -y
timedatectl set-timezone Asia/Vientiane
echo "✅ base พร้อม: $(hostname)"
```

## Step 2 — Network บน PVE

ทุก node ตั้งเหมือนกัน (`/etc/network/interfaces`):

```
auto eno1                    # 1G → VLAN 10 (management)
iface eno1 inet static
    address 10.0.10.1X/24
    gateway 10.0.10.1

auto bond0                   # 2×10G LACP → trunk VM traffic
iface bond0 inet manual
    bond-slaves ens1f0 ens1f1
    bond-mode 802.3ad
    bond-xmit-hash-policy layer3+4

auto vmbr0                   # VLAN-aware bridge สำหรับ VM
iface vmbr0 inet manual
    bridge-ports bond0
    bridge-vlan-aware yes
    bridge-vids 20,40,50,60,70,80,90

auto bond1                   # 2×10G LACP → VLAN 30 (Ceph)
iface bond1 inet static
    bond-slaves ens2f0 ens2f1
    bond-mode 802.3ad
    address 10.0.30.1X/24
```

VM ทุกตัวเสียบ `vmbr0` + ใส่ **VLAN tag** ตาม subnet ที่ต้องอยู่

## Step 3 — Cluster

```bash
# 📍 รันบน: nuol-pve01 (10.0.10.11)
pvecm create nuol-cluster
# 📍 รันบน: nuol-pve02, nuol-pve03
pvecm add 10.0.10.11
# 📍 ตรวจบนเครื่องไหนก็ได้
pvecm status | grep -E "Nodes|Quorate"    # Nodes: 3, Quorate: Yes
echo "✅ cluster 3 node quorate"
```

## Step 4 — Ceph (Storage)

```bash
# 📍 รันบน: ทุก node
pveceph install --repository no-subscription

# 📍 รันบน: nuol-pve01
pveceph init --network 10.0.30.0/24
pveceph mon create      # แล้วรันบน pve02, pve03 ด้วย → 3 monitors
pveceph mgr create

# 📍 รันบน: ทุก node — สร้าง OSD จาก NVMe ทุกลูกที่เตรียมไว้
for d in /dev/nvme2n1 /dev/nvme3n1 /dev/nvme4n1 /dev/nvme5n1; do
  pveceph osd create $d
done

# 📍 รันบน: nuol-pve01 — pool สำหรับ VM disk (replica 3)
pveceph pool create vm-pool --add_storages
ceph -s | grep HEALTH    # ต้อง HEALTH_OK
echo "✅ Ceph พร้อม: $(ceph osd stat)"
```

กติกา Ceph:
- `size=3, min_size=2` เสมอ — node ดับ 1 ระบบยังเขียนได้
- เตือนที่ 70 % ใช้พื้นที่, ห้ามเกิน 80 %

## Step 5 — HA

```bash
# 📍 รันบน: nuol-pve01
# สร้าง HA group ครอบทั้ง 3 node
ha-manager groupadd prod --nodes "nuol-pve01,nuol-pve02,nuol-pve03"
# VM สำคัญ (DNS, LDAP, RADIUS, DB, K8s cp) เพิ่มเข้า HA:
# ha-manager add vm:<vmid> --group prod --state started
echo "✅ HA group พร้อม"
```

- ตั้ง **Start/Shutdown order** ทุก VM ตามลำดับ Phase 1 Chapter 4:
  DNS(1) → DB/LDAP(2) → Identity/RADIUS(3) → K8s(4) → apps(5)
- คู่ HA แอปพลิเคชัน (dns01/02, ldap01/02, rad01/02, lb01/02, k8s-cp01..03)
  ต้อง **anti-affinity**: ปักคนละ node (ใช้ HA group + pin)

## Step 6 — Backup (PBS)

```bash
# 📍 รันบน: nuol-pbs01 (10.0.90.11) — ติดตั้งจาก PBS 3.x ISO
# datastore บน ZFS RAIDZ2 pool
proxmox-backup-manager datastore create main /rpool/datastore

# 📍 รันบน: nuol-pve01 — เพิ่ม PBS เป็น storage
pvesm add pbs pbs-main --server 10.0.90.11 --datastore main \
  --username backup@pbs --fingerprint <PBS_FINGERPRINT>
# Backup job: ทุก VM ทุกวัน 01:00, retention 7 daily / 4 weekly / 6 monthly
echo "✅ PBS เชื่อมแล้ว"
```

- เปิด **verify job** รายสัปดาห์ + **prune/GC** บน PBS
- ทดสอบ **restore จริง** 1 VM ก่อนปิด Phase — backup ที่ไม่เคย restore
  ถือว่าไม่มี backup

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-pve01
pvecm status | grep Quorate                  # Yes
ceph -s | grep -E "HEALTH|osd"               # HEALTH_OK, OSD ครบ
ha-manager status | head                     # quorum OK
# ทดสอบ: สร้าง VM ทดสอบ → live migrate ครบทุก node → backup → restore
# ทดสอบ: ปิด pve03 ทั้งเครื่อง → VM ใน HA ต้องย้ายไป node อื่นเอง
echo "✅ Phase 4 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- root password ทุก PVE node + PBS
- PBS fingerprint, backup user token
- Ceph admin keyring อยู่ที่ `/etc/ceph/` (สำรองไป password manager)

---

## ✅ Checklist ปิด Phase 4

- [ ] Cluster 3 node quorate, เว็บ UI เข้าผ่าน VLAN 10 เท่านั้น
- [ ] Ceph HEALTH_OK, replica 3, ทดสอบดับ 1 node แล้ว I/O ไม่หยุด
- [ ] HA + start order + anti-affinity ครบ
- [ ] Backup ไป PBS สำเร็จ และ **restore ทดสอบผ่านแล้ว**
- [ ] สร้าง VM ทั้งหมดตามคู่มือ **[ขั้นตอนการติดตั้ง VM ทุกตัว](vm-installation.md)**
      (template, spec, VLAN, base config, start order, HA)

→ ต่อไป: [ขั้นตอนการติดตั้ง VM ทุกตัว](vm-installation.md) แล้วจึง
[Phase 5 — Kubernetes](../phase-05-kubernetes/README.md)
