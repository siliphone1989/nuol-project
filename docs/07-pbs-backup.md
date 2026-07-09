# 07 — Proxmox Backup Server (pbs-server)

**IP:** 10.0.80.11/24  
**Gateway:** 10.0.80.1  
**Disk:** ขนาดใหญ่ (แนะนำ 4TB+) สำหรับ backup VM ทุกตัว

---

## Step 1: สร้าง VM หรือ Bare Metal

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-03 หรือ Web UI)

```bash
# แนะนำให้รันเป็น VM บน Proxmox node แยก
pvesh create /nodes/pve-node-03/qemu \
  --vmid 500 --name pbs-server \
  --memory 8192 --cores 4 \
  --net0 virtio,bridge=vmbr80 \
  --scsi0 local-lvm:500 \            # OS disk
  --scsi1 /dev/sdb,size=4000G \      # ❗ Backup data disk (passthrough)
  --ide2 local:iso/proxmox-backup-server.iso,media=cdrom
```

---

## Step 2: ติดตั้ง PBS (ถ้าใช้ Debian แทน ISO)

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
echo "deb [arch=amd64] http://download.proxmox.com/debian/pbs bookworm pbs-no-subscription" \
  > /etc/apt/sources.list.d/pbs.list
wget -qO- https://download.proxmox.com/debian/proxmox-release-bookworm.gpg \
  | gpg --dearmor -o /etc/apt/keyrings/proxmox.gpg

apt update && apt install -y proxmox-backup-server

systemctl enable --now proxmox-backup
systemctl enable --now proxmox-backup-proxy
```

---

## Step 3: Network Config

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
cat > /etc/network/interfaces << 'EOF'
auto lo
iface lo inet loopback

auto ens18
iface ens18 inet static
    address 10.0.80.11/24           # PBS IP
    gateway 10.0.80.1
    dns-nameservers 10.0.21.53 10.0.21.54
EOF
systemctl restart networking
hostnamectl set-hostname pbs-server
```

---

## Step 4: ตั้งค่า Datastore

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
# Format backup disk
mkfs.ext4 /dev/sdb
mkdir -p /mnt/backup-data
echo "/dev/sdb /mnt/backup-data ext4 defaults 0 2" >> /etc/fstab
mount -a

# สร้าง datastore
proxmox-backup-manager datastore create main /mnt/backup-data \
  --comment "NUOL VM and DB backups"

# ตั้งค่า Garbage Collection อัตโนมัติ
proxmox-backup-manager datastore update main \
  --gc-schedule "daily"
```

> หรือทำผ่าน Web UI: `https://10.0.80.11:8007` → Storage → Add Datastore

---

## Step 5: สร้าง User + API Token

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
proxmox-backup-manager user create backup@pbs \
  --password PBS_BACKUP_USER_PASS    # ❗ เปลี่ยน

proxmox-backup-manager user update backup@pbs \
  --email backup@nuol.edu.la         # ❗ เปลี่ยน

# สร้าง API Token — บันทึก token secret ที่ได้
proxmox-backup-manager user generate-token backup@pbs backup-token
# ❗ บันทึก token secret จาก output — ใช้ใน Step 6 (Proxmox PVE)
```

---

## Step 6: เพิ่ม PBS เป็น Storage ใน Proxmox PVE

> 📍 **รันบน: Proxmox node ใดก็ได้** (pve-node-01/02/03) — ทำครั้งเดียว ใช้ได้ทั้ง cluster

```bash
pvesm add pbs pbs-backup \
  --server 10.0.80.11 \
  --datastore main \
  --username backup@pbs \
  --token backup-token \
  --password PBS_TOKEN_SECRET \       # ❗ จาก generate-token ใน Step 5
  --fingerprint $(proxmox-backup-client get-server-cert-info \
    --repository backup@pbs@10.0.80.11:main 2>/dev/null | grep fingerprint | awk '{print $2}')
```

> หรือทำผ่าน Proxmox Web UI: Datacenter → Storage → Add → Proxmox Backup Server

---

## Step 7: ตั้งค่า Backup Schedule ใน Proxmox

> 📍 **รันบน: Proxmox node ใดก็ได้** หรือ Proxmox Web UI

```bash
pvesh create /cluster/backup \
  --id nuol-daily-backup \
  --storage pbs-backup \
  --schedule "2:00" \
  --mode snapshot \
  --compress zstd \
  --mailto admin@nuol.edu.la \       # ❗ เปลี่ยน
  --prune-backups "keep-daily=7,keep-weekly=4,keep-monthly=3"
```

> หรือทำผ่าน Proxmox Web UI: Datacenter → Backup → Add

---

## Step 8: Retention Policy

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
# PBS Prune schedule (เก็บ 7 วัน, 4 สัปดาห์, 3 เดือน)
proxmox-backup-manager prune-job create pbs-prune \
  --store main \
  --keep-daily 7 \
  --keep-weekly 4 \
  --keep-monthly 3 \
  --schedule "03:30"
```

---

## Step 9: MinIO S3 สำหรับ Longhorn Backup

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
# ติดตั้ง Docker
apt update && apt install -y docker.io
systemctl enable --now docker

# รัน MinIO
docker run -d --name minio \
  --restart unless-stopped \
  -p 9000:9000 -p 9001:9001 \
  -v /mnt/backup-data/minio:/data \
  -e MINIO_ROOT_USER=minio \
  -e MINIO_ROOT_PASSWORD=MINIO_ROOT_PASS \  # ❗ เปลี่ยน
  quay.io/minio/minio server /data --console-address ":9001"

# สร้าง bucket สำหรับ Longhorn และ DB backups
docker exec minio mc alias set local http://localhost:9000 minio MINIO_ROOT_PASS
docker exec minio mc mb local/longhorn
docker exec minio mc mb local/db-backups
```

> MinIO Console: `http://10.0.80.11:9001`  
> Longhorn ใช้ endpoint: `http://10.0.80.11:9000`

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
# ดู backup jobs
proxmox-backup-manager task list

# ดู datastore status
proxmox-backup-manager datastore show main

# ดู disk usage
df -h /mnt/backup-data
```

> 📍 **ทดสอบ restore จาก Proxmox Web UI:**  
> Proxmox → VM → Backup → เลือก backup → Restore

---

## ❗ ค่าที่ต้องเปลี่ยน

| ที่ | ค่า | หมายเหตุ |
|----|-----|---------|
| pbs-server | disk path `/dev/sdb` | disk จริงบน PBS server |
| PBS user (Step 5) | `PBS_BACKUP_USER_PASS` | password แข็งแรง |
| Proxmox (Step 6) | `PBS_TOKEN_SECRET` | จาก generate-token |
| schedule (Step 7) | เวลา `"2:00"` | เลือกเวลา low-traffic |
| MinIO (Step 9) | `MINIO_ROOT_PASS` | ถ้าใช้ Longhorn backup |
