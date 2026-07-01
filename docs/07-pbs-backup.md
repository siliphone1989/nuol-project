# 07 — Proxmox Backup Server (pbs-server)

**IP:** 10.0.80.11/24  
**Gateway:** 10.0.80.1  
**Disk:** ขนาดใหญ่ (แนะนำ 4TB+) สำหรับ backup VM ทุกตัว

---

## Step 1: สร้าง VM หรือ Bare Metal

```bash
# แนะนำให้รันเป็น VM บน Proxmox node แยก
# หรือ bare metal เพื่อ performance สูงสุด

pvesh create /nodes/pve-node-03/qemu \
  --vmid 500 --name pbs-server \
  --memory 8192 --cores 4 \
  --net0 virtio,bridge=vmbr80 \
  --scsi0 local-lvm:500 \            # OS disk
  --scsi1 /dev/sdb,size=4000G \     # ❗ Backup data disk (passthrough)
  --ide2 local:iso/proxmox-backup-server.iso,media=cdrom
```

## Step 2: ติดตั้ง PBS

```bash
# ถ้าไม่ได้ใช้ ISO โดยตรง — ติดตั้งบน Debian 12
echo "deb [arch=amd64] http://download.proxmox.com/debian/pbs bookworm pbs-no-subscription" \
  > /etc/apt/sources.list.d/pbs.list
wget -qO- https://download.proxmox.com/debian/proxmox-release-bookworm.gpg \
  | gpg --dearmor -o /etc/apt/keyrings/proxmox.gpg

apt update && apt install -y proxmox-backup-server

systemctl enable --now proxmox-backup
systemctl enable --now proxmox-backup-proxy
```

## Step 3: Network Config

```bash
cat > /etc/network/interfaces << 'EOF'
auto lo
iface lo inet loopback

auto ens18
iface ens18 inet static
    address 10.0.80.11/24           # ❗ PBS IP
    gateway 10.0.80.1
    dns-nameservers 10.0.21.53 10.0.21.54
EOF
systemctl restart networking
hostnamectl set-hostname pbs-server
```

## Step 4: ตั้งค่า Datastore

```bash
# เพิ่ม disk สำหรับ backup
# ผ่าน Web UI: https://10.0.80.11:8007
# Storage → Add Datastore → path: /mnt/backup-data

# หรือผ่าน CLI
mkfs.ext4 /dev/sdb
mkdir -p /mnt/backup-data
echo "/dev/sdb /mnt/backup-data ext4 defaults 0 2" >> /etc/fstab
mount -a

proxmox-backup-manager datastore create main /mnt/backup-data \
  --comment "NUOL VM and DB backups"

# ตั้งค่า Garbage Collection
proxmox-backup-manager datastore update main \
  --gc-schedule "daily"
```

## Step 5: สร้าง User + API Token สำหรับ Proxmox

```bash
# ใน PBS Web UI (https://10.0.80.11:8007)
# Administration → User Management → Add User

proxmox-backup-manager user create backup@pbs \
  --password PBS_BACKUP_USER_PASS    # ❗ เปลี่ยน

proxmox-backup-manager user update backup@pbs \
  --email backup@nuol.edu.la         # ❗ เปลี่ยน

# สร้าง API Token
proxmox-backup-manager user generate-token backup@pbs backup-token

# บันทึก token ที่ได้ — ใช้ใน Proxmox PVE config
```

## Step 6: เพิ่ม PBS เป็น Storage ใน Proxmox PVE

```bash
# รันบน Proxmox node (ไม่ใช่ PBS)
pvesm add pbs pbs-backup \
  --server 10.0.80.11 \
  --datastore main \
  --username backup@pbs \
  --token backup-token \
  --password PBS_TOKEN_SECRET \       # ❗ จาก generate-token ข้างบน
  --fingerprint $(proxmox-backup-client get-server-cert-info \
    --repository backup@pbs@10.0.80.11:main 2>/dev/null | grep fingerprint | awk '{print $2}')
```

## Step 7: ตั้งค่า Backup Schedule ใน Proxmox

```bash
# ผ่าน Proxmox Web UI: Datacenter → Backup → Add

# หรือผ่าน CLI
pvesh create /cluster/backup \
  --id nuol-daily-backup \
  --storage pbs-backup \
  --schedule "2:00" \
  --mode snapshot \
  --compress zstd \
  --mailto admin@nuol.edu.la \       # ❗ เปลี่ยน
  --prune-backups "keep-daily=7,keep-weekly=4,keep-monthly=3"
```

## Step 8: Retention Policy

```bash
# PBS Prune schedule (เก็บ 7 วัน, 4 สัปดาห์, 3 เดือน)
proxmox-backup-manager prune-job create pbs-prune \
  --store main \
  --keep-daily 7 \
  --keep-weekly 4 \
  --keep-monthly 3 \
  --schedule "03:30"
```

## Step 9: S3-compatible API สำหรับ Longhorn

```bash
# PBS รองรับ S3-compatible API สำหรับ Longhorn backup
# เปิดใน PBS Web UI: Configuration → S3 Proxy
# หรือใช้ MinIO แทน

# ถ้าใช้ MinIO
docker run -d --name minio \
  -p 9000:9000 -p 9001:9001 \
  -v /mnt/backup-data/minio:/data \
  -e MINIO_ROOT_USER=minio \
  -e MINIO_ROOT_PASSWORD=MINIO_ROOT_PASS \  # ❗ เปลี่ยน
  quay.io/minio/minio server /data --console-address ":9001"

# สร้าง bucket สำหรับ Longhorn
mc alias set minio http://10.0.80.11:9000 minio MINIO_ROOT_PASS
mc mb minio/longhorn
mc mb minio/db-backups
```

## ✅ ตรวจสอบ

```bash
# ดู backup jobs
proxmox-backup-manager task list

# ดู datastore status
proxmox-backup-manager datastore show main

# ทดสอบ restore (จาก PBS Web UI หรือ PVE)
# Proxmox → VM → Backup → Restore
```

## ❗ ค่าที่ต้องเปลี่ยน

| ที่ | ค่า | หมายเหตุ |
|----|-----|---------|
| datastore | disk path | ขนาด disk จริง |
| PBS user | `PBS_BACKUP_USER_PASS` | password แข็งแรง |
| Proxmox | `PBS_TOKEN_SECRET` | จาก generate-token |
| schedule | เวลา backup | เลือกเวลา low-traffic |
| prune | retention | ตามนโยบายองค์กร |
| MinIO | `MINIO_ROOT_PASS` | ถ้าใช้ Longhorn backup |
