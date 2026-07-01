# 03 — Radius Servers (FreeRADIUS + Eduroam)

| | radius1 | radius2 |
|-|---------|---------|
| IP | 10.0.71.11/24 | 10.0.71.12/24 |
| HA VIP | 10.0.71.20 (Keepalived) | |
| Role | Primary (Active) | Secondary (Active-Standby) |

---

## Step 1: สร้าง VM

```bash
pvesh create /nodes/pve-node-01/qemu \
  --vmid 200 --name radius1 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr71 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

pvesh create /nodes/pve-node-02/qemu \
  --vmid 201 --name radius2 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr71 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom
```

## Step 2: Network Config

```bash
# radius1 — /etc/netplan/00-installer-config.yaml
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.71.11/24       # ❗ 10.0.71.12/24 สำหรับ radius2
      routes:
        - to: default
          via: 10.0.71.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname radius1   # หรือ radius2
```

## Step 3: ติดตั้ง FreeRADIUS

```bash
apt update && apt install -y freeradius freeradius-postgresql freeradius-utils \
  postgresql-client keepalived

# เปิด service
systemctl enable --now freeradius
```

## Step 4: Config FreeRADIUS

### 4.1 ตั้งค่า SQL backend (ใช้ NUOL-db)

```bash
# /etc/freeradius/3.0/mods-available/sql
cat > /etc/freeradius/3.0/mods-available/sql << 'EOF'
sql {
    driver = "rlm_sql_postgresql"
    server = "10.0.20.41"         # ❗ NUOL-db IP
    port = 5432
    login = "radius_user"          # ❗ สร้าง user ใน NUOL-db
    password = "RADIUS_DB_PASS"    # ❗ เปลี่ยน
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

ln -sf /etc/freeradius/3.0/mods-available/sql /etc/freeradius/3.0/mods-enabled/sql
```

### 4.2 สร้าง Radius tables ใน NUOL-db

```bash
# บน NUOL-db (10.0.20.41)
sudo -u postgres psql << 'EOSQL'
CREATE USER radius_user WITH PASSWORD 'RADIUS_DB_PASS';  -- ❗ เปลี่ยน
CREATE DATABASE radius OWNER radius_user;
GRANT ALL PRIVILEGES ON DATABASE radius TO radius_user;
EOSQL

# Import FreeRADIUS schema
cat /usr/share/freeradius/postgresql.sql | psql -h 10.0.20.41 -U radius_user radius
```

### 4.3 ตั้งค่า EAP-TLS สำหรับ Eduroam

```bash
# /etc/freeradius/3.0/mods-available/eap
cat > /etc/freeradius/3.0/mods-available/eap << 'EOF'
eap {
    default_eap_type = tls
    timer_expire = 60
    ignore_unknown_eap_types = no
    cisco_accounting_username_bug = no

    tls-config tls-common {
        private_key_password = YOUR_KEY_PASS   # ❗ เปลี่ยน
        private_key_file = /etc/freeradius/3.0/certs/server.key
        certificate_file = /etc/freeradius/3.0/certs/server.pem
        ca_file = /etc/freeradius/3.0/certs/ca.pem
        dh_file = /etc/freeradius/3.0/certs/dh
        random_file = /dev/urandom

        cipher_list = "DEFAULT"
        tls_min_version = "1.2"
        ocsp {
            enable = no
        }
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
```

### 4.4 สร้าง Certificate สำหรับ EAP

```bash
cd /etc/freeradius/3.0/certs

# สร้าง CA
cat > ca.cnf << 'EOF'
[req]
default_bits = 4096
default_md = sha256
distinguished_name = req_distinguished_name
[req_distinguished_name]
countryName = LA
stateOrProvinceName = Vientiane
organizationName = National University of Laos
commonName = NUOL Root CA
emailAddress = it@nuol.edu.la
EOF

openssl genrsa -out ca.key 4096
openssl req -new -x509 -days 3650 -key ca.key -out ca.pem -config ca.cnf

# สร้าง Server Certificate
cat > server.cnf << 'EOF'
[req]
default_bits = 2048
default_md = sha256
distinguished_name = req_distinguished_name
[req_distinguished_name]
countryName = LA
stateOrProvinceName = Vientiane
organizationName = National University of Laos
commonName = radius.nuol.edu.la                # ❗ เปลี่ยนถ้า hostname ต่างกัน
emailAddress = it@nuol.edu.la
EOF

openssl genrsa -out server.key 2048
openssl req -new -key server.key -out server.csr -config server.cnf
openssl x509 -req -days 1825 -CA ca.pem -CAkey ca.key \
  -CAcreateserial -in server.csr -out server.pem

# DH params
openssl dhparam -out dh 2048

chown -R freerad:freerad /etc/freeradius/3.0/certs
chmod 640 /etc/freeradius/3.0/certs/*.key
```

### 4.5 ตั้งค่า clients (Access Points)

```bash
# /etc/freeradius/3.0/clients.conf
cat >> /etc/freeradius/3.0/clients.conf << 'EOF'
# NUOL Wireless APs
client nuol_wifi {
    ipaddr = 10.0.0.0/8            # ❗ ปรับ subnet ของ AP จริง
    secret = RADIUS_AP_SECRET      # ❗ เปลี่ยน — ต้องตรงกับที่ตั้งใน AP
    shortname = nuol_wifi
    nas_type = cisco               # ❗ เปลี่ยนตาม vendor AP
}

# eduroam peer (NRO Federation)
client eduroam_nro {
    ipaddr = 10.0.71.0/24
    secret = EDUROAM_NRO_SECRET    # ❗ รับจาก eduroam NRO
    shortname = eduroam_nro
}
EOF
```

### 4.6 Virtual Server สำหรับ Eduroam

```bash
# /etc/freeradius/3.0/sites-available/eduroam
cat > /etc/freeradius/3.0/sites-available/eduroam << 'EOF'
server eduroam {
    listen {
        type = auth
        ipaddr = 10.0.71.20        # HA VIP
        port = 1812
    }
    listen {
        type = acct
        ipaddr = 10.0.71.20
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
```

## Step 5: Keepalived สำหรับ HA VIP (10.0.71.20)

### radius1 (MASTER)

```bash
cat > /etc/keepalived/keepalived.conf << 'EOF'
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
    state MASTER                       # BACKUP บน radius2
    interface ens18
    virtual_router_id 71               # ❗ ต้องเหมือนกันทั้งคู่
    priority 100                       # 90 บน radius2
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass KEEPALIVED_PASS      # ❗ เปลี่ยน — ต้องเหมือนกัน radius1/2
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

### radius2 (BACKUP) — เปลี่ยนเฉพาะ 3 บรรทัด

```bash
# state BACKUP
# priority 90
# router_id radius2
```

## Step 6: Sync Config radius1 → radius2

```bash
# ตั้งค่า rsync อัตโนมัติจาก radius1 ไป radius2
cat > /etc/cron.d/radius-sync << 'EOF'
*/5 * * * * root rsync -az --delete \
  /etc/freeradius/3.0/certs/ \
  radius2@10.0.71.12:/etc/freeradius/3.0/certs/
EOF

# ตั้ง ssh key (ไม่ต้องใส่ password)
ssh-keygen -t ed25519 -f /root/.ssh/radius_sync -N ""
ssh-copy-id -i /root/.ssh/radius_sync.pub root@10.0.71.12
```

## ✅ ตรวจสอบ

```bash
# ทดสอบ authentication
echo "User-Name=testuser,User-Password=testpass" | \
  radclient -x 10.0.71.20:1812 auth RADIUS_AP_SECRET

# ดู status
systemctl status freeradius keepalived
ip addr show ens18 | grep 10.0.71.20    # เห็นบน radius1

# ดู log
tail -f /var/log/freeradius/radius.log
```

## ❗ ค่าที่ต้องเปลี่ยน

| ไฟล์ | ค่า | หมายเหตุ |
|------|-----|---------|
| `sql` | `RADIUS_DB_PASS` | ตรงกับ NUOL-db |
| `clients.conf` | `RADIUS_AP_SECRET` | ตั้งใน AP ให้ตรงกัน |
| `clients.conf` | `EDUROAM_NRO_SECRET` | รับจาก eduroam.org |
| `keepalived.conf` | `KEEPALIVED_PASS` | เหมือนกันทั้ง radius1/2 |
| certificates | `commonName` | ชื่อ hostname จริง |
| `eap` | `YOUR_KEY_PASS` | private key password |
