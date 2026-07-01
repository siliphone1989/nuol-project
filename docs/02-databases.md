# 02 — PostgreSQL Database Servers

ทำซ้ำขั้นตอนนี้สำหรับ **ทุก DB VM** โดยเปลี่ยนเฉพาะ IP และ database/user name

| VM | IP | Database | ใช้โดย |
|----|----|----------|--------|
| NUOL-db | 10.0.20.41 | nuol_db | nuol.edu.la realm |
| N8n-db | 10.0.20.42 | n8n | N8N workflows |
| keycloak-db | 10.0.20.43 | keycloak | Keycloak IAM |
| NRO-db | 10.0.20.44 | nro_db | foreign client realm |
| Moodle-db | 10.0.20.45 | moodle | Moodle LMS |
| Panel-db | 10.0.20.46 | cpanel_db | cPanel management |

---

## Step 1: สร้าง VM ทุกตัวใน Proxmox

```bash
# ทำซ้ำสำหรับ vmid 300–305, ip ต่างกัน, node กระจายกัน
pvesh create /nodes/pve-node-01/qemu \
  --vmid 300 --name NUOL-db \
  --memory 8192 --cores 4 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:200 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# แก้ vmid/name/ip/node สำหรับแต่ละตัว:
# 301 N8n-db     pve-node-01  10.0.20.42
# 302 keycloak-db pve-node-02 10.0.20.43
# 303 NRO-db     pve-node-02  10.0.20.44
# 304 Moodle-db  pve-node-03  10.0.20.45  (disk 500GB)
# 305 Panel-db   pve-node-03  10.0.20.46
```

## Step 2: Network Config (ตัวอย่าง NUOL-db)

```bash
# /etc/netplan/00-installer-config.yaml
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.20.41/24       # ❗ เปลี่ยนตาม VM แต่ละตัว
      routes:
        - to: default
          via: 10.0.20.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]   # ❗ DNS ที่ติดตั้งไปแล้ว
EOF
netplan apply

# hostname ต้องตรงกัน
hostnamectl set-hostname NUOL-db   # ❗ เปลี่ยนตาม VM
```

## Step 3: ติดตั้ง PostgreSQL 16

```bash
apt install -y curl gnupg
curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /etc/apt/keyrings/postgresql.gpg
echo "deb [signed-by=/etc/apt/keyrings/postgresql.gpg] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
  > /etc/apt/sources.list.d/pgdg.list
apt update && apt install -y postgresql-16

systemctl enable --now postgresql
```

## Step 4: สร้าง User และ Database (แยกตาม VM)

### NUOL-db (10.0.20.41)
```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER nuol_user WITH PASSWORD 'NUOL_DB_PASS';    -- ❗ เปลี่ยน
CREATE DATABASE nuol_db OWNER nuol_user;
-- Keycloak realm nuol.edu.la จะสร้าง schema เอง
EOSQL
```

### N8n-db (10.0.20.42)
```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER n8n WITH PASSWORD 'N8N_DB_PASS';           -- ❗ เปลี่ยน
CREATE DATABASE n8n OWNER n8n;
EOSQL
```

### keycloak-db (10.0.20.43)
```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER keycloak WITH PASSWORD 'KEYCLOAK_DB_PASS'; -- ❗ เปลี่ยน
CREATE DATABASE keycloak OWNER keycloak;
EOSQL
```

### NRO-db (10.0.20.44)
```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER nro_user WITH PASSWORD 'NRO_DB_PASS';      -- ❗ เปลี่ยน
CREATE DATABASE nro_db OWNER nro_user;
EOSQL
```

### Moodle-db (10.0.20.45)
```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER moodle WITH PASSWORD 'MOODLE_DB_PASS';     -- ❗ เปลี่ยน
CREATE DATABASE moodle OWNER moodle;
ALTER DATABASE moodle SET default_text_search_config = 'pg_catalog.english';
EOSQL
```

### Panel-db (10.0.20.46)
```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER cpanel WITH PASSWORD 'CPANEL_DB_PASS';     -- ❗ เปลี่ยน
CREATE DATABASE cpanel_db OWNER cpanel;
EOSQL

# Import schema จาก cPanel project
psql -U cpanel -d cpanel_db -h localhost -f /opt/nuol-project/schema.sql
```

## Step 5: ตั้งค่า PostgreSQL ให้รับ connection จาก K8s/Service

```bash
# /etc/postgresql/16/main/postgresql.conf
sed -i "s/#listen_addresses = 'localhost'/listen_addresses = '10.0.20.41'/" \
  /etc/postgresql/16/main/postgresql.conf
# ❗ เปลี่ยน IP ตาม VM แต่ละตัว

# /etc/postgresql/16/main/pg_hba.conf — เพิ่มท้ายไฟล์
cat >> /etc/postgresql/16/main/pg_hba.conf << 'EOF'
# NUOL-db: รับจาก K8s subnet และ App server
host    nuol_db         nuol_user       10.0.21.0/24    scram-sha-256
host    nuol_db         nuol_user       10.0.70.0/24    scram-sha-256

# N8n-db: รับจาก K8s (N8N pod)
# host    n8n             n8n             10.0.21.0/24    scram-sha-256

# keycloak-db: รับจาก K8s (Keycloak pod)
# host    keycloak        keycloak        10.0.21.0/24    scram-sha-256

# Moodle-db: รับจาก K8s (Moodle pod)
# host    moodle          moodle          10.0.21.0/24    scram-sha-256

# Panel-db: รับจาก cPanel app (edge proxy หรือ K8s)
# host    cpanel_db       cpanel          10.0.70.0/24    scram-sha-256
# host    cpanel_db       cpanel          10.0.21.0/24    scram-sha-256
EOF
# ❗ uncomment เฉพาะ host rules ที่ตรงกับ VM นั้น

systemctl restart postgresql
```

## Step 6: ตั้งค่า Firewall

```bash
ufw allow from 10.0.21.0/24 to any port 5432 comment "K8s cluster"
ufw allow from 10.0.70.0/24 to any port 5432 comment "Edge proxy / Portal"
ufw allow from 10.0.71.0/24 to any port 5432 comment "Radius"
ufw allow from 10.0.20.0/24 to any port 5432 comment "DB network"
ufw allow from 10.0.80.0/24 to any port 5432 comment "PBS backup"
ufw enable
```

## Step 7: ตั้งค่า Backup ผ่าน PBS

```bash
# ติดตั้ง proxmox-backup-client
curl -fsSL https://enterprise.proxmox.com/debian/proxmox-release-bookworm.gpg \
  | gpg --dearmor -o /etc/apt/keyrings/proxmox.gpg
echo "deb [signed-by=/etc/apt/keyrings/proxmox.gpg] https://enterprise.proxmox.com/debian/pbs bookworm pbs-no-subscription" \
  > /etc/apt/sources.list.d/pbs-client.list
apt update && apt install -y proxmox-backup-client

# Backup PostgreSQL dump ไป PBS ทุกวัน
cat > /etc/cron.daily/pg-backup << 'EOF'
#!/bin/bash
DATE=$(date +%Y%m%d)
DB_NAME="nuol_db"     # ❗ เปลี่ยนตาม VM
BACKUP_DIR="/var/backups/postgres"
mkdir -p "$BACKUP_DIR"
sudo -u postgres pg_dump "$DB_NAME" | gzip > "$BACKUP_DIR/${DB_NAME}_${DATE}.sql.gz"
# ส่งไป PBS
proxmox-backup-client backup "$BACKUP_DIR/${DB_NAME}_${DATE}.sql.gz:pgsql/${DB_NAME}" \
  --repository pbsuser@pbs!token-id@10.0.80.11:db-backups   # ❗ เปลี่ยน token
EOF
chmod +x /etc/cron.daily/pg-backup
```

## ✅ ตรวจสอบ

```bash
# ทดสอบ connection จาก K8s node
psql -h 10.0.20.41 -U nuol_user -d nuol_db -c "SELECT version();"

# ดู active connections
sudo -u postgres psql -c "SELECT count(*), state FROM pg_stat_activity GROUP BY state;"
```

## ❗ สรุปค่าที่ต้องเปลี่ยนทุก VM

| VM | listen_address | DB User | Password |
|----|---------------|---------|----------|
| NUOL-db | 10.0.20.41 | nuol_user | กำหนดเอง |
| N8n-db | 10.0.20.42 | n8n | กำหนดเอง |
| keycloak-db | 10.0.20.43 | keycloak | กำหนดเอง |
| NRO-db | 10.0.20.44 | nro_user | กำหนดเอง |
| Moodle-db | 10.0.20.45 | moodle | กำหนดเอง |
| Panel-db | 10.0.20.46 | cpanel | กำหนดเอง |

> **ใช้ password manager เก็บ** อย่าใช้ password เดียวกันทุก DB
