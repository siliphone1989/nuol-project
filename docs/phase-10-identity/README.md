# Phase 10 — Identity

ສາຍອັດຕະລັກທັງໝົດຂອງສະຖາບັນ:

```
Google Workspace
      ↓  (federation / sync)
   Keycloak          ← SSO ກາງ (OIDC/SAML) ຂອງທຸກແອັບ
      ↓
    LDAP             ← source of truth ບັນຊີຜູ້ໃຊ້
      ↓
  FreeRADIUS         ← WiFi 802.1X (Phase 11 ໃຊ້ຕໍ່)
      ↓
  Shibboleth         ← SAML IdP ມາດຕະຖານການສຶກສາ
      ↓
   eduGAIN           ← federation ການສຶກສາລະດັບໂລກ
```

> ໝາຍເຫດ: ຊື່ federation ສາກົນສະກົດ **eduGAIN** — ເອກະສານນີ້ໃຊ້ຕາມນັ້ນ

## ຫຼັກການອອກແບບ

- **LDAP (OpenLDAP) ເປັນ source of truth** — ທຸກລະບົບອ່ານຈາກ LDAP
- **Keycloak ເປັນ SSO hub** — federate LDAP ເປັນ user store ແລະ ຮັບ
  Google Workspace ເປັນ upstream IdP (ຜູ້ໃຊ້ login ດ້ວຍບັນຊີ Google
  ຂອງສະຖາບັນໄດ້)
- **Shibboleth IdP ແຍກຈາກ Keycloak** — ເພາະ eduGAIN ຕ້ອງການ SAML IdP
  ທີ່ຮອງຮັບ attribute/entity category ມາດຕະຖານ (REFEDS) ເຕັມຮູບແບບ
  → Shibboleth ອ່ານ LDAP ໂຕດຽວກັນ
- ຜູ້ໃຊ້ 1 ຄົນ = 1 entry ໃນ LDAP = ທຸກບໍລິການ

## VM Inventory (VLAN 20)

| VM | IP | ບົດບາດ |
|----|----|--------|
| nuol-ldap01/02 | 10.0.20.21–22 | OpenLDAP (mirror mode) |
| nuol-idp01 | 10.0.20.25 | Shibboleth IdP |
| nuol-rad01/02 | 10.0.20.31–32 | FreeRADIUS (config ໃນ Phase 11) |
| Keycloak | ເທິງ K8s (namespace `keycloak`) | SSO — DB ເທິງ nuol-db01 |

## ⚙️ ກຳນົດຄ່າກ່ອນເລີ່ມ

```bash
# 📍 ແລ່ນເທິງ: nuol-ldap01 (10.0.20.21)
cat > /root/identity-vars.env << EOF
BASE_DN="dc=nuol,dc=edu,dc=la"
LDAP_ADMIN_PASS="$(openssl rand -base64 24)"
LDAP_REPL_PASS="$(openssl rand -base64 24)"
KC_DB_PASS="$(openssl rand -base64 24)"
KC_ADMIN_PASS="$(openssl rand -base64 24)"
EOF
chmod 600 /root/identity-vars.env
echo "✅ identity-vars.env ພ້ອມ"
```

## Step 1 — OpenLDAP (mirror mode ຄູ່)

```bash
# 📍 ແລ່ນເທິງ: nuol-ldap01 ແລະ nuol-ldap02
source /root/identity-vars.env
apt install -y slapd ldap-utils
dpkg-reconfigure slapd   # domain: nuol.edu.la → ໄດ້ BASE_DN ຕາມຂ້າງເທິງ
```

ໂຄງສ້າງ DIT:

```
dc=nuol,dc=edu,dc=la
├── ou=people        # inetOrgPerson + eduPerson
├── ou=groups        # groupOfNames: staff, student, faculty-*, admin-*
└── ou=services      # bind account ຕໍ່ລະບົບ (keycloak, radius, shibboleth)
```

ຂໍ້ບັງຄັບ:
- ໂຫຼດ **eduPerson schema** ຕັ້ງແຕ່ທຳອິດ (eduGAIN ຕ້ອງໃຊ້:
  `eduPersonPrincipalName`, `eduPersonAffiliation`, `eduPersonEntitlement`)
- `eduPersonPrincipalName = <username>@nuol.edu.la` — ຫ້າມຊ້ຳ ຫ້າມ recycle
- TLS ດ້ວຍ cert ຈາກ **Server CA** (Phase 3), ບັງຄັບ ldaps/StartTLS
- ຕັ້ງ replication ແບບ mirror (olcMirrorMode) ລະຫວ່າງ ldap01↔02
- Service accounts ໃນ `ou=services` ມີສິດອ່ານເທົ່າທີ່ຈຳເປັນ (ACL ແຍກໂຕ)

```bash
# ກວດ replication
ldapsearch -H ldaps://nuol-ldap02.int.nuol.edu.la -b "${BASE_DN}" dn | head
echo "✅ LDAP ຄູ່ເຮັດວຽກ"
```

## Step 2 — Keycloak (ເທິງ K8s ຜ່ານ GitOps)

`gitops/apps/keycloak.yaml` → chart `codecentric/keycloakx` ຫຼື operator:

- DB: PostgreSQL ເທິງ nuol-db01 (ສ້າງ db `keycloak`)
- Ingress: `sso.nuol.edu.la` (public — ຜູ້ໃຊ້ login ຈາກທຸກບ່ອນ), issuer letsencrypt
- Realm `nuol`:
  1. **User federation → LDAP**: ຊີ້ ldaps://ldap01+02, bind ດ້ວຍ
     `cn=keycloak,ou=services,...`, sync mode READ_ONLY
     (ສ້າງ/ແກ້ user ເຮັດທີ່ LDAP ສະເໝີ)
  2. **Identity provider → Google**: OIDC client ຈາກ Google Workspace,
     ຈຳກັດ hosted domain `nuol.edu.la`, ຕັ້ງ First-Login-Flow ໃຫ້
     **link ກັບ user LDAP ທີ່ email ກົງກັນ** (ຫ້າມ auto-create)
  3. ເປີດ MFA (TOTP) ບັງຄັບສຳລັບກຸ່ມ admin

Client ທີ່ຕ້ອງສ້າງ (ຄ່ອຍໆເຮັດຕາມ Phase): `argocd`, `grafana`, `panel`,
`moodle`, `nextcloud`, `gitlab`, `wiki`, `helpdesk`, `vault`

→ ກັບໄປເປີດ SSO ໃຫ້ ArgoCD (Phase 8) ແລະ Grafana (Phase 9) ຕອນນີ້ເລີຍ
ພ້ອມ map ກຸ່ມຈາກ LDAP → role (ເຊັ່ນ `admin-infra` → Grafana Admin)

## Step 3 — Google Workspace

- ສ້າງ OIDC credential ໃນ Google Cloud console ຂອງ Workspace tenant
  → ໃສ່ໃນ Keycloak Identity provider (Step 2)
- ທິດທາງຂໍ້ມູນ: **LDAP ຄື master** — Google ເປັນພຽງທາງເຂົ້າ login
- (ທາງເລືອກ) sync ບັນຊີອັດຕະໂນມັດ LDAP → Google ດ້ວຍ Google Cloud
  Directory Sync (GCDS) ຕັ້ງ cron ເທິງ nuol-mgmt01 — ຜູ້ໃຊ້ໃໝ່ໃນ LDAP
  ໄດ້ Gmail ອັດຕະໂນມັດ

## Step 4 — Shibboleth IdP

```bash
# 📍 ແລ່ນເທິງ: nuol-idp01 (10.0.20.25)
apt install -y openjdk-17-jdk jetty9
# ຕິດຕັ້ງ Shibboleth IdP 5.x ຕາມ installer ຢ່າງເປັນທາງການ
# entityID: https://idp.nuol.edu.la/idp/shibboleth
# Ingress/DNS: idp.nuol.edu.la → edge → nuol-idp01 (public ຈຳເປັນສຳລັບ federation)
```

ການຕັ້ງຄ່າສຳຄັນ:
- **Attribute resolver** ອ່ານຈາກ LDAP (bind `cn=shibboleth,ou=services,...`)
- ປ່ອຍ attribute ຕາມ **REFEDS**: eduPersonPrincipalName, mail,
  displayName, eduPersonAffiliation, schacHomeOrganization = `nuol.edu.la`
- ຮອງຮັບ entity category **REFEDS Research & Scholarship** ແລະ
  **Personalized/Anonymous Access**
- Signing cert ຂອງ IdP: self-signed ອາຍຸຍາວ (ຕາມທຳນຽມ federation —
  ບໍ່ແມ່ນ cert ຈາກ PKI Phase 3)

## Step 5 — eduGAIN

ຜ່ານ federation ລະດັບຊາດ (NREN ຂອງລາວ / ໜ່ວຍປະສານລະດັບພາກພື້ນ ເຊັ່ນ
ກອບຄວາມຮ່ວມມື APAN):

1. ສະໝັກສະມາຊິກ national federation → ສົ່ງ metadata ຂອງ IdP
2. ຕັ້ງ `metadata-providers.xml` ດຶງ eduGAIN metadata aggregate
   (ກວດລາຍເຊັນດ້ວຍ federation signing cert)
3. ທົດສອບກັບ SP ທົດສອບຂອງ eduGAIN (ເຊັ່ນ https://release-check.edugain.org)
4. ຂໍເຂົ້າ **attribute release policy** ທີ່ຕົກລົງກັບ federation

> ຂະບວນການນີ້ໃຊ້ເວລາເປັນເດືອນ — ເລີ່ມຕິດຕໍ່ຕັ້ງແຕ່ Phase 1 ຕາມ checklist

## ✅ ກວດສອບ

```bash
# 1. ສ້າງ user ທົດສອບໃນ LDAP → ປາກົດໃນ Keycloak → login Grafana ດ້ວຍ SSO ໄດ້
# 2. Login Keycloak ດ້ວຍປຸ່ມ Google (ບັນຊີ @nuol.edu.la) → link ເຂົ້າ user ເດີມ
# 3. ດັບ ldap01 → login ຍັງເຮັດວຽກ (Keycloak ຊີ້ ldap02 ສຳຮອງ)
# 4. Shibboleth: ທົດສອບ SAML flow ກັບ test SP, ກວດ attribute release
# 5. eduGAIN release-check ຜ່ານ
echo "✅ Phase 10 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- LDAP admin + replication password, service bind passwords ທຸກໂຕ
- Keycloak admin, DB password
- Google OIDC client id/secret
- Shibboleth signing key + keystore password (ສຳຮອງແບບ offline ນຳ —
  ເຮັດເສຍຄືຫຼຸດຈາກ federation)

---

## ✅ Checklist ປິດ Phase 10

- [ ] LDAP ຄູ່ mirror + eduPerson schema + TLS ບັງຄັບ
- [ ] Keycloak federate LDAP (read-only) + Google login + MFA admin
- [ ] ArgoCD, Grafana ຍ້າຍເຂົ້າ SSO ແລ້ວ — ປິດ local admin
- [ ] Shibboleth ປ່ອຍ attribute ຕາມ REFEDS ຈາກ LDAP ໂຕດຽວກັນ
- [ ] Metadata ເຂົ້າ national federation / eduGAIN ແລ້ວ (ຫຼືຢູ່ລະຫວ່າງ
      ດຳເນີນການ ໂດຍມີຫຼັກຖານການຍື່ນ)

→ ຕໍ່ໄປ: [Phase 11 — WiFi](../phase-11-wifi/README.md)
