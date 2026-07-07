#!/usr/bin/env bash
# Phase 1 — สร้าง bridge vmbr30 (VLAN 30, customer VMs) — รันบน "ทุก" Proxmox node
set -euo pipefail

NIC="${NIC:-eno1}"                 # ❗ เปลี่ยนเป็น NIC จริงของ node

if grep -q "vmbr30" /etc/network/interfaces; then
  echo "vmbr30 already configured — skipping"
  exit 0
fi

cat >> /etc/network/interfaces << EOF

auto vmbr30
iface vmbr30 inet manual
    bridge-ports ${NIC}.30
    bridge-stp off
    bridge-fd 0
# Customer VMs — VLAN 30 (10.0.30.0/24)
EOF

ifreload -a
echo "✅ vmbr30 ready on $(hostname)"

# Firewall กัน VLAN 30 เข้า management VLANs (ทำที่ Datacenter level ครั้งเดียวพอ)
# pvesh set /cluster/firewall/options --enable 1
# แล้วเพิ่ม rules: DROP src 10.0.30.0/24 → dest 10.0.20.0/24, 10.0.21.0/24, 10.0.80.0/24
# ยกเว้น: ACCEPT src 10.0.30.0/24 → dest 10.0.21.53,10.0.21.54 port 53 (DNS)
