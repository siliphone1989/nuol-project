# Phase 3 — PKI

สร้างสายใบรับรองของสถาบัน: **Offline Root CA → Intermediate CA →
Server CA / Client CA** และ **แยกสาย NUOL WiFi กับ eduroam ตั้งแต่แรก**

## ทำไมต้องแยกสายตั้งแต่แรก

- **RADIUS server cert ของ NUOL-WiFi** และ **ของ eduroam** ต้องเป็น
  คนละใบ คนละ CA — ผู้ใช้/อุปกรณ์ trust เฉพาะสายของ SSID ตัวเอง
  เพิกถอนหรือหมุนเวียนสายหนึ่งโดยไม่กระทบอีกสาย
- **Client cert (EAP-TLS)** ก็แยกสาย: อุปกรณ์ที่ enroll กับ NUOL-WiFi
  ใช้กับ eduroam ไม่ได้ และกลับกัน — policy คนละชุด (Phase 11)
- แก้ทีหลังคือ re-enroll อุปกรณ์ทั้งมหาวิทยาลัย — ทำให้ถูกตั้งแต่วันแรก

## Hierarchy

```
                OHEIF-LAOS NUOL Root CA          (offline — USB/ตู้เซฟ, 20 ปี)
                        │
                NUOL Intermediate CA             (nuol-ca01, 10 ปี)
              ┌─────────┼──────────────┬───────────────────┐
        Server CA   NUOL-WiFi CA   eduroam CA         (5 ปี)
            │           │  │           │  │
        TLS certs   RADIUS   client  RADIUS   client
        (internal)  server   certs   server   certs
                    cert     (TLS)   cert     (TLS)
```

| CA | เก็บที่ | ออก cert ให้ |
|----|---------|---------------|
| Root CA | **offline เท่านั้น** (air-gapped laptop/USB + ตู้เซฟ) | Intermediate CA เท่านั้น |
| Intermediate CA | nuol-ca01 (10.0.20.15) | Server CA / NUOL-WiFi CA / eduroam CA |
| Server CA | nuol-ca01 (step-ca) | TLS ภายในทุกตัว (LDAP, Postgres, K8s webhook, …) |
| NUOL-WiFi CA | nuol-ca01 | RADIUS server cert + client cert ของ SSID NUOL-WiFi |
| eduroam CA | nuol-ca01 | RADIUS server cert + client cert ของ SSID eduroam |

## ⚙️ กำหนดค่าก่อนเริ่ม

```bash
# 📍 รันบน: เครื่อง offline (air-gapped) — ห้ามต่อเน็ตตลอดขั้นตอน Root
cat > ./pki-vars.env << EOF
ORG="National University of Laos"
C="LA"
ROOT_CN="OHEIF-LAOS NUOL Root CA"
ROOT_PASS="$(openssl rand -base64 32)"
INT_PASS="$(openssl rand -base64 32)"
EOF
chmod 600 ./pki-vars.env
echo "✅ pki-vars.env (offline) พร้อม"
```

## Step 1 — Offline Root CA

```bash
# 📍 รันบน: เครื่อง offline
source ./pki-vars.env && mkdir -p root-ca && cd root-ca
openssl genrsa -aes256 -passout pass:"${ROOT_PASS}" -out root.key 4096
openssl req -x509 -new -key root.key -passin pass:"${ROOT_PASS}" -sha384 \
  -days 7300 -subj "/C=${C}/O=${ORG}/CN=${ROOT_CN}" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out root.crt
openssl x509 -in root.crt -noout -subject -enddate
echo "✅ Root CA สร้างแล้ว — key ห้ามออกจากเครื่องนี้"
```

เก็บรักษา:
- `root.key` + passphrase → USB 2 ชุด แยกตู้เซฟ 2 ที่, ห้ามอยู่ที่เดียวกัน
- `root.crt` (public) → แจกได้ทั่วไป, commit ลง Git ได้
- บันทึกพิธีการ (key ceremony): ใคร อยู่ ที่ไหน เมื่อไหร่ — เซ็นชื่อ 2 คน

## Step 2 — Intermediate CA

```bash
# 📍 รันบน: nuol-ca01 (10.0.20.15) — สร้าง CSR
openssl genrsa -aes256 -out intermediate.key 4096
openssl req -new -key intermediate.key \
  -subj "/C=LA/O=National University of Laos/CN=NUOL Intermediate CA" \
  -out intermediate.csr
# → ย้าย CSR ไปเครื่อง offline ด้วย USB

# 📍 รันบน: เครื่อง offline — เซ็นด้วย Root
openssl x509 -req -in intermediate.csr -CA root.crt -CAkey root.key \
  -passin pass:"${ROOT_PASS}" -CAcreateserial -days 3650 -sha384 \
  -extfile <(printf "basicConstraints=critical,CA:TRUE,pathlen:1\nkeyUsage=critical,keyCertSign,cRLSign") \
  -out intermediate.crt
# → ย้าย intermediate.crt กลับ nuol-ca01
echo "✅ Intermediate CA เซ็นแล้ว"
```

## Step 3 — Issuing CAs (Server / NUOL-WiFi / eduroam)

ทำซ้ำ 3 รอบบน nuol-ca01 — เปลี่ยนเฉพาะ `CN`:

```bash
# 📍 รันบน: nuol-ca01 (10.0.20.15)
for ca in "NUOL Server CA:server-ca" "NUOL-WiFi CA:wifi-ca" "NUOL eduroam CA:eduroam-ca"; do
  CN="${ca%%:*}"; DIR="${ca##*:}"; mkdir -p /etc/pki/${DIR}
  openssl genrsa -aes256 -out /etc/pki/${DIR}/ca.key 4096
  openssl req -new -key /etc/pki/${DIR}/ca.key \
    -subj "/C=LA/O=National University of Laos/CN=${CN}" \
    -out /etc/pki/${DIR}/ca.csr
  openssl x509 -req -in /etc/pki/${DIR}/ca.csr \
    -CA intermediate.crt -CAkey intermediate.key -CAcreateserial \
    -days 1825 -sha384 \
    -extfile <(printf "basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign") \
    -out /etc/pki/${DIR}/ca.crt
  cat /etc/pki/${DIR}/ca.crt intermediate.crt > /etc/pki/${DIR}/chain.pem
  echo "✅ ${CN} พร้อม"
done
```

## Step 4 — Automation ด้วย step-ca (Server CA)

TLS ภายในหมุนเวียนบ่อย — ใช้ [smallstep step-ca](https://smallstep.com/docs/step-ca/)
ครอบ Server CA เพื่อออก cert อัตโนมัติ (ACME ภายใน):

```bash
# 📍 รันบน: nuol-ca01 (10.0.20.15)
wget -qO- https://dl.smallstep.com/cli/docs-ca-install/latest/step-cli_amd64.deb > step-cli.deb
apt install -y ./step-cli.deb
# init โดย import Server CA key/cert ที่มีอยู่ (--root/--key)
step ca init --name "NUOL Server CA" --dns nuol-ca01.int.nuol.edu.la \
  --address :8443 --provisioner acme --acme
systemctl enable --now step-ca
echo "✅ ACME ภายในพร้อม — K8s cert-manager จะใช้ใน Phase 7"
```

> WiFi CA และ eduroam CA **ไม่ต้อง** automation — cert ออกไม่บ่อย
> และควรออกด้วยพิธีการ manual + บันทึกทุกครั้ง

## Step 5 — แจก trust

- `root.crt` + `intermediate.crt` → ติดตั้งใน trust store ของทุก VM
  (`/usr/local/share/ca-certificates/` + `update-ca-certificates`)
- `wifi-ca/chain.pem` → ฝังในโปรไฟล์ onboarding ของ NUOL-WiFi (Phase 11)
- `eduroam-ca/chain.pem` → ฝังในโปรไฟล์ eduroam (CAT profile — Phase 11)

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-ca01
openssl verify -CAfile <(cat intermediate.crt root.crt) /etc/pki/server-ca/ca.crt
openssl verify -CAfile <(cat intermediate.crt root.crt) /etc/pki/wifi-ca/ca.crt
openssl verify -CAfile <(cat intermediate.crt root.crt) /etc/pki/eduroam-ca/ca.crt
# ทั้งสามบรรทัดต้องขึ้น OK
echo "✅ Phase 3 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- Root key passphrase (แยกเก็บ 2 ที่ + บันทึก key ceremony)
- Intermediate key passphrase
- Passphrase ของ Server/WiFi/eduroam CA ทั้งสาม
- ตำแหน่ง USB สำรอง Root CA และรายชื่อผู้ถือ

---

## ✅ Checklist ปิด Phase 3

- [ ] Root CA offline สมบูรณ์, key ceremony บันทึกและเซ็นแล้ว
- [ ] Intermediate + Server/WiFi/eduroam CA ครบ, chain verify ผ่าน
- [ ] **สาย NUOL-WiFi กับ eduroam เป็นคนละ CA** — ตรวจ subject ชัดเจน
- [ ] step-ca (ACME ภายใน) ทำงานบน nuol-ca01
- [ ] Root/Intermediate cert แจกเข้า trust store ทุกเครื่องแล้ว

→ ต่อไป: [Phase 4 — Proxmox](../phase-04-proxmox/README.md)
