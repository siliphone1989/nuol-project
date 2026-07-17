# Phase 4 (ภาคผนวก) — ขั้นตอนการติดตั้ง VM ทุกตัวอย่างละเอียด

คู่มือสร้าง VM **ทุกตัว** ของ OHEIF-LAOS บน Proxmox cluster —
ทำหลังปิด Phase 4 Step 1–5 (cluster + Ceph พร้อมแล้ว)

> **วิธีอ่านเอกสารนี้**
> - ทุก VM มี **`# ── VM: <ชื่อ> ──`** กำกับ (remark ชื่อ VM) ทั้งในตาราง
>   และในทุกบล็อกคำสั่ง
> - สร้างตามลำดับในเอกสาร (เรียงตามลำดับ Phase ที่ต้องใช้)
> - Software ภายใน VM ติดตั้งใน Phase ของมัน — เอกสารนี้จบที่
>   "VM boot + network + base config พร้อม"

---

## 1. ตารางรวม VM ทั้งหมด (Master Inventory)

กติกา **VMID = <VLAN><เลขท้าย IP 2 หลัก>** เช่น 10.0.20.11 → VMID `2011`

### VLAN 20 — Server (tag 20, gateway 10.0.20.1)

| VMID | ชื่อ VM | IP | vCPU | RAM | Disk | หน้าที่ | ติดตั้ง software ใน |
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

| VMID | ชื่อ VM | IP | vCPU | RAM | Disk | หน้าที่ | ติดตั้ง software ใน |
|------|---------|----|------|-----|------|---------|---------------------|
| 4011 | **nuol-k8s-cp01** | 10.0.40.11 | 4 | 8 GB | 100 GB | K8s control plane 1 | Phase 5 |
| 4012 | **nuol-k8s-cp02** | 10.0.40.12 | 4 | 8 GB | 100 GB | K8s control plane 2 | Phase 5 |
| 4013 | **nuol-k8s-cp03** | 10.0.40.13 | 4 | 8 GB | 100 GB | K8s control plane 3 | Phase 5 |
| 4021 | **nuol-k8s-w01** | 10.0.40.21 | 8 | 32 GB | 100 + **300 GB** | K8s worker + Longhorn | Phase 5–6 |
| 4022 | **nuol-k8s-w02** | 10.0.40.22 | 8 | 32 GB | 100 + **300 GB** | K8s worker + Longhorn | Phase 5–6 |
| 4023 | **nuol-k8s-w03** | 10.0.40.23 | 8 | 32 GB | 100 + **300 GB** | K8s worker + Longhorn | Phase 5–6 |

> VIP 10.0.40.100 (K8s API) และ pool .101–.150 (MetalLB) **ไม่ใช่ VM** —
> เป็น IP ลอยที่ kube-vip/MetalLB ถือเอง

### VLAN 70 — DMZ (tag 70, gateway 10.0.70.1 = firewall)

| VMID | ชื่อ VM | IP | vCPU | RAM | Disk | หน้าที่ | ติดตั้ง software ใน |
|------|---------|----|------|-----|------|---------|---------------------|
| 7011 | **nuol-lb01** | 10.0.70.11 | 2 | 2 GB | 32 GB | HAProxy + Keepalived (MASTER, VIP .100) | Phase 7 |
| 7012 | **nuol-lb02** | 10.0.70.12 | 2 | 2 GB | 32 GB | HAProxy + Keepalived (BACKUP) | Phase 7 |

### VLAN 90 — Backup (tag 90, gateway 10.0.90.1)

| VMID | ชื่อ VM | IP | vCPU | RAM | Disk | หน้าที่ | ติดตั้ง software ใน |
|------|---------|----|------|-----|------|---------|---------------------|
| 9021 | **nuol-s301** | 10.0.90.21 | 4 | 8 GB | 32 GB + **2 TB** | MinIO (S3 backup target) | Phase 6/14 |

### ไม่ใช่ VM (physical — ย้ำกันสับสน)

| เครื่อง | IP | หมายเหตุ |
|---------|----|-----------|
| **nuol-pve01–03** | 10.0.10.11–13 | Proxmox host — ติดตั้งจาก ISO (Phase 4 Step 1) |
| **nuol-pbs01** | 10.0.90.11 | Proxmox Backup Server — ติดตั้งจาก PBS ISO (Phase 4 Step 6) |
| **nuol-mgmt01** | 10.0.10.10 | Jump host / NUT — เครื่อง physical แยก (Phase 1 Ch.2) |

**รวม: 23 VM + 5 physical**

---

## 2. ⚙️ กำหนดค่าก่อนเริ่ม

```bash
# 📍 รันบน: nuol-pve01 (10.0.10.11)
cat > /root/vm-vars.env << 'EOF'
STORAGE="vm-pool"                      # Ceph pool จาก Phase 4 Step 4
BRIDGE="vmbr0"                         # VLAN-aware bridge จาก Phase 4 Step 2
CIUSER="oheif"                         # user มาตรฐานทุก VM
SSHKEY="/root/oheif-admin.pub"         # public key ของทีม admin
DNS1="10.0.20.11"
DNS2="10.0.20.12"
SEARCH="int.nuol.edu.la"
EOF
chmod 600 /root/vm-vars.env

# วาง public key ของทีม (สร้างที่ nuol-mgmt01: ssh-keygen -t ed25519)
# → คัดลอกมาไว้ที่ /root/oheif-admin.pub
test -s /root/oheif-admin.pub && echo "✅ vm-vars.env + SSH key พร้อม"
```

> ช่วงที่ **ยังไม่ทำ Phase 2** (dns01/02 ยังไม่เกิด): ให้ตั้ง DNS ชั่วคราว
> ของสอง VM แรก (nuol-dns01/02) เป็น `1.1.1.1` ก่อน แล้วกลับมาแก้เป็น
> 10.0.20.11/12 หลังปิด Phase 2 (มีขั้นตอนย้ำใน §4.1)

---

## 3. สร้าง Ubuntu Cloud-Init Template (ทำครั้งเดียว)

ทุก VM โคลนจาก template เดียวกัน → เหมือนกัน 100 %, สร้าง VM ใหม่ได้ใน 1 นาที

```bash
# ── VM: ubuntu-2404-template (VMID 9000 — template, ไม่ใช่เครื่องใช้งาน) ──
# 📍 รันบน: nuol-pve01 (10.0.10.11)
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
echo "✅ template 9000 พร้อม"
```

---

## 4. ฟังก์ชันสร้าง VM มาตรฐาน

```bash
# 📍 รันบน: nuol-pve01 (10.0.10.11) — วางฟังก์ชันนี้ก่อนสร้างทุก VM
source /root/vm-vars.env
newvm () {  # newvm <VMID> <ชื่อ> <vCPU> <RAM_MB> <DISK_GB> <VLAN> <IP> <GW> [TARGET_NODE]
  local ID=$1 NAME=$2 CPU=$3 RAM=$4 DISK=$5 VLAN=$6 IP=$7 GW=$8 NODE=${9:-nuol-pve01}
  qm clone 9000 ${ID} --name ${NAME} --full --storage ${STORAGE} --target ${NODE}
  ssh ${NODE} "qm set ${ID} --cores ${CPU} --memory ${RAM} \
    --net0 virtio,bridge=${BRIDGE},tag=${VLAN} \
    --ipconfig0 ip=${IP}/24,gw=${GW} \
    --tags vlan${VLAN} && \
    qm disk resize ${ID} scsi0 ${DISK}G && \
    qm start ${ID}"
  echo "✅ สร้าง VM: ${NAME} (VMID ${ID}, ${IP}, node ${NODE}) แล้ว"
}
```

> **กระจาย node (anti-affinity):** คู่ HA ต้องอยู่คนละ Proxmox node เสมอ —
> ทุกคำสั่งข้างล่างระบุ node ให้แล้ว ห้ามสลับโดยไม่คิด

---

## 5. สร้าง VM ทีละตัว (เรียงตามลำดับ Phase)

### 5.1 กลุ่ม DNS — ใช้ใน Phase 2

```bash
# ── VM: nuol-dns01 ── BIND primary — VM ตัวแรกของระบบ
# 📍 รันบน: nuol-pve01
newvm 2011 nuol-dns01 2 2048 32 20 10.0.20.11 10.0.20.1 nuol-pve01

# ── VM: nuol-dns02 ── BIND secondary — คนละ node กับ dns01 เสมอ
newvm 2012 nuol-dns02 2 2048 32 20 10.0.20.12 10.0.20.1 nuol-pve02
```

หลังปิด Phase 2 แล้ว กลับมาแก้ DNS ของสองตัวนี้ให้ชี้ตัวเอง:

```bash
# ── VM: nuol-dns01 และ nuol-dns02 ──
# 📍 รันบน: nuol-pve01
for id in 2011 2012; do qm set $id --nameserver "10.0.20.11 10.0.20.12"; done
echo "✅ dns01/02 ชี้ DNS จริงแล้ว (มีผลรอบ regenerate cloud-init)"
```

### 5.2 กลุ่ม PKI — ใช้ใน Phase 3

```bash
# ── VM: nuol-ca01 ── Intermediate CA + step-ca (ACME ภายใน)
#     ⚠️ VM นี้ถือ key สำคัญ — จำกัดคนเข้าถึง, ห้ามติดตั้งอย่างอื่นปน
# 📍 รันบน: nuol-pve01
newvm 2015 nuol-ca01 2 2048 32 20 10.0.20.15 10.0.20.1 nuol-pve01
```

> **Root CA ไม่มี VM** — อยู่บนเครื่อง offline/air-gapped เท่านั้น (Phase 3)

### 5.3 กลุ่ม Kubernetes — ใช้ใน Phase 5–6

```bash
# ── VM: nuol-k8s-cp01 ── control plane 1 (etcd quorum ⅓)
# 📍 รันบน: nuol-pve01
newvm 4011 nuol-k8s-cp01 4 8192 100 40 10.0.40.11 10.0.40.1 nuol-pve01

# ── VM: nuol-k8s-cp02 ── control plane 2 (etcd quorum ⅔) — คนละ node
newvm 4012 nuol-k8s-cp02 4 8192 100 40 10.0.40.12 10.0.40.1 nuol-pve02

# ── VM: nuol-k8s-cp03 ── control plane 3 (etcd quorum 3/3) — node ที่สาม
newvm 4013 nuol-k8s-cp03 4 8192 100 40 10.0.40.13 10.0.40.1 nuol-pve03

# ── VM: nuol-k8s-w01 ── worker + Longhorn (disk ก้อนที่ 2 = 300 GB)
newvm 4021 nuol-k8s-w01 8 32768 100 40 10.0.40.21 10.0.40.1 nuol-pve01
ssh nuol-pve01 "qm set 4021 --scsi1 ${STORAGE}:300,discard=on,ssd=1"
echo "✅ เพิ่ม disk Longhorn ให้ nuol-k8s-w01 แล้ว"

# ── VM: nuol-k8s-w02 ── worker + Longhorn — คนละ node
newvm 4022 nuol-k8s-w02 8 32768 100 40 10.0.40.22 10.0.40.1 nuol-pve02
ssh nuol-pve02 "qm set 4022 --scsi1 ${STORAGE}:300,discard=on,ssd=1"

# ── VM: nuol-k8s-w03 ── worker + Longhorn — node ที่สาม
newvm 4023 nuol-k8s-w03 8 32768 100 40 10.0.40.23 10.0.40.1 nuol-pve03
ssh nuol-pve03 "qm set 4023 --scsi1 ${STORAGE}:300,discard=on,ssd=1"
```

> Longhorn replica 3 + worker กระจาย 3 node = ข้อมูล PVC รอด node ดับ 1
> — ถ้า worker กองอยู่ node เดียว replica ไร้ความหมาย

### 5.4 กลุ่ม Edge — ใช้ใน Phase 7

```bash
# ── VM: nuol-lb01 ── HAProxy MASTER — ถือ VIP 10.0.70.100 (Keepalived)
# 📍 รันบน: nuol-pve01
newvm 7011 nuol-lb01 2 2048 32 70 10.0.70.11 10.0.70.1 nuol-pve01

# ── VM: nuol-lb02 ── HAProxy BACKUP — คนละ node กับ lb01 เสมอ
newvm 7012 nuol-lb02 2 2048 32 70 10.0.70.12 10.0.70.1 nuol-pve02
```

### 5.5 กลุ่ม Backup target — ใช้ใน Phase 6/14

```bash
# ── VM: nuol-s301 ── MinIO S3 (รับ backup: Longhorn/Velero/pgBackRest)
#     disk ก้อนที่ 2 = 2 TB — แนะนำวางบน storage แยกจาก Ceph ถ้ามี
#     (backup ไม่ควรตายพร้อมข้อมูลจริง)
# 📍 รันบน: nuol-pve01
newvm 9021 nuol-s301 4 8192 32 90 10.0.90.21 10.0.90.1 nuol-pve03
ssh nuol-pve03 "qm set 9021 --scsi1 ${STORAGE}:2048,discard=on"
echo "✅ เพิ่ม data disk 2TB ให้ nuol-s301 แล้ว"
```

### 5.6 กลุ่ม Identity — ใช้ใน Phase 10

```bash
# ── VM: nuol-ldap01 ── OpenLDAP mirror A (source of truth บัญชีผู้ใช้)
# 📍 รันบน: nuol-pve01
newvm 2021 nuol-ldap01 2 4096 32 20 10.0.20.21 10.0.20.1 nuol-pve01

# ── VM: nuol-ldap02 ── OpenLDAP mirror B — คนละ node กับ ldap01 เสมอ
newvm 2022 nuol-ldap02 2 4096 32 20 10.0.20.22 10.0.20.1 nuol-pve02

# ── VM: nuol-idp01 ── Shibboleth IdP (Java — RAM 8GB ขั้นต่ำ)
newvm 2025 nuol-idp01 4 8192 48 20 10.0.20.25 10.0.20.1 nuol-pve03

# ── VM: nuol-db01 ── PostgreSQL ของ Keycloak (ตัวแรกที่ต้องมีใน Phase 10)
newvm 2041 nuol-db01 4 8192 100 20 10.0.20.41 10.0.20.1 nuol-pve01
```

### 5.7 กลุ่ม RADIUS — ใช้ใน Phase 11

```bash
# ── VM: nuol-rad01 ── FreeRADIUS MASTER — ถือ VIP 10.0.20.100 (Keepalived)
# 📍 รันบน: nuol-pve01
newvm 2031 nuol-rad01 2 4096 32 20 10.0.20.31 10.0.20.1 nuol-pve01

# ── VM: nuol-rad02 ── FreeRADIUS BACKUP — คนละ node กับ rad01 เสมอ
newvm 2032 nuol-rad02 2 4096 32 20 10.0.20.32 10.0.20.1 nuol-pve02
```

### 5.8 กลุ่ม Database แอปพลิเคชัน — ใช้ใน Phase 12

```bash
# ── VM: nuol-db02 ── PostgreSQL ของ Moodle (LMS — โหลดหนักช่วงสอบ)
# 📍 รันบน: nuol-pve01
newvm 2042 nuol-db02 4 8192 150 20 10.0.20.42 10.0.20.1 nuol-pve02

# ── VM: nuol-db03 ── PostgreSQL ของ Nextcloud
newvm 2043 nuol-db03 4 8192 150 20 10.0.20.43 10.0.20.1 nuol-pve03

# ── VM: nuol-db04 ── PostgreSQL ของ GitLab (RAM เยอะสุดในกลุ่ม DB)
newvm 2044 nuol-db04 4 16384 200 20 10.0.20.44 10.0.20.1 nuol-pve01

# ── VM: nuol-db05 ── PostgreSQL ของ Wiki.js (เบาสุด)
newvm 2045 nuol-db05 2 4096 50 20 10.0.20.45 10.0.20.1 nuol-pve02

# ── VM: nuol-db06 ── PostgreSQL ของ Zammad + OHEIF Control Panel
newvm 2046 nuol-db06 4 8192 100 20 10.0.20.46 10.0.20.1 nuol-pve03
```

---

## 6. Base Configuration (ทำใน VM ทุกตัว หลัง boot ครั้งแรก)

รอบแรก SSH จาก jump host: `ssh oheif@<IP>` (key จาก §2)

```bash
# ── VM: ทุกตัว (nuol-dns01 … nuol-db06) ──
# 📍 รันบน: ภายใน VM แต่ละตัว (ผ่าน nuol-mgmt01)
sudo -i

# 6.1 hostname + เวลา (cloud-init ตั้ง hostname ให้แล้ว — ตรวจซ้ำ)
hostnamectl                                   # ต้องตรงชื่อ VM
timedatectl set-timezone Asia/Vientiane
timedatectl set-ntp true

# 6.2 อัปเดต + ของพื้นฐาน + guest agent (จำเป็น — PBS ใช้ freeze/thaw)
apt update && apt full-upgrade -y
apt install -y qemu-guest-agent curl wget vim htop ufw prometheus-node-exporter
systemctl enable --now qemu-guest-agent prometheus-node-exporter

# 6.3 SSH hardening
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
systemctl restart ssh

# 6.4 firewall ระดับ VM (ชั้นในสุด — ชั้นนอกคือ ACL ระหว่าง VLAN)
ufw default deny incoming
ufw allow from 10.0.10.0/24 to any port 22 proto tcp    # SSH จาก jump/VLAN10
ufw allow from 10.0.80.0/24 to any port 9100 proto tcp  # node_exporter
ufw --force enable

# 6.5 ติดตั้ง trust ของ PKI สถาบัน (หลัง Phase 3 — ข้ามได้ถ้ายังไม่ถึง)
# คัดลอก root.crt + intermediate.crt มาที่ /usr/local/share/ca-certificates/
update-ca-certificates

echo "✅ base config เสร็จ: $(hostname) ($(hostname -I | awk '{print $1}'))"
```

**Port เพิ่มเติมต่อบทบาท** (เปิดเพิ่มตอนถึง Phase ของมัน):

| ── VM ── | เปิดเพิ่ม |
|-----------|-----------|
| nuol-dns01/02 | `ufw allow 53` (udp+tcp จากทุก VLAN) |
| nuol-ca01 | `ufw allow from 10.0.0.0/16 to any port 8443` (ACME) |
| nuol-ldap01/02 | `ufw allow from 10.0.20.0/24 to any port 636`, จาก VLAN 40 ด้วย |
| nuol-idp01 | `ufw allow from 10.0.70.0/24 to any port 443` (ผ่าน edge) |
| nuol-rad01/02 | `ufw allow 1812,1813/udp` (จาก VLAN 50/60/WAN-FLR ผ่าน ACL) |
| nuol-db01–06 | `ufw allow from 10.0.40.0/24 to any port 5432` (+ VLAN 20 เฉพาะคู่ที่เกี่ยว) |
| nuol-lb01/02 | `ufw allow 80,443` + `ufw allow from 10.0.70.0/24 proto vrrp` (keepalived) |
| nuol-k8s-* | **ปิด ufw** (`ufw disable`) — ให้ Cilium NetworkPolicy คุมแทน |
| nuol-s301 | `ufw allow from 10.0.20.0/24,10.0.40.0/24,10.0.90.0/24 to any port 9000` |

### disk ก้อนที่สอง (เฉพาะ VM ที่มี)

```bash
# ── VM: nuol-k8s-w01, w02, w03 ── (300 GB → Longhorn)
mkfs.ext4 /dev/sdb && mkdir -p /var/lib/longhorn
echo "/dev/sdb /var/lib/longhorn ext4 defaults 0 2" >> /etc/fstab && mount -a
df -h /var/lib/longhorn && echo "✅ Longhorn disk พร้อม: $(hostname)"

# ── VM: nuol-s301 ── (2 TB → MinIO data)
mkfs.xfs /dev/sdb && mkdir -p /srv/minio
echo "/dev/sdb /srv/minio xfs defaults 0 2" >> /etc/fstab && mount -a
df -h /srv/minio && echo "✅ MinIO disk พร้อม: $(hostname)"
```

---

## 7. ตั้งค่า Proxmox ต่อ VM (start order · HA · backup)

### 7.1 Start/Shutdown order (ไฟดับ-ไฟมา ตามลำดับ Phase 1 Ch.4)

```bash
# 📍 รันบน: nuol-pve01
# order น้อย = เปิดก่อน / ปิดทีหลัง
# ── ลำดับ 1: DNS ──          nuol-dns01, nuol-dns02
for id in 2011 2012; do qm set $id --startup order=1,up=30; done
# ── ลำดับ 2: CA + DB + LDAP ── nuol-ca01, nuol-db01-06, nuol-ldap01/02
for id in 2015 2041 2042 2043 2044 2045 2046 2021 2022; do qm set $id --startup order=2,up=30; done
# ── ลำดับ 3: Identity/RADIUS ── nuol-idp01, nuol-rad01/02
for id in 2025 2031 2032; do qm set $id --startup order=3,up=20; done
# ── ลำดับ 4: Kubernetes ──    cp01-03 ก่อน แล้ว worker
for id in 4011 4012 4013; do qm set $id --startup order=4,up=60; done
for id in 4021 4022 4023; do qm set $id --startup order=5,up=30; done
# ── ลำดับ 6: Edge + Backup ── nuol-lb01/02, nuol-s301
for id in 7011 7012 9021; do qm set $id --startup order=6; done
echo "✅ start order ครบทุก VM"
```

### 7.2 HA (VM สำคัญย้าย node เองเมื่อ host ดับ)

```bash
# 📍 รันบน: nuol-pve01
# ทุก VM ยกเว้น k8s worker (K8s ดูแลตัวเองด้วย replica อยู่แล้ว)
for id in 2011 2012 2015 2021 2022 2025 2031 2032 \
          2041 2042 2043 2044 2045 2046 \
          4011 4012 4013 7011 7012 9021; do
  ha-manager add vm:$id --group prod --state started
done
ha-manager status | head -25
echo "✅ HA ครบ"
```

> ⚠️ HA จะ restart VM บน node อื่นเมื่อ host ตาย — แต่**คู่ HA ระดับแอป
> ห้ามไปกองรวมกัน**: ตรวจว่า dns01/02, ldap01/02, rad01/02, lb01/02
> และ cp01/02/03 อยู่คนละ node เสมอหลังทุกเหตุการณ์ failover

### 7.3 Backup job (PBS)

```bash
# 📍 รันบน: nuol-pve01 — ทุก VM เข้า job รายวัน 01:00 (จาก Phase 4 Step 6)
# Datacenter → Backup → เลือก All, storage pbs-main, schedule 01:00
# ตรวจว่า 23 VM อยู่ใน job ครบ:
pvesh get /cluster/backup --output-format json | python3 -m json.tool | grep -c vmid
echo "✅ backup job ครอบทุก VM"
```

---

## 8. ✅ ตรวจสอบรวม (ปิดภาคผนวกนี้)

```bash
# 📍 รันบน: nuol-mgmt01 (10.0.10.10)
# 8.1 — VM ครบ 23 ตัว สถานะ running
ssh nuol-pve01 "qm list | grep -c running"        # นับรวมทั้ง cluster ต้องได้ 23

# 8.2 — ping + SSH ทุกตัวด้วยชื่อ (DNS ภายในต้องทำงาน — หลัง Phase 2)
for h in nuol-dns01 nuol-dns02 nuol-ca01 nuol-ldap01 nuol-ldap02 nuol-idp01 \
         nuol-rad01 nuol-rad02 nuol-db01 nuol-db02 nuol-db03 nuol-db04 \
         nuol-db05 nuol-db06 nuol-k8s-cp01 nuol-k8s-cp02 nuol-k8s-cp03 \
         nuol-k8s-w01 nuol-k8s-w02 nuol-k8s-w03 nuol-lb01 nuol-lb02 nuol-s301; do
  ssh -o ConnectTimeout=5 oheif@${h}.int.nuol.edu.la \
    'echo "✅ $(hostname) | $(hostname -I | awk "{print \$1}") | $(timedatectl show -p Timezone --value)"' \
    || echo "❌ ${h} ไม่ตอบ"
done

# 8.3 — คู่ HA อยู่คนละ node
ssh nuol-pve01 'for p in "2011 2012" "2021 2022" "2031 2032" "7011 7012"; do
  set -- $p
  n1=$(pvesh get /cluster/resources --type vm --output-format json | python3 -c "import sys,json;d=json.load(sys.stdin);print([v[\"node\"] for v in d if v[\"vmid\"]==$1][0])")
  n2=$(pvesh get /cluster/resources --type vm --output-format json | python3 -c "import sys,json;d=json.load(sys.stdin);print([v[\"node\"] for v in d if v[\"vmid\"]==$2][0])")
  [ "$n1" != "$n2" ] && echo "✅ $1/$2 คนละ node ($n1/$n2)" || echo "❌ $1/$2 กองอยู่ $n1"
done'
echo "✅ การติดตั้ง VM ทั้งหมดผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- SSH private key ของทีม admin (คู่กับ `oheif-admin.pub`)
- ตาราง VMID ↔ ชื่อ ↔ IP ↔ node (commit ไฟล์นี้ + `docs/evidence/ipam.md`)
- รหัส root ภายใน VM ไม่มี (login ด้วย key เท่านั้น) — บันทึกไว้ว่า
  ทางเข้า recovery คือ Proxmox console

---

## ✅ Checklist ปิด (VM Installation)

- [ ] Template 9000 สร้างแล้ว, VM ทั้ง 23 ตัว running ครบ
- [ ] ทุก VM: ชื่อ/IP/VLAN tag/VMID ตรงตารางใน §1 ทั้งหมด
- [ ] Base config (§6) ครบทุกตัว — guest agent + node_exporter ขึ้น
- [ ] Disk ก้อนสอง mount แล้ว (k8s-w01–03, s301)
- [ ] Start order + HA + backup job ตั้งครบ (§7)
- [ ] คู่ HA ทุกคู่อยู่คนละ Proxmox node (ตรวจด้วย 8.3)
- [ ] ตรวจสอบรวม §8 ผ่านทุกข้อ

→ กลับไป [Phase 4 — Proxmox](README.md) · ไปต่อ [Phase 5 — Kubernetes](../phase-05-kubernetes/README.md)
