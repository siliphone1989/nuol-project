# 03 — Radius Servers (FreeRADIUS + Eduroam)

| | radius1 | radius2 |
|-|---------|---------|
| IP | 10.0.71.11/24 | 10.0.71.12/24 |
| HA VIP | 10.0.71.20 (Keepalived) | |
| Role | Primary (MASTER) | Secondary (BACKUP) |

**ต้องมีก่อน:** NUOL-db (10.0.20.41) พร้อมและมี user `radius_user` แล้ว (docs/02)

---

## ⚙️ กำหนดค่าก่อนเริ่ม

> 📍 **รันบน: `radius1`** — source ไฟล์นี้ทุก step

```bash
# Copy ค่าจาก /root/db-secrets.env ที่สร้างไว้ใน docs/02 แล้วเพิ่มค่า Radius:
source /root/db-secrets.env

cat >> /root/radius-vars.env << EOF
RADIUS_AP_SECRET="$(openssl rand -hex 16)"
EDUROAM_NRO_SECRET="eduroam-nro-secret-จาก-nro-provider"
KEEPALIVED_RADIUS_PASS="$(openssl rand -hex 12)"
EAP_KEY_PASS="$(openssl rand -hex 16)"
EOF
chmod 600 /root/radius-vars.env
cat /root/radius-vars.env
```

> Copy `/root/radius-vars.env` และ `/root/db-secrets.env` ไปวางบน **radius2** ก่อนเริ่ม

---

## Step 1: สร้าง VM

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-01 / pve-node-02)

```bash
# radius1 บน pve-node-01
pvesh create /nodes/pve-node-01/qemu \
  --vmid 200 --name radius1 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr71 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2

# radius2 บน pve-node-02
pvesh create /nodes/pve-node-02/qemu \
  --vmid 201 --name radius2 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr71 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2
```

---

## Step 2: Network Config

### radius1

> 📍 **รันบน: `radius1` (10.0.71.11)**

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.71.11/24
      routes:
        - to: default
          via: 10.0.71.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname radius1
```

### radius2

> 📍 **รันบน: `radius2` (10.0.71.12)**

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.71.12/24
      routes:
        - to: default
          via: 10.0.71.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname radius2
```

---

## Step 3: ติดตั้ง FreeRADIUS

> 📍 **รันบน: `radius1` และ `radius2`** — คำสั่งเหมือนกัน

```bash
apt update && apt install -y \
  freeradius freeradius-postgresql freeradius-utils \
  postgresql-client keepalived

systemctl enable freeradius   # ยังไม่ start — config ก่อน
```

---

## Step 4: Config FreeRADIUS

> 📍 **รันบน: `radius1`** — ทำครั้งเดียว แล้ว sync ไป radius2 ใน Step 7

### 4.1 SQL Backend

```bash
source /root/db-secrets.env

cat > /etc/freeradius/3.0/mods-available/sql << EOF
sql {
    driver = "rlm_sql_postgresql"
    server = "10.0.20.41"
    port = 5432
    login = "radius_user"
    password = "${RADIUS_DB_PASS}"
    radius_db = "radius"

    acct_table1 = "radacct"
    acct_table2 = "radacct"
    postauth_table = "radpostauth"
    authcheck_table = "radcheck"
    groupcheck_table = "radgroupcheck"
    authreply_table = "radreply"
    groupreply_table = "radgroupreply"
    usergroup_table = "radusergroup"

    read_groups = yes
    pool {
        start = 5
        min = 4
        max = 10
        idle_timeout = 300
    }
}
EOF

ln -sf /etc/freeradius/3.0/mods-available/sql \
       /etc/freeradius/3.0/mods-enabled/sql
```

### 4.2 Import FreeRADIUS Schema ลง NUOL-db

> 📍 **รันบน: `radius1`**

```bash
source /root/db-secrets.env
cat /usr/share/freeradius/postgresql.sql \
  | psql -h 10.0.20.41 -U radius_user radius
echo "✅ FreeRADIUS schema imported"
```

### 4.3 สร้าง Certificate สำหรับ EAP-TLS

> 📍 **รันบน: `radius1`** — สร้างครั้งเดียว แล้ว sync ไป radius2

```bash
source /root/radius-vars.env
cd /etc/freeradius/3.0/certs

# CA
cat > ca.cnf << 'EOF'
[req]
default_bits = 4096
default_md = sha256
distinguished_name = req_distinguished_name
x509_extensions = v3_ca
[req_distinguished_name]
C = LA
ST = Vientiane
O = National University of Laos
CN = NUOL Root CA
emailAddress = it@nuol.edu.la
[v3_ca]
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid:always,issuer
basicConstraints = critical,CA:true
EOF

openssl genrsa -out ca.key 4096
openssl req -new -x509 -days 3650 -key ca.key -out ca.pem -config ca.cnf -batch

# Server Certificate
cat > server.cnf << 'EOF'
[req]
default_bits = 2048
default_md = sha256
distinguished_name = req_distinguished_name
[req_distinguished_name]
C = LA
ST = Vientiane
O = National University of Laos
CN = radius.nuol.edu.la
emailAddress = it@nuol.edu.la
EOF

openssl genrsa -aes256 -passout pass:${EAP_KEY_PASS} -out server.key 2048
openssl req -new -key server.key -out server.csr \
  -config server.cnf -passin pass:${EAP_KEY_PASS} -batch
openssl x509 -req -days 1825 -CA ca.pem -CAkey ca.key \
  -CAcreateserial -in server.csr -out server.pem

openssl dhparam -out dh 2048

chown -R freerad:freerad /etc/freeradius/3.0/certs
chmod 640 /etc/freeradius/3.0/certs/*.key
echo "✅ Certificates สร้างแล้ว"
```

### 4.4 Config EAP

```bash
source /root/radius-vars.env

cat > /etc/freeradius/3.0/mods-available/eap << EOF
eap {
    default_eap_type = peap
    timer_expire = 60
    ignore_unknown_eap_types = no

    tls-config tls-common {
        private_key_password = ${EAP_KEY_PASS}
        private_key_file = /etc/freeradius/3.0/certs/server.key
        certificate_file = /etc/freeradius/3.0/certs/server.pem
        ca_file = /etc/freeradius/3.0/certs/ca.pem
        dh_file = /etc/freeradius/3.0/certs/dh
        random_file = /dev/urandom
        cipher_list = "DEFAULT:!EXPORT:!LOW:!NULL"
        tls_min_version = "1.2"
    }

    tls {
        tls = tls-common
    }

    peap {
        tls = tls-common
        default_eap_type = mschapv2
    }

    mschapv2 {}
}
EOF

ln -sf /etc/freeradius/3.0/mods-available/eap \
       /etc/freeradius/3.0/mods-enabled/eap
```

### 4.5 ตั้งค่า Clients (Access Points)

```bash
source /root/radius-vars.env

cat >> /etc/freeradius/3.0/clients.conf << EOF

# NUOL Wireless APs
client nuol_wifi {
    ipaddr = 10.0.0.0/8
    secret = ${RADIUS_AP_SECRET}
    shortname = nuol_wifi
    nas_type = other
}

# eduroam peer (NRO Federation)
client eduroam_nro {
    ipaddr = 10.0.71.0/24
    secret = ${EDUROAM_NRO_SECRET}
    shortname = eduroam_nro
}
EOF
```

### 4.6 Virtual Server Eduroam

```bash
cat > /etc/freeradius/3.0/sites-available/eduroam << 'EOF'
server eduroam {
    listen {
        type = auth
        ipaddr = *
        port = 1812
    }
    listen {
        type = acct
        ipaddr = *
        port = 1813
    }

    authorize {
        filter_username
        preprocess
        eap { ok = return }
        sql
        expiration
        logintime
    }

    authenticate {
        eap
    }

    accounting {
        detail
        sql
    }

    post-auth {
        sql
        Post-Auth-Type REJECT {
            sql
        }
    }
}
EOF

ln -sf /etc/freeradius/3.0/sites-available/eduroam \
       /etc/freeradius/3.0/sites-enabled/eduroam

# ทดสอบ config ก่อน start
freeradius -XC && echo "✅ Config ถูกต้อง"

systemctl start freeradius
systemctl status freeradius --no-pager
```

---

## Step 5: Keepalived HA VIP (10.0.71.20)

### radius1 — MASTER

> 📍 **รันบน: `radius1` (10.0.71.11) เท่านั้น**

```bash
source /root/radius-vars.env

cat > /etc/keepalived/keepalived.conf << EOF
global_defs {
    router_id radius1
    enable_script_security
}

vrrp_script chk_radius {
    script "/usr/bin/systemctl is-active freeradius"
    interval 3
    weight -20
}

vrrp_instance VI_RADIUS {
    state MASTER
    interface ens18
    virtual_router_id 71
    priority 100
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass ${KEEPALIVED_RADIUS_PASS}
    }
    virtual_ipaddress {
        10.0.71.20/24 dev ens18
    }
    track_script {
        chk_radius
    }
}
EOF

systemctl enable --now keepalived
ip addr show ens18 | grep 10.0.71.20 && echo "✅ VIP active บน radius1"
```

### radius2 — BACKUP

> 📍 **รันบน: `radius2` (10.0.71.12) เท่านั้น**

```bash
source /root/radius-vars.env

cat > /etc/keepalived/keepalived.conf << EOF
global_defs {
    router_id radius2
    enable_script_security
}

vrrp_script chk_radius {
    script "/usr/bin/systemctl is-active freeradius"
    interval 3
    weight -20
}

vrrp_instance VI_RADIUS {
    state BACKUP
    interface ens18
    virtual_router_id 71
    priority 90
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass ${KEEPALIVED_RADIUS_PASS}
    }
    virtual_ipaddress {
        10.0.71.20/24 dev ens18
    }
    track_script {
        chk_radius
    }
}
EOF

systemctl enable --now keepalived
```

---

## Step 6: เพิ่ม Test User สำหรับทดสอบ

> 📍 **รันบน: `radius1`**

```bash
source /root/db-secrets.env

psql -h 10.0.20.41 -U radius_user radius << 'EOSQL'
INSERT INTO radcheck (username, attribute, op, value)
VALUES ('testuser', 'Cleartext-Password', ':=', 'testpass123');
EOSQL
echo "✅ test user สร้างแล้ว: testuser / testpass123"
```

---

## Step 7: Sync radius1 → radius2

> 📍 **รันบน: `radius1` (10.0.71.11)** — ตั้ง SSH key และ rsync

```bash
# สร้าง SSH key สำหรับ sync
ssh-keygen -t ed25519 -f /root/.ssh/radius_sync -N "" -q
ssh-copy-id -i /root/.ssh/radius_sync.pub root@10.0.71.12

# ทดสอบ sync ครั้งแรก
rsync -az --delete \
  -e "ssh -i /root/.ssh/radius_sync" \
  /etc/freeradius/3.0/ \
  root@10.0.71.12:/etc/freeradius/3.0/

# ตั้ง cron sync ทุก 5 นาที
cat > /etc/cron.d/radius-sync << 'EOF'
*/5 * * * * root rsync -az --delete \
  -e "ssh -i /root/.ssh/radius_sync" \
  /etc/freeradius/3.0/ \
  root@10.0.71.12:/etc/freeradius/3.0/ && \
  ssh -i /root/.ssh/radius_sync root@10.0.71.12 "systemctl reload freeradius"
EOF

echo "✅ sync cron ตั้งค่าแล้ว"
```

> 📍 **รันบน: `radius2`** — start FreeRADIUS หลัง sync ครั้งแรก

```bash
freeradius -XC && echo "✅ Config OK"
systemctl enable --now freeradius
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `radius1` หรือ bastion**

```bash
source /root/radius-vars.env

# ทดสอบ auth ผ่าน VIP
radtest testuser testpass123 10.0.71.20 0 ${RADIUS_AP_SECRET}
# ผลที่ต้องเห็น: Received Access-Accept

# VIP อยู่บน radius1 (MASTER)
ip addr show ens18 | grep 10.0.71.20

# ทดสอบ failover
echo "--- หยุด radius1 ---"
systemctl stop freeradius
sleep 5
ssh root@10.0.71.12 "ip addr show ens18 | grep 10.0.71.20"
# ต้องเห็น VIP ย้ายไป radius2 แล้ว
systemctl start freeradius

# ดู log
tail -20 /var/log/freeradius/radius.log
```

---

## ❗ สรุปค่าที่ต้องบันทึก

| ค่า | ใช้ที่ไหน |
|-----|----------|
| `RADIUS_DB_PASS` | FreeRADIUS → NUOL-db |
| `RADIUS_AP_SECRET` | FreeRADIUS clients.conf ↔ Access Points |
| `EDUROAM_NRO_SECRET` | รับจาก eduroam NRO provider |
| `KEEPALIVED_RADIUS_PASS` | ต้องเหมือนกัน radius1/2 |
| `EAP_KEY_PASS` | private key ของ server certificate |

> ค่าทั้งหมดอยู่ใน `/root/radius-vars.env`
