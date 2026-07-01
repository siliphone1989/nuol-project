# 01 — DNS Servers (dns1-Server / dns2-Server)

**ติดตั้งก่อนทุก VM อื่น** เพราะ service อื่นต้องการ DNS resolution

| | dns1-Server | dns2-Server |
|-|-------------|-------------|
| IP | 10.0.21.53/24 | 10.0.21.54/24 |
| Gateway | 10.0.21.1 | 10.0.21.1 |
| Role | Authoritative Primary | Authoritative Secondary |

---

## Step 1: สร้าง VM ใน Proxmox

```bash
# รัน Proxmox node ที่ต้องการ
pvesh create /nodes/pve-node-01/qemu \
  --vmid 601 --name dns1-Server \
  --memory 2048 --cores 2 \
  --net0 virtio,bridge=vmbr21 \
  --scsi0 local-lvm:32 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2

# dns2 บน pve-node-02
pvesh create /nodes/pve-node-02/qemu \
  --vmid 602 --name dns2-Server \
  --memory 2048 --cores 2 \
  --net0 virtio,bridge=vmbr21 \
  --scsi0 local-lvm:32 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom
```

## Step 2: ตั้งค่า Network (ทำทั้ง dns1 และ dns2)

```bash
# /etc/netplan/00-installer-config.yaml

# ===== dns1-Server =====
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.21.53/24       # ← เปลี่ยนเป็น 10.0.21.54/24 สำหรับ dns2
      routes:
        - to: default
          via: 10.0.21.1
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]   # bootstrap ก่อน
EOF

netplan apply
hostnamectl set-hostname dns1-Server   # หรือ dns2-Server
```

## Step 3: ติดตั้ง PowerDNS + PowerDNS-Admin

```bash
apt update && apt install -y pdns-server pdns-backend-pgsql postgresql postgresql-client curl

# สร้าง DB สำหรับ PowerDNS
sudo -u postgres psql << 'EOSQL'
CREATE USER pdns WITH PASSWORD 'pdns_password';   -- ❗ เปลี่ยน password
CREATE DATABASE pdns OWNER pdns;
GRANT ALL PRIVILEGES ON DATABASE pdns TO pdns;
EOSQL

# Import schema
curl -fsSL https://raw.githubusercontent.com/PowerDNS/pdns/master/modules/gpgsqlbackend/schema.pgsql.sql \
  | sudo -u postgres psql pdns

# /etc/powerdns/pdns.conf
cat > /etc/powerdns/pdns.conf << 'EOF'
# ===== dns1-Server =====
local-address=10.0.21.53         # ❗ เปลี่ยนเป็น 10.0.21.54 สำหรับ dns2
local-port=53
launch=gpgsql

gpgsql-host=localhost
gpgsql-dbname=pdns
gpgsql-user=pdns
gpgsql-password=pdns_password    # ❗ เปลี่ยนตาม password ที่ตั้ง

# Primary (dns1 เท่านั้น)
primary=yes
# Secondary (dns2 เท่านั้น — แทน primary=yes)
# secondary=yes
# autosecondary=yes

api=yes
api-key=pdns-api-key-change-me   # ❗ เปลี่ยน
webserver=yes
webserver-address=0.0.0.0
webserver-port=8081
webserver-allow-from=10.0.0.0/8
EOF

systemctl enable --now pdns
```

## Step 4: เพิ่ม Zone สำหรับ nuol.edu.la

```bash
# ทำบน dns1 เท่านั้น (primary)
pdnsutil create-zone nuol.edu.la
pdnsutil add-record nuol.edu.la . SOA 'dns1.nuol.edu.la. hostmaster.nuol.edu.la. 1 10800 3600 604800 3600'
pdnsutil add-record nuol.edu.la . NS dns1.nuol.edu.la.
pdnsutil add-record nuol.edu.la . NS dns2.nuol.edu.la.

# A records สำหรับ infra
pdnsutil add-record nuol.edu.la dns1 A 10.0.21.53
pdnsutil add-record nuol.edu.la dns2 A 10.0.21.54
pdnsutil add-record nuol.edu.la k8s-cp1 A 10.0.21.11
pdnsutil add-record nuol.edu.la k8s-cp2 A 10.0.21.12
pdnsutil add-record nuol.edu.la k8s-cp3 A 10.0.21.13
pdnsutil add-record nuol.edu.la k8s-w1 A 10.0.21.21
pdnsutil add-record nuol.edu.la k8s-w2 A 10.0.21.22
pdnsutil add-record nuol.edu.la k8s-w3 A 10.0.21.23
pdnsutil add-record nuol.edu.la radius1 A 10.0.71.11
pdnsutil add-record nuol.edu.la radius2 A 10.0.71.12
pdnsutil add-record nuol.edu.la panel-db A 10.0.20.46
pdnsutil add-record nuol.edu.la edge-proxy1 A 10.0.70.11
pdnsutil add-record nuol.edu.la edge-proxy2 A 10.0.70.12
pdnsutil add-record nuol.edu.la portal A 10.0.70.21

# Records สำหรับ services
pdnsutil add-record nuol.edu.la panel A 10.0.70.100         # cPanel ผ่าน HA edge VIP
pdnsutil add-record nuol.edu.la moodle A 10.0.70.100
pdnsutil add-record nuol.edu.la keycloak A 10.0.70.100
pdnsutil add-record nuol.edu.la n8n A 10.0.70.100
pdnsutil add-record nuol.edu.la grafana A 10.0.70.100
pdnsutil add-record nuol.edu.la jaeger A 10.0.70.100
pdnsutil add-record nuol.edu.la wifi A 10.0.70.21           # Portal WiFi

pdnsutil rectify-zone nuol.edu.la

# ตั้ง notify ไปยัง dns2
pdnsutil set-meta nuol.edu.la ALSO-NOTIFY 10.0.21.54
```

## Step 5: ติดตั้ง PowerDNS-Admin (Web UI)

```bash
apt install -y python3-pip python3-venv git libpq-dev

cd /opt
git clone https://github.com/PowerDNS-Admin/PowerDNS-Admin.git pdns-admin
cd pdns-admin
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# /opt/pdns-admin/configs/production.py
cat > configs/production.py << 'EOF'
SECRET_KEY = 'change-me-production-secret'    # ❗ เปลี่ยน
BIND_ADDRESS = '0.0.0.0'
PORT = 9191
SQLALCHEMY_DATABASE_URI = 'postgresql://pdns:pdns_password@localhost/pdns'  # ❗ เปลี่ยน password
PDNS_STATS_URL = 'http://localhost:8081/'
PDNS_API_KEY = 'pdns-api-key-change-me'       # ❗ ต้องตรงกับ pdns.conf
PDNS_VERSION = '4.6'
EOF

flask db upgrade
flask db seed

# Systemd service
cat > /etc/systemd/system/pdns-admin.service << 'EOF'
[Unit]
Description=PowerDNS Admin
After=network.target

[Service]
User=www-data
WorkingDirectory=/opt/pdns-admin
Environment=FLASK_APP=powerdnsadmin/__init__.py
Environment=FLASK_CONF=../configs/production.py
ExecStart=/opt/pdns-admin/venv/bin/gunicorn -b 0.0.0.0:9191 powerdnsadmin:create_app()
Restart=always

[Install]
WantedBy=multi-user.target
EOF

systemctl enable --now pdns-admin
```

## Step 6: ตั้งค่า dns2 เป็น Secondary

```bash
# บน dns2-Server เท่านั้น
# /etc/powerdns/pdns.conf — เปลี่ยน secondary=yes แทน primary=yes

# เพิ่ม superslave (รับ zone จาก dns1 อัตโนมัติ)
sudo -u postgres psql pdns -c "
  INSERT INTO supermasters (ip, nameserver, account)
  VALUES ('10.0.21.53', 'dns1.nuol.edu.la', 'nuol');
"

systemctl restart pdns
```

## ✅ ตรวจสอบ

```bash
# ทดสอบ query
dig @10.0.21.53 panel.nuol.edu.la A
dig @10.0.21.54 moodle.nuol.edu.la A

# ตรวจ zone transfer
dig @10.0.21.54 nuol.edu.la AXFR
```

## ❗ จุดที่ต้องเปลี่ยน

| ไฟล์ | ค่า | เปลี่ยนเป็น |
|------|-----|------------|
| `pdns.conf` | `pdns_password` | รหัสผ่าน PostgreSQL จริง |
| `pdns.conf` | `pdns-api-key-change-me` | API key สุ่มใหม่ |
| `production.py` | `change-me-production-secret` | Secret key สุ่มใหม่ |
| A records | ทุก IP | ตรงกับ network จริง |
