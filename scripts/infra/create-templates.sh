#!/usr/bin/env bash
# Phase 1 — สร้าง Linux OS templates ทั้งหมด (cloud-init) — รันบน Proxmox node ที่เก็บ template
# Windows templates (9101/9102) ต้องติดตั้งด้วยมือ — ดู docs/10-cloud-hosting-design.md §3.2
set -euo pipefail

STORAGE="${STORAGE:-local-lvm}"    # ❗ storage สำหรับ disk
BRIDGE="${BRIDGE:-vmbr30}"
IMG_DIR="/var/lib/vz/template/cloudimg"
mkdir -p "$IMG_DIR"

# VMID | name | image URL
TEMPLATES=(
  "9001|tpl-ubuntu-2204|https://cloud-images.ubuntu.com/jammy/current/jammy-server-cloudimg-amd64.img"
  "9002|tpl-ubuntu-2404|https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img"
  "9003|tpl-debian-12|https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-genericcloud-amd64.qcow2"
  "9004|tpl-alma-9|https://repo.almalinux.org/almalinux/9/cloud/x86_64/images/AlmaLinux-9-GenericCloud-latest.x86_64.qcow2"
  "9005|tpl-rocky-9|https://dl.rockylinux.org/pub/rocky/9/images/x86_64/Rocky-9-GenericCloud-Base.latest.x86_64.qcow2"
)

for entry in "${TEMPLATES[@]}"; do
  IFS='|' read -r VMID NAME URL <<< "$entry"

  if qm status "$VMID" &>/dev/null; then
    echo "⏭  $NAME ($VMID) already exists — skipping"
    continue
  fi

  IMG="$IMG_DIR/$(basename "$URL")"
  [ -f "$IMG" ] || wget -O "$IMG" "$URL"

  echo "▶ Creating $NAME ($VMID)…"
  qm create "$VMID" --name "$NAME" \
    --memory 2048 --cores 2 --cpu host \
    --net0 "virtio,bridge=${BRIDGE}" \
    --scsihw virtio-scsi-pci --agent enabled=1 \
    --serial0 socket --vga serial0

  qm importdisk "$VMID" "$IMG" "$STORAGE"
  qm set "$VMID" --scsi0 "${STORAGE}:vm-${VMID}-disk-0"
  qm set "$VMID" --ide2 "${STORAGE}:cloudinit"
  qm set "$VMID" --boot order=scsi0
  qm set "$VMID" --ipconfig0 ip=dhcp
  qm template "$VMID"
  echo "✅ $NAME ready"
done

echo "🎉 Linux templates done. อย่าลืมทำ Windows templates (9101/9102) ตาม docs §3.2"
