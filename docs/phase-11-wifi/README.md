# Phase 11 — WiFi

ສອງ SSID ແຍກຂາດຈາກກັນທຸກຊັ້ນ:

| | SSID **NUOL-WiFi** | SSID **eduroam** |
|--|--------------------|-------------------|
| ຜູ້ໃຊ້ | ນັກສຶກສາ/ພະນັກງານ NUOL | ຜູ້ມາຢາມຈາກສະຖາບັນ eduroam + ຄົນຂອງເຮົາໄປພາຍນອກ |
| EAP | **EAP-TTLS** (PAP ພາຍໃນ tunnel) + **EAP-TLS** | **EAP-TTLS** + **EAP-TLS** |
| Certificate | ສາຍ **NUOL-WiFi CA** (Phase 3) | ສາຍ **eduroam CA** (Phase 3) — ຄົນລະຊຸດ |
| Policy | VLAN 50, ເຂົ້າ service ພາຍໃນບາງສ່ວນ | VLAN 60, internet-only |
| Realm | `nuol.edu.la` (ຈັດການເອງ) | `@nuol.edu.la` proxy ຕາມມາດຕະຖານ eduroam |
| RADIUS server cert | `radius.nuol.edu.la` (WiFi CA) | `eduroam.nuol.edu.la` (eduroam CA) |

**Certificate ຄົນລະຊຸດ · Policy ຄົນລະຊຸດ · Realm ຄົນລະຊຸດ** — ຫ້າມໃຊ້ຮ່ວມກັນ

## Prerequisites

- Phase 3: WiFi CA + eduroam CA ພ້ອມ
- Phase 10: LDAP ພ້ອມ (FreeRADIUS ອ່ານຜູ້ໃຊ້ຈາກ LDAP)
- Phase 1: VLAN 50/60 + DHCP + flow matrix ໃຊ້ງານໄດ້
- ການສະໝັກ eduroam ກັບ national roaming operator ຄືບໜ້າແລ້ວ

## ⚙️ ກຳນົດຄ່າກ່ອນເລີ່ມ

```bash
# 📍 ແລ່ນເທິງ: nuol-rad01 (10.0.20.31)
cat > /root/wifi-vars.env << EOF
RADIUS_LDAP_PASS="<ລະຫັດ cn=radius,ou=services ຈາກ Phase 10>"
AP_SECRET="$(openssl rand -base64 24)"        # shared secret ລະຫວ່າງ AP ກັບ RADIUS
FLR_SECRET="$(openssl rand -base64 24)"       # secret ກັບ national eduroam proxy
EOF
chmod 600 /root/wifi-vars.env
echo "✅ wifi-vars.env ພ້ອມ"
```

## Step 1 — ອອກ RADIUS server certificates (ຄົນລະສາຍ)

```bash
# 📍 ແລ່ນເທິງ: nuol-ca01 (10.0.20.15)
# ໃບທີ 1: ຈາກ NUOL-WiFi CA
openssl req -new -newkey rsa:2048 -nodes \
  -keyout radius-wifi.key -subj "/C=LA/O=National University of Laos/CN=radius.nuol.edu.la" \
  -out radius-wifi.csr
openssl x509 -req -in radius-wifi.csr -CA /etc/pki/wifi-ca/ca.crt \
  -CAkey /etc/pki/wifi-ca/ca.key -CAcreateserial -days 730 -sha256 \
  -extfile <(printf "extendedKeyUsage=serverAuth\nsubjectAltName=DNS:radius.nuol.edu.la") \
  -out radius-wifi.crt

# ໃບທີ 2: ຈາກ eduroam CA (CN ຄົນລະຊື່)
openssl req -new -newkey rsa:2048 -nodes \
  -keyout radius-eduroam.key -subj "/C=LA/O=National University of Laos/CN=eduroam.nuol.edu.la" \
  -out radius-eduroam.csr
openssl x509 -req -in radius-eduroam.csr -CA /etc/pki/eduroam-ca/ca.crt \
  -CAkey /etc/pki/eduroam-ca/ca.key -CAcreateserial -days 730 -sha256 \
  -extfile <(printf "extendedKeyUsage=serverAuth\nsubjectAltName=DNS:eduroam.nuol.edu.la") \
  -out radius-eduroam.crt
echo "✅ server cert 2 ໃບ ຄົນລະສາຍ ພ້ອມ"
```

## Step 2 — FreeRADIUS (rad01 + rad02 config ຄືກັນ)

```bash
# 📍 ແລ່ນເທິງ: nuol-rad01 ແລະ nuol-rad02
apt install -y freeradius freeradius-ldap freeradius-utils
```

ໂຄງ config — ແຍກສອງໂລກດ້ວຍ **virtual server ສອງໂຕ**:

```
/etc/freeradius/3.0/
├── sites-enabled/
│   ├── nuol-wifi          # ຟັງ request ຈາກ AP ທີ່ສົ່ງ SSID NUOL-WiFi
│   └── eduroam            # ຟັງ request SSID eduroam + ຈາກ FLR proxy
├── mods-enabled/ldap      # ຊີ້ ldaps://ldap01,ldap02 (bind cn=radius)
├── certs/
│   ├── wifi/    radius-wifi.crt/.key + chain (WiFi CA)
│   └── eduroam/ radius-eduroam.crt/.key + chain (eduroam CA)
└── proxy.conf             # realm ອື່ນ → national FLR (ສຳລັບແຂກ eduroam)
```

ກົດຕໍ່ virtual server:

**`nuol-wifi`** (Policy ຊຸດທີ 1)
- EAP-TTLS/PAP → ກວດກັບ LDAP (cleartext ທຽບຜ່ານ tunnel)
- EAP-TLS → ກວດ client cert ອອກໂດຍ **NUOL-WiFi CA ເທົ່ານັ້ນ** (`ca_file` ຊີ້ wifi chain)
- ຕອບ `Tunnel-Private-Group-Id = 50` → AP ປ່ອຍເຂົ້າ VLAN 50
- ປະຕິເສດ realm ອື່ນທຸກກໍລະນີ — ບໍ່ proxy

**`eduroam`** (Policy ຊຸດທີ 2)
- ຜູ້ໃຊ້ `...@nuol.edu.la` → auth local (LDAP/eduroam client cert)
- ຜູ້ໃຊ້ realm ອື່ນ → **proxy ໄປ national FLR** (`FLR_SECRET`)
- ຕອບ `Tunnel-Private-Group-Id = 60` → VLAN 60 (internet-only)
- ຫ້າມ log ລະຫັດຜ່ານ, ເປີດ Operator-Name + Chargeable-User-Identity
  ຕາມຂໍ້ກຳນົດ eduroam

HA: Keepalived VIP **10.0.20.100** (MASTER=rad01) — AP ແລະ FLR ຊີ້ VIP ດຽວ

```bash
systemctl restart freeradius
radtest testuser '<password>' 127.0.0.1 0 testing123   # sanity ກ່ອນຕໍ່ AP
echo "✅ FreeRADIUS ພ້ອມ: $(hostname)"
```

## Step 3 — Access Point / Controller

- SSID `NUOL-WiFi`: WPA2/WPA3-Enterprise → RADIUS 10.0.20.100:1812,
  secret `AP_SECRET`, dynamic VLAN ຈາກ RADIUS
- SSID `eduroam`: WPA2/WPA3-Enterprise → RADIUS ໂຕດຽວກັນ
  (FreeRADIUS ແຍກດ້ວຍ Called-Station-Id / NAS config ຕໍ່ SSID)
- Client isolation ເປີດທັງສອງ SSID

## Step 4 — Onboarding ຜູ້ໃຊ້

- **eduroam**: ສ້າງ profile ເທິງ [eduroam CAT](https://cat.eduroam.org)
  (ຜ່ານ national operator) — ຝັງ eduroam CA chain + ຊື່ server
  `eduroam.nuol.edu.la` → ຜູ້ໃຊ້ໂຫຼດ installer ປອດໄພເອງ
- **NUOL-WiFi**: ແຈກ profile ຜ່ານ portal ພາຍໃນ (web ເທິງ K8s) —
  ຝັງ WiFi CA chain + `radius.nuol.edu.la`
- **EAP-TLS**: ອອກ client cert ຕໍ່ອຸປະກອນຈາກ CA ສາຍຂອງ SSID ນັ້ນ
  (ອາຍຸ 1 ປີ, CN = username/device, ເກັບທະບຽນໃນ Git ຫຼື portal)

## ✅ ກວດສອບ

```bash
# 📍 ທົດສອບດ້ວຍອຸປະກອນແທ້ + eapol_test
# 1. NUOL-WiFi EAP-TTLS: user LDAP → ໄດ້ IP VLAN 50, ເຂົ້າ moodle ພາຍໃນໄດ້
# 2. NUOL-WiFi EAP-TLS: client cert ສາຍ WiFi CA → ຜ່ານ; cert ສາຍ eduroam CA → ຕ້ອງຖືກປະຕິເສດ
# 3. eduroam ຜູ້ໃຊ້ local: @nuol.edu.la → VLAN 60, ອອກ internet ໄດ້, ເຂົ້າ VLAN 20 ບໍ່ໄດ້
# 4. eduroam ແຂກ: realm ສະຖາບັນອື່ນ → proxy ໄປ FLR ສຳເລັດ (ເບິ່ງ radlog)
# 5. ດັບ rad01 → VIP ຍ້າຍ rad02, client ຕໍ່ໃໝ່ໄດ້
# 6. ຄົນຂອງເຮົາໄປສະຖາບັນອື່ນ: login eduroam ຢູ່ຫັ້ນໄດ້ (ທົດສອບຮ່ວມກັບ operator)
echo "✅ Phase 11 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- AP_SECRET, FLR_SECRET, radius LDAP bind password
- Client cert registry (ໃຜຖື cert ໃດ ໝົດອາຍຸເມື່ອໃດ)

---

## ✅ Checklist ປິດ Phase 11

- [ ] ສອງ SSID ໃຊ້ **cert ຄົນລະສາຍ CA** — ທົດສອບ cross-CA ຕ້ອງຖືກປະຕິເສດ
- [ ] Policy ແຍກ: VLAN 50 vs 60, ສິດເຂົ້າເຖິງຕ່າງກັນແທ້ຕາມ flow matrix
- [ ] Realm ແຍກ: nuol-wifi ບໍ່ proxy, eduroam proxy ສະເພາະ realm ນອກ
- [ ] CAT profile ເຜີຍແຜ່ແລ້ວ, portal onboarding ພາຍໃນເຮັດວຽກ
- [ ] HA ທົດສອບແລ້ວ, radius_exporter ຕໍ່ເຂົ້າ Prometheus (Phase 9)

→ ຕໍ່ໄປ: [Phase 12 — Applications](../phase-12-applications/README.md)
