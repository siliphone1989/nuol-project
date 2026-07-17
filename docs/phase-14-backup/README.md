# Phase 14 — Backup

แผนสำรองข้อมูลครบ 4 ชั้น: **Velero · Database · Longhorn · Git**
(ต่อยอดจาก PBS ระดับ VM ที่ทำแล้วใน Phase 4)

## ภาพรวม — ใครสำรองอะไร

| ชั้น | เครื่องมือ | สำรองอะไร | ไปที่ไหน | ความถี่ |
|------|-----------|-----------|----------|---------|
| VM | PBS (Phase 4) | ทั้ง VM ทุกตัว | nuol-pbs01 (VLAN 90) | รายวัน |
| K8s objects | **Velero** | ทุก namespace + PV snapshot ref | MinIO S3 (10.0.90.21) | รายวัน |
| Database | **pgBackRest** | PostgreSQL ทุก instance | MinIO S3 | full รายสัปดาห์ + WAL ต่อเนื่อง |
| PVC | **Longhorn backup** (Phase 6) | ทุก volume | MinIO S3 | รายวัน |
| Code/Config | **Git mirror** | GitHub → GitLab ภายใน + bundle | GitLab + PBS | push ทันที + รายวัน |

หลัก **3-2-1**: ข้อมูล 3 ชุด, สื่อ 2 แบบ, นอกสถานที่ 1 ชุด —
ชุด off-site ทำด้วย **PBS remote sync** ไป datastore ที่วิทยาเขตอื่น/ตู้อื่น
อย่างน้อยคนละอาคาร + สำเนา MinIO bucket สำคัญ

## Step 1 — Velero

```bash
# 📍 gitops/apps/velero.yaml → chart vmware-tanzu/velero
# values สำคัญ:
#   provider aws (S3-compatible) → s3Url: https://10.0.90.21:9000, bucket: velero
#   credential จาก External Secrets (Vault: secret/backup/minio)
#   snapshotsEnabled: true + EnableCSI (ใช้ Longhorn snapshot class จาก Phase 6)

# Schedule รายวัน + เก็บ 30 วัน:
velero schedule create daily-all --schedule "0 19 * * *" --ttl 720h \
  --exclude-namespaces kube-system
velero backup get | head
echo "✅ Velero schedule พร้อม"
```

## Step 2 — Database (pgBackRest)

```bash
# 📍 รันบน: nuol-db01..NN ทุกตัว
apt install -y pgbackrest
# /etc/pgbackrest.conf: repo1-type=s3, repo1-s3-endpoint=10.0.90.21,
#   bucket=pgbackrest, stanza ต่อเครื่อง, retention full=4
# postgresql.conf: archive_mode=on, archive_command='pgbackrest ... archive-push %p'
pgbackrest --stanza=$(hostname) stanza-create
pgbackrest --stanza=$(hostname) backup --type=full
pgbackrest --stanza=$(hostname) info
echo "✅ pgBackRest: $(hostname) — WAL archiving ทำงาน"
```

- Cron: full อาทิตย์ละครั้ง (อาทิตย์ 01:00), diff ทุกวัน, WAL ต่อเนื่อง
  → **restore ได้ทุกจุดเวลา (PITR)**

## Step 3 — Longhorn

ทำแล้วใน Phase 6 — ตรวจว่า RecurringJob ครอบ **ทุก** volume จริง
(default group) และ backup ล่าสุดไม่เกิน 24 ชม.

## Step 4 — Git

```bash
# 📍 GitHub → GitLab ภายใน: ตั้ง repo mirror (pull mirror) ทุก repo สำคัญ
#    (oheif-laos, oheif-gitops) — GitLab ดึงเองทุก ~30 นาที
# 📍 รันบน: nuol-mgmt01 — สำรองแบบ bundle รายวันกันเหตุ GitHub/GitLab พังพร้อมกัน
cat > /etc/cron.daily/git-bundle << 'EOF'
#!/bin/bash
set -e
for r in oheif-laos oheif-gitops; do
  cd /srv/git-mirror/$r.git && git fetch --all --prune
  git bundle create /srv/git-bundles/$r-$(date +%F).bundle --all
done
find /srv/git-bundles -mtime +30 -delete
EOF
chmod +x /etc/cron.daily/git-bundle
# /srv อยู่ใน scope PBS backup ของ VM mgmt01 อยู่แล้ว → ได้ off-site อัตโนมัติ
echo "✅ git mirror + bundle พร้อม"
```

## Step 5 — Restore Test (หัวใจของ Phase)

ตาราง **restore drill รายไตรมาส** — สำรองที่ไม่เคย restore = ไม่มีสำรอง:

| Drill | วิธี | เกณฑ์ผ่าน |
|-------|------|-----------|
| VM | restore VM จาก PBS เป็น VM ใหม่ | boot + service ทำงาน |
| Namespace | `velero restore` ไป namespace ทดสอบ | app ขึ้น + ข้อมูลครบ |
| DB PITR | pgBackRest restore ไปเวลา T-1h บน VM ทดสอบ | ข้อมูล ณ เวลานั้นถูกต้อง |
| PVC | Longhorn restore จาก S3 | ไฟล์ครบ checksum ตรง |
| Git | clone จาก bundle | ประวัติครบทุก branch |
| **Full DR** (ปีละครั้ง) | สมมุติ pve01–03 หายทั้งหมด → สร้างใหม่จาก PBS off-site | ระบบหลักกลับมาใน RTO ที่ประกาศ |

ประกาศเป้าหมาย (ปรับตามข้อตกลงผู้บริหาร):
- **RPO**: ≤ 24 ชม. (DB ≤ 15 นาที ด้วย WAL)
- **RTO**: service หลัก ≤ 8 ชม., ทั้งระบบ ≤ 72 ชม.

## ✅ ตรวจสอบ

```bash
velero backup get | grep -c Completed          # schedule ล่าสุดสำเร็จ
pgbackrest --stanza=nuol-db01 info | grep "full backup"
# Longhorn UI: ทุก volume มี backup < 24 ชม.
# Grafana: dashboard backup + alert BackupJobFailed ทำงาน (Phase 9)
# ทำ drill แรกครบ 5 แบบ (ยกเว้น Full DR — วางแผนวันไว้)
echo "✅ Phase 14 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- MinIO bucket + credential ทุก path (อยู่ใน Vault)
- ผล drill ทุกครั้ง → commit ลง `docs/evidence/restore-drills/`

---

## ✅ Checklist ปิด Phase 14

- [ ] ครบ 4 ชั้น: Velero, pgBackRest (PITR), Longhorn, Git — schedule ทำงาน
- [ ] Off-site copy (PBS remote sync) ทำงานและตรวจ verify แล้ว
- [ ] Restore drill 5 แบบผ่านครั้งแรกแล้ว, ตารางรายไตรมาสประกาศแล้ว
- [ ] RPO/RTO ประกาศเป็นลายลักษณ์อักษร ผู้บริหารรับทราบ
- [ ] Alert backup fail เข้าช่องทางทีมจริง

→ ต่อไป: [Phase 15 — AI](../phase-15-ai/README.md)
