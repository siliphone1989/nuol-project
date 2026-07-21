# Phase 3 — PKI

ສ້າງສາຍໃບຢັ້ງຢືນຂອງສະຖາບັນ: **Offline Root CA → Intermediate CA →
Server CA / Client CA** ແລະ **ແຍກສາຍ NUOL WiFi ກັບ eduroam ຕັ້ງແຕ່ທຳອິດ**

## ເປັນຫຍັງຕ້ອງແຍກສາຍຕັ້ງແຕ່ທຳອິດ

- **RADIUS server cert ຂອງ NUOL-WiFi** ແລະ **ຂອງ eduroam** ຕ້ອງເປັນ
  ຄົນລະໃບ ຄົນລະ CA — ຜູ້ໃຊ້/ອຸປະກອນ trust ສະເພາະສາຍຂອງ SSID ຕົນເອງ
  ເພິກຖອນ ຫຼື ໝູນວຽນສາຍໜຶ່ງໂດຍບໍ່ກະທົບອີກສາຍ
- **Client cert (EAP-TLS)** ກໍແຍກສາຍ: ອຸປະກອນທີ່ enroll ກັບ NUOL-WiFi
  ໃຊ້ກັບ eduroam ບໍ່ໄດ້ ແລະ ກັບກັນ — policy ຄົນລະຊຸດ (Phase 11)
- ແກ້ພາຍຫຼັງຄື re-enroll ອຸປະກອນທັງມະຫາວິທະຍາໄລ — ເຮັດໃຫ້ຖືກຕັ້ງແຕ່ມື້ທຳອິດ

## Hierarchy

```
                OHEIF-LAOS NUOL Root CA          (offline — USB/ຕູ້ນິລະໄພ, 20 ປີ)
                        │
                NUOL Intermediate CA             (nuol-ca01, 10 ປີ)
              ┌─────────┼──────────────┬───────────────────┐
        Server CA   NUOL-WiFi CA   eduroam CA         (5 ປີ)
            │           │  │           │  │
        TLS certs   RADIUS   client  RADIUS   client
        (internal)  server   certs   server   certs
                    cert     (TLS)   cert     (TLS)
```

| CA | ເກັບໄວ້ໃສ | ອອກ cert ໃຫ້ |
|----|---------|---------------|
| Root CA | **offline ເທົ່ານັ້ນ** (air-gapped laptop/USB + ຕູ້ນິລະໄພ) | Intermediate CA ເທົ່ານັ້ນ |
| Intermediate CA | nuol-ca01 (10.0.20.15) | Server CA / NUOL-WiFi CA / eduroam CA |
| Server CA | nuol-ca01 (step-ca) | TLS ພາຍໃນທຸກໂຕ (LDAP, Postgres, K8s webhook, …) |
| NUOL-WiFi CA | nuol-ca01 | RADIUS server cert + client cert ຂອງ SSID NUOL-WiFi |
| eduroam CA | nuol-ca01 | RADIUS server cert + client cert ຂອງ SSID eduroam |

## ⚙️ ກຳນົດຄ່າກ່ອນເລີ່ມ

```bash
# 📍 ແລ່ນເທິງ: ເຄື່ອງ offline (air-gapped) — ຫ້າມຕໍ່ເນັດຕະຫຼອດຂັ້ນຕອນ Root
cat > ./pki-vars.env << EOF
ORG="National University of Laos"
C="LA"
ROOT_CN="OHEIF-LAOS NUOL Root CA"
ROOT_PASS="$(openssl rand -base64 32)"
INT_PASS="$(openssl rand -base64 32)"
EOF
chmod 600 ./pki-vars.env
echo "✅ pki-vars.env (offline) ພ້ອມ"
```

## Step 1 — Offline Root CA

```bash
# 📍 ແລ່ນເທິງ: ເຄື່ອງ offline
source ./pki-vars.env && mkdir -p root-ca && cd root-ca
openssl genrsa -aes256 -passout pass:"${ROOT_PASS}" -out root.key 4096
openssl req -x509 -new -key root.key -passin pass:"${ROOT_PASS}" -sha384 \
  -days 7300 -subj "/C=${C}/O=${ORG}/CN=${ROOT_CN}" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out root.crt
openssl x509 -in root.crt -noout -subject -enddate
echo "✅ Root CA ສ້າງແລ້ວ — key ຫ້າມອອກຈາກເຄື່ອງນີ້"
```

ການເກັບຮັກສາ:
- `root.key` + passphrase → USB 2 ຊຸດ ແຍກຕູ້ນິລະໄພ 2 ບ່ອນ, ຫ້າມຢູ່ບ່ອນດຽວກັນ
- `root.crt` (public) → ແຈກໄດ້ທົ່ວໄປ, commit ລົງ Git ໄດ້
- ບັນທຶກພິທີການ (key ceremony): ໃຜ ຢູ່ໃສ ເມື່ອໃດ — ເຊັນຊື່ 2 ຄົນ

## Step 2 — Intermediate CA

```bash
# 📍 ແລ່ນເທິງ: nuol-ca01 (10.0.20.15) — ສ້າງ CSR
openssl genrsa -aes256 -out intermediate.key 4096
openssl req -new -key intermediate.key \
  -subj "/C=LA/O=National University of Laos/CN=NUOL Intermediate CA" \
  -out intermediate.csr
# → ຍ້າຍ CSR ໄປເຄື່ອງ offline ດ້ວຍ USB

# 📍 ແລ່ນເທິງ: ເຄື່ອງ offline — ເຊັນດ້ວຍ Root
openssl x509 -req -in intermediate.csr -CA root.crt -CAkey root.key \
  -passin pass:"${ROOT_PASS}" -CAcreateserial -days 3650 -sha384 \
  -extfile <(printf "basicConstraints=critical,CA:TRUE,pathlen:1\nkeyUsage=critical,keyCertSign,cRLSign") \
  -out intermediate.crt
# → ຍ້າຍ intermediate.crt ກັບ nuol-ca01
echo "✅ Intermediate CA ເຊັນແລ້ວ"
```

## Step 3 — Issuing CAs (Server / NUOL-WiFi / eduroam)

ເຮັດຊ້ຳ 3 ຮອບເທິງ nuol-ca01 — ປ່ຽນສະເພາະ `CN`:

```bash
# 📍 ແລ່ນເທິງ: nuol-ca01 (10.0.20.15)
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
  echo "✅ ${CN} ພ້ອມ"
done
```

## Step 4 — Automation ດ້ວຍ step-ca (Server CA)

TLS ພາຍໃນໝູນວຽນເລື້ອຍ — ໃຊ້ [smallstep step-ca](https://smallstep.com/docs/step-ca/)
ຄອບ Server CA ເພື່ອອອກ cert ອັດຕະໂນມັດ (ACME ພາຍໃນ):

```bash
# 📍 ແລ່ນເທິງ: nuol-ca01 (10.0.20.15)
wget -qO- https://dl.smallstep.com/cli/docs-ca-install/latest/step-cli_amd64.deb > step-cli.deb
apt install -y ./step-cli.deb
# init ໂດຍ import Server CA key/cert ທີ່ມີຢູ່ (--root/--key)
step ca init --name "NUOL Server CA" --dns nuol-ca01.int.nuol.edu.la \
  --address :8443 --provisioner acme --acme
systemctl enable --now step-ca
echo "✅ ACME ພາຍໃນພ້ອມ — K8s cert-manager ຈະໃຊ້ໃນ Phase 7"
```

> WiFi CA ແລະ eduroam CA **ບໍ່ຕ້ອງ** automation — cert ອອກບໍ່ເລື້ອຍ
> ແລະ ຄວນອອກດ້ວຍພິທີການ manual + ບັນທຶກທຸກຄັ້ງ

## Step 5 — ແຈກ trust

- `root.crt` + `intermediate.crt` → ຕິດຕັ້ງໃນ trust store ຂອງທຸກ VM
  (`/usr/local/share/ca-certificates/` + `update-ca-certificates`)
- `wifi-ca/chain.pem` → ຝັງໃນ profile onboarding ຂອງ NUOL-WiFi (Phase 11)
- `eduroam-ca/chain.pem` → ຝັງໃນ profile eduroam (CAT profile — Phase 11)

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-ca01
openssl verify -CAfile <(cat intermediate.crt root.crt) /etc/pki/server-ca/ca.crt
openssl verify -CAfile <(cat intermediate.crt root.crt) /etc/pki/wifi-ca/ca.crt
openssl verify -CAfile <(cat intermediate.crt root.crt) /etc/pki/eduroam-ca/ca.crt
# ທັງສາມແຖວຕ້ອງຂຶ້ນ OK
echo "✅ Phase 3 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- Root key passphrase (ແຍກເກັບ 2 ບ່ອນ + ບັນທຶກ key ceremony)
- Intermediate key passphrase
- Passphrase ຂອງ Server/WiFi/eduroam CA ທັງສາມ
- ຕຳແໜ່ງ USB ສຳຮອງ Root CA ແລະ ລາຍຊື່ຜູ້ຖື

---

## ✅ Checklist ປິດ Phase 3

- [ ] Root CA offline ສົມບູນ, key ceremony ບັນທຶກ ແລະ ເຊັນແລ້ວ
- [ ] Intermediate + Server/WiFi/eduroam CA ຄົບ, chain verify ຜ່ານ
- [ ] **ສາຍ NUOL-WiFi ກັບ eduroam ເປັນຄົນລະ CA** — ກວດ subject ຊັດເຈນ
- [ ] step-ca (ACME ພາຍໃນ) ເຮັດວຽກເທິງ nuol-ca01
- [ ] Root/Intermediate cert ແຈກເຂົ້າ trust store ທຸກເຄື່ອງແລ້ວ

→ ຕໍ່ໄປ: [Phase 4 — Proxmox](../phase-04-proxmox/README.md)
