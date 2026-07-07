#!/usr/bin/env bash
# Phase 1 — สร้าง zone vm.nuol.edu.la + reverse zone สำหรับ auto-DNS — รันบน dns1 (primary) เท่านั้น
set -euo pipefail

DOMAIN="${DOMAIN:-nuol.edu.la}"          # ❗ โดเมนจริง
VM_ZONE="vm.${DOMAIN}"
REVERSE_ZONE="30.0.10.in-addr.arpa"      # ❗ ตาม subnet VLAN 30
DNS1="dns1.${DOMAIN}"
DNS2="dns2.${DOMAIN}"
DNS2_IP="${DNS2_IP:-10.0.21.54}"

if ! pdnsutil list-zone "$VM_ZONE" &>/dev/null; then
  pdnsutil create-zone "$VM_ZONE"
  pdnsutil add-record "$VM_ZONE" . SOA "${DNS1}. hostmaster.${DOMAIN}. 1 10800 3600 604800 300"
  pdnsutil add-record "$VM_ZONE" . NS "${DNS1}."
  pdnsutil add-record "$VM_ZONE" . NS "${DNS2}."
  pdnsutil set-meta "$VM_ZONE" ALSO-NOTIFY "$DNS2_IP"
  echo "✅ zone $VM_ZONE created"
fi

if ! pdnsutil list-zone "$REVERSE_ZONE" &>/dev/null; then
  pdnsutil create-zone "$REVERSE_ZONE"
  pdnsutil add-record "$REVERSE_ZONE" . SOA "${DNS1}. hostmaster.${DOMAIN}. 1 10800 3600 604800 300"
  pdnsutil add-record "$REVERSE_ZONE" . NS "${DNS1}."
  pdnsutil add-record "$REVERSE_ZONE" . NS "${DNS2}."
  pdnsutil set-meta "$REVERSE_ZONE" ALSO-NOTIFY "$DNS2_IP"
  echo "✅ zone $REVERSE_ZONE created"
fi

# delegate vm.* จาก zone หลัก
pdnsutil add-record "$DOMAIN" vm NS "${DNS1}." || true
pdnsutil add-record "$DOMAIN" vm NS "${DNS2}." || true

pdnsutil rectify-zone "$VM_ZONE"
pdnsutil rectify-zone "$REVERSE_ZONE"
pdnsutil rectify-zone "$DOMAIN"
echo "🎉 DNS zones ready — worker จะเขียน record ผ่าน PowerDNS API"
