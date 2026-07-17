# Phase 6 — Storage

ติดตั้ง **Longhorn** เป็น storage layer ของ Kubernetes:
CSI · Snapshot · Backup

## Prerequisites

- Phase 5 เสร็จ: cluster Ready ทุก node
- Worker ทุกตัวมี disk ก้อนที่สอง (300 GB) mount ที่ `/var/lib/longhorn`
- S3 target สำหรับ backup (MinIO ที่ 10.0.90.21 — ตั้งใน Phase นี้ได้เลย)

## Step 1 — เตรียม disk บน worker

```bash
# 📍 รันบน: nuol-k8s-w01..03
apt install -y open-iscsi nfs-common
systemctl enable --now iscsid
mkfs.ext4 /dev/sdb
mkdir -p /var/lib/longhorn
echo "/dev/sdb /var/lib/longhorn ext4 defaults 0 2" >> /etc/fstab && mount -a
df -h /var/lib/longhorn && echo "✅ disk พร้อม: $(hostname)"
```

## Step 2 — ติดตั้ง Longhorn

```bash
# 📍 รันบน: nuol-k8s-cp01
helm repo add longhorn https://charts.longhorn.io && helm repo update
helm install longhorn longhorn/longhorn \
  --namespace longhorn-system --create-namespace \
  --set defaultSettings.defaultReplicaCount=3 \
  --set defaultSettings.defaultDataPath=/var/lib/longhorn \
  --set persistence.defaultClass=true
kubectl -n longhorn-system get pods -w   # รอทุก pod Running
kubectl get storageclass                  # longhorn (default)
echo "✅ Longhorn พร้อม"
```

> replica 3 บน worker 3 ตัว = volume รอด worker ดับ 1 ตัวเสมอ
> (Ceph ดูแล VM disk, Longhorn ดูแล PVC — คนละชั้นกัน)

## Step 3 — CSI Snapshot

```bash
# 📍 รันบน: nuol-k8s-cp01 — snapshot CRDs + controller (ถ้า kubeadm ยังไม่มี)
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
echo "✅ snapshot class พร้อม"
```

## Step 4 — Backup target (S3/MinIO)

```bash
# 📍 รันบน: VM MinIO (10.0.90.21, VLAN 90) — docker หรือ binary
# สร้าง bucket: longhorn-backup
# 📍 รันบน: nuol-k8s-cp01
kubectl -n longhorn-system create secret generic minio-backup \
  --from-literal=AWS_ACCESS_KEY_ID=<KEY> \
  --from-literal=AWS_SECRET_ACCESS_KEY=<SECRET> \
  --from-literal=AWS_ENDPOINTS=https://10.0.90.21:9000
# Longhorn UI/settings: backup-target = s3://longhorn-backup@us-east-1/
#                        backup-target-credential-secret = minio-backup
echo "✅ backup target พร้อม"
```

ตั้ง **RecurringJob** ใน Longhorn:

| Job | ความถี่ | เก็บ |
|-----|---------|------|
| snapshot ทุก volume | ทุก 6 ชม. | 8 ชุด |
| backup ไป S3 | ทุกวัน 02:00 | 14 ชุด |

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-k8s-cp01
# 1. สร้าง PVC + pod เขียนไฟล์
# 2. ถ่าย VolumeSnapshot → restore เป็น PVC ใหม่ → ไฟล์ต้องอยู่ครบ
# 3. Backup ไป S3 → ลบ volume → restore จาก backup → ไฟล์ต้องอยู่ครบ
# 4. ดับ w03 → volume ยัง ReadWrite ได้ (replica เหลือ 2)
echo "✅ Phase 6 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- MinIO access/secret key (ย้ายเข้า Vault ใน Phase 13)
- Longhorn UI ยังไม่มี auth ในตัว — เข้าผ่าน `kubectl port-forward` เท่านั้น
  จนกว่า Ingress + SSO จะพร้อม (Phase 7/10)

---

## ✅ Checklist ปิด Phase 6

- [ ] StorageClass `longhorn` เป็น default, replica 3
- [ ] Snapshot → restore ผ่าน
- [ ] Backup ไป S3 → restore ผ่าน
- [ ] RecurringJob snapshot/backup ตั้งแล้ว
- [ ] ดับ worker 1 ตัว volume ไม่หยุดให้บริการ

→ ต่อไป: [Phase 7 — Ingress](../phase-07-ingress/README.md)
