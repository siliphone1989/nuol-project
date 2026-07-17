# 01 — DNS Servers (dns1-Server / dns2-Server)

**ติดตั้งก่อนทุก VM อื่น** — service ทุกตัวต้องการ DNS resolution

| | dns1-Server | dns2-Server |
|-|-------------|-------------|
| IP | 10.0.21.53/24 | 10.0.21.54/24 |
| Gateway | 10.0.21.1 | 10.0.21.1 |
| Role | Authoritative Primary | Authoritative Secondary |

---

## ⚙️ กำหนดค่าก่อนเริ่ม

คัดลอก block นี้ไปรันบน **dns1-Server** ก่อนเริ่มทุก step (เปลี่ยนค่าจริงให้ครบ):

```bash
# รันบน dns1-Server หลัง SSH เข้าได้แล้ว
export DNS1_IP="10.0.21.53"
export DNS2_IP="10.0.21.54"
export DOMAIN="nuol.edu.la"
export PDNS_DB_PASS="$(openssl rand -base64 24)"   # สุ่มอัตโนมัติ
export PDNS_API_KEY="$(openssl rand -hex 20)"
export PDNS_ADMIN_SECRET="$(openssl rand -base64 32)"

# บันทึกค่าไว้ใช้ทีหลัง
cat > /root/dns-vars.env << EOF
DNS1_IP=${DNS1_IP}
DNS2_IP=${DNS2_IP}
DOMAIN=${DOMAIN}
PDNS_DB_PASS=${PDNS_DB_PASS}
PDNS_API_KEY=${PDNS_API_KEY}
PDNS_ADMIN_SECRET=${PDNS_ADMIN_SECRET}
EOF
chmod 600 /root/dns-vars.env
echo "✅ บันทึกค่าแล้วที่ /root/dns-vars.env"
```

> บน **dns2-Server** ให้รัน `source /root/dns-vars.env` จากไฟล์ที่ copy มา

---

## Step 1: สร้าง VM ใน Proxmox

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-01 / pve-node-02 หรือ Web UI)

```bash
# dns1 บน pve-node-01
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
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2
```

หลัง boot ขึ้นมาจาก ISO ให้ติดตั้ง Ubuntu 22.04 ตามปกติ จากนั้น SSH เข้า VM ทั้งสองเครื่อง

---

## Step 2: ตั้งค่า Network

### dns1-Server

> 📍 **รันบน: `dns1-Server`**

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.21.53/24
      routes:
        - to: default
          via: 10.0.21.1
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]   # ใช้ชั่วคราวระหว่างติดตั้ง
EOF
netplan apply
hostnamectl set-hostname dns1-Server
```

### dns2-Server

> 📍 **รันบน: `dns2-Server`**

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.21.54/24
      routes:
        - to: default
          via: 10.0.21.1
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]
EOF
netplan apply
hostnamectl set-hostname dns2-Server
```

---

## Step 3: ติดตั้ง PowerDNS

> 📍 **รันบน: `dns1-Server` และ `dns2-Server`** — ทำเหมือนกันทั้งสองเครื่อง

```bash
source /root/dns-vars.env

apt update && apt install -y pdns-server pdns-backend-pgsql postgresql postgresql-client

# สร้าง DB สำหรับ PowerDNS (local PostgreSQL บนเครื่องเดียวกัน)
sudo -u postgres psql << EOSQL
CREATE USER pdns WITH PASSWORD '${PDNS_DB_PASS}';
CREATE DATABASE pdns OWNER pdns;
GRANT ALL PRIVILEGES ON DATABASE pdns TO pdns;
EOSQL

# Import schema
curl -fsSL https://raw.githubusercontent.com/PowerDNS/pdns/master/modules/gpgsqlbackend/schema.pgsql.sql \
  | sudo -u postgres psql pdns
```

---

## Step 4: Config PowerDNS

### dns1-Server (Primary)

> 📍 **รันบน: `dns1-Server`**

```bash
source /root/dns-vars.env

cat > /etc/powerdns/pdns.conf << EOF
local-address=${DNS1_IP}
local-port=53
launch=gpgsql

gpgsql-host=localhost
gpgsql-dbname=pdns
gpgsql-user=pdns
gpgsql-password=${PDNS_DB_PASS}

primary=yes
api=yes
api-key=${PDNS_API_KEY}
webserver=yes
webserver-address=0.0.0.0
webserver-port=8081
webserver-allow-from=10.0.0.0/8
EOF

systemctl enable --now pdns
systemctl status pdns --no-pager
```

### dns2-Server (Secondary)

> 📍 **รันบน: `dns2-Server`**

```bash
source /root/dns-vars.env

cat > /etc/powerdns/pdns.conf << EOF
local-address=${DNS2_IP}
local-port=53
launch=gpgsql

gpgsql-host=localhost
gpgsql-dbname=pdns
gpgsql-user=pdns
gpgsql-password=${PDNS_DB_PASS}

secondary=yes
autosecondary=yes
api=yes
api-key=${PDNS_API_KEY}
webserver=yes
webserver-address=0.0.0.0
webserver-port=8081
webserver-allow-from=10.0.0.0/8
EOF

# เพิ่ม supermaster ให้ dns2 รับ zone transfer จาก dns1
sudo -u postgres psql pdns -c "
  INSERT INTO supermasters (ip, nameserver, account)
  VALUES ('${DNS1_IP}', 'dns1.${DOMAIN}', 'nuol');
"

systemctl enable --now pdns
systemctl status pdns --no-pager
```

---

## Step 5: เพิ่ม Zone และ DNS Records

> 📍 **รันบน: `dns1-Server` เท่านั้น** — dns2 รับ zone ผ่าน zone transfer อัตโนมัติ

```bash
source /root/dns-vars.env
DOMAIN="nuol.edu.la"

# สร้าง zone
pdnsutil create-zone ${DOMAIN}
pdnsutil add-record ${DOMAIN} . SOA "dns1.${DOMAIN}. hostmaster.${DOMAIN}. 1 10800 3600 604800 3600"
pdnsutil add-record ${DOMAIN} . NS dns1.${DOMAIN}.
pdnsutil add-record ${DOMAIN} . NS dns2.${DOMAIN}.

# Infrastructure VMs
pdnsutil add-record ${DOMAIN} dns1        A 10.0.21.53
pdnsutil add-record ${DOMAIN} dns2        A 10.0.21.54
pdnsutil add-record ${DOMAIN} k8s-cp1     A 10.0.21.11
pdnsutil add-record ${DOMAIN} k8s-cp2     A 10.0.21.12
pdnsutil add-record ${DOMAIN} k8s-cp3     A 10.0.21.13
pdnsutil add-record ${DOMAIN} k8s-w1      A 10.0.21.21
pdnsutil add-record ${DOMAIN} k8s-w2      A 10.0.21.22
pdnsutil add-record ${DOMAIN} k8s-w3      A 10.0.21.23
pdnsutil add-record ${DOMAIN} radius1     A 10.0.71.11
pdnsutil add-record ${DOMAIN} radius2     A 10.0.71.12
pdnsutil add-record ${DOMAIN} edge-proxy1 A 10.0.70.11
pdnsutil add-record ${DOMAIN} edge-proxy2 A 10.0.70.12
pdnsutil add-record ${DOMAIN} portal      A 10.0.70.21
pdnsutil add-record ${DOMAIN} pbs-server  A 10.0.80.11

# Services → ชี้ไป HA Edge VIP (10.0.70.100)
for svc in panel moodle keycloak n8n grafana jaeger; do
  pdnsutil add-record ${DOMAIN} ${svc} A 10.0.70.100
done

# Portal WiFi → ชี้ตรง Portal-Server
pdnsutil add-record ${DOMAIN} wifi A 10.0.70.21

# Notify dns2 ดึง zone ทันที
pdnsutil set-meta ${DOMAIN} ALSO-NOTIFY ${DNS2_IP}
pdnsutil rectify-zone ${DOMAIN}

echo "✅ Zone ${DOMAIN} สร้างแล้ว"
```

---

## Step 6: ติดตั้ง PowerDNS-Admin (Web UI)

> 📍 **รันบน: `dns1-Server`**

```bash
source /root/dns-vars.env

apt install -y python3-pip python3-venv git libpq-dev python3-dev build-essential

cd /opt
git clone https://github.com/PowerDNS-Admin/PowerDNS-Admin.git pdns-admin
cd pdns-admin
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

cat > configs/production.py << EOF
SECRET_KEY = '${PDNS_ADMIN_SECRET}'
BIND_ADDRESS = '0.0.0.0'
PORT = 9191
SQLALCHEMY_DATABASE_URI = 'postgresql://pdns:${PDNS_DB_PASS}@localhost/pdns'
PDNS_STATS_URL = 'http://localhost:8081/'
PDNS_API_KEY = '${PDNS_API_KEY}'
PDNS_VERSION = '4.9'
EOF

export FLASK_APP=powerdnsadmin/__init__.py
export FLASK_CONF=../configs/production.py
flask db upgrade
flask db seed

cat > /etc/systemd/system/pdns-admin.service << 'UNITEOF'
[Unit]
Description=PowerDNS Admin
After=network.target pdns.service

[Service]
User=www-data
WorkingDirectory=/opt/pdns-admin
Environment=FLASK_APP=powerdnsadmin/__init__.py
Environment=FLASK_CONF=../configs/production.py
ExecStart=/opt/pdns-admin/venv/bin/gunicorn -b 0.0.0.0:9191 "powerdnsadmin:create_app()"
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNITEOF

# แก้สิทธิ์
chown -R www-data:www-data /opt/pdns-admin

systemctl enable --now pdns-admin
echo "✅ PowerDNS Admin: http://${DNS1_IP}:9191"
```

---

## Step 7: อัพเดต DNS ทุก VM ให้ชี้มาที่ dns1/dns2

> 📍 **รันบน: `dns1-Server` และ `dns2-Server`** — เปลี่ยน nameserver จาก 1.1.1.1 เป็น local

```bash
# แก้ netplan ให้ชี้มาที่ตัวเอง
sed -i 's/\[1.1.1.1, 8.8.8.8\]/[10.0.21.53, 10.0.21.54]/' \
  /etc/netplan/00-installer-config.yaml
netplan apply
resolvectl status | grep "DNS Servers"
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: เครื่องใดก็ได้ในระบบ**

```bash
# ทดสอบ query จาก dns1
dig @10.0.21.53 panel.nuol.edu.la A +short
# ผลที่ต้องเห็น: 10.0.70.100

# ทดสอบ query จาก dns2
dig @10.0.21.54 moodle.nuol.edu.la A +short
# ผลที่ต้องเห็น: 10.0.70.100

# ตรวจ zone transfer dns1→dns2
dig @10.0.21.54 nuol.edu.la SOA +short
# ต้องได้ SOA เดียวกับ dns1

# ตรวจ PowerDNS-Admin
curl -s http://10.0.21.53:8081/api/v1/servers/localhost \
  -H "X-API-Key: $(grep PDNS_API_KEY /root/dns-vars.env | cut -d= -f2)" | jq .version
```

---

## ❗ สรุปค่าที่ต้องเปลี่ยน

| ค่า | ที่อยู่ | หมายเหตุ |
|-----|---------|---------|
| `PDNS_DB_PASS` | `/root/dns-vars.env` | สุ่มอัตโนมัติแล้ว — copy ไป dns2 |
| `PDNS_API_KEY` | `/root/dns-vars.env` | ใช้ใน PowerDNS-Admin ด้วย |
| A records | Step 5 | ตรงกับ IP จริงของแต่ละ VM |
| `DOMAIN` | Step 5 | เปลี่ยนเป็นโดเมนจริง |
