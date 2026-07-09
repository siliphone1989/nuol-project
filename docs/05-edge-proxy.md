# 05 — Edge Proxy (HAProxy + Keepalived Active-Active)

| | edge-proxy1 | edge-proxy2 |
|-|-------------|-------------|
| IP | 10.0.70.11/24 | 10.0.70.12/24 |
| HA VIP | 10.0.70.100 (Keepalived) | |
| Role | Active (MASTER) | Active (BACKUP) |
| รับ traffic | HTTP/HTTPS จาก internet | Failover |

---

## Step 1: สร้าง VM

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-01 / pve-node-02)

```bash
# edge-proxy1 บน pve-node-01
pvesh create /nodes/pve-node-01/qemu \
  --vmid 400 --name edge-proxy1 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# edge-proxy2 บน pve-node-02
pvesh create /nodes/pve-node-02/qemu \
  --vmid 401 --name edge-proxy2 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom
```

---

## Step 2: Network

> 📍 **รันบน: `edge-proxy1` (10.0.70.11)** — ทำซ้ำบน edge-proxy2 โดยเปลี่ยน IP เป็น 10.0.70.12

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.70.11/24       # ❗ 10.0.70.12/24 สำหรับ edge-proxy2
      routes:
        - to: default
          via: 10.0.70.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname edge-proxy1   # หรือ edge-proxy2

# เปิด IP forwarding
echo "net.ipv4.ip_nonlocal_bind = 1" >> /etc/sysctl.conf
echo "net.ipv4.ip_forward = 1" >> /etc/sysctl.conf
sysctl -p
```

---

## Step 3: ติดตั้ง HAProxy + Keepalived

> 📍 **รันบน: `edge-proxy1` (10.0.70.11)** — ทำซ้ำบน edge-proxy2 ด้วย

```bash
apt update && apt install -y haproxy keepalived socat
```

---

## Step 4: Config HAProxy

> 📍 **รันบน: `edge-proxy1` (10.0.70.11)** — ทำซ้ำบน edge-proxy2 (เปลี่ยน stats bind IP)

```bash
# ❗ ต้องรู้ MetalLB IP ของ Ingress NGINX ก่อน
# ดูจาก k8s-cp1: kubectl get svc -n ingress-nginx ingress-nginx-controller
# บันทึกค่า EXTERNAL-IP มาใส่แทน 10.0.21.200 ด้านล่าง

cat > /etc/haproxy/haproxy.cfg << 'EOF'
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

# ─── Stats ──────────────────────────────────────────────────────────────────
listen stats
    bind 10.0.70.11:9090          # ❗ เปลี่ยน IP ตาม node (10.0.70.12 บน proxy2)
    stats enable
    stats uri /stats
    stats realm HAProxy\ Stats
    stats auth admin:HAPROXY_STATS_PASS   # ❗ เปลี่ยน
    stats refresh 10s

# ─── HTTP → HTTPS Redirect ──────────────────────────────────────────────────
frontend http_redirect
    bind *:80
    mode http
    option forwardfor
    http-request redirect scheme https unless { ssl_fc }

# ─── HTTPS Frontend ─────────────────────────────────────────────────────────
frontend https_front
    bind *:443 ssl \
        crt /etc/haproxy/certs/nuol.edu.la.pem \    # ❗ wildcard cert path
        alpn h2,http/1.1
    mode http
    option forwardfor
    http-request set-header X-Forwarded-Proto https
    http-request set-header X-Real-IP %[src]

    # ACL routing ตาม subdomain
    acl host_panel      hdr(host) -i panel.nuol.edu.la
    acl host_moodle     hdr(host) -i moodle.nuol.edu.la
    acl host_keycloak   hdr(host) -i keycloak.nuol.edu.la
    acl host_n8n        hdr(host) -i n8n.nuol.edu.la
    acl host_grafana    hdr(host) -i grafana.nuol.edu.la
    acl host_jaeger     hdr(host) -i jaeger.nuol.edu.la
    acl host_portal     hdr(host) -i wifi.nuol.edu.la

    use_backend be_panel      if host_panel
    use_backend be_k8s        if host_moodle
    use_backend be_k8s        if host_keycloak
    use_backend be_k8s        if host_n8n
    use_backend be_k8s        if host_grafana
    use_backend be_k8s        if host_jaeger
    use_backend be_portal     if host_portal
    default_backend be_k8s

# ─── Backends ───────────────────────────────────────────────────────────────
# cPanel (Next.js บน K8s)
backend be_panel
    mode http
    balance roundrobin
    option httpchk GET /api/auth/login
    http-check expect status 405
    server panel-k8s 10.0.21.200:443 check ssl verify none   # ❗ MetalLB VIP ของ Ingress

# K8s Ingress (NGINX via MetalLB)
backend be_k8s
    mode http
    balance roundrobin
    option httpchk GET /healthz
    server k8s-ingress-1 10.0.21.200:443 check ssl verify none   # ❗ MetalLB IP จริง
    server k8s-ingress-2 10.0.21.201:443 check ssl verify none backup

# Portal Server (SimpleSAMLphp / Let's Wi-Fi)
backend be_portal
    mode http
    balance roundrobin
    server portal 10.0.70.21:443 check ssl verify none

# ─── K8s API (TCP passthrough) ───────────────────────────────────────────────
listen k8s_api
    bind *:6443
    mode tcp
    option tcplog
    balance roundrobin
    server k8s-cp1 10.0.21.11:6443 check
    server k8s-cp2 10.0.21.12:6443 check
    server k8s-cp3 10.0.21.13:6443 check
EOF

# Validate config
haproxy -c -f /etc/haproxy/haproxy.cfg

systemctl enable --now haproxy
```

---

## Step 5: ตั้งค่า TLS Certificate

> 📍 **รันบน: `edge-proxy1` (10.0.70.11)** — แล้ว copy ไป edge-proxy2

```bash
apt install -y certbot

# Wildcard cert สำหรับ *.nuol.edu.la (ใช้ DNS-01 challenge)
certbot certonly \
  --manual \
  --preferred-challenges dns \
  -d "*.nuol.edu.la" \               # ❗ เปลี่ยน domain
  -d "nuol.edu.la" \
  --email it@nuol.edu.la \            # ❗ เปลี่ยน
  --agree-tos

# รวม cert ให้ HAProxy ใช้
mkdir -p /etc/haproxy/certs
cat /etc/letsencrypt/live/nuol.edu.la/fullchain.pem \
    /etc/letsencrypt/live/nuol.edu.la/privkey.pem \
    > /etc/haproxy/certs/nuol.edu.la.pem
chmod 600 /etc/haproxy/certs/nuol.edu.la.pem

# Auto-renew + reload HAProxy
cat > /etc/cron.d/certbot-haproxy << 'EOF'
0 3 * * * root certbot renew --quiet && \
  cat /etc/letsencrypt/live/nuol.edu.la/fullchain.pem \
      /etc/letsencrypt/live/nuol.edu.la/privkey.pem \
      > /etc/haproxy/certs/nuol.edu.la.pem && \
  systemctl reload haproxy
EOF

# Copy cert ไป edge-proxy2
scp /etc/haproxy/certs/nuol.edu.la.pem root@10.0.70.12:/etc/haproxy/certs/nuol.edu.la.pem
```

---

## Step 6: Keepalived HA VIP

### edge-proxy1 — MASTER

> 📍 **รันบน: `edge-proxy1` (10.0.70.11) เท่านั้น**

```bash
cat > /etc/keepalived/keepalived.conf << 'EOF'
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
    state MASTER                       # ← MASTER บน edge-proxy1
    interface ens18
    virtual_router_id 70               # ❗ ต้องเหมือนกันทั้งคู่
    priority 100                       # ← 100 บน edge-proxy1
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass KEEPALIVED_EDGE_PASS # ❗ เปลี่ยน — เหมือนกันทั้งคู่
    }
    virtual_ipaddress {
        10.0.70.100/24 dev ens18       # HA-edge-proxy-VIP
    }
    track_script {
        chk_haproxy
    }
    notify_master "/etc/keepalived/notify.sh MASTER"
    notify_backup "/etc/keepalived/notify.sh BACKUP"
}
EOF

cat > /etc/keepalived/notify.sh << 'EOF'
#!/bin/bash
STATE=$1
logger "Keepalived: edge-proxy transitioned to $STATE"
EOF
chmod +x /etc/keepalived/notify.sh

systemctl enable --now keepalived
```

### edge-proxy2 — BACKUP

> 📍 **รันบน: `edge-proxy2` (10.0.70.12) เท่านั้น** — เปลี่ยน 3 ค่าจาก config ข้างบน

```bash
cat > /etc/keepalived/keepalived.conf << 'EOF'
global_defs {
    router_id edge-proxy2              # ← เปลี่ยน
    enable_script_security
}

vrrp_script chk_haproxy {
    script "systemctl is-active haproxy"
    interval 3
    weight -20
}

vrrp_instance VI_EDGE {
    state BACKUP                       # ← เปลี่ยน
    interface ens18
    virtual_router_id 70
    priority 90                        # ← เปลี่ยน (ต่ำกว่า proxy1)
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass KEEPALIVED_EDGE_PASS # ❗ เหมือนกับ edge-proxy1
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
```

---

## Step 7: ตั้งค่า Firewall

> 📍 **รันบน: `edge-proxy1` และ `edge-proxy2`** — ทำทั้งสองเครื่อง

```bash
ufw allow 80/tcp comment "HTTP"
ufw allow 443/tcp comment "HTTPS"
ufw allow 6443/tcp comment "K8s API"
ufw allow from 10.0.70.0/24 to any port 9090 comment "HAProxy stats"
ufw allow from 10.0.0.0/8 to any comment "Internal"
ufw enable
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `edge-proxy1` หรือ bastion**

```bash
# ดู HAProxy status
echo "show stat" | socat stdio /run/haproxy/admin.sock | cut -d',' -f1,2,18,19

# ดู VIP — เห็นบน edge-proxy1 (MASTER)
ip addr show ens18 | grep 10.0.70.100

# ทดสอบ routing ผ่าน VIP
curl -k https://10.0.70.100/ -H "Host: panel.nuol.edu.la"
curl -k https://panel.nuol.edu.la/

# ทดสอบ failover
# systemctl stop haproxy   ← ทำบน edge-proxy1
# ip addr show ens18        ← ดูบน edge-proxy2 ต้องเห็น VIP
```

---

## ❗ ค่าที่ต้องเปลี่ยน

| ไฟล์ | ค่า | หมายเหตุ |
|------|-----|---------|
| `haproxy.cfg` (proxy1/2) | `10.0.21.200` | MetalLB IP จริง — ดูจาก `kubectl get svc -n ingress-nginx` |
| `haproxy.cfg` (proxy1/2) | `HAPROXY_STATS_PASS` | password สำหรับ /stats |
| `haproxy.cfg` (proxy1) | `bind 10.0.70.11:9090` | IP ของ proxy1 |
| `haproxy.cfg` (proxy2) | `bind 10.0.70.12:9090` | IP ของ proxy2 |
| `keepalived.conf` (proxy1) | `KEEPALIVED_EDGE_PASS` | เหมือนกันทั้ง proxy1/2 |
| `keepalived.conf` (proxy2) | `KEEPALIVED_EDGE_PASS` | เหมือนกันทั้ง proxy1/2 |
| certs | `/etc/haproxy/certs/nuol.edu.la.pem` | path ของ cert จริง |
