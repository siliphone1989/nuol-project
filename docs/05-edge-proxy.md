# 05 — Edge Proxy (HAProxy + Keepalived Active-Active)

| | edge-proxy1 | edge-proxy2 |
|-|-------------|-------------|
| IP | 10.0.70.11/24 | 10.0.70.12/24 |
| HA VIP | 10.0.70.100 (Keepalived) | |
| Role | Active (MASTER) | Active (BACKUP) |
| รับ traffic | HTTP/HTTPS จาก internet | Failover |

---

## Step 1: สร้าง VM

```bash
pvesh create /nodes/pve-node-01/qemu \
  --vmid 400 --name edge-proxy1 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

pvesh create /nodes/pve-node-02/qemu \
  --vmid 401 --name edge-proxy2 \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:50 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom
```

## Step 2: Network

```bash
# edge-proxy1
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
hostnamectl set-hostname edge-proxy1

# เปิด IP forwarding
echo "net.ipv4.ip_nonlocal_bind = 1" >> /etc/sysctl.conf
echo "net.ipv4.ip_forward = 1" >> /etc/sysctl.conf
sysctl -p
```

## Step 3: ติดตั้ง HAProxy

```bash
apt update && apt install -y haproxy keepalived
```

## Step 4: Config HAProxy

```bash
# /etc/haproxy/haproxy.cfg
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
    bind 10.0.70.11:9090          # ❗ เปลี่ยน IP ตาม node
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

# ─── HTTPS Frontend (ใช้ Let's Encrypt certs) ───────────────────────────────
frontend https_front
    bind *:443 ssl \
        crt /etc/haproxy/certs/nuol.edu.la.pem \    # ❗ wildcard cert path
        alpn h2,http/1.1
    mode http
    option forwardfor
    http-request set-header X-Forwarded-Proto https
    http-request set-header X-Real-IP %[src]

    # ACL สำหรับ routing ตาม subdomain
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

# cPanel (Next.js)
backend be_panel
    mode http
    balance roundrobin
    option httpchk GET /api/auth/login
    http-check expect status 405
    server panel-k8s 10.0.21.200:443 check ssl verify none   # ❗ MetalLB VIP สำหรับ panel
    # หรือถ้า deploy นอก K8s:
    # server panel-direct 10.0.70.21:3000 check

# K8s Ingress (NGINX via MetalLB)
backend be_k8s
    mode http
    balance roundrobin
    option httpchk GET /healthz
    server k8s-ingress-1 10.0.21.200:443 check ssl verify none   # ❗ MetalLB IP สำหรับ ingress
    server k8s-ingress-2 10.0.21.201:443 check ssl verify none backup

# Portal Server
backend be_portal
    mode http
    balance roundrobin
    server portal 10.0.70.21:443 check ssl verify none

# ─── TCP mode สำหรับ K8s API (ถ้าจำเป็น) ────────────────────────────────────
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

## Step 5: ตั้งค่า TLS Certificate

### วิธีที่ 1 — ใช้ Let's Encrypt (certbot)

```bash
apt install -y certbot

# Wildcard cert (ต้องใช้ DNS-01)
certbot certonly \
  --manual \
  --preferred-challenges dns \
  -d "*.nuol.edu.la" \               # ❗ เปลี่ยน domain
  -d "nuol.edu.la" \
  --email it@nuol.edu.la \            # ❗ เปลี่ยน
  --agree-tos

# รวม cert ให้ HAProxy ใช้
cat /etc/letsencrypt/live/nuol.edu.la/fullchain.pem \
    /etc/letsencrypt/live/nuol.edu.la/privkey.pem \
    > /etc/haproxy/certs/nuol.edu.la.pem

chmod 600 /etc/haproxy/certs/nuol.edu.la.pem

# Auto-renew
cat > /etc/cron.d/certbot-haproxy << 'EOF'
0 3 * * * root certbot renew --quiet && \
  cat /etc/letsencrypt/live/nuol.edu.la/fullchain.pem \
      /etc/letsencrypt/live/nuol.edu.la/privkey.pem \
      > /etc/haproxy/certs/nuol.edu.la.pem && \
  systemctl reload haproxy
EOF
```

### วิธีที่ 2 — ใช้ cert จาก cert-manager (K8s) sync ออกมา

```bash
# ใช้ kubed หรือ reflector sync secret จาก K8s มา haproxy
# หรือเขียน cron script ดึง secret แล้ว combine
```

## Step 6: Keepalived HA VIP

### edge-proxy1 (MASTER)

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
    state MASTER                       # BACKUP บน edge-proxy2
    interface ens18
    virtual_router_id 70               # ❗ ต้องเหมือนกันทั้งคู่
    priority 100                       # 90 บน edge-proxy2
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass KEEPALIVED_EDGE_PASS # ❗ เปลี่ยน — เหมือนกันทั้งคู่
    }
    virtual_ipaddress {
        10.0.70.100/24 dev ens18       # ❗ HA-edge-proxy-VIP
    }
    track_script {
        chk_haproxy
    }
    notify_master "/etc/keepalived/notify.sh MASTER"
    notify_backup "/etc/keepalived/notify.sh BACKUP"
}
EOF

# Notify script (optional: alert on failover)
cat > /etc/keepalived/notify.sh << 'EOF'
#!/bin/bash
STATE=$1
logger "Keepalived: edge-proxy transitioned to $STATE"
EOF
chmod +x /etc/keepalived/notify.sh

systemctl enable --now keepalived
```

### edge-proxy2 — เปลี่ยน 3 บรรทัด

```
router_id edge-proxy2
state BACKUP
priority 90
```

## Step 7: ตั้งค่า Firewall

```bash
ufw allow 80/tcp comment "HTTP"
ufw allow 443/tcp comment "HTTPS"
ufw allow 6443/tcp comment "K8s API"
ufw allow from 10.0.70.0/24 to any port 9090 comment "HAProxy stats"
ufw allow from 10.0.0.0/8 to any comment "Internal"
ufw enable
```

## ✅ ตรวจสอบ

```bash
# ดู HAProxy status
echo "show stat" | socat stdio /run/haproxy/admin.sock | cut -d',' -f1,2,18,19

# ดู VIP
ip addr show ens18 | grep 10.0.70.100

# ทดสอบ
curl -k https://10.0.70.100/ -H "Host: panel.nuol.edu.la"
curl -k https://panel.nuol.edu.la/
```

## ❗ ค่าที่ต้องเปลี่ยน

| ไฟล์ | ค่า | หมายเหตุ |
|------|-----|---------|
| `haproxy.cfg` | MetalLB IPs | ดูจาก `kubectl get svc -n ingress-nginx` |
| `haproxy.cfg` | `HAPROXY_STATS_PASS` | password สำหรับ /stats |
| `haproxy.cfg` | domain names | เปลี่ยน `nuol.edu.la` ทุกจุด |
| `keepalived.conf` | `KEEPALIVED_EDGE_PASS` | เหมือนกันทั้ง proxy1/2 |
| certs | `/etc/haproxy/certs/nuol.edu.la.pem` | path ของ cert จริง |
