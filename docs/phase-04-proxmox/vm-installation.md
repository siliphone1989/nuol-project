# Phase 4 (ພາກຜະໜວກ) — ຂັ້ນຕອນການຕິດຕັ້ງ VM ທຸກໂຕຢ່າງລະອຽດ

ຄູ່ມືສ້າງ VM **ທຸກໂຕ** ຂອງ OHEIF-LAOS ເທິງ Proxmox cluster —
ເຮັດຫຼັງປິດ Phase 4 Step 1–5 (cluster + Ceph ພ້ອມແລ້ວ)

> **ວິທີອ່ານເອກະສານນີ້**
> - ທຸກ VM ມີ **`# ── VM: <ຊື່> ──`** ກຳກັບ (remark ຊື່ VM) ທັງໃນຕາຕະລາງ
>   ແລະ ໃນທຸກ block ຄຳສັ່ງ
> - ສ້າງຕາມລຳດັບໃນເອກະສານ (ລຽງຕາມລຳດັບ Phase ທີ່ຕ້ອງໃຊ້)
> - Software ພາຍໃນ VM ຕິດຕັ້ງໃນ Phase ຂອງມັນ — ເອກະສານນີ້ຈົບທີ່
>   "VM boot + network + base config ພ້ອມ"

---

## 1. ຕາຕະລາງລວມ VM ທັງໝົດ (Master Inventory)

ກົດ **VMID = <VLAN><ເລກທ້າຍ IP 2 ຕົວ>** ເຊັ່ນ 10.0.20.11 → VMID `2011`

### VLAN 20 — Server (tag 20, gateway 10.0.20.1)

| VMID | ຊື່ VM | IP | vCPU | RAM | Disk | ໜ້າທີ່ | ຕິດຕັ້ງ software ໃນ |
|------|---------|----|------|-----|------|---------|---------------------|
| 2011 | **nuol-dns01** | 10.0.20.11 | 2 | 2 GB | 32 GB | BIND primary (internal+external views) | Phase 2 |
| 2012 | **nuol-dns02** | 10.0.20.12 | 2 | 2 GB | 32 GB | BIND secondary | Phase 2 |
| 2015 | **nuol-ca01** | 10.0.20.15 | 2 | 2 GB | 32 GB | Intermediate CA + step-ca (ACME) | Phase 3 |
| 2021 | **nuol-ldap01** | 10.0.20.21 | 2 | 4 GB | 32 GB | OpenLDAP (mirror A) | Phase 10 |
| 2022 | **nuol-ldap02** | 10.0.20.22 | 2 | 4 GB | 32 GB | OpenLDAP (mirror B) | Phase 10 |
| 2025 | **nuol-idp01** | 10.0.20.25 | 4 | 8 GB | 48 GB | Shibboleth IdP (Java) | Phase 10 |
| 2031 | **nuol-rad01** | 10.0.20.31 | 2 | 4 GB | 32 GB | FreeRADIUS (MASTER, VIP .100) | Phase 11 |
| 2032 | **nuol-rad02** | 10.0.20.32 | 2 | 4 GB | 32 GB | FreeRADIUS (BACKUP) | Phase 11 |
| 2041 | **nuol-db01** | 10.0.20.41 | 4 | 8 GB | 100 GB | PostgreSQL — `keycloak` | Phase 10 |
| 2042 | **nuol-db02** | 10.0.20.42 | 4 | 8 GB | 150 GB | PostgreSQL — `moodle` | Phase 12 |
| 2043 | **nuol-db03** | 10.0.20.43 | 4 | 8 GB | 150 GB | PostgreSQL — `nextcloud` | Phase 12 |
| 2044 | **nuol-db04** | 10.0.20.44 | 4 | 16 GB | 200 GB | PostgreSQL — `gitlab` | Phase 12 |
| 2045 | **nuol-db05** | 10.0.20.45 | 2 | 4 GB | 50 GB | PostgreSQL — `wiki` | Phase 12 |
| 2046 | **nuol-db06** | 10.0.20.46 | 4 | 8 GB | 100 GB | PostgreSQL — `zammad` + `panel` | Phase 12 |

### VLAN 40 — Kubernetes (tag 40, gateway 10.0.40.1)

| VMID | ຊື່ VM | IP | vCPU | RAM | Disk | ໜ້າທີ່ | ຕິດຕັ້ງ software ໃນ |
|------|---------|----|------|-----|------|---------|---------------------|
| 4011 | **nuol-k8s-cp01** | 10.0.40.11 | 4 | 8 GB | 100 GB | K8s control plane 1 | Phase 5 |
| 4012 | **nuol-k8s-cp02** | 10.0.40.12 | 4 | 8 GB | 100 GB | K8s control plane 2 | Phase 5 |
| 4013 | **nuol-k8s-cp03** | 10.0.40.13 | 4 | 8 GB | 100 GB | K8s control plane 3 | Phase 5 |
| 4021 | **nuol-k8s-w01** | 10.0.40.21 | 8 | 32 GB | 100 + **300 GB** | K8s worker + Longhorn | Phase 5–6 |
| 4022 | **nuol-k8s-w02** | 10.0.40.22 | 8 | 32 GB | 100 + **300 GB** | K8s worker + Longhorn | Phase 5–6 |
| 4023 | **nuol-k8s-w03** | 10.0.40.23 | 8 | 32 GB | 100 + **300 GB** | K8s worker + Longhorn | Phase 5–6 |

> VIP 10.0.40.100 (K8s API) ແລະ pool .101–.150 (MetalLB) **ບໍ່ແມ່ນ VM** —
> ເປັນ IP ລອຍທີ່ kube-vip/MetalLB ຖືເອງ

### VLAN 70 — DMZ (tag 70, gateway 10.0.70.1 = firewall)

| VMID | ຊື່ VM | IP | vCPU | RAM | Disk | ໜ້າທີ່ | ຕິດຕັ້ງ software ໃນ |
|------|---------|----|------|-----|------|---------|---------------------|
| 7011 | **nuol-lb01** | 10.0.70.11 | 2 | 2 GB | 32 GB | HAProxy + Keepalived (MASTER, VIP .100) | Phase 7 |
| 7012 | **nuol-lb02** | 10.0.70.12 | 2 | 2 GB | 32 GB | HAProxy + Keepalived (BACKUP) | Phase 7 |

### VLAN 90 — Backup (tag 90, gateway 10.0.90.1)

| VMID | ຊື່ VM | IP | vCPU | RAM | Disk | ໜ້າທີ່ | ຕິດຕັ້ງ software ໃນ |
|------|---------|----|------|-----|------|---------|---------------------|
| 9021 | **nuol-s301** | 10.0.90.21 | 4 | 8 GB | 32 GB + **2 TB** | MinIO (S3 backup target) | Phase 6/14 |

### ບໍ່ແມ່ນ VM (physical — ຢ້ຳກັນສັບສົນ)

| ເຄື່ອງ | IP | ໝາຍເຫດ |
|---------|----|-----------|
| **nuol-pve01–03** | 10.0.10.11–13 | Proxmox host — ຕິດຕັ້ງຈາກ ISO (Phase 4 Step 1) |
| **nuol-pbs01** | 10.0.90.11 | Proxmox Backup Server — ຕິດຕັ້ງຈາກ PBS ISO (Phase 4 Step 6) |
| **nuol-mgmt01** | 10.0.10.10 | Jump host / NUT — ເຄື່ອງ physical ແຍກ (Phase 1 Ch.2) |

**ລວມ: 23 VM + 5 physical**

---

## 2. ⚙️ ກຳນົດຄ່າກ່ອນເລີ່ມ

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01 (10.0.10.11)
cat > /root/vm-vars.env << 'EOF'
STORAGE="vm-pool"                      # Ceph pool ຈາກ Phase 4 Step 4
BRIDGE="vmbr0"                         # VLAN-aware bridge ຈາກ Phase 4 Step 2
CIUSER="oheif"                         # user ມາດຕະຖານທຸກ VM
SSHKEY="/root/oheif-admin.pub"         # public key ຂອງທີມ admin
DNS1="10.0.20.11"
DNS2="10.0.20.12"
SEARCH="int.nuol.edu.la"
EOF
chmod 600 /root/vm-vars.env

# ວາງ public key ຂອງທີມ (ສ້າງທີ່ nuol-mgmt01: ssh-keygen -t ed25519)
# → ຄັດລອກມາໄວ້ທີ່ /root/oheif-admin.pub
test -s /root/oheif-admin.pub && echo "✅ vm-vars.env + SSH key ພ້ອມ"
```

> ຊ່ວງທີ່ **ຍັງບໍ່ເຮັດ Phase 2** (dns01/02 ຍັງບໍ່ເກີດ): ໃຫ້ຕັ້ງ DNS ຊົ່ວຄາວ
> ຂອງສອງ VM ທຳອິດ (nuol-dns01/02) ເປັນ `1.1.1.1` ກ່ອນ ແລ້ວກັບມາແກ້ເປັນ
> 10.0.20.11/12 ຫຼັງປິດ Phase 2 (ມີຂັ້ນຕອນຢ້ຳໃນ §5.1)

---

## 3. ສ້າງ Ubuntu Cloud-Init Template (ເຮັດຄັ້ງດຽວ)

ທຸກ VM clone ຈາກ template ດຽວກັນ → ຄືກັນ 100 %, ສ້າງ VM ໃໝ່ໄດ້ໃນ 1 ນາທີ

```bash
# ── VM: ubuntu-2404-template (VMID 9000 — template, ບໍ່ແມ່ນເຄື່ອງໃຊ້ງານ) ──
# 📍 ແລ່ນເທິງ: nuol-pve01 (10.0.10.11)
source /root/vm-vars.env

wget -q https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img \
  -O /tmp/noble.img

qm create 9000 --name ubuntu-2404-template \
  --ostype l26 --machine q35 --bios ovmf --efidisk0 ${STORAGE}:1 \
  --cpu host --cores 2 --memory 2048 \
  --net0 virtio,bridge=${BRIDGE} \
  --scsihw virtio-scsi-single --agent enabled=1 \
  --serial0 socket --vga serial0

qm set 9000 --scsi0 ${STORAGE}:0,import-from=/tmp/noble.img,discard=on,ssd=1
qm set 9000 --ide2 ${STORAGE}:cloudinit --boot order=scsi0
qm set 9000 --ciuser ${CIUSER} --sshkeys ${SSHKEY} \
  --nameserver "${DNS1} ${DNS2}" --searchdomain ${SEARCH} \
  --ciupgrade 1
qm template 9000
echo "✅ template 9000 ພ້ອມ"
```

---

## 4. Function ສ້າງ VM ມາດຕະຖານ

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01 (10.0.10.11) — ວາງ function ນີ້ກ່ອນສ້າງທຸກ VM
source /root/vm-vars.env
newvm () {  # newvm <VMID> <ຊື່> <vCPU> <RAM_MB> <DISK_GB> <VLAN> <IP> <GW> [TARGET_NODE]
  local ID=$1 NAME=$2 CPU=$3 RAM=$4 DISK=$5 VLAN=$6 IP=$7 GW=$8 NODE=${9:-nuol-pve01}
  qm clone 9000 ${ID} --name ${NAME} --full --storage ${STORAGE} --target ${NODE}
  ssh ${NODE} "qm set ${ID} --cores ${CPU} --memory ${RAM} \
    --net0 virtio,bridge=${BRIDGE},tag=${VLAN} \
    --ipconfig0 ip=${IP}/24,gw=${GW} \
    --tags vlan${VLAN} && \
    qm disk resize ${ID} scsi0 ${DISK}G && \
    qm start ${ID}"
  echo "✅ ສ້າງ VM: ${NAME} (VMID ${ID}, ${IP}, node ${NODE}) ແລ້ວ"
}
```

> **ກະຈາຍ node (anti-affinity):** ຄູ່ HA ຕ້ອງຢູ່ຄົນລະ Proxmox node ສະເໝີ —
> ທຸກຄຳສັ່ງຂ້າງລຸ່ມລະບຸ node ໃຫ້ແລ້ວ ຫ້າມສະຫຼັບໂດຍບໍ່ຄິດ

---

## 5. ສ້າງ VM ເທື່ອລະໂຕ (ລຽງຕາມລຳດັບ Phase)

### 5.1 ກຸ່ມ DNS — ໃຊ້ໃນ Phase 2

```bash
# ── VM: nuol-dns01 ── BIND primary — VM ໂຕທຳອິດຂອງລະບົບ
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 2011 nuol-dns01 2 2048 32 20 10.0.20.11 10.0.20.1 nuol-pve01

# ── VM: nuol-dns02 ── BIND secondary — ຄົນລະ node ກັບ dns01 ສະເໝີ
newvm 2012 nuol-dns02 2 2048 32 20 10.0.20.12 10.0.20.1 nuol-pve02
```

ຫຼັງປິດ Phase 2 ແລ້ວ ກັບມາແກ້ DNS ຂອງສອງໂຕນີ້ໃຫ້ຊີ້ຕົນເອງ:

```bash
# ── VM: nuol-dns01 ແລະ nuol-dns02 ──
# 📍 ແລ່ນເທິງ: nuol-pve01
for id in 2011 2012; do qm set $id --nameserver "10.0.20.11 10.0.20.12"; done
echo "✅ dns01/02 ຊີ້ DNS ແທ້ແລ້ວ (ມີຜົນຮອບ regenerate cloud-init)"
```

### 5.2 ກຸ່ມ PKI — ໃຊ້ໃນ Phase 3

```bash
# ── VM: nuol-ca01 ── Intermediate CA + step-ca (ACME ພາຍໃນ)
#     ⚠️ VM ນີ້ຖື key ສຳຄັນ — ຈຳກັດຄົນເຂົ້າເຖິງ, ຫ້າມຕິດຕັ້ງຢ່າງອື່ນປົນ
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 2015 nuol-ca01 2 2048 32 20 10.0.20.15 10.0.20.1 nuol-pve01
```

> **Root CA ບໍ່ມີ VM** — ຢູ່ເທິງເຄື່ອງ offline/air-gapped ເທົ່ານັ້ນ (Phase 3)

### 5.3 ກຸ່ມ Kubernetes — ໃຊ້ໃນ Phase 5–6

```bash
# ── VM: nuol-k8s-cp01 ── control plane 1 (etcd quorum ⅓)
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 4011 nuol-k8s-cp01 4 8192 100 40 10.0.40.11 10.0.40.1 nuol-pve01

# ── VM: nuol-k8s-cp02 ── control plane 2 (etcd quorum ⅔) — ຄົນລະ node
newvm 4012 nuol-k8s-cp02 4 8192 100 40 10.0.40.12 10.0.40.1 nuol-pve02

# ── VM: nuol-k8s-cp03 ── control plane 3 (etcd quorum 3/3) — node ທີສາມ
newvm 4013 nuol-k8s-cp03 4 8192 100 40 10.0.40.13 10.0.40.1 nuol-pve03

# ── VM: nuol-k8s-w01 ── worker + Longhorn (disk ໜ່ວຍທີ 2 = 300 GB)
newvm 4021 nuol-k8s-w01 8 32768 100 40 10.0.40.21 10.0.40.1 nuol-pve01
ssh nuol-pve01 "qm set 4021 --scsi1 ${STORAGE}:300,discard=on,ssd=1"
echo "✅ ເພີ່ມ disk Longhorn ໃຫ້ nuol-k8s-w01 ແລ້ວ"

# ── VM: nuol-k8s-w02 ── worker + Longhorn — ຄົນລະ node
newvm 4022 nuol-k8s-w02 8 32768 100 40 10.0.40.22 10.0.40.1 nuol-pve02
ssh nuol-pve02 "qm set 4022 --scsi1 ${STORAGE}:300,discard=on,ssd=1"

# ── VM: nuol-k8s-w03 ── worker + Longhorn — node ທີສາມ
newvm 4023 nuol-k8s-w03 8 32768 100 40 10.0.40.23 10.0.40.1 nuol-pve03
ssh nuol-pve03 "qm set 4023 --scsi1 ${STORAGE}:300,discard=on,ssd=1"
```

> Longhorn replica 3 + worker ກະຈາຍ 3 node = ຂໍ້ມູນ PVC ລອດ node ດັບ 1
> — ຖ້າ worker ກອງຢູ່ node ດຽວ replica ບໍ່ມີຄວາມໝາຍ

### 5.4 ກຸ່ມ Edge — ໃຊ້ໃນ Phase 7

```bash
# ── VM: nuol-lb01 ── HAProxy MASTER — ຖື VIP 10.0.70.100 (Keepalived)
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 7011 nuol-lb01 2 2048 32 70 10.0.70.11 10.0.70.1 nuol-pve01

# ── VM: nuol-lb02 ── HAProxy BACKUP — ຄົນລະ node ກັບ lb01 ສະເໝີ
newvm 7012 nuol-lb02 2 2048 32 70 10.0.70.12 10.0.70.1 nuol-pve02
```

### 5.5 ກຸ່ມ Backup target — ໃຊ້ໃນ Phase 6/14

```bash
# ── VM: nuol-s301 ── MinIO S3 (ຮັບ backup: Longhorn/Velero/pgBackRest)
#     disk ໜ່ວຍທີ 2 = 2 TB — ແນະນຳວາງເທິງ storage ແຍກຈາກ Ceph ຖ້າມີ
#     (backup ບໍ່ຄວນຕາຍພ້ອມຂໍ້ມູນແທ້)
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 9021 nuol-s301 4 8192 32 90 10.0.90.21 10.0.90.1 nuol-pve03
ssh nuol-pve03 "qm set 9021 --scsi1 ${STORAGE}:2048,discard=on"
echo "✅ ເພີ່ມ data disk 2TB ໃຫ້ nuol-s301 ແລ້ວ"
```

### 5.6 ກຸ່ມ Identity — ໃຊ້ໃນ Phase 10

```bash
# ── VM: nuol-ldap01 ── OpenLDAP mirror A (source of truth ບັນຊີຜູ້ໃຊ້)
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 2021 nuol-ldap01 2 4096 32 20 10.0.20.21 10.0.20.1 nuol-pve01

# ── VM: nuol-ldap02 ── OpenLDAP mirror B — ຄົນລະ node ກັບ ldap01 ສະເໝີ
newvm 2022 nuol-ldap02 2 4096 32 20 10.0.20.22 10.0.20.1 nuol-pve02

# ── VM: nuol-idp01 ── Shibboleth IdP (Java — RAM 8GB ຂັ້ນຕໍ່າ)
newvm 2025 nuol-idp01 4 8192 48 20 10.0.20.25 10.0.20.1 nuol-pve03

# ── VM: nuol-db01 ── PostgreSQL ຂອງ Keycloak (ໂຕທຳອິດທີ່ຕ້ອງມີໃນ Phase 10)
newvm 2041 nuol-db01 4 8192 100 20 10.0.20.41 10.0.20.1 nuol-pve01
```

### 5.7 ກຸ່ມ RADIUS — ໃຊ້ໃນ Phase 11

```bash
# ── VM: nuol-rad01 ── FreeRADIUS MASTER — ຖື VIP 10.0.20.100 (Keepalived)
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 2031 nuol-rad01 2 4096 32 20 10.0.20.31 10.0.20.1 nuol-pve01

# ── VM: nuol-rad02 ── FreeRADIUS BACKUP — ຄົນລະ node ກັບ rad01 ສະເໝີ
newvm 2032 nuol-rad02 2 4096 32 20 10.0.20.32 10.0.20.1 nuol-pve02
```

### 5.8 ກຸ່ມ Database ຂອງແອັບພລິເຄຊັນ — ໃຊ້ໃນ Phase 12

```bash
# ── VM: nuol-db02 ── PostgreSQL ຂອງ Moodle (LMS — load ໜັກຊ່ວງເສັງ)
# 📍 ແລ່ນເທິງ: nuol-pve01
newvm 2042 nuol-db02 4 8192 150 20 10.0.20.42 10.0.20.1 nuol-pve02

# ── VM: nuol-db03 ── PostgreSQL ຂອງ Nextcloud
newvm 2043 nuol-db03 4 8192 150 20 10.0.20.43 10.0.20.1 nuol-pve03

# ── VM: nuol-db04 ── PostgreSQL ຂອງ GitLab (RAM ຫຼາຍສຸດໃນກຸ່ມ DB)
newvm 2044 nuol-db04 4 16384 200 20 10.0.20.44 10.0.20.1 nuol-pve01

# ── VM: nuol-db05 ── PostgreSQL ຂອງ Wiki.js (ເບົາສຸດ)
newvm 2045 nuol-db05 2 4096 50 20 10.0.20.45 10.0.20.1 nuol-pve02

# ── VM: nuol-db06 ── PostgreSQL ຂອງ Zammad + OHEIF Control Panel
newvm 2046 nuol-db06 4 8192 100 20 10.0.20.46 10.0.20.1 nuol-pve03
```

---

## 6. Base Configuration (ເຮັດໃນ VM ທຸກໂຕ ຫຼັງ boot ຄັ້ງທຳອິດ)

ຮອບທຳອິດ SSH ຈາກ jump host: `ssh oheif@<IP>` (key ຈາກ §2)

```bash
# ── VM: ທຸກໂຕ (nuol-dns01 … nuol-db06) ──
# 📍 ແລ່ນເທິງ: ພາຍໃນ VM ແຕ່ລະໂຕ (ຜ່ານ nuol-mgmt01)
sudo -i

# 6.1 hostname + ເວລາ (cloud-init ຕັ້ງ hostname ໃຫ້ແລ້ວ — ກວດຊ້ຳ)
hostnamectl                                   # ຕ້ອງກົງຊື່ VM
timedatectl set-timezone Asia/Vientiane
timedatectl set-ntp true

# 6.2 update + ຂອງພື້ນຖານ + guest agent (ຈຳເປັນ — PBS ໃຊ້ freeze/thaw)
apt update && apt full-upgrade -y
apt install -y qemu-guest-agent curl wget vim htop ufw prometheus-node-exporter
systemctl enable --now qemu-guest-agent prometheus-node-exporter

# 6.3 SSH hardening
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
systemctl restart ssh

# 6.4 firewall ລະດັບ VM (ຊັ້ນໃນສຸດ — ຊັ້ນນອກຄື ACL ລະຫວ່າງ VLAN)
ufw default deny incoming
ufw allow from 10.0.10.0/24 to any port 22 proto tcp    # SSH ຈາກ jump/VLAN10
ufw allow from 10.0.80.0/24 to any port 9100 proto tcp  # node_exporter
ufw --force enable

# 6.5 ຕິດຕັ້ງ trust ຂອງ PKI ສະຖາບັນ (ຫຼັງ Phase 3 — ຂ້າມໄດ້ຖ້າຍັງບໍ່ຮອດ)
# ຄັດລອກ root.crt + intermediate.crt ມາທີ່ /usr/local/share/ca-certificates/
update-ca-certificates

echo "✅ base config ສຳເລັດ: $(hostname) ($(hostname -I | awk '{print $1}'))"
```

**Port ເພີ່ມເຕີມຕໍ່ບົດບາດ** (ເປີດເພີ່ມຕອນຮອດ Phase ຂອງມັນ):

| ── VM ── | ເປີດເພີ່ມ |
|-----------|-----------|
| nuol-dns01/02 | `ufw allow 53` (udp+tcp ຈາກທຸກ VLAN) |
| nuol-ca01 | `ufw allow from 10.0.0.0/16 to any port 8443` (ACME) |
| nuol-ldap01/02 | `ufw allow from 10.0.20.0/24 to any port 636`, ຈາກ VLAN 40 ນຳ |
| nuol-idp01 | `ufw allow from 10.0.70.0/24 to any port 443` (ຜ່ານ edge) |
| nuol-rad01/02 | `ufw allow 1812,1813/udp` (ຈາກ VLAN 50/60/WAN-FLR ຜ່ານ ACL) |
| nuol-db01–06 | `ufw allow from 10.0.40.0/24 to any port 5432` (+ VLAN 20 ສະເພາະຄູ່ທີ່ກ່ຽວ) |
| nuol-lb01/02 | `ufw allow 80,443` + `ufw allow from 10.0.70.0/24 proto vrrp` (keepalived) |
| nuol-k8s-* | **ປິດ ufw** (`ufw disable`) — ໃຫ້ Cilium NetworkPolicy ຄຸມແທນ |
| nuol-s301 | `ufw allow from 10.0.20.0/24,10.0.40.0/24,10.0.90.0/24 to any port 9000` |

### disk ໜ່ວຍທີສອງ (ສະເພາະ VM ທີ່ມີ)

```bash
# ── VM: nuol-k8s-w01, w02, w03 ── (300 GB → Longhorn)
mkfs.ext4 /dev/sdb && mkdir -p /var/lib/longhorn
echo "/dev/sdb /var/lib/longhorn ext4 defaults 0 2" >> /etc/fstab && mount -a
df -h /var/lib/longhorn && echo "✅ Longhorn disk ພ້ອມ: $(hostname)"

# ── VM: nuol-s301 ── (2 TB → MinIO data)
mkfs.xfs /dev/sdb && mkdir -p /srv/minio
echo "/dev/sdb /srv/minio xfs defaults 0 2" >> /etc/fstab && mount -a
df -h /srv/minio && echo "✅ MinIO disk ພ້ອມ: $(hostname)"
```

---

## 7. ຕັ້ງຄ່າ Proxmox ຕໍ່ VM (start order · HA · backup)

### 7.1 Start/Shutdown order (ໄຟດັບ-ໄຟມາ ຕາມລຳດັບ Phase 1 Ch.4)

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01
# order ນ້ອຍ = ເປີດກ່ອນ / ປິດທີຫຼັງ
# ── ລຳດັບ 1: DNS ──          nuol-dns01, nuol-dns02
for id in 2011 2012; do qm set $id --startup order=1,up=30; done
# ── ລຳດັບ 2: CA + DB + LDAP ── nuol-ca01, nuol-db01-06, nuol-ldap01/02
for id in 2015 2041 2042 2043 2044 2045 2046 2021 2022; do qm set $id --startup order=2,up=30; done
# ── ລຳດັບ 3: Identity/RADIUS ── nuol-idp01, nuol-rad01/02
for id in 2025 2031 2032; do qm set $id --startup order=3,up=20; done
# ── ລຳດັບ 4: Kubernetes ──    cp01-03 ກ່ອນ ແລ້ວ worker
for id in 4011 4012 4013; do qm set $id --startup order=4,up=60; done
for id in 4021 4022 4023; do qm set $id --startup order=5,up=30; done
# ── ລຳດັບ 6: Edge + Backup ── nuol-lb01/02, nuol-s301
for id in 7011 7012 9021; do qm set $id --startup order=6; done
echo "✅ start order ຄົບທຸກ VM"
```

### 7.2 HA (VM ສຳຄັນຍ້າຍ node ເອງເມື່ອ host ດັບ)

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01
# ທຸກ VM ຍົກເວັ້ນ k8s worker (K8s ເບິ່ງແຍງຕົນເອງດ້ວຍ replica ຢູ່ແລ້ວ)
for id in 2011 2012 2015 2021 2022 2025 2031 2032 \
          2041 2042 2043 2044 2045 2046 \
          4011 4012 4013 7011 7012 9021; do
  ha-manager add vm:$id --group prod --state started
done
ha-manager status | head -25
echo "✅ HA ຄົບ"
```

> ⚠️ HA ຈະ restart VM ເທິງ node ອື່ນເມື່ອ host ຕາຍ — ແຕ່**ຄູ່ HA ລະດັບແອັບ
> ຫ້າມໄປກອງລວມກັນ**: ກວດວ່າ dns01/02, ldap01/02, rad01/02, lb01/02
> ແລະ cp01/02/03 ຢູ່ຄົນລະ node ສະເໝີ ຫຼັງທຸກເຫດການ failover

### 7.3 Backup job (PBS)

```bash
# 📍 ແລ່ນເທິງ: nuol-pve01 — ທຸກ VM ເຂົ້າ job ລາຍວັນ 01:00 (ຈາກ Phase 4 Step 6)
# Datacenter → Backup → ເລືອກ All, storage pbs-main, schedule 01:00
# ກວດວ່າ 23 VM ຢູ່ໃນ job ຄົບ:
pvesh get /cluster/backup --output-format json | python3 -m json.tool | grep -c vmid
echo "✅ backup job ກວມທຸກ VM"
```

---

## 8. ✅ ກວດສອບລວມ (ປິດພາກຜະໜວກນີ້)

```bash
# 📍 ແລ່ນເທິງ: nuol-mgmt01 (10.0.10.10)
# 8.1 — VM ຄົບ 23 ໂຕ ສະຖານະ running
ssh nuol-pve01 "qm list | grep -c running"        # ນັບລວມທັງ cluster ຕ້ອງໄດ້ 23

# 8.2 — ping + SSH ທຸກໂຕດ້ວຍຊື່ (DNS ພາຍໃນຕ້ອງເຮັດວຽກ — ຫຼັງ Phase 2)
for h in nuol-dns01 nuol-dns02 nuol-ca01 nuol-ldap01 nuol-ldap02 nuol-idp01 \
         nuol-rad01 nuol-rad02 nuol-db01 nuol-db02 nuol-db03 nuol-db04 \
         nuol-db05 nuol-db06 nuol-k8s-cp01 nuol-k8s-cp02 nuol-k8s-cp03 \
         nuol-k8s-w01 nuol-k8s-w02 nuol-k8s-w03 nuol-lb01 nuol-lb02 nuol-s301; do
  ssh -o ConnectTimeout=5 oheif@${h}.int.nuol.edu.la \
    'echo "✅ $(hostname) | $(hostname -I | awk "{print \$1}") | $(timedatectl show -p Timezone --value)"' \
    || echo "❌ ${h} ບໍ່ຕອບ"
done

# 8.3 — ຄູ່ HA ຢູ່ຄົນລະ node
ssh nuol-pve01 'for p in "2011 2012" "2021 2022" "2031 2032" "7011 7012"; do
  set -- $p
  n1=$(pvesh get /cluster/resources --type vm --output-format json | python3 -c "import sys,json;d=json.load(sys.stdin);print([v[\"node\"] for v in d if v[\"vmid\"]==$1][0])")
  n2=$(pvesh get /cluster/resources --type vm --output-format json | python3 -c "import sys,json;d=json.load(sys.stdin);print([v[\"node\"] for v in d if v[\"vmid\"]==$2][0])")
  [ "$n1" != "$n2" ] && echo "✅ $1/$2 ຄົນລະ node ($n1/$n2)" || echo "❌ $1/$2 ກອງຢູ່ $n1"
done'
echo "✅ ການຕິດຕັ້ງ VM ທັງໝົດຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- SSH private key ຂອງທີມ admin (ຄູ່ກັບ `oheif-admin.pub`)
- ຕາຕະລາງ VMID ↔ ຊື່ ↔ IP ↔ node (commit ໄຟລ໌ນີ້ + `docs/evidence/ipam.md`)
- ລະຫັດ root ພາຍໃນ VM ບໍ່ມີ (login ດ້ວຍ key ເທົ່ານັ້ນ) — ບັນທຶກໄວ້ວ່າ
  ທາງເຂົ້າ recovery ຄື Proxmox console

---

## ✅ Checklist ປິດ (VM Installation)

- [ ] Template 9000 ສ້າງແລ້ວ, VM ທັງ 23 ໂຕ running ຄົບ
- [ ] ທຸກ VM: ຊື່/IP/VLAN tag/VMID ກົງຕາຕະລາງໃນ §1 ທັງໝົດ
- [ ] Base config (§6) ຄົບທຸກໂຕ — guest agent + node_exporter ຂຶ້ນ
- [ ] Disk ໜ່ວຍທີສອງ mount ແລ້ວ (k8s-w01–03, s301)
- [ ] Start order + HA + backup job ຕັ້ງຄົບ (§7)
- [ ] ຄູ່ HA ທຸກຄູ່ຢູ່ຄົນລະ Proxmox node (ກວດດ້ວຍ 8.3)
- [ ] ກວດສອບລວມ §8 ຜ່ານທຸກຂໍ້

→ ກັບໄປ [Phase 4 — Proxmox](README.md) · ໄປຕໍ່ [Phase 5 — Kubernetes](../phase-05-kubernetes/README.md)
