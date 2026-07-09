# 04 — Kubernetes Cluster (k8s-cp1/2/3 + k8s-w1/2/3)

| VM | IP | Role | Specs |
|----|----|----|-------|
| k8s-cp1 | 10.0.21.11 | Control Plane (init node) | 8 vCPU, 16GB RAM |
| k8s-cp2 | 10.0.21.12 | Control Plane | 8 vCPU, 16GB RAM |
| k8s-cp3 | 10.0.21.13 | Control Plane | 8 vCPU, 16GB RAM |
| k8s-w1  | 10.0.21.21 | Worker | 16 vCPU, 32GB RAM |
| k8s-w2  | 10.0.21.22 | Worker | 16 vCPU, 32GB RAM |
| k8s-w3  | 10.0.21.23 | Worker | 16 vCPU, 32GB RAM |
| k8s-VIP | 10.0.21.100 | API Server HA | kube-vip |
| MetalLB | 10.0.21.200–220 | LoadBalancer IPs | MetalLB |

---

## Step 1: สร้าง VM ทุกตัว

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-01/02/03 หรือ Web UI)

```bash
# Control Plane cp1 บน pve-node-01
pvesh create /nodes/pve-node-01/qemu \
  --vmid 110 --name k8s-cp1 \
  --memory 16384 --cores 8 \
  --net0 virtio,bridge=vmbr21 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom

# ทำซ้ำ — เปลี่ยน vmid/name/node/IP:
# vmid 111  k8s-cp2  pve-node-02  10.0.21.12  16GB RAM  8 vCPU
# vmid 112  k8s-cp3  pve-node-03  10.0.21.13  16GB RAM  8 vCPU
# vmid 120  k8s-w1   pve-node-01  10.0.21.21  32GB RAM  16 vCPU  disk=200GB
# vmid 121  k8s-w2   pve-node-02  10.0.21.22  32GB RAM  16 vCPU  disk=200GB
# vmid 122  k8s-w3   pve-node-03  10.0.21.23  32GB RAM  16 vCPU  disk=200GB
```

---

## Step 2: Base Config (ทำทุก node — 6 VMs)

> 📍 **รันบน: ทุก K8s VM** — k8s-cp1, k8s-cp2, k8s-cp3, k8s-w1, k8s-w2, k8s-w3

```bash
# Network — เปลี่ยน IP ตาม VM แต่ละตัว
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.21.11/24       # ❗ เปลี่ยนตาม VM (11/12/13 หรือ 21/22/23)
      routes:
        - to: default
          via: 10.0.21.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname k8s-cp1   # ❗ เปลี่ยนตาม VM

# Disable swap (K8s requirement)
swapoff -a
sed -i '/swap/d' /etc/fstab

# Load kernel modules
cat > /etc/modules-load.d/k8s.conf << 'EOF'
overlay
br_netfilter
EOF
modprobe overlay br_netfilter

cat > /etc/sysctl.d/k8s.conf << 'EOF'
net.bridge.bridge-nf-call-iptables  = 1
net.bridge.bridge-nf-call-ip6tables = 1
net.ipv4.ip_forward                 = 1
EOF
sysctl --system
```

---

## Step 3: ติดตั้ง containerd (ทุก node)

> 📍 **รันบน: ทุก K8s VM** — k8s-cp1, cp2, cp3, w1, w2, w3

```bash
apt update && apt install -y ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | \
  gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" \
  > /etc/apt/sources.list.d/docker.list

apt update && apt install -y containerd.io

mkdir -p /etc/containerd
containerd config default > /etc/containerd/config.toml
sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' /etc/containerd/config.toml

systemctl enable --now containerd
```

---

## Step 4: ติดตั้ง kubeadm, kubelet, kubectl (ทุก node)

> 📍 **รันบน: ทุก K8s VM** — k8s-cp1, cp2, cp3, w1, w2, w3

```bash
curl -fsSL https://pkgs.k8s.io/core:/stable:/v1.30/deb/Release.key | \
  gpg --dearmor -o /etc/apt/keyrings/kubernetes.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes.gpg] \
  https://pkgs.k8s.io/core:/stable:/v1.30/deb/ /" \
  > /etc/apt/sources.list.d/kubernetes.list

apt update && apt install -y kubelet kubeadm kubectl
apt-mark hold kubelet kubeadm kubectl
systemctl enable kubelet
```

---

## Step 5: ติดตั้ง kube-vip (HA VIP สำหรับ API server)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11) เท่านั้น** — ทำก่อน kubeadm init

```bash
mkdir -p /etc/kubernetes/manifests

KVVERSION=$(curl -sL https://api.github.com/repos/kube-vip/kube-vip/releases/latest \
  | grep '"tag_name"' | cut -d '"' -f 4)

ctr image pull "ghcr.io/kube-vip/kube-vip:${KVVERSION}"

ctr run --rm --net-host "ghcr.io/kube-vip/kube-vip:${KVVERSION}" vip /kube-vip \
  manifest pod \
  --interface ens18 \
  --address 10.0.21.100 \         # k8s-VIP
  --controlplane \
  --services \
  --arp \
  --leaderElection | tee /etc/kubernetes/manifests/kube-vip.yaml
```

---

## Step 6: Init Cluster

> 📍 **รันบน: `k8s-cp1` (10.0.21.11) เท่านั้น** — ทำครั้งเดียว

```bash
cat > /etc/kubeadm-config.yaml << 'EOF'
apiVersion: kubeadm.k8s.io/v1beta3
kind: ClusterConfiguration
kubernetesVersion: v1.30.0
controlPlaneEndpoint: "10.0.21.100:6443"    # k8s-VIP
networking:
  podSubnet: "10.244.0.0/16"
  serviceSubnet: "10.96.0.0/12"
apiServer:
  certSANs:
    - 10.0.21.100
    - 10.0.21.11
    - 10.0.21.12
    - 10.0.21.13
    - k8s-cp1.nuol.edu.la
    - k8s-cp2.nuol.edu.la
    - k8s-cp3.nuol.edu.la
---
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
cgroupDriver: systemd
EOF

kubeadm init --config /etc/kubeadm-config.yaml --upload-certs 2>&1 | tee /root/kubeadm-init.log

# ตั้งค่า kubectl
mkdir -p $HOME/.kube
cp -i /etc/kubernetes/admin.conf $HOME/.kube/config
chown $(id -u):$(id -g) $HOME/.kube/config

# ❗ บันทึก join command จาก output — จะใช้ใน Step 7 และ 9
cat /root/kubeadm-init.log | grep -A 10 "kubeadm join"
```

---

## Step 7: Join Control Planes

> 📍 **รันบน: `k8s-cp2` (10.0.21.12) และ `k8s-cp3` (10.0.21.13)** — ทำพร้อมกันหรือทีละตัว

```bash
# Step 7a — copy kube-vip manifest จาก cp1 ก่อน join
# รันบน cp2/cp3:
scp root@10.0.21.11:/etc/kubernetes/manifests/kube-vip.yaml \
    /etc/kubernetes/manifests/kube-vip.yaml

# Step 7b — รัน join command (คัดลอกจาก kubeadm-init.log ของ cp1)
kubeadm join 10.0.21.100:6443 \
  --token <TOKEN_จาก_INIT_LOG> \
  --discovery-token-ca-cert-hash sha256:<HASH_จาก_INIT_LOG> \
  --control-plane \
  --certificate-key <CERT_KEY_จาก_INIT_LOG>

# ตั้งค่า kubectl บน cp2/cp3 ด้วย
mkdir -p $HOME/.kube
cp -i /etc/kubernetes/admin.conf $HOME/.kube/config
```

---

## Step 8: Install CNI — Flannel

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** — ทำครั้งเดียว หลัง init แล้ว

```bash
kubectl apply -f https://github.com/flannel-io/flannel/releases/latest/download/kube-flannel.yml

# รอ Flannel พร้อม
kubectl wait --namespace kube-flannel \
  --for=condition=ready pod --all --timeout=120s
```

---

## Step 9: Join Workers

> 📍 **รันบน: `k8s-w1` (10.0.21.21), `k8s-w2` (10.0.21.22), `k8s-w3` (10.0.21.23)** — ทีละเครื่อง

```bash
# ใช้ join command จาก kubeadm-init.log (ไม่มี --control-plane)
kubeadm join 10.0.21.100:6443 \
  --token <TOKEN_จาก_INIT_LOG> \
  --discovery-token-ca-cert-hash sha256:<HASH_จาก_INIT_LOG>
```

> 📍 **ตรวจสอบจาก: `k8s-cp1` (10.0.21.11)**

```bash
kubectl get nodes   # ทุก node ต้อง Ready
```

---

## Step 10: ติดตั้ง MetalLB

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** — ทำครั้งเดียว

```bash
kubectl apply -f https://raw.githubusercontent.com/metallb/metallb/v0.14.5/config/manifests/metallb-native.yaml

kubectl wait --namespace metallb-system \
  --for=condition=ready pod \
  --selector=app=metallb \
  --timeout=120s

cat << 'EOF' | kubectl apply -f -
apiVersion: metallb.io/v1beta1
kind: IPAddressPool
metadata:
  name: nuol-pool
  namespace: metallb-system
spec:
  addresses:
    - 10.0.21.200-10.0.21.220     # ❗ MetalLB VIP range
---
apiVersion: metallb.io/v1beta1
kind: L2Advertisement
metadata:
  name: nuol-l2
  namespace: metallb-system
spec:
  ipAddressPools:
    - nuol-pool
EOF
```

---

## Step 11: ติดตั้ง cert-manager

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.14.5/cert-manager.yaml

kubectl wait --namespace cert-manager \
  --for=condition=ready pod --all --timeout=120s

# ClusterIssuer สำหรับ Let's Encrypt (HTTP-01)
cat << 'EOF' | kubectl apply -f -
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: it@nuol.edu.la                    # ❗ เปลี่ยน
    privateKeySecretRef:
      name: letsencrypt-prod-key
    solvers:
      - http01:
          ingress:
            class: nginx
EOF
```

---

## Step 12: ติดตั้ง Ingress NGINX

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.10.1/deploy/static/provider/cloud/deploy.yaml

# ดู External IP (จาก MetalLB — จะใช้ใน HAProxy config)
kubectl get svc -n ingress-nginx ingress-nginx-controller
# บันทึก EXTERNAL-IP ไว้ใส่ใน docs/05-edge-proxy.md
```

---

## Step 13: ติดตั้ง Longhorn (Distributed Storage)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
helm repo add longhorn https://charts.longhorn.io
helm repo update

helm install longhorn longhorn/longhorn \
  --namespace longhorn-system \
  --create-namespace \
  --set defaultSettings.defaultReplicaCount=3 \
  --set defaultSettings.backupTarget="s3://backup@10.0.80.11:9000/longhorn"  # ❗ PBS S3

# Longhorn จะเป็น default StorageClass อัตโนมัติ
kubectl get storageclass
```

---

## Step 14: Deploy Services

### Redis (Cache)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
helm repo add bitnami https://charts.bitnami.com/bitnami
helm install redis bitnami/redis \
  --namespace redis --create-namespace \
  --set auth.password=REDIS_PASSWORD \    # ❗ เปลี่ยน
  --set replica.replicaCount=2
```

### Jaeger (Distributed Tracing)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
kubectl create namespace observability
kubectl apply -f https://github.com/jaegertracing/jaeger-operator/releases/download/v1.57.0/jaeger-operator.yaml -n observability

cat << 'EOF' | kubectl apply -f -
apiVersion: jaegertracing.io/v1
kind: Jaeger
metadata:
  name: nuol-jaeger
  namespace: observability
spec:
  strategy: production
  ingress:
    enabled: true
    hosts:
      - jaeger.nuol.edu.la             # ❗ เปลี่ยน
    annotations:
      cert-manager.io/cluster-issuer: letsencrypt-prod
EOF
```

### Grafana + Prometheus

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  --set grafana.ingress.enabled=true \
  --set grafana.ingress.hosts[0]=grafana.nuol.edu.la \              # ❗ เปลี่ยน
  --set grafana.ingress.annotations."cert-manager\.io/cluster-issuer"=letsencrypt-prod \
  --set grafana.ingress.tls[0].secretName=grafana-tls \
  --set grafana.ingress.tls[0].hosts[0]=grafana.nuol.edu.la \      # ❗ เปลี่ยน
  --set grafana.adminPassword=GRAFANA_ADMIN_PASS                    # ❗ เปลี่ยน
```

### N8N (Workflow Automation)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
kubectl create namespace n8n
cat << 'EOF' | kubectl apply -f -
apiVersion: apps/v1
kind: Deployment
metadata:
  name: n8n
  namespace: n8n
spec:
  replicas: 1
  selector:
    matchLabels:
      app: n8n
  template:
    metadata:
      labels:
        app: n8n
    spec:
      containers:
      - name: n8n
        image: n8nio/n8n:latest
        env:
        - name: DB_TYPE
          value: postgresdb
        - name: DB_POSTGRESDB_HOST
          value: "10.0.20.42"              # N8n-db IP
        - name: DB_POSTGRESDB_DATABASE
          value: n8n
        - name: DB_POSTGRESDB_USER
          value: n8n
        - name: DB_POSTGRESDB_PASSWORD
          value: "N8N_DB_PASS"             # ❗ เปลี่ยน — ตรงกับ N8n-db
        - name: N8N_BASIC_AUTH_ACTIVE
          value: "true"
        - name: N8N_BASIC_AUTH_USER
          value: admin
        - name: N8N_BASIC_AUTH_PASSWORD
          value: "N8N_ADMIN_PASS"          # ❗ เปลี่ยน
        - name: WEBHOOK_URL
          value: "https://n8n.nuol.edu.la" # ❗ เปลี่ยน
        - name: N8N_ENCRYPTION_KEY
          value: "N8N_ENCRYPTION_KEY_32"   # ❗ random 32 chars
---
apiVersion: v1
kind: Service
metadata:
  name: n8n
  namespace: n8n
spec:
  selector:
    app: n8n
  ports:
    - port: 5678
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: n8n
  namespace: n8n
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
spec:
  ingressClassName: nginx
  tls:
    - hosts:
        - n8n.nuol.edu.la                  # ❗ เปลี่ยน
      secretName: n8n-tls
  rules:
    - host: n8n.nuol.edu.la               # ❗ เปลี่ยน
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: n8n
                port:
                  number: 5678
EOF
```

### Moodle LMS

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
helm install moodle bitnami/moodle \
  --namespace moodle --create-namespace \
  --set moodleUsername=admin \
  --set moodlePassword=MOODLE_ADMIN_PASS \         # ❗ เปลี่ยน
  --set moodleEmail=admin@nuol.edu.la \             # ❗ เปลี่ยน
  --set moodleSiteName="NUOL LMS" \
  --set externalDatabase.host=10.0.20.45 \          # Moodle-db IP
  --set externalDatabase.user=moodle \
  --set externalDatabase.password=MOODLE_DB_PASS \  # ❗ เปลี่ยน — ตรงกับ Moodle-db
  --set externalDatabase.database=moodle \
  --set mariadb.enabled=false \
  --set ingress.enabled=true \
  --set ingress.hostname=moodle.nuol.edu.la \       # ❗ เปลี่ยน
  --set ingress.tls=true \
  --set ingress.annotations."cert-manager\.io/cluster-issuer"=letsencrypt-prod \
  --set persistence.storageClass=longhorn
```

---

## ✅ ตรวจสอบ Cluster

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
kubectl get nodes -o wide
kubectl get pods -A | grep -v Running   # ดู pod ที่มีปัญหา
kubectl get svc -A | grep LoadBalancer  # ดู MetalLB IPs
kubectl get certificates -A             # ดู TLS certs
kubectl get ipaddresspools -n metallb-system
```

---

## ❗ ค่าที่ต้องเปลี่ยน

| Component | ค่า | หมายเหตุ |
|-----------|-----|---------|
| kubeadm-config | `10.0.21.100` | k8s-VIP — ต้องตรงกันทุก node |
| cert-manager | `it@nuol.edu.la` | email สำหรับ Let's Encrypt |
| Redis | `REDIS_PASSWORD` | ใช้ทั้งใน app และ helm |
| N8N | `N8N_DB_PASS` | ตรงกับ N8n-db (10.0.20.42) |
| N8N | `N8N_ENCRYPTION_KEY_32` | random 32 chars |
| Moodle | `MOODLE_ADMIN_PASS` | Moodle admin login |
| Moodle | `MOODLE_DB_PASS` | ตรงกับ Moodle-db (10.0.20.45) |
| Grafana | `GRAFANA_ADMIN_PASS` | Grafana login |
| Longhorn | PBS S3 endpoint | ตรงกับ pbs-server (10.0.80.11) |
