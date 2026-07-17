# Phase 2 — DNS

ติดตั้ง DNS สามส่วน: **Internal DNS**, **External DNS**, และ **Split DNS**
ด้วย BIND 9 (views) บน VM คู่ HA

## Prerequisites

- Phase 1 เสร็จ: VLAN + IP plan ใช้งานได้
- Proxmox ยังไม่ติดตั้ง (Phase 4)? สร้าง VM ชั่วคราวบนเครื่องใดก็ได้ก่อน
  แล้วย้ายเข้า cluster ทีหลังได้ — แต่แนะนำทำ Phase 4 ระดับ single node
  ก่อนเพื่อให้ dns01/02 เป็น VM ถาวรตั้งแต่แรก

| VM | IP | บทบาท |
|----|----|--------|
| nuol-dns01 | 10.0.20.11 | Primary (internal + external views) |
| nuol-dns02 | 10.0.20.12 | Secondary |

## ⚙️ กำหนดค่าก่อนเริ่ม

```bash
# 📍 รันบน: nuol-dns01 (10.0.20.11)
cat > /root/dns-vars.env << EOF
DOMAIN="nuol.edu.la"
INT_ZONE="int.nuol.edu.la"
DNS1="10.0.20.11"
DNS2="10.0.20.12"
TSIG_KEY="$(openssl rand -base64 32)"
EOF
chmod 600 /root/dns-vars.env
echo "✅ สร้าง dns-vars.env แล้ว"
```

## Step 1 — ติดตั้ง BIND ทั้งสองเครื่อง

```bash
# 📍 รันบน: nuol-dns01 และ nuol-dns02
apt update && apt install -y bind9 bind9-utils
systemctl enable named
echo "✅ ติดตั้ง BIND แล้ว: $(hostname)"
```

## Step 2 — Split DNS ด้วย views

หลักการ: **ชื่อเดียว ตอบต่างกันตามผู้ถาม**

- client ภายใน (10.0.0.0/16) ถาม `moodle.nuol.edu.la` → ได้ **10.0.70.100**
  (Edge VIP ภายใน) + resolve `*.int.nuol.edu.la` ได้ + recursion ได้
- client ภายนอกถามชื่อเดียวกัน → ได้ **public IP** และไม่เห็น zone ภายใน,
  ไม่มี recursion

```bash
# 📍 รันบน: nuol-dns01 (10.0.20.11)
source /root/dns-vars.env
cat > /etc/bind/named.conf.local << EOF
key "xfer-key" { algorithm hmac-sha256; secret "${TSIG_KEY}"; };

acl internal { 10.0.0.0/16; 127.0.0.0/8; };

view "internal" {
  match-clients { internal; };
  recursion yes;
  zone "${DOMAIN}"   { type primary; file "/etc/bind/zones/db.${DOMAIN}.internal";
                       allow-transfer { key xfer-key; }; };
  zone "${INT_ZONE}" { type primary; file "/etc/bind/zones/db.${INT_ZONE}";
                       allow-transfer { key xfer-key; }; };
  zone "20.0.10.in-addr.arpa" { type primary; file "/etc/bind/zones/db.10.0.20";
                       allow-transfer { key xfer-key; }; };
};

view "external" {
  match-clients { any; };
  recursion no;
  zone "${DOMAIN}"   { type primary; file "/etc/bind/zones/db.${DOMAIN}.external";
                       allow-transfer { key xfer-key; }; };
};
EOF
echo "✅ กำหนด views แล้ว"
```

## Step 3 — Zone files

```bash
# 📍 รันบน: nuol-dns01 (10.0.20.11)
source /root/dns-vars.env && mkdir -p /etc/bind/zones

# Internal view ของ zone หลัก — service ชี้ Edge VIP ภายใน
cat > /etc/bind/zones/db.${DOMAIN}.internal << EOF
\$TTL 3600
@ IN SOA nuol-dns01.${INT_ZONE}. admin.${DOMAIN}. ( $(date +%Y%m%d)01 3600 900 604800 300 )
@        IN NS  nuol-dns01.${INT_ZONE}.
@        IN NS  nuol-dns02.${INT_ZONE}.
moodle    IN A  10.0.70.100
nextcloud IN A  10.0.70.100
gitlab    IN A  10.0.70.100
wiki      IN A  10.0.70.100
helpdesk  IN A  10.0.70.100
sso       IN A  10.0.70.100
idp       IN A  10.0.70.100
grafana   IN A  10.0.70.100
argocd    IN A  10.0.70.100
panel     IN A  10.0.70.100
vault     IN A  10.0.70.100
EOF

# Internal-only zone — infra ทุกเครื่อง
cat > /etc/bind/zones/db.${INT_ZONE} << EOF
\$TTL 3600
@ IN SOA nuol-dns01.${INT_ZONE}. admin.${DOMAIN}. ( $(date +%Y%m%d)01 3600 900 604800 300 )
@            IN NS nuol-dns01.${INT_ZONE}.
@            IN NS nuol-dns02.${INT_ZONE}.
nuol-dns01   IN A 10.0.20.11
nuol-dns02   IN A 10.0.20.12
nuol-ca01    IN A 10.0.20.15
nuol-ldap01  IN A 10.0.20.21
nuol-ldap02  IN A 10.0.20.22
nuol-idp01   IN A 10.0.20.25
nuol-rad01   IN A 10.0.20.31
nuol-rad02   IN A 10.0.20.32
radius-vip   IN A 10.0.20.100
nuol-k8s-cp01 IN A 10.0.40.11
nuol-k8s-cp02 IN A 10.0.40.12
nuol-k8s-cp03 IN A 10.0.40.13
k8s-api      IN A 10.0.40.100
nuol-lb01    IN A 10.0.70.11
nuol-lb02    IN A 10.0.70.12
edge-vip     IN A 10.0.70.100
nuol-pbs01   IN A 10.0.90.11
EOF

# External view — เฉพาะชื่อ public, ชี้ public IP (แก้ x.x.x.x เป็นของจริง)
cat > /etc/bind/zones/db.${DOMAIN}.external << EOF
\$TTL 3600
@ IN SOA ns1.${DOMAIN}. admin.${DOMAIN}. ( $(date +%Y%m%d)01 3600 900 604800 300 )
@        IN NS  ns1.${DOMAIN}.
@        IN NS  ns2.${DOMAIN}.
ns1      IN A  x.x.x.x
ns2      IN A  x.x.x.y
moodle   IN A  x.x.x.z
sso      IN A  x.x.x.z
idp      IN A  x.x.x.z
eduroam-tlrs IN A x.x.x.w   ; RADIUS (ถ้าเปิด roaming เข้าโดยตรง)
EOF

named-checkconf && named-checkzone ${DOMAIN} /etc/bind/zones/db.${DOMAIN}.internal
systemctl restart named
echo "✅ zone files พร้อม"
```

> **หมายเหตุ External DNS:** ถ้าสถาบันไม่มี public IP พอสำหรับ ns1/ns2
> ให้ host external zone ไว้กับผู้ให้บริการ DNS ภายนอก แล้วใช้ BIND
> เฉพาะ internal view — โครงสร้าง split ยังคงเดิม

## Step 4 — Secondary (nuol-dns02)

```bash
# 📍 รันบน: nuol-dns02 (10.0.20.12)
# named.conf.local เหมือน dns01 แต่ทุก zone เป็น
#   type secondary; primaries { 10.0.20.11 key xfer-key; };
systemctl restart named
echo "✅ secondary sync แล้ว: $(rndc zonestatus ${INT_ZONE} | grep serial)"
```

## Step 5 — ชี้ client ทั้งระบบ

- DHCP (VLAN 50/60) แจก DNS = 10.0.20.11, 10.0.20.12
- ทุก VM/host static ใส่ nameserver ทั้งสองตัว
- Firewall: อนุญาต 53/udp,tcp จากทุก VLAN → dns01/02 (ตาม flow matrix Phase 1)

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-mgmt01
dig @10.0.20.11 moodle.nuol.edu.la +short       # ต้องได้ 10.0.70.100
dig @10.0.20.12 nuol-pbs01.int.nuol.edu.la +short # ต้องได้ 10.0.90.11
dig @10.0.20.11 google.com +short                # recursion ภายในต้องทำงาน
# จากเครื่องนอก (ผ่าน public IP): ถาม int.nuol.edu.la ต้อง REFUSED
echo "✅ Phase 2 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- `TSIG_KEY` (zone transfer key)
- Serial format ที่ใช้ (`YYYYMMDDnn`)

---

## ✅ Checklist ปิด Phase 2

- [ ] Internal view ตอบ zone ภายใน + recursion เฉพาะ 10.0.0.0/16
- [ ] External view ตอบเฉพาะชื่อ public, no recursion
- [ ] Secondary รับ zone transfer ด้วย TSIG แล้ว
- [ ] ดับ dns01 → ระบบยัง resolve ผ่าน dns02 ได้
- [ ] Registrar ชี้ NS มาที่ ns1/ns2 (หรือ external provider) แล้ว

→ ต่อไป: [Phase 3 — PKI](../phase-03-pki/README.md)
