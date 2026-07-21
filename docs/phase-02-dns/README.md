# Phase 2 — DNS

ຕິດຕັ້ງ DNS ສາມສ່ວນ: **Internal DNS**, **External DNS** ແລະ **Split DNS**
ດ້ວຍ BIND 9 (views) ເທິງ VM ຄູ່ HA

## Prerequisites

- Phase 1 ສຳເລັດ: VLAN + IP plan ໃຊ້ງານໄດ້
- Proxmox ຍັງບໍ່ຕິດຕັ້ງ (Phase 4)? ສ້າງ VM ຊົ່ວຄາວເທິງເຄື່ອງໃດກໍໄດ້ກ່ອນ
  ແລ້ວຍ້າຍເຂົ້າ cluster ພາຍຫຼັງໄດ້ — ແຕ່ແນະນຳເຮັດ Phase 4 ລະດັບ single node
  ກ່ອນ ເພື່ອໃຫ້ dns01/02 ເປັນ VM ຖາວອນຕັ້ງແຕ່ທຳອິດ

| VM | IP | ບົດບາດ |
|----|----|--------|
| nuol-dns01 | 10.0.20.11 | Primary (internal + external views) |
| nuol-dns02 | 10.0.20.12 | Secondary |

## ⚙️ ກຳນົດຄ່າກ່ອນເລີ່ມ

```bash
# 📍 ແລ່ນເທິງ: nuol-dns01 (10.0.20.11)
cat > /root/dns-vars.env << EOF
DOMAIN="nuol.edu.la"
INT_ZONE="int.nuol.edu.la"
DNS1="10.0.20.11"
DNS2="10.0.20.12"
TSIG_KEY="$(openssl rand -base64 32)"
EOF
chmod 600 /root/dns-vars.env
echo "✅ ສ້າງ dns-vars.env ແລ້ວ"
```

## Step 1 — ຕິດຕັ້ງ BIND ທັງສອງເຄື່ອງ

```bash
# 📍 ແລ່ນເທິງ: nuol-dns01 ແລະ nuol-dns02
apt update && apt install -y bind9 bind9-utils
systemctl enable named
echo "✅ ຕິດຕັ້ງ BIND ແລ້ວ: $(hostname)"
```

## Step 2 — Split DNS ດ້ວຍ views

ຫຼັກການ: **ຊື່ດຽວ ຕອບຕ່າງກັນຕາມຜູ້ຖາມ**

- client ພາຍໃນ (10.0.0.0/16) ຖາມ `moodle.nuol.edu.la` → ໄດ້ **10.0.70.100**
  (Edge VIP ພາຍໃນ) + resolve `*.int.nuol.edu.la` ໄດ້ + recursion ໄດ້
- client ພາຍນອກຖາມຊື່ດຽວກັນ → ໄດ້ **public IP** ແລະ ບໍ່ເຫັນ zone ພາຍໃນ,
  ບໍ່ມີ recursion

```bash
# 📍 ແລ່ນເທິງ: nuol-dns01 (10.0.20.11)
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
echo "✅ ກຳນົດ views ແລ້ວ"
```

## Step 3 — Zone files

```bash
# 📍 ແລ່ນເທິງ: nuol-dns01 (10.0.20.11)
source /root/dns-vars.env && mkdir -p /etc/bind/zones

# Internal view ຂອງ zone ຫຼັກ — service ຊີ້ Edge VIP ພາຍໃນ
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

# Internal-only zone — infra ທຸກເຄື່ອງ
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

# External view — ສະເພາະຊື່ public, ຊີ້ public IP (ແກ້ x.x.x.x ເປັນຂອງແທ້)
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
eduroam-tlrs IN A x.x.x.w   ; RADIUS (ຖ້າເປີດ roaming ເຂົ້າໂດຍກົງ)
EOF

named-checkconf && named-checkzone ${DOMAIN} /etc/bind/zones/db.${DOMAIN}.internal
systemctl restart named
echo "✅ zone files ພ້ອມ"
```

> **ໝາຍເຫດ External DNS:** ຖ້າສະຖາບັນບໍ່ມີ public IP ພໍສຳລັບ ns1/ns2
> ໃຫ້ host external zone ໄວ້ກັບຜູ້ໃຫ້ບໍລິການ DNS ພາຍນອກ ແລ້ວໃຊ້ BIND
> ສະເພາະ internal view — ໂຄງສ້າງ split ຍັງຄົງເດີມ

## Step 4 — Secondary (nuol-dns02)

```bash
# 📍 ແລ່ນເທິງ: nuol-dns02 (10.0.20.12)
# named.conf.local ຄືກັບ dns01 ແຕ່ທຸກ zone ເປັນ
#   type secondary; primaries { 10.0.20.11 key xfer-key; };
systemctl restart named
echo "✅ secondary sync ແລ້ວ: $(rndc zonestatus ${INT_ZONE} | grep serial)"
```

## Step 5 — ຊີ້ client ທັງລະບົບ

- DHCP (VLAN 50/60) ແຈກ DNS = 10.0.20.11, 10.0.20.12
- ທຸກ VM/host static ໃສ່ nameserver ທັງສອງໂຕ
- Firewall: ອະນຸຍາດ 53/udp,tcp ຈາກທຸກ VLAN → dns01/02 (ຕາມ flow matrix Phase 1)

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-mgmt01
dig @10.0.20.11 moodle.nuol.edu.la +short       # ຕ້ອງໄດ້ 10.0.70.100
dig @10.0.20.12 nuol-pbs01.int.nuol.edu.la +short # ຕ້ອງໄດ້ 10.0.90.11
dig @10.0.20.11 google.com +short                # recursion ພາຍໃນຕ້ອງເຮັດວຽກ
# ຈາກເຄື່ອງນອກ (ຜ່ານ public IP): ຖາມ int.nuol.edu.la ຕ້ອງ REFUSED
echo "✅ Phase 2 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- `TSIG_KEY` (zone transfer key)
- Serial format ທີ່ໃຊ້ (`YYYYMMDDnn`)

---

## ✅ Checklist ປິດ Phase 2

- [ ] Internal view ຕອບ zone ພາຍໃນ + recursion ສະເພາະ 10.0.0.0/16
- [ ] External view ຕອບສະເພາະຊື່ public, no recursion
- [ ] Secondary ຮັບ zone transfer ດ້ວຍ TSIG ແລ້ວ
- [ ] ດັບ dns01 → ລະບົບຍັງ resolve ຜ່ານ dns02 ໄດ້
- [ ] Registrar ຊີ້ NS ມາທີ່ ns1/ns2 (ຫຼື external provider) ແລ້ວ

→ ຕໍ່ໄປ: [Phase 3 — PKI](../phase-03-pki/README.md)
