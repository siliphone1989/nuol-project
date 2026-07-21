# Phase 7 — Ingress

ເສັ້ນທາງເຂົ້າ service ທັງໝົດ: **NGINX** (ໃນ K8s) · **HAProxy** + **Keepalived**
(edge, VLAN 70 DMZ)

## ພາບລວມ

```
Internet ──► FW (NAT 80/443) ──► Edge VIP 10.0.70.100 (Keepalived)
                                   ├─ nuol-lb01 (HAProxy, MASTER)
                                   └─ nuol-lb02 (HAProxy, BACKUP)
                                        │ 80/443
                                        ▼
                           Ingress NGINX (MetalLB IP 10.0.40.101)
                                        │
                                        ▼
                            Services ໃນ Kubernetes
Client ພາຍໃນ ──► split DNS ຊີ້ 10.0.70.100 ──► ເສັ້ນທາງດຽວກັນ
```

## Step 1 — Ingress NGINX ໃນ K8s

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx && helm repo update
helm install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace \
  --set controller.service.type=LoadBalancer \
  --set controller.service.loadBalancerIP=10.0.40.101 \
  --set controller.replicaCount=2 \
  --set controller.config.use-proxy-protocol="true"
kubectl -n ingress-nginx get svc   # EXTERNAL-IP = 10.0.40.101
echo "✅ Ingress NGINX ພ້ອມ"
```

## Step 2 — cert-manager + TLS ອັດຕະໂນມັດ

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
helm repo add jetstack https://charts.jetstack.io && helm repo update
helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace --set crds.enabled=true

# Issuer 2 ໂຕ:
# 1) internal — ACME ໄປ step-ca (Phase 3) ສຳລັບຊື່ *.int.nuol.edu.la
# 2) letsencrypt — ສຳລັບຊື່ public (HTTP-01 ຜ່ານ edge)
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
echo "✅ cert-manager + issuers ພ້ອມ"
```

## Step 3 — HAProxy (nuol-lb01/02)

```bash
# 📍 ແລ່ນເທິງ: nuol-lb01 (10.0.70.11) ແລະ nuol-lb02 (10.0.70.12)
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
# ໃຫ້ bind VIP ໄດ້ເຖິງວ່າຍັງບໍ່ຖື VIP
echo "net.ipv4.ip_nonlocal_bind=1" >> /etc/sysctl.d/haproxy.conf && sysctl --system
systemctl enable --now haproxy
echo "✅ HAProxy ພ້ອມ: $(hostname)"
```

> TLS **ບໍ່ terminate ທີ່ HAProxy** — ສົ່ງ TCP + PROXY protocol ກົງໄປ
> Ingress NGINX ເຊິ່ງຖື cert ຈາກ cert-manager (client IP ແທ້ສົ່ງຜ່ານ
> PROXY protocol)

## Step 4 — Keepalived (VIP 10.0.70.100)

```bash
# 📍 ແລ່ນເທິງ: nuol-lb01 (MASTER) — lb02 ປ່ຽນ state ເປັນ BACKUP, priority 90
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
ip a | grep 10.0.70.100 && echo "✅ VIP ຢູ່ທີ່ MASTER"
```

## Step 5 — ເປີດທາງ firewall + NAT

- FW: NAT public IP :80/:443 → 10.0.70.100
- Flow VLAN 70 → MetalLB (10.0.40.101) :80/:443 ຕາມ matrix Phase 1

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-mgmt01
# 1. Deploy echo service + Ingress (host: echo.int.nuol.edu.la, issuer internal-ca)
# 2. curl https://echo.int.nuol.edu.la → 200, cert ອອກໂດຍ NUOL Server CA
# 3. ປິດ nuol-lb01 → VIP ຍ້າຍໄປ lb02 ພາຍໃນ ~3 ວິ, curl ຕ້ອງຍັງຜ່ານ
# 4. ຈາກພາຍນອກ: curl https://<public-name> → 200, cert Let's Encrypt
echo "✅ Phase 7 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- VRRP auth_pass
- Let's Encrypt account key (ຢູ່ໃນ secret `letsencrypt-key`)

---

## ✅ Checklist ປິດ Phase 7

- [ ] Ingress NGINX 2 replica + MetalLB IP ຄົງທີ່
- [ ] cert-manager ອອກ cert ອັດຕະໂນມັດທັງ internal (step-ca) ແລະ public (LE)
- [ ] HAProxy ຄູ່ + Keepalived failover ທົດສອບແລ້ວ (< 5 ວິນາທີ)
- [ ] PROXY protocol ເຮັດວຽກ — log ທີ່ Ingress ເຫັນ client IP ແທ້
- [ ] lb01/lb02 ຢູ່ຄົນລະ Proxmox node

→ ຕໍ່ໄປ: [Phase 8 — GitOps](../phase-08-gitops/README.md)
