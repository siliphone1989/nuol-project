# 04 — Kubernetes Cluster (k8s-cp1/2/3 + k8s-w1/2/3)

| VM | IP | Role | Specs |
|----|----|----|-------|
| k8s-cp1 | 10.0.21.11 | Control Plane (init node) | 8 vCPU, 16 GB RAM |
| k8s-cp2 | 10.0.21.12 | Control Plane | 8 vCPU, 16 GB RAM |
| k8s-cp3 | 10.0.21.13 | Control Plane | 8 vCPU, 16 GB RAM |
| k8s-w1  | 10.0.21.21 | Worker | 16 vCPU, 32 GB RAM |
| k8s-w2  | 10.0.21.22 | Worker | 16 vCPU, 32 GB RAM |
| k8s-w3  | 10.0.21.23 | Worker | 16 vCPU, 32 GB RAM |
| k8s-VIP | 10.0.21.100 | API Server HA (kube-vip) | |
| MetalLB | 10.0.21.200–220 | LoadBalancer IPs | |

**ต้องมีก่อน:** DNS (docs/01) และ DB servers (docs/02) พร้อมแล้ว

---

## ⚙️ กำหนดค่าก่อนเริ่ม

> 📍 **รันบน: `k8s-cp1`** — หลัง boot ครั้งแรก

```bash
source /root/db-secrets.env   # copy มาจาก bastion

cat > /root/k8s-vars.env << EOF
K8S_VERSION="1.31"
DOMAIN="nuol.edu.la"
REDIS_PASSWORD="$(openssl rand -base64 24)"
N8N_ADMIN_PASS="$(openssl rand -base64 16)"
N8N_ENCRYPTION_KEY="$(openssl rand -hex 16)"
MOODLE_ADMIN_PASS="$(openssl rand -base64 16)"
GRAFANA_ADMIN_PASS="$(openssl rand -base64 16)"
EOF
chmod 600 /root/k8s-vars.env
echo "✅ บันทึกแล้วที่ /root/k8s-vars.env"
```

---

## Step 1: สร้าง VM ทุกตัว

> 📍 **รันบน: Proxmox node** (pve-node-01/02/03 หรือ Web UI)

```bash
# Control Planes
pvesh create /nodes/pve-node-01/qemu \
  --vmid 110 --name k8s-cp1 \
  --memory 16384 --cores 8 \
  --net0 virtio,bridge=vmbr21 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2

pvesh create /nodes/pve-node-02/qemu \
  --vmid 111 --name k8s-cp2 \
  --memory 16384 --cores 8 \
  --net0 virtio,bridge=vmbr21 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2

pvesh create /nodes/pve-node-03/qemu \
  --vmid 112 --name k8s-cp3 \
  --memory 16384 --cores 8 \
  --net0 virtio,bridge=vmbr21 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2

# Workers (disk ใหญ่กว่าสำหรับ Longhorn)
for node_num in 1 2 3; do
  pve_node="pve-node-0${node_num}"
  vmid=$((120 + node_num - 1))
  pvesh create /nodes/${pve_node}/qemu \
    --vmid ${vmid} --name k8s-w${node_num} \
    --memory 32768 --cores 16 \
    --net0 virtio,bridge=vmbr21 \
    --scsi0 local-lvm:200 \
    --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
    --boot order=ide2
done
```

---

## Step 2: Base Config (ทำทุก node — 6 VMs)

> 📍 **รันบน: ทุก K8s VM** — ทำทีละเครื่อง เปลี่ยน `NODE_IP` และ `NODE_NAME`

| VM | NODE_IP | NODE_NAME |
|----|---------|-----------|
| k8s-cp1 | 10.0.21.11 | k8s-cp1 |
| k8s-cp2 | 10.0.21.12 | k8s-cp2 |
| k8s-cp3 | 10.0.21.13 | k8s-cp3 |
| k8s-w1 | 10.0.21.21 | k8s-w1 |
| k8s-w2 | 10.0.21.22 | k8s-w2 |
| k8s-w3 | 10.0.21.23 | k8s-w3 |

```bash
NODE_IP="10.0.21.11"   # เปลี่ยนตาม VM
NODE_NAME="k8s-cp1"    # เปลี่ยนตาม VM

# Network
cat > /etc/netplan/00-installer-config.yaml << EOF
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - ${NODE_IP}/24
      routes:
        - to: default
          via: 10.0.21.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname ${NODE_NAME}

# Disable swap (K8s requirement)
swapoff -a
sed -i '/swap/d' /etc/fstab

# Kernel modules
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

echo "✅ Base config: ${NODE_NAME} (${NODE_IP})"
```

---

## Step 3: ติดตั้ง containerd (ทุก node)

> 📍 **รันบน: ทุก K8s VM** — คำสั่งเหมือนกัน

```bash
apt update && apt install -y ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" \
  > /etc/apt/sources.list.d/docker.list

apt update && apt install -y containerd.io

# เปิด SystemdCgroup
mkdir -p /etc/containerd
containerd config default > /etc/containerd/config.toml
sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' /etc/containerd/config.toml

systemctl enable --now containerd
containerd --version && echo "✅ containerd OK"
```

---

## Step 4: ติดตั้ง kubeadm, kubelet, kubectl (ทุก node)

> 📍 **รันบน: ทุก K8s VM**

```bash
source /root/k8s-vars.env

curl -fsSL "https://pkgs.k8s.io/core:/stable:/v${K8S_VERSION}/deb/Release.key" \
  | gpg --dearmor -o /etc/apt/keyrings/kubernetes.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes.gpg] \
  https://pkgs.k8s.io/core:/stable:/v${K8S_VERSION}/deb/ /" \
  > /etc/apt/sources.list.d/kubernetes.list

apt update && apt install -y kubelet kubeadm kubectl
apt-mark hold kubelet kubeadm kubectl
systemctl enable kubelet

kubectl version --client && echo "✅ kubectl OK"
```

---

## Step 5: ติดตั้ง kube-vip (ทำก่อน kubeadm init)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11) เท่านั้น**

```bash
mkdir -p /etc/kubernetes/manifests

KVVERSION=$(curl -sL https://api.github.com/repos/kube-vip/kube-vip/releases/latest \
  | grep '"tag_name"' | cut -d '"' -f 4)
echo "kube-vip version: ${KVVERSION}"

ctr image pull "ghcr.io/kube-vip/kube-vip:${KVVERSION}"

ctr run --rm --net-host "ghcr.io/kube-vip/kube-vip:${KVVERSION}" vip /kube-vip \
  manifest pod \
  --interface ens18 \
  --address 10.0.21.100 \
  --controlplane \
  --services \
  --arp \
  --leaderElection \
  | tee /etc/kubernetes/manifests/kube-vip.yaml

echo "✅ kube-vip manifest: /etc/kubernetes/manifests/kube-vip.yaml"
```

---

## Step 6: Init Cluster

> 📍 **รันบน: `k8s-cp1` (10.0.21.11) เท่านั้น** — ทำครั้งเดียว

```bash
source /root/k8s-vars.env

cat > /etc/kubeadm-config.yaml << EOF
apiVersion: kubeadm.k8s.io/v1beta3
kind: ClusterConfiguration
kubernetesVersion: v${K8S_VERSION}.0
controlPlaneEndpoint: "10.0.21.100:6443"
networking:
  podSubnet: "10.244.0.0/16"
  serviceSubnet: "10.96.0.0/12"
apiServer:
  certSANs:
    - 10.0.21.100
    - 10.0.21.11
    - 10.0.21.12
    - 10.0.21.13
    - k8s-cp1.${DOMAIN}
    - k8s-cp2.${DOMAIN}
    - k8s-cp3.${DOMAIN}
---
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
cgroupDriver: systemd
EOF

kubeadm init --config /etc/kubeadm-config.yaml --upload-certs \
  2>&1 | tee /root/kubeadm-init.log

# ตั้งค่า kubectl
mkdir -p $HOME/.kube
cp -i /etc/kubernetes/admin.conf $HOME/.kube/config
chown $(id -u):$(id -g) $HOME/.kube/config

# บันทึก join commands
grep -A 3 "kubeadm join" /root/kubeadm-init.log

echo "✅ Cluster initialized — ดู join commands ข้างบน"
kubectl get nodes
```

---

## Step 7: Join Control Planes (cp2, cp3)

> 📍 **รันบน: `k8s-cp2` และ `k8s-cp3`** — ทำทีละเครื่อง

ก่อน join ต้อง copy kube-vip manifest จาก cp1:

```bash
# รันบน cp2 (ทำเหมือนกันบน cp3)
scp root@10.0.21.11:/etc/kubernetes/manifests/kube-vip.yaml \
    /etc/kubernetes/manifests/kube-vip.yaml

# รัน join command (คัดลอกจาก /root/kubeadm-init.log บน cp1)
# ตัวอย่าง:
kubeadm join 10.0.21.100:6443 \
  --token <TOKEN> \
  --discovery-token-ca-cert-hash sha256:<HASH> \
  --control-plane \
  --certificate-key <CERT_KEY>

# ตั้งค่า kubectl
mkdir -p $HOME/.kube
cp -i /etc/kubernetes/admin.conf $HOME/.kube/config
chown $(id -u):$(id -g) $HOME/.kube/config
```

> Token หมดอายุใน 24 ชั่วโมง — ถ้าหมดให้รัน `kubeadm token create --print-join-command` บน cp1

---

## Step 8: Install CNI — Flannel

> 📍 **รันบน: `k8s-cp1`** — ทำครั้งเดียว หลัง init แล้ว

```bash
kubectl apply -f https://github.com/flannel-io/flannel/releases/latest/download/kube-flannel.yml

kubectl wait --namespace kube-flannel \
  --for=condition=ready pod --all --timeout=120s

echo "✅ Flannel OK"
kubectl get pods -n kube-flannel
```

---

## Step 9: Join Workers (w1, w2, w3)

> 📍 **รันบน: `k8s-w1`, `k8s-w2`, `k8s-w3`** — ทีละเครื่อง

```bash
# ใช้ worker join command (ไม่มี --control-plane)
# คัดลอกจาก /root/kubeadm-init.log บน cp1
kubeadm join 10.0.21.100:6443 \
  --token <TOKEN> \
  --discovery-token-ca-cert-hash sha256:<HASH>
```

> 📍 **ตรวจสอบจาก `k8s-cp1`:**

```bash
kubectl get nodes -o wide
# ต้องเห็น 6 nodes STATUS=Ready
```

---

## Step 10: ติดตั้ง MetalLB

> 📍 **รันบน: `k8s-cp1`**

```bash
kubectl apply -f https://raw.githubusercontent.com/metallb/metallb/v0.14.8/config/manifests/metallb-native.yaml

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
    - 10.0.21.200-10.0.21.220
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

echo "✅ MetalLB pool: 10.0.21.200-10.0.21.220"
kubectl get ipaddresspools -n metallb-system
```

---

## Step 11: ติดตั้ง cert-manager

> 📍 **รันบน: `k8s-cp1`**

```bash
source /root/k8s-vars.env

kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.16.2/cert-manager.yaml

kubectl wait --namespace cert-manager \
  --for=condition=ready pod --all --timeout=120s

cat << EOF | kubectl apply -f -
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: it@${DOMAIN}
    privateKeySecretRef:
      name: letsencrypt-prod-key
    solvers:
      - http01:
          ingress:
            class: nginx
EOF

echo "✅ cert-manager OK"
kubectl get clusterissuers
```

---

## Step 12: ติดตั้ง Ingress NGINX

> 📍 **รันบน: `k8s-cp1`**

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.11.3/deploy/static/provider/cloud/deploy.yaml

kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=180s

# บันทึก MetalLB IP ไว้ใส่ใน HAProxy config (docs/05)
INGRESS_IP=$(kubectl get svc -n ingress-nginx ingress-nginx-controller \
  -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
echo "✅ Ingress NGINX External IP: ${INGRESS_IP}"
echo "   → ใส่ค่านี้ใน docs/05-edge-proxy.md ที่ MetalLB IP"
```

---

## Step 13: ติดตั้ง Longhorn (Distributed Storage)

> 📍 **รันบน: `k8s-cp1`**

```bash
# ติดตั้ง prerequisite บน ทุก node ก่อน
# (รันบน k8s-w1/w2/w3 ด้วย)
apt install -y open-iscsi nfs-common

# ติดตั้ง Longhorn ผ่าน Helm
helm repo add longhorn https://charts.longhorn.io
helm repo update

helm install longhorn longhorn/longhorn \
  --namespace longhorn-system \
  --create-namespace \
  --set defaultSettings.defaultReplicaCount=3 \
  --set defaultSettings.backupTarget="s3://longhorn@10.0.80.11:9000/longhorn" \
  --set defaultSettings.backupTargetCredentialSecret="longhorn-minio-secret"

kubectl wait --namespace longhorn-system \
  --for=condition=ready pod --all --timeout=300s

kubectl get storageclass
# ต้องเห็น longhorn เป็น (default)
```

---

## Step 14: Deploy Services บน K8s

### Redis

> 📍 **รันบน: `k8s-cp1`**

```bash
source /root/k8s-vars.env

helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo update

helm install redis bitnami/redis \
  --namespace redis --create-namespace \
  --set auth.password="${REDIS_PASSWORD}" \
  --set replica.replicaCount=2

echo "✅ Redis deployed"
```

### N8N

```bash
source /root/k8s-vars.env
source /root/db-secrets.env

cat << EOF | kubectl apply -f -
apiVersion: v1
kind: Namespace
metadata:
  name: n8n
---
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
          value: "10.0.20.42"
        - name: DB_POSTGRESDB_DATABASE
          value: n8n
        - name: DB_POSTGRESDB_USER
          value: n8n
        - name: DB_POSTGRESDB_PASSWORD
          value: "${N8N_DB_PASS}"
        - name: N8N_BASIC_AUTH_ACTIVE
          value: "true"
        - name: N8N_BASIC_AUTH_USER
          value: admin
        - name: N8N_BASIC_AUTH_PASSWORD
          value: "${N8N_ADMIN_PASS}"
        - name: WEBHOOK_URL
          value: "https://n8n.${DOMAIN}"
        - name: N8N_ENCRYPTION_KEY
          value: "${N8N_ENCRYPTION_KEY}"
        ports:
        - containerPort: 5678
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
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
        - n8n.${DOMAIN}
      secretName: n8n-tls
  rules:
    - host: n8n.${DOMAIN}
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
echo "✅ N8N deployed → https://n8n.${DOMAIN}"
```

### Moodle LMS

```bash
source /root/k8s-vars.env
source /root/db-secrets.env

helm install moodle bitnami/moodle \
  --namespace moodle --create-namespace \
  --set moodleUsername=admin \
  --set moodlePassword="${MOODLE_ADMIN_PASS}" \
  --set moodleEmail="admin@${DOMAIN}" \
  --set moodleSiteName="NUOL LMS" \
  --set externalDatabase.host=10.0.20.45 \
  --set externalDatabase.user=moodle \
  --set externalDatabase.password="${MOODLE_DB_PASS}" \
  --set externalDatabase.database=moodle \
  --set mariadb.enabled=false \
  --set ingress.enabled=true \
  --set ingress.hostname="moodle.${DOMAIN}" \
  --set ingress.tls=true \
  --set "ingress.annotations.cert-manager\.io/cluster-issuer=letsencrypt-prod" \
  --set persistence.storageClass=longhorn

echo "✅ Moodle deployed → https://moodle.${DOMAIN}"
```

### Grafana + Prometheus

```bash
source /root/k8s-vars.env

helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  --set grafana.ingress.enabled=true \
  --set "grafana.ingress.hosts[0]=grafana.${DOMAIN}" \
  --set "grafana.ingress.annotations.cert-manager\.io/cluster-issuer=letsencrypt-prod" \
  --set "grafana.ingress.tls[0].secretName=grafana-tls" \
  --set "grafana.ingress.tls[0].hosts[0]=grafana.${DOMAIN}" \
  --set grafana.adminPassword="${GRAFANA_ADMIN_PASS}"

echo "✅ Grafana deployed → https://grafana.${DOMAIN}"
```

### Jaeger

```bash
source /root/k8s-vars.env

kubectl create namespace observability
kubectl apply -n observability \
  -f https://github.com/jaegertracing/jaeger-operator/releases/download/v1.62.0/jaeger-operator.yaml

kubectl wait --namespace observability \
  --for=condition=ready pod \
  --selector=name=jaeger-operator \
  --timeout=120s

cat << EOF | kubectl apply -f -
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
      - jaeger.${DOMAIN}
    annotations:
      cert-manager.io/cluster-issuer: letsencrypt-prod
EOF

echo "✅ Jaeger deployed → https://jaeger.${DOMAIN}"
```

---

## ✅ ตรวจสอบ Cluster

> 📍 **รันบน: `k8s-cp1`**

```bash
# Nodes ทุกตัวต้อง Ready
kubectl get nodes -o wide

# ดู pod ที่มีปัญหา
kubectl get pods -A | grep -v -E "Running|Completed"

# MetalLB IPs
kubectl get svc -A | grep LoadBalancer

# TLS certs
kubectl get certificates -A

# Longhorn
kubectl get storageclass
kubectl -n longhorn-system get pods | grep -v Running

# ทดสอบ endpoint (ต้องตั้ง DNS ก่อน)
curl -sk https://n8n.nuol.edu.la/healthz | head -5
```

---

## ❗ ค่าที่ต้องบันทึก

| Component | ค่า | ไฟล์ |
|-----------|-----|------|
| K8s version | v1.31 | `/root/k8s-vars.env` |
| Redis | `REDIS_PASSWORD` | `/root/k8s-vars.env` |
| N8N | `N8N_ADMIN_PASS`, `N8N_ENCRYPTION_KEY` | `/root/k8s-vars.env` |
| Moodle | `MOODLE_ADMIN_PASS` | `/root/k8s-vars.env` |
| Grafana | `GRAFANA_ADMIN_PASS` | `/root/k8s-vars.env` |
| Ingress IP | ได้จาก Step 12 | ใส่ใน docs/05 |
