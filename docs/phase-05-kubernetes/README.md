# Phase 5 — Kubernetes

ติดตั้ง **Ubuntu · containerd · kubeadm · CNI · CoreDNS · Metrics · MetalLB**

## Prerequisites

- Phase 4: Proxmox + Ceph พร้อม
- Phase 2: DNS — `k8s-api.int.nuol.edu.la → 10.0.40.100` มีอยู่แล้ว

## VM Inventory (VLAN 40)

| VM | IP | สเปก | บทบาท |
|----|----|------|--------|
| nuol-k8s-cp01–03 | 10.0.40.11–13 | 4C / 8 GB / 100 GB | Control plane |
| nuol-k8s-w01–03 | 10.0.40.21–23 | 8C / 32 GB / 100 GB + 300 GB (Longhorn) | Worker |
| VIP | 10.0.40.100 | — | K8s API (kube-vip) |
| MetalLB | 10.0.40.101–150 | — | LoadBalancer pool |

## Step 1 — Ubuntu base (ทุก node)

```bash
# 📍 รันบน: k8s ทุก node (Ubuntu Server 24.04 LTS)
timedatectl set-timezone Asia/Vientiane
swapoff -a && sed -i '/ swap /d' /etc/fstab
cat > /etc/modules-load.d/k8s.conf << 'EOF'
overlay
br_netfilter
EOF
modprobe overlay && modprobe br_netfilter
cat > /etc/sysctl.d/k8s.conf << 'EOF'
net.bridge.bridge-nf-call-iptables  = 1
net.bridge.bridge-nf-call-ip6tables = 1
net.ipv4.ip_forward                 = 1
EOF
sysctl --system
echo "✅ base พร้อม: $(hostname)"
```

## Step 2 — containerd (ทุก node)

```bash
# 📍 รันบน: k8s ทุก node
apt update && apt install -y containerd
mkdir -p /etc/containerd
containerd config default > /etc/containerd/config.toml
sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' /etc/containerd/config.toml
systemctl restart containerd && systemctl enable containerd
echo "✅ containerd (SystemdCgroup=true): $(hostname)"
```

## Step 3 — kubeadm / kubelet / kubectl (ทุก node)

```bash
# 📍 รันบน: k8s ทุก node   (pin minor version — upgrade ตาม SOP Phase 16)
K8S_MINOR=v1.31
curl -fsSL https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/Release.key \
  | gpg --dearmor -o /etc/apt/keyrings/kubernetes.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes.gpg] https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/ /" \
  > /etc/apt/sources.list.d/kubernetes.list
apt update && apt install -y kubelet kubeadm kubectl && apt-mark hold kubelet kubeadm kubectl
echo "✅ kubeadm $(kubeadm version -o short): $(hostname)"
```

## Step 4 — kube-vip (API VIP บน control plane)

```bash
# 📍 รันบน: nuol-k8s-cp01 (10.0.40.11)
export VIP=10.0.40.100 INTERFACE=eth0 KVVERSION=v0.8.7
ctr image pull ghcr.io/kube-vip/kube-vip:$KVVERSION
ctr run --rm --net-host ghcr.io/kube-vip/kube-vip:$KVVERSION vip \
  /kube-vip manifest pod --interface $INTERFACE --address $VIP \
  --controlplane --arp --leaderElection \
  > /etc/kubernetes/manifests/kube-vip.yaml
echo "✅ kube-vip manifest พร้อม"
```

## Step 5 — Init cluster

```bash
# 📍 รันบน: nuol-k8s-cp01
kubeadm init \
  --control-plane-endpoint "k8s-api.int.nuol.edu.la:6443" \
  --upload-certs \
  --pod-network-cidr=10.244.0.0/16 \
  --service-cidr=10.96.0.0/12
mkdir -p $HOME/.kube && cp /etc/kubernetes/admin.conf $HOME/.kube/config

# 📍 รันบน: cp02, cp03 — join ด้วย --control-plane (คำสั่งจาก output init)
#            + วาง kube-vip manifest แบบเดียวกับ Step 4
# 📍 รันบน: w01–03 — join แบบ worker
kubectl get nodes    # ครบ 6 node
echo "✅ cluster init แล้ว"
```

## Step 6 — CNI (Cilium)

```bash
# 📍 รันบน: nuol-k8s-cp01
CILIUM_CLI=$(curl -s https://raw.githubusercontent.com/cilium/cilium-cli/main/stable.txt)
curl -L https://github.com/cilium/cilium-cli/releases/download/${CILIUM_CLI}/cilium-linux-amd64.tar.gz \
  | tar xz -C /usr/local/bin
cilium install --set ipam.mode=kubernetes
cilium status --wait          # ทุกอย่างต้อง OK / green
kubectl get nodes             # ทุก node ต้อง Ready
echo "✅ Cilium พร้อม"
```

> เลือก Cilium เพราะได้ NetworkPolicy เต็มรูปแบบ (ใช้ใน Phase 13)
> + Hubble observability ฟรี — ถ้าทีมถนัด Calico ใช้แทนได้ ผลเทียบเท่า

## Step 7 — CoreDNS

CoreDNS มาพร้อม kubeadm — สิ่งที่ต้องปรับ: forward ชื่อภายในไป DNS สถาบัน

```bash
# 📍 รันบน: nuol-k8s-cp01
kubectl -n kube-system edit configmap coredns
# เพิ่ม block:
#   int.nuol.edu.la:53 {
#     forward . 10.0.20.11 10.0.20.12
#   }
kubectl -n kube-system rollout restart deployment coredns
kubectl run dnstest --rm -it --image=busybox -- nslookup nuol-pbs01.int.nuol.edu.la
echo "✅ CoreDNS forward zone ภายในได้"
```

## Step 8 — Metrics Server

```bash
# 📍 รันบน: nuol-k8s-cp01
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl top nodes    # ต้องเห็นตัวเลข CPU/RAM ทุก node
echo "✅ metrics-server พร้อม"
```

## Step 9 — MetalLB

```bash
# 📍 รันบน: nuol-k8s-cp01
kubectl apply -f https://raw.githubusercontent.com/metallb/metallb/v0.14.9/config/manifests/metallb-native.yaml
kubectl wait -n metallb-system pod --all --for=condition=Ready --timeout=180s
cat << 'EOF' | kubectl apply -f -
apiVersion: metallb.io/v1beta1
kind: IPAddressPool
metadata: { name: main-pool, namespace: metallb-system }
spec:
  addresses: [ "10.0.40.101-10.0.40.150" ]
---
apiVersion: metallb.io/v1beta1
kind: L2Advertisement
metadata: { name: main-l2, namespace: metallb-system }
spec: { ipAddressPools: [ main-pool ] }
EOF
echo "✅ MetalLB pool 10.0.40.101-150 พร้อม"
```

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-k8s-cp01
kubectl get nodes -o wide                    # 6 Ready
kubectl get pods -A | grep -v Running       # ต้องว่าง (หรือ Completed)
cilium status
# ทดสอบ VIP: ปิด cp01 → kubectl ผ่าน k8s-api ต้องยังใช้ได้
# ทดสอบ LB:
kubectl create deploy web --image=nginx && kubectl expose deploy web --port 80 --type LoadBalancer
kubectl get svc web    # ต้องได้ EXTERNAL-IP จาก pool
curl -s http://<EXTERNAL-IP> | head -1 && kubectl delete deploy,svc web
echo "✅ Phase 5 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- kubeadm join tokens (หมดอายุ 24 ชม. — สร้างใหม่ได้ด้วย `kubeadm token create`)
- ตำแหน่ง `admin.conf` และใครถือบ้าง (ชั่วคราว — Phase 10 จะย้ายไป OIDC)

---

## ✅ Checklist ปิด Phase 5

- [ ] 3 control plane + worker ครบ, ทุก node Ready
- [ ] ปิด cp ทีละตัว API ยังใช้ได้ผ่าน VIP
- [ ] CoreDNS resolve ทั้ง cluster.local และ int.nuol.edu.la
- [ ] `kubectl top nodes` ทำงาน, MetalLB แจก IP ได้
- [ ] Control plane VM ปักคนละ Proxmox node (anti-affinity จาก Phase 4)

→ ต่อไป: [Phase 6 — Storage](../phase-06-storage/README.md)
