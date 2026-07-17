# Phase 11 — WiFi

สอง SSID แยกขาดจากกันทุกชั้น:

| | SSID **NUOL-WiFi** | SSID **eduroam** |
|--|--------------------|-------------------|
| ผู้ใช้ | นักศึกษา/บุคลากร NUOL | ผู้มาเยือนจากสถาบัน eduroam + คนของเราไปข้างนอก |
| EAP | **EAP-TTLS** (PAP ภายใน tunnel) + **EAP-TLS** | **EAP-TTLS** + **EAP-TLS** |
| Certificate | สาย **NUOL-WiFi CA** (Phase 3) | สาย **eduroam CA** (Phase 3) — คนละชุด |
| Policy | VLAN 50, เข้า service ภายในบางส่วน | VLAN 60, internet-only |
| Realm | `nuol.edu.la` (จัดการเอง) | `@nuol.edu.la` proxy ตามมาตรฐาน eduroam |
| RADIUS server cert | `radius.nuol.edu.la` (WiFi CA) | `eduroam.nuol.edu.la` (eduroam CA) |

**Certificate คนละชุด · Policy คนละชุด · Realm คนละชุด** — ห้ามใช้ร่วมกัน

## Prerequisites

- Phase 3: WiFi CA + eduroam CA พร้อม
- Phase 10: LDAP พร้อม (FreeRADIUS อ่านผู้ใช้จาก LDAP)
- Phase 1: VLAN 50/60 + DHCP + flow matrix ใช้งานได้
- การสมัคร eduroam กับ national roaming operator คืบหน้าแล้ว

## ⚙️ กำหนดค่าก่อนเริ่ม

```bash
# 📍 รันบน: nuol-rad01 (10.0.20.31)
cat > /root/wifi-vars.env << EOF
RADIUS_LDAP_PASS="<รหัส cn=radius,ou=services จาก Phase 10>"
AP_SECRET="$(openssl rand -base64 24)"        # shared secret ระหว่าง AP กับ RADIUS
FLR_SECRET="$(openssl rand -base64 24)"       # secret กับ national eduroam proxy
EOF
chmod 600 /root/wifi-vars.env
echo "✅ wifi-vars.env พร้อม"
```

## Step 1 — ออก RADIUS server certificates (คนละสาย)

```bash
# 📍 รันบน: nuol-ca01 (10.0.20.15)
# ใบที่ 1: จาก NUOL-WiFi CA
openssl req -new -newkey rsa:2048 -nodes \
  -keyout radius-wifi.key -subj "/C=LA/O=National University of Laos/CN=radius.nuol.edu.la" \
  -out radius-wifi.csr
openssl x509 -req -in radius-wifi.csr -CA /etc/pki/wifi-ca/ca.crt \
  -CAkey /etc/pki/wifi-ca/ca.key -CAcreateserial -days 730 -sha256 \
  -extfile <(printf "extendedKeyUsage=serverAuth\nsubjectAltName=DNS:radius.nuol.edu.la") \
  -out radius-wifi.crt

# ใบที่ 2: จาก eduroam CA (CN คนละชื่อ)
openssl req -new -newkey rsa:2048 -nodes \
  -keyout radius-eduroam.key -subj "/C=LA/O=National University of Laos/CN=eduroam.nuol.edu.la" \
  -out radius-eduroam.csr
openssl x509 -req -in radius-eduroam.csr -CA /etc/pki/eduroam-ca/ca.crt \
  -CAkey /etc/pki/eduroam-ca/ca.key -CAcreateserial -days 730 -sha256 \
  -extfile <(printf "extendedKeyUsage=serverAuth\nsubjectAltName=DNS:eduroam.nuol.edu.la") \
  -out radius-eduroam.crt
echo "✅ server cert 2 ใบ คนละสาย พร้อม"
```

## Step 2 — FreeRADIUS (rad01 + rad02 config เหมือนกัน)

```bash
# 📍 รันบน: nuol-rad01 และ nuol-rad02
apt install -y freeradius freeradius-ldap freeradius-utils
```

โครง config — แยกสองโลกด้วย **virtual server สองตัว**:

```
/etc/freeradius/3.0/
├── sites-enabled/
│   ├── nuol-wifi          # ฟัง request จาก AP ที่ส่ง SSID NUOL-WiFi
│   └── eduroam            # ฟัง request SSID eduroam + จาก FLR proxy
├── mods-enabled/ldap      # ชี้ ldaps://ldap01,ldap02 (bind cn=radius)
├── certs/
│   ├── wifi/    radius-wifi.crt/.key + chain (WiFi CA)
│   └── eduroam/ radius-eduroam.crt/.key + chain (eduroam CA)
└── proxy.conf             # realm อื่น → national FLR (สำหรับแขก eduroam)
```

กติกาต่อ virtual server:

**`nuol-wifi`** (Policy ชุดที่ 1)
- EAP-TTLS/PAP → ตรวจกับ LDAP (cleartext เทียบผ่าน tunnel)
- EAP-TLS → ตรวจ client cert ออกโดย **NUOL-WiFi CA เท่านั้น** (`ca_file` ชี้ wifi chain)
- ตอบ `Tunnel-Private-Group-Id = 50` → AP ปล่อยเข้า VLAN 50
- ปฏิเสธ realm อื่นทุกกรณี — ไม่ proxy

**`eduroam`** (Policy ชุดที่ 2)
- ผู้ใช้ `...@nuol.edu.la` → auth local (LDAP/eduroam client cert)
- ผู้ใช้ realm อื่น → **proxy ไป national FLR** (`FLR_SECRET`)
- ตอบ `Tunnel-Private-Group-Id = 60` → VLAN 60 (internet-only)
- ห้าม log รหัสผ่าน, เปิด Operator-Name + Chargeable-User-Identity
  ตามข้อกำหนด eduroam

HA: Keepalived VIP **10.0.20.100** (MASTER=rad01) — AP และ FLR ชี้ VIP เดียว

```bash
systemctl restart freeradius
radtest testuser '<password>' 127.0.0.1 0 testing123   # sanity ก่อนต่อ AP
echo "✅ FreeRADIUS พร้อม: $(hostname)"
```

## Step 3 — Access Point / Controller

- SSID `NUOL-WiFi`: WPA2/WPA3-Enterprise → RADIUS 10.0.20.100:1812,
  secret `AP_SECRET`, dynamic VLAN จาก RADIUS
- SSID `eduroam`: WPA2/WPA3-Enterprise → RADIUS ตัวเดียวกัน
  (FreeRADIUS แยกด้วย Called-Station-Id / NAS config ต่อ SSID)
- Client isolation เปิดทั้งสอง SSID

## Step 4 — Onboarding ผู้ใช้

- **eduroam**: สร้างโปรไฟล์บน [eduroam CAT](https://cat.eduroam.org)
  (ผ่าน national operator) — ฝัง eduroam CA chain + ชื่อ server
  `eduroam.nuol.edu.la` → ผู้ใช้โหลด installer ปลอดภัยเอง
- **NUOL-WiFi**: แจกโปรไฟล์ผ่าน portal ภายใน (เว็บบน K8s) —
  ฝัง WiFi CA chain + `radius.nuol.edu.la`
- **EAP-TLS**: ออก client cert รายอุปกรณ์จาก CA สายของ SSID นั้น
  (อายุ 1 ปี, CN = username/device, เก็บทะเบียนใน Git หรือ portal)

## ✅ ตรวจสอบ

```bash
# 📍 ทดสอบด้วยอุปกรณ์จริง + eapol_test
# 1. NUOL-WiFi EAP-TTLS: user LDAP → ได้ IP VLAN 50, เข้า moodle ภายในได้
# 2. NUOL-WiFi EAP-TLS: client cert สาย WiFi CA → ผ่าน; cert สาย eduroam CA → ต้องโดนปฏิเสธ
# 3. eduroam ผู้ใช้ local: @nuol.edu.la → VLAN 60, ออก internet ได้, เข้า VLAN 20 ไม่ได้
# 4. eduroam แขก: realm สถาบันอื่น → proxy ไป FLR สำเร็จ (ดู radlog)
# 5. ดับ rad01 → VIP ย้าย rad02, client ต่อใหม่ได้
# 6. คนของเราไปสถาบันอื่น: login eduroam ที่นั่นได้ (ทดสอบร่วมกับ operator)
echo "✅ Phase 11 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- AP_SECRET, FLR_SECRET, radius LDAP bind password
- Client cert registry (ใครถือ cert ไหน หมดอายุเมื่อไหร่)

---

## ✅ Checklist ปิด Phase 11

- [ ] สอง SSID ใช้ **cert คนละสาย CA** — ทดสอบ cross-CA ต้องถูกปฏิเสธ
- [ ] Policy แยก: VLAN 50 vs 60, สิทธิ์เข้าถึงต่างกันจริงตาม flow matrix
- [ ] Realm แยก: nuol-wifi ไม่ proxy, eduroam proxy เฉพาะ realm นอก
- [ ] CAT profile เผยแพร่แล้ว, portal onboarding ภายในทำงาน
- [ ] HA ทดสอบแล้ว, radius_exporter ต่อเข้า Prometheus (Phase 9)

→ ต่อไป: [Phase 12 — Applications](../phase-12-applications/README.md)
