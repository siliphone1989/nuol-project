# OHEIF Control Panel — SSO & API Connector

ຄູ່ມືການເຊື່ອມ Control Panel (`src/`) ເຂົ້າກັບລະບົບ SSO (Keycloak — Phase 10)
ແລະ ວິທີໃຫ້**ໂປຣແກຣມພາຍນອກ**ເອີ້ນ API ຂອງ panel ດ້ວຍ token ຈາກ SSO ດຽວກັນ

## ພາບລວມ

```
ຜູ້ໃຊ້ (browser)                    ໂປຣແກຣມພາຍນອກ (script/service)
      │                                      │
      │ 1. ກົດ "Sign in with NUOL SSO"       │ 1. ຂໍ token ຈາກ Keycloak
      ▼                                      │    (client credentials)
/api/auth/sso/login ──► Keycloak ◄───────────┘
      │                    │
      │ 2. login + MFA     │ 2. ອອກ access token (JWT)
      ▼                    ▼
/api/auth/sso/callback   Authorization: Bearer <token>
      │                    │
      │ 3. session cookie  │ 3. panel ກວດ token ກັບ realm JWKS
      ▼                    ▼
   Panel UI            Panel API (/api/vms, /api/nodes, …)
```

ສອງເສັ້ນທາງ ໃຊ້ Keycloak realm ດຽວກັນ:

| ເສັ້ນທາງ | ສຳລັບ | ວິທີ |
|----------|--------|------|
| **Browser SSO** | ຜູ້ໃຊ້ເຂົ້າ panel UI | Authorization Code + PKCE |
| **API Connector** | ໂປຣແກຣມ/ລະບົບອື່ນເອີ້ນ API | Bearer token (client credentials ຫຼື user token) |

## ໄຟລ໌ທີ່ກ່ຽວຂ້ອງ

| ໄຟລ໌ | ໜ້າທີ່ |
|------|--------|
| `src/lib/oidc.ts` | OIDC connector: discovery, PKCE, token exchange, JWKS verify, claim → role mapping |
| `src/lib/auth.ts` | `getServerUser()` ຮັບທັງ session cookie ແລະ Bearer token |
| `src/app/api/auth/sso/login/route.ts` | ເລີ່ມ SSO flow (redirect ໄປ Keycloak) |
| `src/app/api/auth/sso/callback/route.ts` | ຮັບ code, ກວດ token, ສ້າງ session |
| `src/app/api/auth/sso/logout/route.ts` | ອອກຈາກ panel + Keycloak (RP-initiated logout) |
| `src/proxy.ts` | ປ່ອຍ request ທີ່ມີ Bearer ຜ່ານໄປໃຫ້ route ກວດເອງ (Next.js 16: `middleware` → `proxy`) |

## 1. ຕັ້ງຄ່າ Keycloak (ຝັ່ງ SSO)

ໃນ realm `nuol` ສ້າງ client `panel`:

| ຄ່າ | ຕັ້ງເປັນ |
|-----|---------|
| Client type | OpenID Connect, confidential (client authentication ON) |
| Valid redirect URIs | `https://panel.nuol.edu.la/api/auth/sso/callback` |
| Valid post logout redirect URIs | `https://panel.nuol.edu.la/login` |
| Web origins | `https://panel.nuol.edu.la` |
| PKCE (Advanced → Proof Key for Code Exchange) | `S256` |
| Service accounts roles | ເປີດ ຖ້າຈະໃຊ້ client credentials (API connector) |

ສ້າງ **client role** ຊື່ `panel-admin` ແລ້ວ map ໃສ່ກຸ່ມ LDAP `admin-infra`
→ ຜູ້ໃຊ້ໃນກຸ່ມນີ້ໄດ້ສິດ admin ໃນ panel ອັດຕະໂນມັດ

## 2. ຕັ້ງຄ່າ Panel (ຝັ່ງແອັບ)

ເພີ່ມໃນ `.env` (ເບິ່ງ `.env.example`):

```bash
OIDC_ISSUER=https://sso.nuol.edu.la/realms/nuol
OIDC_CLIENT_ID=panel
OIDC_CLIENT_SECRET=<ຈາກ Keycloak client credentials>
OIDC_ADMIN_ROLE=panel-admin
```

> ປ່ອຍ `OIDC_ISSUER` ຫວ່າງ = ປິດ SSO (ເຫຼືອ password login ຢ່າງດຽວ —
> ໃຊ້ຊ່ວງ dev ຫຼື break-glass)

## 3. ໂປຣແກຣມພາຍນອກເອີ້ນ API (API Connector)

### 3.1 ສ້າງ client ຂອງໂປຣແກຣມນັ້ນເອງ

ໂປຣແກຣມພາຍນອກ**ບໍ່ຄວນ**ໃຊ້ secret ຂອງ `panel` — ສ້າງ client ແຍກ
(ເຊັ່ນ `reporting-bot`) ເປີດ service account ແລ້ວເພີ່ມ audience:

- Client scopes → dedicated → Add mapper → **Audience** → include `panel`
  (token ຈຶ່ງຜ່ານການກວດ `aud` ຂອງ panel)
- ຖ້າຕ້ອງການສິດ admin: ໃສ່ role `panel-admin` ໃຫ້ service account

### 3.2 ຂໍ token ແລ້ວເອີ້ນ API

```bash
# ຂໍ access token (client credentials)
TOKEN=$(curl -s -X POST \
  "https://sso.nuol.edu.la/realms/nuol/protocol/openid-connect/token" \
  -d grant_type=client_credentials \
  -d client_id=reporting-bot \
  -d client_secret="${BOT_SECRET}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')

# ເອີ້ນ panel API ດ້ວຍ Bearer token
curl -s https://panel.nuol.edu.la/api/vms \
  -H "Authorization: Bearer ${TOKEN}"
```

Panel ຈະ:
1. ກວດລາຍເຊັນ token ກັບ **JWKS ຂອງ realm** (ບໍ່ຕ້ອງເອີ້ນ Keycloak ທຸກ request)
2. ກວດ `iss` ແລະ `aud`/`azp` ວ່າອອກໃຫ້ `panel` ແທ້
3. Map role: ມີ `panel-admin` → admin, ບໍ່ມີ → user (ເຫັນສະເພາະ VM ຂອງຕົນ)

### 3.3 ຕົວຢ່າງຈາກ n8n / script ພາຍໃນ

ໃຊ້ credential type "OAuth2 (Client Credentials)" ຊີ້ token URL ຂອງ realm
ແລ້ວເອີ້ນ `https://panel.nuol.edu.la/api/...` — ບໍ່ຕ້ອງເກັບລະຫັດຜ່ານຜູ້ໃຊ້ໃດໆ

## 4. ຄວາມປອດໄພ

- Token ທຸກໃບກວດດ້ວຍ JWKS (asymmetric) — panel ບໍ່ເຄີຍເຫັນລະຫັດຜ່ານຜູ້ໃຊ້
- PKCE + `state` + `nonce` ກັນ code interception / CSRF / replay
- Secret ຂອງທຸກ client ເກັບໃນ Vault (Phase 13) — ຫ້າມ hardcode
- ການເພິກຖອນ: ປິດ user ໃນ LDAP/Keycloak → token ໝົດອາຍຸເອງພາຍໃນ
  access-token lifetime (ຕັ້ງແນະນຳ ≤ 15 ນາທີ ໃນ realm settings)
- Audit: ທຸກ login ເຫັນໃນ Keycloak events → Loki (Phase 13)

## ✅ ກວດສອບ

- [ ] ກົດ "Sign in with NUOL SSO" → ຜ່ານ Keycloak → ກັບມາ dashboard ສຳເລັດ
- [ ] ຜູ້ໃຊ້ກຸ່ມ `admin-infra` ເຂົ້າ `/admin` ໄດ້, ຜູ້ໃຊ້ທຳມະດາເຂົ້າບໍ່ໄດ້
- [ ] Logout ຈາກ panel → session Keycloak ຈົບນຳ (ເປີດ panel ໃໝ່ຕ້ອງ login ອີກ)
- [ ] `curl` ດ້ວຍ Bearer token ຈາກ client credentials → ໄດ້ JSON, token ປອມ → 401
- [ ] ປິດ `OIDC_ISSUER` → ປຸ່ມ SSO ຕອບ 501, password login ຍັງໃຊ້ໄດ້
