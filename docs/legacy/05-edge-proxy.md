# 05 — Edge Proxy (HAProxy + Keepalived Active-Standby)

| | edge-proxy1 | edge-proxy2 |
|-|-------------|-------------|
| IP | 10.0.70.11/24 | 10.0.70.12/24 |
| HA VIP | 10.0.70.100 (Keepalived) | |
| Role | MASTER | BACKUP |

**ต้องมีก่อน:** K8s Ingress ได้รับ MetalLB IP แล้ว (ได้จาก docs/04 Step 12)

---

## ⚙️ กำหนดค่าก่อนเริ่ม

> 📍 **รันบน: `edge-proxy1`**

```bash
# ใส่ IP จริงของ Ingress NGINX (จาก kubectl get svc -n ingress-nginx)
INGRESS_IP="10.0.21.200"   # เปลี่ยนตามค่าจริง

cat > /root/proxy-vars.env << EOF
INGRESS_IP="${INGRESS_IP}"
DOMAIN="nuol.edu.la"
HAPROXY_STATS_PASS="$(openssl rand -base64 16)"
KEEPALIVED_EDGE_PASS="$(openssl rand -hex 12)"
EOF
chmod 600 /root/proxy-vars.env
cat /root/proxy-vars.env

echo "→ Copy /root/proxy-vars.env ไป edge-proxy2 ด้วย"
```

---

## Step 1: สร้าง VM

> 📍 **รันบน: Proxmox node** (pve-node-01 / pve-node-02)

```bash
pvesh create /nodes/pve-node-01/qemu \
  --vmid 400 --name edge-proxy1 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2

pvesh create /nodes/pve-node-02/qemu \
  --vmid 401 --name edge-proxy2 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2
```

---

## Step 2: Network Config

### edge-proxy1

> 📍 **รันบน: `edge-proxy1` (10.0.70.11)**

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.70.11/24
      routes:
        - to: default
          via: 10.0.70.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname edge-proxy1

echo "net.ipv4.ip_nonlocal_bind = 1" >> /etc/sysctl.conf
echo "net.ipv4.ip_forward = 1" >> /etc/sysctl.conf
sysctl -p
```

### edge-proxy2

> 📍 **รันบน: `edge-proxy2` (10.0.70.12)**

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.70.12/24
      routes:
        - to: default
          via: 10.0.70.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname edge-proxy2

echo "net.ipv4.ip_nonlocal_bind = 1" >> /etc/sysctl.conf
echo "net.ipv4.ip_forward = 1" >> /etc/sysctl.conf
sysctl -p
```

---

## Step 3: ติดตั้ง HAProxy + Keepalived

> 📍 **รันบน: `edge-proxy1` และ `edge-proxy2`** — คำสั่งเหมือนกัน

```bash
apt update && apt install -y haproxy keepalived socat certbot
haproxy -v && echo "✅ HAProxy installed"
```

---

## Step 4: Config HAProxy

### edge-proxy1

> 📍 **รันบน: `edge-proxy1` (10.0.70.11)**

```bash
source /root/proxy-vars.env

cat > /etc/haproxy/haproxy.cfg << EOF
global
    log /dev/log local0
    log /dev/log local1 notice
    maxconn 50000
    user haproxy
    group haproxy
    daemon
    stats socket /run/haproxy/admin.sock mode 660 level admin
    tune.ssl.default-dh-param 2048

defaults
    log     global
    mode    http
    option  httplog
    option  dontlognull
    option  forwardfor
    option  http-server-close
    timeout connect 5s
    timeout client  30s
    timeout server  30s
    errorfile 400 /etc/haproxy/errors/400.http
    errorfile 503 /etc/haproxy/errors/503.http

# Stats
listen stats
    bind 10.0.70.11:9090
    stats enable
    stats uri /stats
    stats realm HAProxy\\ Stats
    stats auth admin:${HAPROXY_STATS_PASS}
    stats refresh 10s

# HTTP → HTTPS redirect
frontend http_redirect
    bind *:80
    http-request redirect scheme https unless { ssl_fc }

# HTTPS
frontend https_front
    bind *:443 ssl \\
        crt /etc/haproxy/certs/${DOMAIN}.pem \\
        alpn h2,http/1.1
    option forwardfor
    http-request set-header X-Forwarded-Proto https
    http-request set-header X-Real-IP %[src]

    acl host_panel      hdr(host) -i panel.${DOMAIN}
    acl host_wifi       hdr(host) -i wifi.${DOMAIN}

    use_backend be_panel    if host_panel
    use_backend be_portal   if host_wifi
    default_backend be_k8s

# cPanel
backend be_panel
    mode http
    balance roundrobin
    option httpchk GET /api/auth/login
    http-check expect status 405
    server panel-k8s ${INGRESS_IP}:443 check ssl verify none

# K8s Ingress (Moodle, Keycloak, N8N, Grafana, Jaeger)
backend be_k8s
    mode http
    balance roundrobin
    option httpchk GET /healthz
    server k8s-ingress ${INGRESS_IP}:443 check ssl verify none

# Portal (SimpleSAMLphp / WiFi)
backend be_portal
    mode http
    balance roundrobin
    server portal 10.0.70.21:443 check ssl verify none

# K8s API passthrough
listen k8s_api
    bind *:6443
    mode tcp
    option tcplog
    balance roundrobin
    server k8s-cp1 10.0.21.11:6443 check
    server k8s-cp2 10.0.21.12:6443 check
    server k8s-cp3 10.0.21.13:6443 check
EOF

haproxy -c -f /etc/haproxy/haproxy.cfg && echo "✅ HAProxy config valid"
```

### edge-proxy2

> 📍 **รันบน: `edge-proxy2` (10.0.70.12)** — copy config จาก proxy1

```bash
source /root/proxy-vars.env

scp root@10.0.70.11:/etc/haproxy/haproxy.cfg /etc/haproxy/haproxy.cfg
sed -i 's/bind 10.0.70.11:9090/bind 10.0.70.12:9090/' /etc/haproxy/haproxy.cfg

haproxy -c -f /etc/haproxy/haproxy.cfg && echo "✅ HAProxy config valid"
```

---

## Step 5: TLS Certificate (Wildcard)

> 📍 **รันบน: `edge-proxy1`** — แล้ว copy ไป proxy2

```bash
source /root/proxy-vars.env

# ขอ wildcard cert (DNS-01 challenge)
# ระหว่างรัน certbot จะถามให้เพิ่ม TXT record ที่ domain registrar
certbot certonly \
  --manual \
  --preferred-challenges dns \
  -d "*.${DOMAIN}" \
  -d "${DOMAIN}" \
  --email "it@${DOMAIN}" \
  --agree-tos

# รวม cert ให้ HAProxy
mkdir -p /etc/haproxy/certs
cat /etc/letsencrypt/live/${DOMAIN}/fullchain.pem \
    /etc/letsencrypt/live/${DOMAIN}/privkey.pem \
    > /etc/haproxy/certs/${DOMAIN}.pem
chmod 600 /etc/haproxy/certs/${DOMAIN}.pem

# Auto-renew + reload
cat > /etc/cron.d/certbot-haproxy << EOF
0 3 * * * root certbot renew --quiet && \\
  cat /etc/letsencrypt/live/${DOMAIN}/fullchain.pem \\
      /etc/letsencrypt/live/${DOMAIN}/privkey.pem \\
      > /etc/haproxy/certs/${DOMAIN}.pem && \\
  systemctl reload haproxy && \\
  scp /etc/haproxy/certs/${DOMAIN}.pem root@10.0.70.12:/etc/haproxy/certs/${DOMAIN}.pem && \\
  ssh root@10.0.70.12 systemctl reload haproxy
EOF

# Copy cert ไป proxy2 ก่อน start
mkdir -p /etc/haproxy/certs
scp /etc/haproxy/certs/${DOMAIN}.pem \
    root@10.0.70.12:/etc/haproxy/certs/${DOMAIN}.pem

# Start
systemctl enable --now haproxy
echo "✅ HAProxy proxy1 running"
```

> 📍 **รันบน: `edge-proxy2`**

```bash
mkdir -p /etc/haproxy/certs   # cert ถูก copy มาแล้วใน step ข้างบน
systemctl enable --now haproxy
echo "✅ HAProxy proxy2 running"
```

---

## Step 6: Keepalived HA VIP

### edge-proxy1 — MASTER

> 📍 **รันบน: `edge-proxy1` (10.0.70.11) เท่านั้น**

```bash
source /root/proxy-vars.env

cat > /etc/keepalived/keepalived.conf << EOF
global_defs {
    router_id edge-proxy1
    enable_script_security
}

vrrp_script chk_haproxy {
    script "systemctl is-active haproxy"
    interval 3
    weight -20
}

vrrp_instance VI_EDGE {
    state MASTER
    interface ens18
    virtual_router_id 70
    priority 100
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass ${KEEPALIVED_EDGE_PASS}
    }
    virtual_ipaddress {
        10.0.70.100/24 dev ens18
    }
    track_script {
        chk_haproxy
    }
}
EOF

systemctl enable --now keepalived
sleep 3
ip addr show ens18 | grep 10.0.70.100 && echo "✅ VIP active บน proxy1"
```

### edge-proxy2 — BACKUP

> 📍 **รันบน: `edge-proxy2` (10.0.70.12) เท่านั้น**

```bash
source /root/proxy-vars.env

cat > /etc/keepalived/keepalived.conf << EOF
global_defs {
    router_id edge-proxy2
    enable_script_security
}

vrrp_script chk_haproxy {
    script "systemctl is-active haproxy"
    interval 3
    weight -20
}

vrrp_instance VI_EDGE {
    state BACKUP
    interface ens18
    virtual_router_id 70
    priority 90
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass ${KEEPALIVED_EDGE_PASS}
    }
    virtual_ipaddress {
        10.0.70.100/24 dev ens18
    }
    track_script {
        chk_haproxy
    }
}
EOF

systemctl enable --now keepalived
echo "✅ Keepalived proxy2 (BACKUP) running"
```

---

## Step 7: Firewall

> 📍 **รันบน: `edge-proxy1` และ `edge-proxy2`**

```bash
ufw allow 80/tcp    comment "HTTP"
ufw allow 443/tcp   comment "HTTPS"
ufw allow 6443/tcp  comment "K8s API"
ufw allow from 10.0.70.0/24 to any port 9090 comment "HAProxy stats"
ufw allow from 10.0.0.0/8   to any comment "Internal"
ufw --force enable
ufw status
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `edge-proxy1` หรือ bastion**

```bash
source /root/proxy-vars.env

# Backend status
echo "show stat" | socat stdio /run/haproxy/admin.sock \
  | awk -F, 'NR>1 && $1!="#" {print $1,$2,$18}' | column -t

# VIP บน proxy1
ip addr show ens18 | grep 10.0.70.100

# ทดสอบ HTTPS routing
curl -sk https://10.0.70.100/ -H "Host: panel.${DOMAIN}" \
  -o /dev/null -w "HTTP %{http_code}\n"

# ทดสอบ failover
systemctl stop haproxy
sleep 5
ssh root@10.0.70.12 "ip addr show ens18 | grep 10.0.70.100"
# ต้องเห็น VIP ย้ายมา proxy2
systemctl start haproxy

# Stats
curl -s "http://10.0.70.11:9090/stats" \
  -u "admin:${HAPROXY_STATS_PASS}" | grep -c "UP"
```

---

## ❗ สรุปค่าที่ต้องบันทึก

| ค่า | ที่อยู่ | หมายเหตุ |
|-----|---------|---------|
| `INGRESS_IP` | `/root/proxy-vars.env` | ได้จาก docs/04 Step 12 |
| `HAPROXY_STATS_PASS` | `/root/proxy-vars.env` | ใช้ login /stats |
| `KEEPALIVED_EDGE_PASS` | `/root/proxy-vars.env` | ต้องเหมือนกัน proxy1/2 |
| cert | `/etc/haproxy/certs/${DOMAIN}.pem` | sync ไป proxy2 อัตโนมัติผ่าน cron |
