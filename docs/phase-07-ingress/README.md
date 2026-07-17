# Phase 7 — Ingress

เส้นทางเข้า service ทั้งหมด: **NGINX** (ใน K8s) · **HAProxy** + **Keepalived**
(edge, VLAN 70 DMZ)

## ภาพรวม

```
Internet ──► FW (NAT 80/443) ──► Edge VIP 10.0.70.100 (Keepalived)
                                   ├─ nuol-lb01 (HAProxy, MASTER)
                                   └─ nuol-lb02 (HAProxy, BACKUP)
                                        │ 80/443
                                        ▼
                           Ingress NGINX (MetalLB IP 10.0.40.101)
                                        │
                                        ▼
                            Services ใน Kubernetes
Client ภายใน ──► split DNS ชี้ 10.0.70.100 ──► เส้นทางเดียวกัน
```

## Step 1 — Ingress NGINX ใน K8s

```bash
# 📍 รันบน: nuol-k8s-cp01
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx && helm repo update
helm install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace \
  --set controller.service.type=LoadBalancer \
  --set controller.service.loadBalancerIP=10.0.40.101 \
  --set controller.replicaCount=2 \
  --set controller.config.use-proxy-protocol="true"
kubectl -n ingress-nginx get svc   # EXTERNAL-IP = 10.0.40.101
echo "✅ Ingress NGINX พร้อม"
```

## Step 2 — cert-manager + TLS อัตโนมัติ

```bash
# 📍 รันบน: nuol-k8s-cp01
helm repo add jetstack https://charts.jetstack.io && helm repo update
helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace --set crds.enabled=true

# Issuer 2 ตัว:
# 1) internal — ACME ไป step-ca (Phase 3) สำหรับชื่อ *.int.nuol.edu.la
# 2) letsencrypt — สำหรับชื่อ public (HTTP-01 ผ่าน edge)
cat << 'EOF' | kubectl apply -f -
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata: { name: internal-ca }
spec:
  acme:
    server: https://nuol-ca01.int.nuol.edu.la:8443/acme/acme/directory
    privateKeySecretRef: { name: internal-ca-key }
    solvers: [ { http01: { ingress: { ingressClassName: nginx } } } ]
---
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata: { name: letsencrypt }
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: admin@nuol.edu.la
    privateKeySecretRef: { name: letsencrypt-key }
    solvers: [ { http01: { ingress: { ingressClassName: nginx } } } ]
EOF
echo "✅ cert-manager + issuers พร้อม"
```

## Step 3 — HAProxy (nuol-lb01/02)

```bash
# 📍 รันบน: nuol-lb01 (10.0.70.11) และ nuol-lb02 (10.0.70.12)
apt update && apt install -y haproxy
cat > /etc/haproxy/haproxy.cfg << 'EOF'
global
    log /dev/log local0
    maxconn 20000
defaults
    mode tcp
    timeout connect 5s
    timeout client  60s
    timeout server  60s

frontend fe_http
    bind 10.0.70.100:80
    default_backend be_ingress_http
frontend fe_https
    bind 10.0.70.100:443
    default_backend be_ingress_https

backend be_ingress_http
    server ingress 10.0.40.101:80 send-proxy check
backend be_ingress_https
    server ingress 10.0.40.101:443 send-proxy check
EOF
# ให้ bind VIP ได้แม้ยังไม่ถือ VIP
echo "net.ipv4.ip_nonlocal_bind=1" >> /etc/sysctl.d/haproxy.conf && sysctl --system
systemctl enable --now haproxy
echo "✅ HAProxy พร้อม: $(hostname)"
```

> TLS **ไม่ terminate ที่ HAProxy** — ส่ง TCP + PROXY protocol ตรงไป
> Ingress NGINX ซึ่งถือ cert จาก cert-manager (client IP จริงส่งผ่าน
> PROXY protocol)

## Step 4 — Keepalived (VIP 10.0.70.100)

```bash
# 📍 รันบน: nuol-lb01 (MASTER) — lb02 เปลี่ยน state เป็น BACKUP, priority 90
apt install -y keepalived
cat > /etc/keepalived/keepalived.conf << 'EOF'
vrrp_script chk_haproxy { script "pidof haproxy" interval 2 }
vrrp_instance VI_EDGE {
    state MASTER
    interface eth0
    virtual_router_id 70
    priority 100
    advert_int 1
    authentication { auth_type PASS auth_pass <VRRP_PASS> }
    virtual_ipaddress { 10.0.70.100/24 }
    track_script { chk_haproxy }
}
EOF
systemctl enable --now keepalived
ip a | grep 10.0.70.100 && echo "✅ VIP อยู่ที่ MASTER"
```

## Step 5 — เปิดทาง firewall + NAT

- FW: NAT public IP :80/:443 → 10.0.70.100
- Flow VLAN 70 → MetalLB (10.0.40.101) :80/:443 ตาม matrix Phase 1

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-mgmt01
# 1. Deploy echo service + Ingress (host: echo.int.nuol.edu.la, issuer internal-ca)
# 2. curl https://echo.int.nuol.edu.la → 200, cert ออกโดย NUOL Server CA
# 3. ปิด nuol-lb01 → VIP ย้ายไป lb02 ภายใน ~3 วิ, curl ต้องยังผ่าน
# 4. จากภายนอก: curl https://<public-name> → 200, cert Let's Encrypt
echo "✅ Phase 7 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- VRRP auth_pass
- Let's Encrypt account key (อยู่ใน secret `letsencrypt-key`)

---

## ✅ Checklist ปิด Phase 7

- [ ] Ingress NGINX 2 replica + MetalLB IP คงที่
- [ ] cert-manager ออก cert อัตโนมัติทั้ง internal (step-ca) และ public (LE)
- [ ] HAProxy คู่ + Keepalived failover ทดสอบแล้ว (< 5 วินาที)
- [ ] PROXY protocol ทำงาน — log ที่ Ingress เห็น client IP จริง
- [ ] lb01/lb02 อยู่คนละ Proxmox node

→ ต่อไป: [Phase 8 — GitOps](../phase-08-gitops/README.md)
