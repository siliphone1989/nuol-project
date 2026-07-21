# Phase 13 — Security

ຍົກລະດັບຄວາມປອດໄພທັງລະບົບ: **Vault · OPA · RBAC · Network Policy · Audit**

## Step 1 — Vault (secrets management)

Deploy ຜ່ານ GitOps: chart `hashicorp/vault` (HA raft 3 replica ເທິງ Longhorn)

```bash
# 📍 ແລ່ນເທິງ: nuol-mgmt01 (ຄັ້ງດຽວ ຫຼັງ pod ຂຶ້ນ)
kubectl -n vault exec vault-0 -- vault operator init -key-shares=5 -key-threshold=3
# → unseal keys 5 ຊຸດ ແຈກຜູ້ຖື 5 ຄົນ (ຫ້າມຄົນດຽວຖືເກີນ 2)
# → root token ໃຊ້ຕັ້ງຄ່າເລີ່ມຕົ້ນ ແລ້ວ revoke ຖິ້ມ
```

ການຕັ້ງຄ່າ:
- Auth: OIDC → Keycloak (ກຸ່ມ `admin-infra` ເທົ່ານັ້ນ) + Kubernetes auth
  ສຳລັບ workload
- Secrets engine: `kv-v2` ທີ່ `secret/` ແຍກ path ຕໍ່ລະບົບ
  (`secret/db/moodle`, `secret/radius/ap`, …)
- **External Secrets Operator** ໃນ K8s ດຶງຈາກ Vault → K8s Secret
  (ແອັບບໍ່ຕ້ອງແກ້ — secret ບໍ່ຢູ່ໃນ Git ອີກຕໍ່ໄປ)
- ຍ້າຍ secret ທັງໝົດທີ່ຈົດໄວ້ຕັ້ງແຕ່ Phase 2–12 ເຂົ້າ Vault, ໝູນລະຫັດໃໝ່
  ລະຫວ່າງຍ້າຍ (ຖືໂອກາດ rotate)
- Auto-unseal: ຕັ້ງ transit/KMS ພາຍຫຼັງໄດ້ — ລະຫວ່າງນີ້ເຮັດ runbook unseal
  (Phase 16)

## Step 2 — OPA Gatekeeper (policy as code)

Deploy chart `gatekeeper/gatekeeper` ຜ່ານ GitOps + constraint ຂັ້ນຕໍ່າ:

| Policy | ບັງຄັບ |
|--------|--------|
| K8sRequiredLabels | ທຸກ namespace ມີ `owner`, `phase` |
| K8sDisallowPrivileged | ຫ້າມ privileged container (ຍົກເວັ້ນ longhorn, cilium — exempt ຊັດເຈນ) |
| K8sDenyHostPath | ຫ້າມ hostPath (exempt: longhorn, monitoring agents) |
| K8sRequireResources | ທຸກ pod ມີ requests/limits |
| K8sDenyLatestTag | ຫ້າມ image tag `latest` |
| K8sAllowedRepos | image ຈາກ registry ທີ່ອະນຸມັດເທົ່ານັ້ນ |

ເລີ່ມ mode `dryrun` 2 ອາທິດ → ເບິ່ງ violation ໃນ audit → ແກ້ໃຫ້ໝົດ → ປ່ຽນ `enforce`

## Step 3 — RBAC

**Kubernetes** (ຜູກກັບກຸ່ມ LDAP ຜ່ານ OIDC — kube-apiserver ຕັ້ງ oidc flags
ຊີ້ Keycloak):

| ກຸ່ມ LDAP | ClusterRole | ຂອບເຂດ |
|------------|-------------|--------|
| admin-infra | cluster-admin | ທັງ cluster (ຄົນຈຳກັດ, ມີ MFA) |
| staff-it | view + custom `operator` (restart, logs) | namespace ວຽກ |
| developer | edit | ສະເພາະ namespace ທີ່ໄດ້ຮັບ |
| ທຸກຄົນອື່ນ | ບໍ່ມີ kubeconfig | — |

- ປິດການແຈກ `admin.conf` — ທຸກຄົນໃຊ້ `kubelogin` (OIDC) ເທົ່ານັ້ນ,
  ເກັບ break-glass admin.conf ໄວ້ໃນ Vault
- **ແອັບພລິເຄຊັນ**: ທົບທວນ role mapping ທຸກແອັບ (Phase 12) ໃຫ້ມາຈາກກຸ່ມ
  LDAP ເທົ່ານັ້ນ — ຫ້າມ assign ຕໍ່ຄົນໃນແອັບ

## Step 4 — Network Policy (Cilium)

Default deny ທຸກ namespace ແລ້ວເປີດເປັນເສັ້ນໆ (ຕົວຢ່າງຕໍ່ namespace ແອັບ):

```yaml
# default-deny + ອະນຸຍາດສະເພາະ: ingress-nginx → app, app → DB VM, app → DNS
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: default-deny, namespace: moodle }
spec: { podSelector: {}, policyTypes: [Ingress, Egress] }
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: moodle-allow, namespace: moodle }
spec:
  podSelector: {}
  ingress:
    - from: [ { namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: ingress-nginx } } } ]
  egress:
    - to: [ { ipBlock: { cidr: 10.0.20.42/32 } } ]      # DB ຂອງຕົນເອງເທົ່ານັ້ນ
      ports: [ { port: 5432 } ]
    - to: [ { ipBlock: { cidr: 10.0.20.11/32 } }, { ipBlock: { cidr: 10.0.20.12/32 } } ]
      ports: [ { port: 53, protocol: UDP } ]
    - to: [ { namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: kube-system } } } ]
      ports: [ { port: 53, protocol: UDP } ]            # CoreDNS
EOF
```

ໃຊ້ Hubble (`hubble observe --verdict DROPPED`) ຊອກ flow ທີ່ລືມເປີດ

## Step 5 — Audit

| ຊັ້ນ | ເຮັດຫຍັງ |
|------|--------|
| K8s API | ເປີດ audit policy (Metadata ທົ່ວໄປ, RequestResponse ສຳລັບ secrets/rbac) → log ເຂົ້າ Loki |
| Vault | audit device → file → Loki (ທຸກການອ່ານ secret ມີຮ່ອງຮອຍ) |
| Keycloak | ເປີດ event logging (login, admin) → Loki |
| LDAP | olcLogLevel stats → syslog → Loki |
| SSH ທຸກ VM | auditd + `pam_tty_audit` ສຳລັບ root session |
| GitOps | ປະຫວັດທັງໝົດຄື git log ຢູ່ແລ້ວ — ບັງຄັບ signed commits ສຳລັບ repo gitops |

Alert ເພີ່ມໃນ Phase 9: login admin ນອກເວລາ, secret ຖືກອ່ານຜິດປົກກະຕິ,
`kubectl exec` ເຂົ້າ pod production, Gatekeeper violation ໃໝ່

## ✅ ກວດສອບ

```bash
# 1. ຊອກ secret ໃນ Git: gitleaks detect --source . → ຕ້ອງຫວ່າງ
# 2. ສ້າງ pod privileged → Gatekeeper ຕ້ອງ deny
# 3. ຈາກ pod moodle: psql ໄປ DB ຂອງ nextcloud → ຕ້ອງຖືກ NetworkPolicy block
# 4. developer ລອງ kubectl -n kube-system get secrets → Forbidden
# 5. ອ່ານ secret ໃນ Vault ແລ້ວເຫັນ audit log ໃນ Loki
echo "✅ Phase 13 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- ຜູ້ຖື unseal key ທັງ 5 (ຊື່+ລຳດັບ key) — ບັນທຶກເປັນທາງການ
- Break-glass credentials (admin.conf, root token ໃໝ່ຖ້າສ້າງ) ຢູ່ໃນ Vault
  + ຊອງປິດຜະນຶກໃນຕູ້ນິລະໄພ

---

## ✅ Checklist ປິດ Phase 13

- [ ] Secret ທຸກໂຕຈາກ Phase 2–12 ຢູ່ໃນ Vault ແລະ ຖືກ rotate ແລ້ວ
- [ ] ບໍ່ມີ secret ໃນ Git (gitleaks ໃນ CI ຂອງ repo gitops)
- [ ] Gatekeeper mode enforce, ບໍ່ມີ violation ຄ້າງ
- [ ] kubeconfig ທຸກຄົນເປັນ OIDC, RBAC ຕາມຕາຕະລາງ
- [ ] Default-deny NetworkPolicy ທຸກ namespace ແອັບ
- [ ] Audit ຄົບ 6 ຊັ້ນ + alert ເຮັດວຽກ

→ ຕໍ່ໄປ: [Phase 14 — Backup](../phase-14-backup/README.md)
