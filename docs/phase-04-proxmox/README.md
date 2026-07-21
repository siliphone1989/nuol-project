# Phase 4 — Proxmox

ຕິດຕັ້ງ **Cluster · Storage · Ceph · HA · Backup** ເທິງເຄື່ອງ pve01–03

## Prerequisites

- Phase 1: network/VLAN ພ້ອມ, ເຄື່ອງຜ່ານ burn-in
- Phase 2: DNS resolve `*.int.nuol.edu.la` ໄດ້
- Phase 3: Root/Intermediate cert ພ້ອມແຈກ

## Step 1 — ຕິດຕັ້ງ Proxmox VE (ທັງ 3 ເຄື່ອງ)

- Boot ຈາກ Proxmox VE 8.x ISO
- OS disk: ZFS RAID1 ເທິງ NVMe ຄູ່ທຳອິດ (**ຢ່າແຕະ disk OSD**)
- Management IP: `10.0.10.11–13/24`, gateway `10.0.10.1`, DNS `10.0.20.11`
- FQDN: `nuol-pve01.int.nuol.edu.la` (02, 03 ຕາມລຳດັບ)

ຫຼັງຕິດຕັ້ງທຸກເຄື່ອງ:

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01..03
# ປິດ enterprise repo, ເປີດ no-subscription
sed -i 's/^deb/#deb/' /etc/apt/sources.list.d/pve-enterprise.list
echo "deb http://download.proxmox.com/debian/pve bookworm pve-no-subscription" \
  > /etc/apt/sources.list.d/pve-no-sub.list
apt update && apt full-upgrade -y
timedatectl set-timezone Asia/Vientiane
echo "✅ base ພ້ອມ: $(hostname)"
```

## Step 2 — Network ເທິງ PVE

ທຸກ node ຕັ້ງຄືກັນ (`/etc/network/interfaces`):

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

auto vmbr0                   # VLAN-aware bridge ສຳລັບ VM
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

VM ທຸກໂຕສຽບ `vmbr0` + ໃສ່ **VLAN tag** ຕາມ subnet ທີ່ຕ້ອງຢູ່

## Step 3 — Cluster

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01 (10.0.10.11)
pvecm create nuol-cluster
# 📍 ແລ່ນເທິງ: nuol-pve02, nuol-pve03
pvecm add 10.0.10.11
# 📍 ກວດເທິງເຄື່ອງໃດກໍໄດ້
pvecm status | grep -E "Nodes|Quorate"    # Nodes: 3, Quorate: Yes
echo "✅ cluster 3 node quorate"
```

## Step 4 — Ceph (Storage)

```bash
# 📍 ແລ່ນເທິງ: ທຸກ node
pveceph install --repository no-subscription

# 📍 ແລ່ນເທິງ: nuol-pve01
pveceph init --network 10.0.30.0/24
pveceph mon create      # ແລ້ວແລ່ນເທິງ pve02, pve03 ນຳ → 3 monitors
pveceph mgr create

# 📍 ແລ່ນເທິງ: ທຸກ node — ສ້າງ OSD ຈາກ NVMe ທຸກໜ່ວຍທີ່ກຽມໄວ້
for d in /dev/nvme2n1 /dev/nvme3n1 /dev/nvme4n1 /dev/nvme5n1; do
  pveceph osd create $d
done

# 📍 ແລ່ນເທິງ: nuol-pve01 — pool ສຳລັບ VM disk (replica 3)
pveceph pool create vm-pool --add_storages
ceph -s | grep HEALTH    # ຕ້ອງ HEALTH_OK
echo "✅ Ceph ພ້ອມ: $(ceph osd stat)"
```

ກົດ Ceph:
- `size=3, min_size=2` ສະເໝີ — node ດັບ 1 ລະບົບຍັງຂຽນໄດ້
- ເຕືອນທີ່ 70 % ການໃຊ້ພື້ນທີ່, ຫ້າມເກີນ 80 %

## Step 5 — HA

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01
# ສ້າງ HA group ຄອບທັງ 3 node
ha-manager groupadd prod --nodes "nuol-pve01,nuol-pve02,nuol-pve03"
# VM ສຳຄັນ (DNS, LDAP, RADIUS, DB, K8s cp) ເພີ່ມເຂົ້າ HA:
# ha-manager add vm:<vmid> --group prod --state started
echo "✅ HA group ພ້ອມ"
```

- ຕັ້ງ **Start/Shutdown order** ທຸກ VM ຕາມລຳດັບ Phase 1 Chapter 4:
  DNS(1) → DB/LDAP(2) → Identity/RADIUS(3) → K8s(4) → apps(5)
- ຄູ່ HA ຂອງແອັບພລິເຄຊັນ (dns01/02, ldap01/02, rad01/02, lb01/02, k8s-cp01..03)
  ຕ້ອງ **anti-affinity**: ປັກຄົນລະ node (ໃຊ້ HA group + pin)

## Step 6 — Backup (PBS)

```bash
# 📍 ແລ່ນເທິງ: nuol-pbs01 (10.0.90.11) — ຕິດຕັ້ງຈາກ PBS 3.x ISO
# datastore ເທິງ ZFS RAIDZ2 pool
proxmox-backup-manager datastore create main /rpool/datastore

# 📍 ແລ່ນເທິງ: nuol-pve01 — ເພີ່ມ PBS ເປັນ storage
pvesm add pbs pbs-main --server 10.0.90.11 --datastore main \
  --username backup@pbs --fingerprint <PBS_FINGERPRINT>
# Backup job: ທຸກ VM ທຸກມື້ 01:00, retention 7 daily / 4 weekly / 6 monthly
echo "✅ PBS ເຊື່ອມແລ້ວ"
```

- ເປີດ **verify job** ລາຍອາທິດ + **prune/GC** ເທິງ PBS
- ທົດສອບ **restore ແທ້** 1 VM ກ່ອນປິດ Phase — backup ທີ່ບໍ່ເຄີຍ restore
  ຖືວ່າບໍ່ມີ backup

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01
pvecm status | grep Quorate                  # Yes
ceph -s | grep -E "HEALTH|osd"               # HEALTH_OK, OSD ຄົບ
ha-manager status | head                     # quorum OK
# ທົດສອບ: ສ້າງ VM ທົດສອບ → live migrate ຄົບທຸກ node → backup → restore
# ທົດສອບ: ປິດ pve03 ທັງເຄື່ອງ → VM ໃນ HA ຕ້ອງຍ້າຍໄປ node ອື່ນເອງ
echo "✅ Phase 4 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- root password ທຸກ PVE node + PBS
- PBS fingerprint, backup user token
- Ceph admin keyring ຢູ່ທີ່ `/etc/ceph/` (ສຳຮອງໄປ password manager)

---

## ✅ Checklist ປິດ Phase 4

- [ ] Cluster 3 node quorate, web UI ເຂົ້າຜ່ານ VLAN 10 ເທົ່ານັ້ນ
- [ ] Ceph HEALTH_OK, replica 3, ທົດສອບດັບ 1 node ແລ້ວ I/O ບໍ່ຢຸດ
- [ ] HA + start order + anti-affinity ຄົບ
- [ ] Backup ໄປ PBS ສຳເລັດ ແລະ **restore ທົດສອບຜ່ານແລ້ວ**
- [ ] ສ້າງ VM ທັງໝົດຕາມຄູ່ມື **[ຂັ້ນຕອນການຕິດຕັ້ງ VM ທຸກໂຕ](vm-installation.md)**
      (template, spec, VLAN, base config, start order, HA)

→ ຕໍ່ໄປ: [ຂັ້ນຕອນການຕິດຕັ້ງ VM ທຸກໂຕ](vm-installation.md) ແລ້ວຈຶ່ງ
[Phase 5 — Kubernetes](../phase-05-kubernetes/README.md)
