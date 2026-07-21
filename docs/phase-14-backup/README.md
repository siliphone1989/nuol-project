# Phase 14 — Backup

ແຜນສຳຮອງຂໍ້ມູນຄົບ 4 ຊັ້ນ: **Velero · Database · Longhorn · Git**
(ຕໍ່ຍອດຈາກ PBS ລະດັບ VM ທີ່ເຮັດແລ້ວໃນ Phase 4)

## ພາບລວມ — ໃຜສຳຮອງຫຍັງ

| ຊັ້ນ | ເຄື່ອງມື | ສຳຮອງຫຍັງ | ໄປໃສ | ຄວາມຖີ່ |
|------|-----------|-----------|----------|---------|
| VM | PBS (Phase 4) | ທັງ VM ທຸກໂຕ | nuol-pbs01 (VLAN 90) | ລາຍວັນ |
| K8s objects | **Velero** | ທຸກ namespace + PV snapshot ref | MinIO S3 (10.0.90.21) | ລາຍວັນ |
| Database | **pgBackRest** | PostgreSQL ທຸກ instance | MinIO S3 | full ລາຍອາທິດ + WAL ຕໍ່ເນື່ອງ |
| PVC | **Longhorn backup** (Phase 6) | ທຸກ volume | MinIO S3 | ລາຍວັນ |
| Code/Config | **Git mirror** | GitHub → GitLab ພາຍໃນ + bundle | GitLab + PBS | push ທັນທີ + ລາຍວັນ |

ຫຼັກ **3-2-1**: ຂໍ້ມູນ 3 ຊຸດ, ສື່ 2 ແບບ, ນອກສະຖານທີ່ 1 ຊຸດ —
ຊຸດ off-site ເຮັດດ້ວຍ **PBS remote sync** ໄປ datastore ທີ່ວິທະຍາເຂດອື່ນ/ຕູ້ອື່ນ
ຢ່າງໜ້ອຍຄົນລະອາຄານ + ສຳເນົາ MinIO bucket ສຳຄັນ

## Step 1 — Velero

```bash
# 📍 gitops/apps/velero.yaml → chart vmware-tanzu/velero
# values ສຳຄັນ:
#   provider aws (S3-compatible) → s3Url: https://10.0.90.21:9000, bucket: velero
#   credential ຈາກ External Secrets (Vault: secret/backup/minio)
#   snapshotsEnabled: true + EnableCSI (ໃຊ້ Longhorn snapshot class ຈາກ Phase 6)

# Schedule ລາຍວັນ + ເກັບ 30 ວັນ:
velero schedule create daily-all --schedule "0 19 * * *" --ttl 720h \
  --exclude-namespaces kube-system
velero backup get | head
echo "✅ Velero schedule ພ້ອມ"
```

## Step 2 — Database (pgBackRest)

```bash
# 📍 ແລ່ນເທິງ: nuol-db01..NN ທຸກໂຕ
apt install -y pgbackrest
# /etc/pgbackrest.conf: repo1-type=s3, repo1-s3-endpoint=10.0.90.21,
#   bucket=pgbackrest, stanza ຕໍ່ເຄື່ອງ, retention full=4
# postgresql.conf: archive_mode=on, archive_command='pgbackrest ... archive-push %p'
pgbackrest --stanza=$(hostname) stanza-create
pgbackrest --stanza=$(hostname) backup --type=full
pgbackrest --stanza=$(hostname) info
echo "✅ pgBackRest: $(hostname) — WAL archiving ເຮັດວຽກ"
```

- Cron: full ອາທິດລະຄັ້ງ (ວັນອາທິດ 01:00), diff ທຸກມື້, WAL ຕໍ່ເນື່ອງ
  → **restore ໄດ້ທຸກຈຸດເວລາ (PITR)**

## Step 3 — Longhorn

ເຮັດແລ້ວໃນ Phase 6 — ກວດວ່າ RecurringJob ກວມ **ທຸກ** volume ແທ້
(default group) ແລະ backup ຫຼ້າສຸດບໍ່ເກີນ 24 ຊມ.

## Step 4 — Git

```bash
# 📍 GitHub → GitLab ພາຍໃນ: ຕັ້ງ repo mirror (pull mirror) ທຸກ repo ສຳຄັນ
#    (oheif-laos, oheif-gitops) — GitLab ດຶງເອງທຸກ ~30 ນາທີ
# 📍 ແລ່ນເທິງ: nuol-mgmt01 — ສຳຮອງແບບ bundle ລາຍວັນ ກັນເຫດ GitHub/GitLab ເພພ້ອມກັນ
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
# /srv ຢູ່ໃນ scope PBS backup ຂອງ VM mgmt01 ຢູ່ແລ້ວ → ໄດ້ off-site ອັດຕະໂນມັດ
echo "✅ git mirror + bundle ພ້ອມ"
```

## Step 5 — Restore Test (ຫົວໃຈຂອງ Phase)

ຕາຕະລາງ **restore drill ລາຍໄຕມາດ** — ສຳຮອງທີ່ບໍ່ເຄີຍ restore = ບໍ່ມີສຳຮອງ:

| Drill | ວິທີ | ເກນຜ່ານ |
|-------|------|-----------|
| VM | restore VM ຈາກ PBS ເປັນ VM ໃໝ່ | boot + service ເຮັດວຽກ |
| Namespace | `velero restore` ໄປ namespace ທົດສອບ | app ຂຶ້ນ + ຂໍ້ມູນຄົບ |
| DB PITR | pgBackRest restore ໄປເວລາ T-1h ເທິງ VM ທົດສອບ | ຂໍ້ມູນໃນເວລານັ້ນຖືກຕ້ອງ |
| PVC | Longhorn restore ຈາກ S3 | ໄຟລ໌ຄົບ checksum ກົງ |
| Git | clone ຈາກ bundle | ປະຫວັດຄົບທຸກ branch |
| **Full DR** (ປີລະຄັ້ງ) | ສົມມຸດ pve01–03 ເສຍທັງໝົດ → ສ້າງໃໝ່ຈາກ PBS off-site | ລະບົບຫຼັກກັບມາໃນ RTO ທີ່ປະກາດ |

ປະກາດເປົ້າໝາຍ (ປັບຕາມຂໍ້ຕົກລົງຜູ້ບໍລິຫານ):
- **RPO**: ≤ 24 ຊມ. (DB ≤ 15 ນາທີ ດ້ວຍ WAL)
- **RTO**: service ຫຼັກ ≤ 8 ຊມ., ທັງລະບົບ ≤ 72 ຊມ.

## ✅ ກວດສອບ

```bash
velero backup get | grep -c Completed          # schedule ຫຼ້າສຸດສຳເລັດ
pgbackrest --stanza=nuol-db01 info | grep "full backup"
# Longhorn UI: ທຸກ volume ມີ backup < 24 ຊມ.
# Grafana: dashboard backup + alert BackupJobFailed ເຮັດວຽກ (Phase 9)
# ເຮັດ drill ທຳອິດຄົບ 5 ແບບ (ຍົກເວັ້ນ Full DR — ວາງແຜນວັນໄວ້)
echo "✅ Phase 14 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- MinIO bucket + credential ທຸກ path (ຢູ່ໃນ Vault)
- ຜົນ drill ທຸກຄັ້ງ → commit ລົງ `docs/evidence/restore-drills/`

---

## ✅ Checklist ປິດ Phase 14

- [ ] ຄົບ 4 ຊັ້ນ: Velero, pgBackRest (PITR), Longhorn, Git — schedule ເຮັດວຽກ
- [ ] Off-site copy (PBS remote sync) ເຮັດວຽກ ແລະ ກວດ verify ແລ້ວ
- [ ] Restore drill 5 ແບບຜ່ານຄັ້ງທຳອິດແລ້ວ, ຕາຕະລາງລາຍໄຕມາດປະກາດແລ້ວ
- [ ] RPO/RTO ປະກາດເປັນລາຍລັກອັກສອນ ຜູ້ບໍລິຫານຮັບຊາບ
- [ ] Alert backup fail ເຂົ້າຊ່ອງທາງທີມແທ້

→ ຕໍ່ໄປ: [Phase 15 — AI](../phase-15-ai/README.md)
