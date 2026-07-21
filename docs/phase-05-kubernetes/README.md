# Phase 5 — Kubernetes

ຕິດຕັ້ງ **Ubuntu · containerd · kubeadm · CNI · CoreDNS · Metrics · MetalLB**

## Prerequisites

- Phase 4: Proxmox + Ceph ພ້ອມ
- Phase 2: DNS — `k8s-api.int.nuol.edu.la → 10.0.40.100` ມີຢູ່ແລ້ວ

## VM Inventory (VLAN 40)

| VM | IP | ສະເປັກ | ບົດບາດ |
|----|----|------|--------|
| nuol-k8s-cp01–03 | 10.0.40.11–13 | 4C / 8 GB / 100 GB | Control plane |
| nuol-k8s-w01–03 | 10.0.40.21–23 | 8C / 32 GB / 100 GB + 300 GB (Longhorn) | Worker |
| VIP | 10.0.40.100 | — | K8s API (kube-vip) |
| MetalLB | 10.0.40.101–150 | — | LoadBalancer pool |

## Step 1 — Ubuntu base (ທຸກ node)

```bash
# 📍 ແລ່ນເທິງ: k8s ທຸກ node (Ubuntu Server 24.04 LTS)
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
echo "✅ base ພ້ອມ: $(hostname)"
```

## Step 2 — containerd (ທຸກ node)

```bash
# 📍 ແລ່ນເທິງ: k8s ທຸກ node
apt update && apt install -y containerd
mkdir -p /etc/containerd
containerd config default > /etc/containerd/config.toml
sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' /etc/containerd/config.toml
systemctl restart containerd && systemctl enable containerd
echo "✅ containerd (SystemdCgroup=true): $(hostname)"
```

## Step 3 — kubeadm / kubelet / kubectl (ທຸກ node)

```bash
# 📍 ແລ່ນເທິງ: k8s ທຸກ node   (pin minor version — upgrade ຕາມ SOP Phase 16)
K8S_MINOR=v1.31
curl -fsSL https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/Release.key \
  | gpg --dearmor -o /etc/apt/keyrings/kubernetes.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes.gpg] https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/ /" \
  > /etc/apt/sources.list.d/kubernetes.list
apt update && apt install -y kubelet kubeadm kubectl && apt-mark hold kubelet kubeadm kubectl
echo "✅ kubeadm $(kubeadm version -o short): $(hostname)"
```

## Step 4 — kube-vip (API VIP ເທິງ control plane)

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01 (10.0.40.11)
export VIP=10.0.40.100 INTERFACE=eth0 KVVERSION=v0.8.7
ctr image pull ghcr.io/kube-vip/kube-vip:$KVVERSION
ctr run --rm --net-host ghcr.io/kube-vip/kube-vip:$KVVERSION vip \
  /kube-vip manifest pod --interface $INTERFACE --address $VIP \
  --controlplane --arp --leaderElection \
  > /etc/kubernetes/manifests/kube-vip.yaml
echo "✅ kube-vip manifest ພ້ອມ"
```

## Step 5 — Init cluster

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
kubeadm init \
  --control-plane-endpoint "k8s-api.int.nuol.edu.la:6443" \
  --upload-certs \
  --pod-network-cidr=10.244.0.0/16 \
  --service-cidr=10.96.0.0/12
mkdir -p $HOME/.kube && cp /etc/kubernetes/admin.conf $HOME/.kube/config

# 📍 ແລ່ນເທິງ: cp02, cp03 — join ດ້ວຍ --control-plane (ຄຳສັ່ງຈາກ output init)
#            + ວາງ kube-vip manifest ແບບດຽວກັບ Step 4
# 📍 ແລ່ນເທິງ: w01–03 — join ແບບ worker
kubectl get nodes    # ຄົບ 6 node
echo "✅ cluster init ແລ້ວ"
```

## Step 6 — CNI (Cilium)

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
CILIUM_CLI=$(curl -s https://raw.githubusercontent.com/cilium/cilium-cli/main/stable.txt)
curl -L https://github.com/cilium/cilium-cli/releases/download/${CILIUM_CLI}/cilium-linux-amd64.tar.gz \
  | tar xz -C /usr/local/bin
cilium install --set ipam.mode=kubernetes
cilium status --wait          # ທຸກຢ່າງຕ້ອງ OK / green
kubectl get nodes             # ທຸກ node ຕ້ອງ Ready
echo "✅ Cilium ພ້ອມ"
```

> ເລືອກ Cilium ເພາະໄດ້ NetworkPolicy ເຕັມຮູບແບບ (ໃຊ້ໃນ Phase 13)
> + Hubble observability ຟຣີ — ຖ້າທີມຖະນັດ Calico ໃຊ້ແທນໄດ້ ຜົນທຽບເທົ່າ

## Step 7 — CoreDNS

CoreDNS ມາພ້ອມ kubeadm — ສິ່ງທີ່ຕ້ອງປັບ: forward ຊື່ພາຍໃນໄປ DNS ສະຖາບັນ

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
kubectl -n kube-system edit configmap coredns
# ເພີ່ມ block:
#   int.nuol.edu.la:53 {
#     forward . 10.0.20.11 10.0.20.12
#   }
kubectl -n kube-system rollout restart deployment coredns
kubectl run dnstest --rm -it --image=busybox -- nslookup nuol-pbs01.int.nuol.edu.la
echo "✅ CoreDNS forward zone ພາຍໃນໄດ້"
```

## Step 8 — Metrics Server

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl top nodes    # ຕ້ອງເຫັນຕົວເລກ CPU/RAM ທຸກ node
echo "✅ metrics-server ພ້ອມ"
```

## Step 9 — MetalLB

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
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
echo "✅ MetalLB pool 10.0.40.101-150 ພ້ອມ"
```

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
kubectl get nodes -o wide                    # 6 Ready
kubectl get pods -A | grep -v Running       # ຕ້ອງຫວ່າງ (ຫຼື Completed)
cilium status
# ທົດສອບ VIP: ປິດ cp01 → kubectl ຜ່ານ k8s-api ຕ້ອງຍັງໃຊ້ໄດ້
# ທົດສອບ LB:
kubectl create deploy web --image=nginx && kubectl expose deploy web --port 80 --type LoadBalancer
kubectl get svc web    # ຕ້ອງໄດ້ EXTERNAL-IP ຈາກ pool
curl -s http://<EXTERNAL-IP> | head -1 && kubectl delete deploy,svc web
echo "✅ Phase 5 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- kubeadm join tokens (ໝົດອາຍຸ 24 ຊມ. — ສ້າງໃໝ່ໄດ້ດ້ວຍ `kubeadm token create`)
- ຕຳແໜ່ງ `admin.conf` ແລະ ໃຜຖືແດ່ (ຊົ່ວຄາວ — Phase 10 ຈະຍ້າຍໄປ OIDC)

---

## ✅ Checklist ປິດ Phase 5

- [ ] 3 control plane + worker ຄົບ, ທຸກ node Ready
- [ ] ປິດ cp ເທື່ອລະໂຕ API ຍັງໃຊ້ໄດ້ຜ່ານ VIP
- [ ] CoreDNS resolve ທັງ cluster.local ແລະ int.nuol.edu.la
- [ ] `kubectl top nodes` ເຮັດວຽກ, MetalLB ແຈກ IP ໄດ້
- [ ] Control plane VM ປັກຄົນລະ Proxmox node (anti-affinity ຈາກ Phase 4)

→ ຕໍ່ໄປ: [Phase 6 — Storage](../phase-06-storage/README.md)
