# 02 — PostgreSQL Database Servers

ทำซ้ำขั้นตอนนี้สำหรับ **ทุก DB VM** โดยเปลี่ยนเฉพาะ IP และ database/user name

| VM | IP | Database | ใช้โดย |
|----|----|----------|--------|
| NUOL-db | 10.0.20.41 | nuol_db | nuol.edu.la realm, FreeRADIUS, SimpleSAML |
| N8n-db | 10.0.20.42 | n8n | N8N workflows |
| keycloak-db | 10.0.20.43 | keycloak | Keycloak IAM |
| NRO-db | 10.0.20.44 | nro_db | foreign client realm |
| Moodle-db | 10.0.20.45 | moodle | Moodle LMS |
| Panel-db | 10.0.20.46 | cpanel_db | cPanel management |

---

## Step 1: สร้าง VM ทุกตัวใน Proxmox

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-01/02/03 หรือใช้ Web UI)

```bash
# NUOL-db บน pve-node-01
pvesh create /nodes/pve-node-01/qemu \
  --vmid 300 --name NUOL-db \
  --memory 8192 --cores 4 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:200 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# ทำซ้ำ — เปลี่ยน vmid/name/node/bridge ตามตาราง:
# vmid 301  N8n-db      pve-node-01  bridge=vmbr20  IP=10.0.20.42  disk=100GB
# vmid 302  keycloak-db pve-node-02  bridge=vmbr20  IP=10.0.20.43  disk=100GB
# vmid 303  NRO-db      pve-node-02  bridge=vmbr20  IP=10.0.20.44  disk=100GB
# vmid 304  Moodle-db   pve-node-03  bridge=vmbr20  IP=10.0.20.45  disk=500GB
# vmid 305  Panel-db    pve-node-03  bridge=vmbr20  IP=10.0.20.46  disk=100GB
```

---

## Step 2: Network Config

> 📍 **รันบน: VM แต่ละตัว** — SSH เข้า VM หลังจาก boot จาก ISO แล้ว

ตัวอย่างสำหรับ **NUOL-db (10.0.20.41)** — เปลี่ยน IP ตาม VM:

```bash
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
        addresses: [10.0.21.53, 10.0.21.54]   # DNS ที่ติดตั้งแล้ว
EOF
netplan apply

hostnamectl set-hostname NUOL-db   # ❗ เปลี่ยนตาม VM (N8n-db, keycloak-db, ...)
```

---

## Step 3: ติดตั้ง PostgreSQL 16

> 📍 **รันบน: VM แต่ละตัว** (ทำทุก DB VM — 6 เครื่อง)

```bash
apt install -y curl gnupg
curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /etc/apt/keyrings/postgresql.gpg
echo "deb [signed-by=/etc/apt/keyrings/postgresql.gpg] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
  > /etc/apt/sources.list.d/pgdg.list
apt update && apt install -y postgresql-16

systemctl enable --now postgresql
```

---

## Step 4: สร้าง User และ Database

แต่ละ VM ทำตามหัวข้อของตัวเอง:

### NUOL-db — รันบน 10.0.20.41

> 📍 **รันบน: `NUOL-db` (10.0.20.41)**

```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER nuol_user WITH PASSWORD 'NUOL_DB_PASS';    -- ❗ เปลี่ยน
CREATE DATABASE nuol_db OWNER nuol_user;
-- สร้าง user เพิ่มสำหรับ FreeRADIUS
CREATE USER radius_user WITH PASSWORD 'RADIUS_DB_PASS'; -- ❗ เปลี่ยน
CREATE DATABASE radius OWNER radius_user;
GRANT ALL PRIVILEGES ON DATABASE radius TO radius_user;
EOSQL

# Import FreeRADIUS schema (ทำหลังจากติดตั้ง freeradius บน radius1 แล้ว)
# cat /usr/share/freeradius/postgresql.sql | psql -h 10.0.20.41 -U radius_user radius
```

### N8n-db — รันบน 10.0.20.42

> 📍 **รันบน: `N8n-db` (10.0.20.42)**

```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER n8n WITH PASSWORD 'N8N_DB_PASS';           -- ❗ เปลี่ยน
CREATE DATABASE n8n OWNER n8n;
EOSQL
```

### keycloak-db — รันบน 10.0.20.43

> 📍 **รันบน: `keycloak-db` (10.0.20.43)**

```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER keycloak WITH PASSWORD 'KEYCLOAK_DB_PASS'; -- ❗ เปลี่ยน
CREATE DATABASE keycloak OWNER keycloak;
EOSQL
```

### NRO-db — รันบน 10.0.20.44

> 📍 **รันบน: `NRO-db` (10.0.20.44)**

```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER nro_user WITH PASSWORD 'NRO_DB_PASS';      -- ❗ เปลี่ยน
CREATE DATABASE nro_db OWNER nro_user;
EOSQL
```

### Moodle-db — รันบน 10.0.20.45

> 📍 **รันบน: `Moodle-db` (10.0.20.45)**

```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER moodle WITH PASSWORD 'MOODLE_DB_PASS';     -- ❗ เปลี่ยน
CREATE DATABASE moodle OWNER moodle;
ALTER DATABASE moodle SET default_text_search_config = 'pg_catalog.english';
EOSQL
```

### Panel-db — รันบน 10.0.20.46

> 📍 **รันบน: `Panel-db` (10.0.20.46)**

```bash
sudo -u postgres psql << 'EOSQL'
CREATE USER cpanel WITH PASSWORD 'CPANEL_DB_PASS';     -- ❗ เปลี่ยน
CREATE DATABASE cpanel_db OWNER cpanel;
EOSQL

# Import schema จาก cPanel project
psql -U cpanel -d cpanel_db -h localhost -f /opt/nuol-project/schema.sql
```

---

## Step 5: ตั้งค่า PostgreSQL ให้รับ Remote Connection

> 📍 **รันบน: VM แต่ละตัว** — เปลี่ยน IP และ uncomment เฉพาะ rule ที่ตรงกับ VM นั้น

```bash
# เปลี่ยน listen_addresses ให้ bind IP ของ VM นั้น
# แก้ /etc/postgresql/16/main/postgresql.conf
sed -i "s/#listen_addresses = 'localhost'/listen_addresses = '10.0.20.41'/" \
  /etc/postgresql/16/main/postgresql.conf
# ❗ เปลี่ยน 10.0.20.41 ให้ตรงกับ IP ของ VM ที่กำลังตั้งค่า

# เพิ่ม pg_hba.conf — uncomment เฉพาะบรรทัดที่ตรงกับ VM นี้
cat >> /etc/postgresql/16/main/pg_hba.conf << 'EOF'

# === เพิ่ม rule ตาม VM ที่กำลังตั้งค่า — uncomment เฉพาะ VM นี้ ===

# NUOL-db (10.0.20.41) — รับจาก K8s, Portal, Radius
host    nuol_db    nuol_user    10.0.21.0/24    scram-sha-256
host    nuol_db    nuol_user    10.0.70.0/24    scram-sha-256
host    radius     radius_user  10.0.71.0/24    scram-sha-256

# N8n-db (10.0.20.42) — รับจาก K8s (N8N pod)
# host    n8n        n8n          10.0.21.0/24    scram-sha-256

# keycloak-db (10.0.20.43) — รับจาก K8s (Keycloak pod)
# host    keycloak   keycloak     10.0.21.0/24    scram-sha-256

# NRO-db (10.0.20.44) — รับจาก K8s (NRO service)
# host    nro_db     nro_user     10.0.21.0/24    scram-sha-256

# Moodle-db (10.0.20.45) — รับจาก K8s (Moodle pod)
# host    moodle     moodle       10.0.21.0/24    scram-sha-256

# Panel-db (10.0.20.46) — รับจาก cPanel (K8s หรือ edge)
# host    cpanel_db  cpanel       10.0.21.0/24    scram-sha-256
# host    cpanel_db  cpanel       10.0.70.0/24    scram-sha-256
EOF

systemctl restart postgresql
```

---

## Step 6: ตั้งค่า Firewall

> 📍 **รันบน: VM แต่ละตัว**

```bash
ufw allow from 10.0.21.0/24 to any port 5432 comment "K8s cluster"
ufw allow from 10.0.70.0/24 to any port 5432 comment "Edge proxy / Portal"
ufw allow from 10.0.71.0/24 to any port 5432 comment "Radius"
ufw allow from 10.0.20.0/24 to any port 5432 comment "DB network (inter-DB ถ้าจำเป็น)"
ufw allow from 10.0.80.0/24 to any port 5432 comment "PBS backup"
ufw enable
```

---

## Step 7: ตั้งค่า Backup ผ่าน PBS

> 📍 **รันบน: VM แต่ละตัว** — เปลี่ยน DB_NAME ให้ตรงกับ VM นั้น

```bash
curl -fsSL https://enterprise.proxmox.com/debian/proxmox-release-bookworm.gpg \
  | gpg --dearmor -o /etc/apt/keyrings/proxmox.gpg
echo "deb [signed-by=/etc/apt/keyrings/proxmox.gpg] https://enterprise.proxmox.com/debian/pbs bookworm pbs-no-subscription" \
  > /etc/apt/sources.list.d/pbs-client.list
apt update && apt install -y proxmox-backup-client

cat > /etc/cron.daily/pg-backup << 'EOF'
#!/bin/bash
DATE=$(date +%Y%m%d)
DB_NAME="nuol_db"     # ❗ เปลี่ยนตาม VM: n8n / keycloak / nro_db / moodle / cpanel_db
BACKUP_DIR="/var/backups/postgres"
mkdir -p "$BACKUP_DIR"
sudo -u postgres pg_dump "$DB_NAME" | gzip > "$BACKUP_DIR/${DB_NAME}_${DATE}.sql.gz"
proxmox-backup-client backup "$BACKUP_DIR/${DB_NAME}_${DATE}.sql.gz:pgsql/${DB_NAME}" \
  --repository pbsuser@pbs!backup-token@10.0.80.11:db-backups   # ❗ เปลี่ยน token
EOF
chmod +x /etc/cron.daily/pg-backup
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: k8s-cp1 หรือ bastion** — ทดสอบ connect จากนอก VM

```bash
# ทดสอบ connection จาก K8s node ไปทุก DB
psql -h 10.0.20.41 -U nuol_user  -d nuol_db   -c "SELECT version();"
psql -h 10.0.20.42 -U n8n        -d n8n        -c "SELECT version();"
psql -h 10.0.20.43 -U keycloak   -d keycloak   -c "SELECT version();"
psql -h 10.0.20.44 -U nro_user   -d nro_db     -c "SELECT version();"
psql -h 10.0.20.45 -U moodle     -d moodle     -c "SELECT version();"
psql -h 10.0.20.46 -U cpanel     -d cpanel_db  -c "SELECT version();"

# ดู active connections (รันบน VM แต่ละตัว)
sudo -u postgres psql -c "SELECT count(*), state FROM pg_stat_activity GROUP BY state;"
```

---

## ❗ สรุปค่าที่ต้องเปลี่ยนทุก VM

| VM | IP | listen_address | DB User | Password |
|----|----|----|---------|----------|
| NUOL-db | 10.0.20.41 | 10.0.20.41 | nuol_user | กำหนดเอง |
| N8n-db | 10.0.20.42 | 10.0.20.42 | n8n | กำหนดเอง |
| keycloak-db | 10.0.20.43 | 10.0.20.43 | keycloak | กำหนดเอง |
| NRO-db | 10.0.20.44 | 10.0.20.44 | nro_user | กำหนดเอง |
| Moodle-db | 10.0.20.45 | 10.0.20.45 | moodle | กำหนดเอง |
| Panel-db | 10.0.20.46 | 10.0.20.46 | cpanel | กำหนดเอง |

> **ใช้ password manager เก็บ** อย่าใช้ password เดียวกันทุก DB
