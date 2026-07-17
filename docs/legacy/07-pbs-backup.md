# 07 — Proxmox Backup Server (pbs-server) + MinIO S3

| | pbs-server |
|-|------------|
| IP | 10.0.80.11/24 |
| Gateway | 10.0.80.1 |
| Disk OS | 100 GB |
| Disk Backup | 4 TB+ (passthrough หรือ separate volume) |

---

## ⚙️ กำหนดค่าก่อนเริ่ม

> 📍 **รันบน: `pbs-server` (10.0.80.11)** หลัง SSH เข้าได้

```bash
cat > /root/pbs-vars.env << EOF
PBS_IP="10.0.80.11"
PBS_BACKUP_USER_PASS="$(openssl rand -base64 20)"
MINIO_ROOT_PASS="$(openssl rand -base64 20)"
BACKUP_DISK="/dev/sdb"          # ตรวจสอบด้วย: lsblk
BACKUP_MOUNT="/mnt/backup-data"
EOF
chmod 600 /root/pbs-vars.env
cat /root/pbs-vars.env

# ตรวจสอบ disk
lsblk
echo "→ ตรวจสอบว่า BACKUP_DISK ถูกต้องก่อนดำเนินการ Step 4"
```

---

## Step 1: สร้าง VM

> 📍 **รันบน: Proxmox node** (pve-node-03)

```bash
pvesh create /nodes/pve-node-03/qemu \
  --vmid 500 --name pbs-server \
  --memory 8192 --cores 4 \
  --net0 virtio,bridge=vmbr80 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/proxmox-backup-server.iso,media=cdrom \
  --boot order=ide2
```

> **หมายเหตุ:** ถ้าต้องการ passthrough disk จริงสำหรับ backup เพิ่ม `--scsi1 /dev/disk/by-id/DISK_ID` หลังสร้าง VM
> หรือใช้ ISO ของ Proxmox Backup Server แล้วติดตั้งบน bare metal แทน

---

## Step 2: Network Config

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

PBS ใช้ Debian 12 (`/etc/network/interfaces` ไม่ใช่ netplan):

```bash
cat > /etc/network/interfaces << 'EOF'
auto lo
iface lo inet loopback

auto ens18
iface ens18 inet static
    address 10.0.80.11/24
    gateway 10.0.80.1
    dns-nameservers 10.0.21.53 10.0.21.54
EOF

systemctl restart networking
hostnamectl set-hostname pbs-server
echo "✅ Network configured: 10.0.80.11"
```

---

## Step 3: ติดตั้ง Proxmox Backup Server

> 📍 **รันบน: `pbs-server` (10.0.80.11)** — ถ้าใช้ Debian 12 (ไม่ใช่ PBS ISO)

```bash
# เพิ่ม PBS repository
echo "deb [arch=amd64] http://download.proxmox.com/debian/pbs bookworm pbs-no-subscription" \
  > /etc/apt/sources.list.d/pbs.list

wget -qO /etc/apt/keyrings/proxmox-release-bookworm.gpg \
  https://download.proxmox.com/debian/proxmox-release-bookworm.gpg

apt update && apt install -y proxmox-backup-server

systemctl enable --now proxmox-backup
systemctl enable --now proxmox-backup-proxy

systemctl status proxmox-backup --no-pager
echo "✅ PBS Web UI: https://10.0.80.11:8007"
```

> ถ้าใช้ PBS ISO แล้วติดตั้งแบบ GUI ข้าม Step นี้ได้เลย

---

## Step 4: ตั้งค่า Backup Disk

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
source /root/pbs-vars.env

# Format disk (⚠️ ลบข้อมูลทั้งหมดบน ${BACKUP_DISK})
wipefs -a ${BACKUP_DISK}
mkfs.ext4 -L backup-data ${BACKUP_DISK}

# Mount
mkdir -p ${BACKUP_MOUNT}
echo "LABEL=backup-data ${BACKUP_MOUNT} ext4 defaults,nofail 0 2" >> /etc/fstab
mount -a

df -h ${BACKUP_MOUNT}
echo "✅ Backup disk mounted at ${BACKUP_MOUNT}"
```

---

## Step 5: สร้าง Datastore

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
source /root/pbs-vars.env

# สร้าง datastore
proxmox-backup-manager datastore create main ${BACKUP_MOUNT} \
  --comment "NUOL VM and DB backups"

# Garbage Collection ทุกวัน
proxmox-backup-manager datastore update main \
  --gc-schedule "daily"

# ตรวจสอบ
proxmox-backup-manager datastore show main
echo "✅ Datastore main created"
```

---

## Step 6: สร้าง Backup User + API Token

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
source /root/pbs-vars.env

# สร้าง user
proxmox-backup-manager user create backup@pbs \
  --password "${PBS_BACKUP_USER_PASS}" \
  --email "backup@nuol.edu.la"

# ให้สิทธิ์ datastore
proxmox-backup-manager acl update /datastore/main \
  --auth-id "backup@pbs" \
  --role DatastoreAdmin

# สร้าง API Token
proxmox-backup-manager user generate-token backup@pbs backup-token

# ❗ บันทึก TokenID และ Secret จาก output ด้านบน ลงใน pbs-vars.env
echo ""
echo "→ บันทึก PBS_TOKEN_SECRET ที่ได้จาก output ด้านบนไว้ใช้ใน Step 7"
```

```bash
# เพิ่มหลังจากได้ token:
echo 'PBS_TOKEN_SECRET="ใส่-secret-ที่ได้"' >> /root/pbs-vars.env
```

---

## Step 7: เพิ่ม PBS เป็น Storage ใน Proxmox PVE

> 📍 **รันบน: Proxmox node ใดก็ได้** (pve-node-01/02/03) — ทำครั้งเดียว

```bash
source /root/pbs-vars.env   # ที่มี PBS_TOKEN_SECRET แล้ว

# ดึง fingerprint จาก PBS
PBS_FINGERPRINT=$(ssh root@${PBS_IP} \
  proxmox-backup-manager cert info | grep "Fingerprint" | awk '{print $2}')

echo "PBS Fingerprint: ${PBS_FINGERPRINT}"

# เพิ่ม PBS storage
pvesm add pbs pbs-backup \
  --server ${PBS_IP} \
  --datastore main \
  --username backup@pbs \
  --token backup-token \
  --password "${PBS_TOKEN_SECRET}" \
  --fingerprint "${PBS_FINGERPRINT}"

# ตรวจสอบ
pvesm status
echo "✅ PBS storage pbs-backup added"
```

> หรือทำผ่าน **Proxmox Web UI**: Datacenter → Storage → Add → Proxmox Backup Server

---

## Step 8: ตั้งค่า Backup Schedule ใน Proxmox

> 📍 **รันบน: Proxmox node ใดก็ได้** (pve-node-01)

```bash
pvesh create /cluster/backup \
  --id nuol-daily-backup \
  --storage pbs-backup \
  --schedule "02:00" \
  --mode snapshot \
  --compress zstd \
  --mailto "admin@nuol.edu.la" \
  --prune-backups "keep-daily=7,keep-weekly=4,keep-monthly=3"

echo "✅ Backup schedule ทุกวัน 02:00"
```

> หรือทำผ่าน **Proxmox Web UI**: Datacenter → Backup → Add

---

## Step 9: Retention Policy บน PBS

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
proxmox-backup-manager prune-job create pbs-prune \
  --store main \
  --keep-daily 7 \
  --keep-weekly 4 \
  --keep-monthly 3 \
  --schedule "03:30"

echo "✅ Prune job: daily=7, weekly=4, monthly=3"
```

---

## Step 10: MinIO S3 สำหรับ Longhorn Backup

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
source /root/pbs-vars.env

# ติดตั้ง Docker
apt update && apt install -y docker.io
systemctl enable --now docker

# รัน MinIO
docker run -d --name minio \
  --restart unless-stopped \
  -p 9000:9000 -p 9001:9001 \
  -v ${BACKUP_MOUNT}/minio:/data \
  -e MINIO_ROOT_USER=minio \
  -e MINIO_ROOT_PASSWORD="${MINIO_ROOT_PASS}" \
  quay.io/minio/minio server /data --console-address ":9001"

# รอ MinIO พร้อม
sleep 5

# สร้าง buckets
docker exec minio mc alias set local http://localhost:9000 minio "${MINIO_ROOT_PASS}"
docker exec minio mc mb local/longhorn
docker exec minio mc mb local/db-backups

docker ps | grep minio
echo "✅ MinIO Console: http://${PBS_IP}:9001"
echo "✅ MinIO S3 endpoint: http://${PBS_IP}:9000"
echo "   Longhorn backup endpoint: http://${PBS_IP}:9000"
echo "   Bucket: longhorn"
```

---

## Step 11: Firewall

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
apt install -y ufw

ufw allow from 10.0.0.0/8 to any port 8007 comment "PBS Web UI"
ufw allow from 10.0.0.0/8 to any port 9000 comment "MinIO S3"
ufw allow from 10.0.0.0/8 to any port 9001 comment "MinIO Console"
ufw allow from 10.0.21.0/24 to any comment "K8s cluster"
ufw allow from 10.0.80.0/24 to any comment "Backup subnet"
ufw allow 22/tcp comment "SSH"
ufw --force enable
ufw status
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
source /root/pbs-vars.env

# PBS status
proxmox-backup-manager datastore show main
df -h ${BACKUP_MOUNT}

# MinIO health
curl -s http://localhost:9000/minio/health/live && echo "✅ MinIO OK"

# ทดสอบ list buckets
docker exec minio mc ls local/
```

> 📍 **รันบน: Proxmox node** (pve-node-01)

```bash
# ตรวจ storage
pvesm status

# ดู backup tasks
pvesh get /cluster/tasks | grep backup
```

> 📍 **ทดสอบ restore:**
> Proxmox Web UI → เลือก VM → Backup → เลือก backup รายการล่าสุด → Restore

---

## ❗ สรุปค่าที่ต้องบันทึก

| ค่า | ที่อยู่ | หมายเหตุ |
|-----|---------|---------|
| `PBS_BACKUP_USER_PASS` | `/root/pbs-vars.env` | login user backup@pbs |
| `PBS_TOKEN_SECRET` | `/root/pbs-vars.env` | ใช้เพิ่ม storage ใน PVE |
| `MINIO_ROOT_PASS` | `/root/pbs-vars.env` | MinIO admin + Longhorn config |
| PBS Fingerprint | Step 7 output | ต้องใส่ใน pvesm add |
| MinIO endpoint | `http://10.0.80.11:9000` | ใส่ใน Longhorn backup settings (docs/04) |
