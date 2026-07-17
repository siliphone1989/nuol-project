# Phase 10 — Identity

สายอัตลักษณ์ทั้งหมดของสถาบัน:

```
Google Workspace
      ↓  (federation / sync)
   Keycloak          ← SSO กลาง (OIDC/SAML) ของทุกแอป
      ↓
    LDAP             ← source of truth บัญชีผู้ใช้
      ↓
  FreeRADIUS         ← WiFi 802.1X (Phase 11 ใช้ต่อ)
      ↓
  Shibboleth         ← SAML IdP มาตรฐานการศึกษา
      ↓
   eduGAIN           ← federation การศึกษาระดับโลก
```

> หมายเหตุ: ชื่อ federation สากลสะกด **eduGAIN** — เอกสารนี้ใช้ตามนั้น

## หลักการออกแบบ

- **LDAP (OpenLDAP) เป็น source of truth** — ทุกระบบอ่านจาก LDAP
- **Keycloak เป็น SSO hub** — federate LDAP เป็น user store และรับ
  Google Workspace เป็น upstream IdP (ผู้ใช้ login ด้วยบัญชี Google
  ของสถาบันได้)
- **Shibboleth IdP แยกจาก Keycloak** — เพราะ eduGAIN ต้องการ SAML IdP
  ที่รองรับ attribute/entity category มาตรฐาน (REFEDS) เต็มรูปแบบ
  → Shibboleth อ่าน LDAP ตัวเดียวกัน
- ผู้ใช้ 1 คน = 1 entry ใน LDAP = ทุกบริการ

## VM Inventory (VLAN 20)

| VM | IP | บทบาท |
|----|----|--------|
| nuol-ldap01/02 | 10.0.20.21–22 | OpenLDAP (mirror mode) |
| nuol-idp01 | 10.0.20.25 | Shibboleth IdP |
| nuol-rad01/02 | 10.0.20.31–32 | FreeRADIUS (config ใน Phase 11) |
| Keycloak | บน K8s (namespace `keycloak`) | SSO — DB บน nuol-db01 |

## ⚙️ กำหนดค่าก่อนเริ่ม

```bash
# 📍 รันบน: nuol-ldap01 (10.0.20.21)
cat > /root/identity-vars.env << EOF
BASE_DN="dc=nuol,dc=edu,dc=la"
LDAP_ADMIN_PASS="$(openssl rand -base64 24)"
LDAP_REPL_PASS="$(openssl rand -base64 24)"
KC_DB_PASS="$(openssl rand -base64 24)"
KC_ADMIN_PASS="$(openssl rand -base64 24)"
EOF
chmod 600 /root/identity-vars.env
echo "✅ identity-vars.env พร้อม"
```

## Step 1 — OpenLDAP (mirror mode คู่)

```bash
# 📍 รันบน: nuol-ldap01 และ nuol-ldap02
source /root/identity-vars.env
apt install -y slapd ldap-utils
dpkg-reconfigure slapd   # domain: nuol.edu.la → ได้ BASE_DN ตามด้านบน
```

โครงสร้าง DIT:

```
dc=nuol,dc=edu,dc=la
├── ou=people        # inetOrgPerson + eduPerson
├── ou=groups        # groupOfNames: staff, student, faculty-*, admin-*
└── ou=services      # bind account ต่อระบบ (keycloak, radius, shibboleth)
```

ข้อบังคับ:
- โหลด **eduPerson schema** ตั้งแต่แรก (eduGAIN ต้องใช้:
  `eduPersonPrincipalName`, `eduPersonAffiliation`, `eduPersonEntitlement`)
- `eduPersonPrincipalName = <username>@nuol.edu.la` — ห้ามซ้ำ ห้ามรีไซเคิล
- TLS ด้วย cert จาก **Server CA** (Phase 3), บังคับ ldaps/StartTLS
- ตั้ง replication แบบ mirror (olcMirrorMode) ระหว่าง ldap01↔02
- Service accounts ใน `ou=services` มีสิทธิ์อ่านเท่าที่จำเป็น (ACL แยกตัว)

```bash
# ตรวจ replication
ldapsearch -H ldaps://nuol-ldap02.int.nuol.edu.la -b "${BASE_DN}" dn | head
echo "✅ LDAP คู่ทำงาน"
```

## Step 2 — Keycloak (บน K8s ผ่าน GitOps)

`gitops/apps/keycloak.yaml` → chart `codecentric/keycloakx` หรือ operator:

- DB: PostgreSQL บน nuol-db01 (สร้าง db `keycloak`)
- Ingress: `sso.nuol.edu.la` (public — ผู้ใช้ login จากทุกที่), issuer letsencrypt
- Realm `nuol`:
  1. **User federation → LDAP**: ชี้ ldaps://ldap01+02, bind ด้วย
     `cn=keycloak,ou=services,...`, sync mode READ_ONLY
     (สร้าง/แก้ user ทำที่ LDAP เสมอ)
  2. **Identity provider → Google**: OIDC client จาก Google Workspace,
     จำกัด hosted domain `nuol.edu.la`, ตั้ง First-Login-Flow ให้
     **link กับ user LDAP ที่ email ตรงกัน** (ห้าม auto-create)
  3. เปิด MFA (TOTP) บังคับสำหรับกลุ่ม admin

Client ที่ต้องสร้าง (ทยอยตาม Phase): `argocd`, `grafana`, `panel`,
`moodle`, `nextcloud`, `gitlab`, `wiki`, `helpdesk`, `vault`

→ กลับไปเปิด SSO ให้ ArgoCD (Phase 8) และ Grafana (Phase 9) ตอนนี้เลย
พร้อม map กลุ่มจาก LDAP → role (เช่น `admin-infra` → Grafana Admin)

## Step 3 — Google Workspace

- สร้าง OIDC credential ใน Google Cloud console ของ Workspace tenant
  → ใส่ใน Keycloak Identity provider (Step 2)
- ทิศทางข้อมูล: **LDAP คือ master** — Google เป็นแค่ทางเข้า login
- (ทางเลือก) sync บัญชีอัตโนมัติ LDAP → Google ด้วย Google Cloud
  Directory Sync (GCDS) ตั้ง cron บน nuol-mgmt01 — ผู้ใช้ใหม่ใน LDAP
  ได้ Gmail อัตโนมัติ

## Step 4 — Shibboleth IdP

```bash
# 📍 รันบน: nuol-idp01 (10.0.20.25)
apt install -y openjdk-17-jdk jetty9
# ติดตั้ง Shibboleth IdP 5.x ตาม installer อย่างเป็นทางการ
# entityID: https://idp.nuol.edu.la/idp/shibboleth
# Ingress/DNS: idp.nuol.edu.la → edge → nuol-idp01 (public จำเป็นสำหรับ federation)
```

การตั้งค่าสำคัญ:
- **Attribute resolver** อ่านจาก LDAP (bind `cn=shibboleth,ou=services,...`)
- ปล่อย attribute ตาม **REFEDS**: eduPersonPrincipalName, mail,
  displayName, eduPersonAffiliation, schacHomeOrganization = `nuol.edu.la`
- รองรับ entity category **REFEDS Research & Scholarship** และ
  **Personalized/Anonymous Access**
- Signing cert ของ IdP: self-signed อายุยาว (ตามธรรมเนียม federation —
  ไม่ใช่ cert จาก PKI Phase 3)

## Step 5 — eduGAIN

ผ่าน federation ระดับชาติ (NREN ของลาว / หน่วยประสานระดับภูมิภาค เช่น
กรอบความร่วมมือ APAN):

1. สมัครสมาชิก national federation → ส่ง metadata ของ IdP
2. ตั้ง `metadata-providers.xml` ดึง eduGAIN metadata aggregate
   (ตรวจลายเซ็นด้วย federation signing cert)
3. ทดสอบกับ SP ทดสอบของ eduGAIN (เช่น https://release-check.edugain.org)
4. ขอเข้า **attribute release policy** ที่ตกลงกับ federation

> กระบวนการนี้ใช้เวลาเป็นเดือน — เริ่มติดต่อตั้งแต่ Phase 1 ตาม checklist

## ✅ ตรวจสอบ

```bash
# 1. สร้าง user ทดสอบใน LDAP → ปรากฏใน Keycloak → login Grafana ด้วย SSO ได้
# 2. Login Keycloak ด้วยปุ่ม Google (บัญชี @nuol.edu.la) → link เข้า user เดิม
# 3. ดับ ldap01 → login ยังทำงาน (Keycloak ชี้ ldap02 สำรอง)
# 4. Shibboleth: ทดสอบ SAML flow กับ test SP, ตรวจ attribute release
# 5. eduGAIN release-check ผ่าน
echo "✅ Phase 10 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- LDAP admin + replication password, service bind passwords ทุกตัว
- Keycloak admin, DB password
- Google OIDC client id/secret
- Shibboleth signing key + keystore password (สำรองแบบ offline ด้วย —
  ทำหายคือหลุดจาก federation)

---

## ✅ Checklist ปิด Phase 10

- [ ] LDAP คู่ mirror + eduPerson schema + TLS บังคับ
- [ ] Keycloak federate LDAP (read-only) + Google login + MFA admin
- [ ] ArgoCD, Grafana ย้ายเข้า SSO แล้ว — ปิด local admin
- [ ] Shibboleth ปล่อย attribute ตาม REFEDS จาก LDAP ตัวเดียวกัน
- [ ] Metadata เข้า national federation / eduGAIN แล้ว (หรืออยู่ระหว่าง
      ดำเนินการโดยมีหลักฐานการยื่น)

→ ต่อไป: [Phase 11 — WiFi](../phase-11-wifi/README.md)
