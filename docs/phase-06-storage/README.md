# Phase 6 — Storage

ຕິດຕັ້ງ **Longhorn** ເປັນ storage layer ຂອງ Kubernetes:
CSI · Snapshot · Backup

## Prerequisites

- Phase 5 ສຳເລັດ: cluster Ready ທຸກ node
- Worker ທຸກໂຕມີ disk ໜ່ວຍທີສອງ (300 GB) mount ທີ່ `/var/lib/longhorn`
- S3 target ສຳລັບ backup (MinIO ທີ່ 10.0.90.21 — ຕັ້ງໃນ Phase ນີ້ໄດ້ເລີຍ)

## Step 1 — ກຽມ disk ເທິງ worker

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-w01..03
apt install -y open-iscsi nfs-common
systemctl enable --now iscsid
mkfs.ext4 /dev/sdb
mkdir -p /var/lib/longhorn
echo "/dev/sdb /var/lib/longhorn ext4 defaults 0 2" >> /etc/fstab && mount -a
df -h /var/lib/longhorn && echo "✅ disk ພ້ອມ: $(hostname)"
```

## Step 2 — ຕິດຕັ້ງ Longhorn

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
helm repo add longhorn https://charts.longhorn.io && helm repo update
helm install longhorn longhorn/longhorn \
  --namespace longhorn-system --create-namespace \
  --set defaultSettings.defaultReplicaCount=3 \
  --set defaultSettings.defaultDataPath=/var/lib/longhorn \
  --set persistence.defaultClass=true
kubectl -n longhorn-system get pods -w   # ລໍຖ້າທຸກ pod Running
kubectl get storageclass                  # longhorn (default)
echo "✅ Longhorn ພ້ອມ"
```

> replica 3 ເທິງ worker 3 ໂຕ = volume ລອດ worker ດັບ 1 ໂຕສະເໝີ
> (Ceph ເບິ່ງແຍງ VM disk, Longhorn ເບິ່ງແຍງ PVC — ຄົນລະຊັ້ນກັນ)

## Step 3 — CSI Snapshot

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01 — snapshot CRDs + controller (ຖ້າ kubeadm ຍັງບໍ່ມີ)
SNAPVER=v8.2.0
for f in volumesnapshotclasses volumesnapshotcontents volumesnapshots; do
  kubectl apply -f https://raw.githubusercontent.com/kubernetes-csi/external-snapshotter/${SNAPVER}/client/config/crd/snapshot.storage.k8s.io_${f}.yaml
done
kubectl apply -f https://raw.githubusercontent.com/kubernetes-csi/external-snapshotter/${SNAPVER}/deploy/kubernetes/snapshot-controller/setup-snapshot-controller.yaml

cat << 'EOF' | kubectl apply -f -
apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshotClass
metadata: { name: longhorn-snapshot }
driver: driver.longhorn.io
deletionPolicy: Delete
EOF
echo "✅ snapshot class ພ້ອມ"
```

## Step 4 — Backup target (S3/MinIO)

```bash
# 📍 ແລ່ນເທິງ: VM MinIO (10.0.90.21, VLAN 90) — docker ຫຼື binary
# ສ້າງ bucket: longhorn-backup
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
kubectl -n longhorn-system create secret generic minio-backup \
  --from-literal=AWS_ACCESS_KEY_ID=<KEY> \
  --from-literal=AWS_SECRET_ACCESS_KEY=<SECRET> \
  --from-literal=AWS_ENDPOINTS=https://10.0.90.21:9000
# Longhorn UI/settings: backup-target = s3://longhorn-backup@us-east-1/
#                        backup-target-credential-secret = minio-backup
echo "✅ backup target ພ້ອມ"
```

ຕັ້ງ **RecurringJob** ໃນ Longhorn:

| Job | ຄວາມຖີ່ | ເກັບ |
|-----|---------|------|
| snapshot ທຸກ volume | ທຸກ 6 ຊມ. | 8 ຊຸດ |
| backup ໄປ S3 | ທຸກມື້ 02:00 | 14 ຊຸດ |

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
# 1. ສ້າງ PVC + pod ຂຽນໄຟລ໌
# 2. ຖ່າຍ VolumeSnapshot → restore ເປັນ PVC ໃໝ່ → ໄຟລ໌ຕ້ອງຢູ່ຄົບ
# 3. Backup ໄປ S3 → ລຶບ volume → restore ຈາກ backup → ໄຟລ໌ຕ້ອງຢູ່ຄົບ
# 4. ດັບ w03 → volume ຍັງ ReadWrite ໄດ້ (replica ເຫຼືອ 2)
echo "✅ Phase 6 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- MinIO access/secret key (ຍ້າຍເຂົ້າ Vault ໃນ Phase 13)
- Longhorn UI ຍັງບໍ່ມີ auth ໃນຕົວ — ເຂົ້າຜ່ານ `kubectl port-forward` ເທົ່ານັ້ນ
  ຈົນກວ່າ Ingress + SSO ຈະພ້ອມ (Phase 7/10)

---

## ✅ Checklist ປິດ Phase 6

- [ ] StorageClass `longhorn` ເປັນ default, replica 3
- [ ] Snapshot → restore ຜ່ານ
- [ ] Backup ໄປ S3 → restore ຜ່ານ
- [ ] RecurringJob snapshot/backup ຕັ້ງແລ້ວ
- [ ] ດັບ worker 1 ໂຕ volume ບໍ່ຢຸດໃຫ້ບໍລິການ

→ ຕໍ່ໄປ: [Phase 7 — Ingress](../phase-07-ingress/README.md)
