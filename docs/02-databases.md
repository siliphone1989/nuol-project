# 02 — PostgreSQL Database Servers

ทำซ้ำสำหรับ **ทุก DB VM** — แต่ละ VM ติดตั้ง PostgreSQL 16 แล้วสร้าง database ของตัวเอง

| VM | IP | Database | ใช้โดย |
|----|----|----------|--------|
| NUOL-db | 10.0.20.41 | nuol_db, radius | Portal, FreeRADIUS, SimpleSAML |
| N8n-db | 10.0.20.42 | n8n | N8N workflows |
| keycloak-db | 10.0.20.43 | keycloak | Keycloak IAM |
| NRO-db | 10.0.20.44 | nro_db | Foreign client realm |
| Moodle-db | 10.0.20.45 | moodle | Moodle LMS |
| Panel-db | 10.0.20.46 | cpanel_db | cPanel management |

---

## ⚙️ กำหนดค่าก่อนเริ่ม

รันบน **bastion / k8s-cp1** เพื่อสร้าง password สุ่มทุกตัวครั้งเดียว:

```bash
cat > /root/db-secrets.env << EOF
NUOL_DB_PASS="$(openssl rand -base64 24)"
RADIUS_DB_PASS="$(openssl rand -base64 24)"
N8N_DB_PASS="$(openssl rand -base64 24)"
KEYCLOAK_DB_PASS="$(openssl rand -base64 24)"
NRO_DB_PASS="$(openssl rand -base64 24)"
MOODLE_DB_PASS="$(openssl rand -base64 24)"
CPANEL_DB_PASS="$(openssl rand -base64 24)"
EOF
chmod 600 /root/db-secrets.env
cat /root/db-secrets.env   # บันทึกลง Password Manager ก่อนดำเนินการต่อ
```

> Copy ไฟล์นี้ไปวางไว้บน **แต่ละ DB VM** ที่ `/root/db-secrets.env` ก่อน Step 4

---

## Step 1: สร้าง VM ทุกตัวใน Proxmox

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-01/02/03 หรือ Web UI)

```bash
# NUOL-db — pve-node-01
pvesh create /nodes/pve-node-01/qemu \
  --vmid 300 --name NUOL-db \
  --memory 8192 --cores 4 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:200 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# N8n-db — pve-node-01
pvesh create /nodes/pve-node-01/qemu \
  --vmid 301 --name N8n-db \
  --memory 4096 --cores 2 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# keycloak-db — pve-node-02
pvesh create /nodes/pve-node-02/qemu \
  --vmid 302 --name keycloak-db \
  --memory 4096 --cores 2 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# NRO-db — pve-node-02
pvesh create /nodes/pve-node-02/qemu \
  --vmid 303 --name NRO-db \
  --memory 4096 --cores 2 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# Moodle-db — pve-node-03 (ใหญ่กว่า)
pvesh create /nodes/pve-node-03/qemu \
  --vmid 304 --name Moodle-db \
  --memory 8192 --cores 4 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:500 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# Panel-db — pve-node-03
pvesh create /nodes/pve-node-03/qemu \
  --vmid 305 --name Panel-db \
  --memory 4096 --cores 2 \
  --net0 virtio,bridge=vmbr20 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom
```

---

## Step 2: Network Config

> 📍 **รันบน: แต่ละ DB VM** — ทำบน VM แต่ละเครื่องหลัง SSH เข้าได้

เปลี่ยน `DB_IP` และ `DB_HOSTNAME` ให้ตรงกับ VM ที่กำลังตั้งค่า:

| VM | DB_IP | DB_HOSTNAME |
|----|-------|-------------|
| NUOL-db | 10.0.20.41 | NUOL-db |
| N8n-db | 10.0.20.42 | N8n-db |
| keycloak-db | 10.0.20.43 | keycloak-db |
| NRO-db | 10.0.20.44 | NRO-db |
| Moodle-db | 10.0.20.45 | Moodle-db |
| Panel-db | 10.0.20.46 | Panel-db |

```bash
# แก้ค่าสองบรรทัดนี้ก่อนรัน
DB_IP="10.0.20.41"        # เปลี่ยนตาม VM
DB_HOSTNAME="NUOL-db"     # เปลี่ยนตาม VM

cat > /etc/netplan/00-installer-config.yaml << EOF
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - ${DB_IP}/24
      routes:
        - to: default
          via: 10.0.20.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname ${DB_HOSTNAME}
echo "✅ Network: ${DB_IP} hostname: ${DB_HOSTNAME}"
```

---

## Step 3: ติดตั้ง PostgreSQL 16

> 📍 **รันบน: ทุก DB VM** (ทำซ้ำ 6 เครื่อง — คำสั่งเหมือนกันทั้งหมด)

```bash
apt install -y curl gnupg lsb-release
curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  | gpg --dearmor -o /etc/apt/keyrings/postgresql.gpg
echo "deb [signed-by=/etc/apt/keyrings/postgresql.gpg] \
  https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
  > /etc/apt/sources.list.d/pgdg.list
apt update && apt install -y postgresql-16

systemctl enable --now postgresql
pg_lsclusters   # ต้องเห็น cluster "16 main" online
```

---

## Step 4: สร้าง User และ Database

ทำตาม VM ที่กำลังตั้งค่า:

### NUOL-db (10.0.20.41)

> 📍 **รันบน: `NUOL-db`**

```bash
source /root/db-secrets.env

sudo -u postgres psql << EOSQL
CREATE USER nuol_user WITH PASSWORD '${NUOL_DB_PASS}';
CREATE DATABASE nuol_db OWNER nuol_user;
CREATE USER radius_user WITH PASSWORD '${RADIUS_DB_PASS}';
CREATE DATABASE radius OWNER radius_user;
GRANT ALL PRIVILEGES ON DATABASE radius TO radius_user;
EOSQL

echo "✅ NUOL-db: nuol_db, radius สร้างแล้ว"
```

### N8n-db (10.0.20.42)

> 📍 **รันบน: `N8n-db`**

```bash
source /root/db-secrets.env

sudo -u postgres psql << EOSQL
CREATE USER n8n WITH PASSWORD '${N8N_DB_PASS}';
CREATE DATABASE n8n OWNER n8n;
EOSQL

echo "✅ N8n-db: n8n สร้างแล้ว"
```

### keycloak-db (10.0.20.43)

> 📍 **รันบน: `keycloak-db`**

```bash
source /root/db-secrets.env

sudo -u postgres psql << EOSQL
CREATE USER keycloak WITH PASSWORD '${KEYCLOAK_DB_PASS}';
CREATE DATABASE keycloak OWNER keycloak;
EOSQL

echo "✅ keycloak-db: keycloak สร้างแล้ว"
```

### NRO-db (10.0.20.44)

> 📍 **รันบน: `NRO-db`**

```bash
source /root/db-secrets.env

sudo -u postgres psql << EOSQL
CREATE USER nro_user WITH PASSWORD '${NRO_DB_PASS}';
CREATE DATABASE nro_db OWNER nro_user;
EOSQL

echo "✅ NRO-db: nro_db สร้างแล้ว"
```

### Moodle-db (10.0.20.45)

> 📍 **รันบน: `Moodle-db`**

```bash
source /root/db-secrets.env

sudo -u postgres psql << EOSQL
CREATE USER moodle WITH PASSWORD '${MOODLE_DB_PASS}';
CREATE DATABASE moodle OWNER moodle;
ALTER DATABASE moodle SET default_text_search_config = 'pg_catalog.english';
EOSQL

echo "✅ Moodle-db: moodle สร้างแล้ว"
```

### Panel-db (10.0.20.46)

> 📍 **รันบน: `Panel-db`**

```bash
source /root/db-secrets.env

sudo -u postgres psql << EOSQL
CREATE USER cpanel WITH PASSWORD '${CPANEL_DB_PASS}';
CREATE DATABASE cpanel_db OWNER cpanel;
EOSQL

echo "✅ Panel-db: cpanel_db สร้างแล้ว"
```

---

## Step 5: ตั้งค่า PostgreSQL ให้รับ Remote Connection

> 📍 **รันบน: แต่ละ DB VM** — ทำบนเครื่องที่กำลังตั้งค่า

```bash
# กำหนด DB_IP ให้ตรงกับ VM นี้ (เปลี่ยนทุกครั้ง)
DB_IP="10.0.20.41"   # เปลี่ยนตาม VM

# 1) เปิด listen บน IP ของ VM นี้
sed -i "s|#listen_addresses = 'localhost'|listen_addresses = '${DB_IP}'|" \
  /etc/postgresql/16/main/postgresql.conf

# 2) เพิ่ม pg_hba.conf อนุญาตเฉพาะ K8s และ subnet ที่เกี่ยวข้อง
cat >> /etc/postgresql/16/main/pg_hba.conf << 'HBAEOF'

# NUOL infrastructure subnets
host    all    all    10.0.21.0/24    scram-sha-256
host    all    all    10.0.70.0/24    scram-sha-256
host    all    all    10.0.71.0/24    scram-sha-256
host    all    all    10.0.80.0/24    scram-sha-256
HBAEOF

systemctl restart postgresql
echo "✅ PostgreSQL listening on ${DB_IP}:5432"
```

---

## Step 6: ตั้งค่า Firewall

> 📍 **รันบน: ทุก DB VM**

```bash
ufw allow from 10.0.21.0/24 to any port 5432 comment "K8s cluster"
ufw allow from 10.0.70.0/24 to any port 5432 comment "Edge / Portal"
ufw allow from 10.0.71.0/24 to any port 5432 comment "Radius"
ufw allow from 10.0.80.0/24 to any port 5432 comment "PBS backup"
ufw --force enable
ufw status
```

---

## Step 7: Import FreeRADIUS Schema (NUOL-db เท่านั้น)

> 📍 **รันบน: `radius1` (10.0.71.11)** — ทำหลังจากติดตั้ง FreeRADIUS แล้ว (docs/03)

```bash
source /root/db-secrets.env
cat /usr/share/freeradius/postgresql.sql \
  | psql -h 10.0.20.41 -U radius_user radius
echo "✅ FreeRADIUS schema imported"
```

---

## Step 8: Import cPanel Schema (Panel-db เท่านั้น)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** — ทำหลังจาก clone project แล้ว

```bash
source /root/db-secrets.env
psql -h 10.0.20.46 -U cpanel -d cpanel_db -f /opt/nuol-project/schema.sql
echo "✅ cPanel schema imported"
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** — ทดสอบ connect จากนอก VM

```bash
apt install -y postgresql-client   # ถ้ายังไม่มี

psql -h 10.0.20.41 -U nuol_user  -d nuol_db   -c "SELECT version();" -t
psql -h 10.0.20.42 -U n8n        -d n8n        -c "SELECT version();" -t
psql -h 10.0.20.43 -U keycloak   -d keycloak   -c "SELECT version();" -t
psql -h 10.0.20.44 -U nro_user   -d nro_db     -c "SELECT version();" -t
psql -h 10.0.20.45 -U moodle     -d moodle     -c "SELECT version();" -t
psql -h 10.0.20.46 -U cpanel     -d cpanel_db  -c "SELECT version();" -t

# ผลที่ต้องเห็น 6 บรรทัด เช่น:
#  PostgreSQL 16.x on x86_64-pc-linux-gnu ...
```

---

## ❗ สรุปค่าที่ต้องบันทึก

| VM | User | Database | Password var |
|----|------|----------|-------------|
| NUOL-db | nuol_user | nuol_db | `NUOL_DB_PASS` |
| NUOL-db | radius_user | radius | `RADIUS_DB_PASS` |
| N8n-db | n8n | n8n | `N8N_DB_PASS` |
| keycloak-db | keycloak | keycloak | `KEYCLOAK_DB_PASS` |
| NRO-db | nro_user | nro_db | `NRO_DB_PASS` |
| Moodle-db | moodle | moodle | `MOODLE_DB_PASS` |
| Panel-db | cpanel | cpanel_db | `CPANEL_DB_PASS` |

> ค่าทั้งหมดอยู่ใน `/root/db-secrets.env` — เก็บใน Password Manager ด้วย
