# Phase 13 — Security

ยกระดับความปลอดภัยทั้งระบบ: **Vault · OPA · RBAC · Network Policy · Audit**

## Step 1 — Vault (secrets management)

Deploy ผ่าน GitOps: chart `hashicorp/vault` (HA raft 3 replica บน Longhorn)

```bash
# 📍 รันบน: nuol-mgmt01 (ครั้งเดียว หลัง pod ขึ้น)
kubectl -n vault exec vault-0 -- vault operator init -key-shares=5 -key-threshold=3
# → unseal keys 5 ชุด แจกผู้ถือ 5 คน (ห้ามคนเดียวถือเกิน 2)
# → root token ใช้ตั้งค่าเริ่มต้นแล้ว revoke ทิ้ง
```

การตั้งค่า:
- Auth: OIDC → Keycloak (กลุ่ม `admin-infra` เท่านั้น) + Kubernetes auth
  สำหรับ workload
- Secrets engine: `kv-v2` ที่ `secret/` แยก path ต่อระบบ
  (`secret/db/moodle`, `secret/radius/ap`, …)
- **External Secrets Operator** ใน K8s ดึงจาก Vault → K8s Secret
  (แอปไม่ต้องแก้ — secret ไม่อยู่ใน Git อีกต่อไป)
- ย้าย secret ทั้งหมดที่จดไว้ตั้งแต่ Phase 2–12 เข้า Vault, หมุนรหัสใหม่
  ระหว่างย้าย (ถือโอกาส rotate)
- Auto-unseal: ตั้ง transit/KMS ภายหลังได้ — ระหว่างนี้ทำ runbook unseal
  (Phase 16)

## Step 2 — OPA Gatekeeper (policy as code)

Deploy chart `gatekeeper/gatekeeper` ผ่าน GitOps + constraint ขั้นต่ำ:

| Policy | บังคับ |
|--------|--------|
| K8sRequiredLabels | ทุก namespace มี `owner`, `phase` |
| K8sDisallowPrivileged | ห้าม privileged container (ยกเว้น longhorn, cilium — exempt ชัดเจน) |
| K8sDenyHostPath | ห้าม hostPath (exempt: longhorn, monitoring agents) |
| K8sRequireResources | ทุก pod มี requests/limits |
| K8sDenyLatestTag | ห้าม image tag `latest` |
| K8sAllowedRepos | image จาก registry ที่อนุมัติเท่านั้น |

เริ่มโหมด `dryrun` 2 สัปดาห์ → ดู violation ใน audit → แก้ให้หมด → เปลี่ยน `enforce`

## Step 3 — RBAC

**Kubernetes** (ผูกกับกลุ่ม LDAP ผ่าน OIDC — kube-apiserver ตั้ง oidc flags
ชี้ Keycloak):

| กลุ่ม LDAP | ClusterRole | ขอบเขต |
|------------|-------------|--------|
| admin-infra | cluster-admin | ทั้ง cluster (คนจำกัด, มี MFA) |
| staff-it | view + custom `operator` (restart, logs) | namespace งาน |
| developer | edit | เฉพาะ namespace ที่ได้รับ |
| ทุกคนอื่น | ไม่มี kubeconfig | — |

- ปิดการแจก `admin.conf` — ทุกคนใช้ `kubelogin` (OIDC) เท่านั้น,
  เก็บ break-glass admin.conf ไว้ใน Vault
- **แอปพลิเคชัน**: ทบทวน role mapping ทุกแอป (Phase 12) ให้มาจากกลุ่ม
  LDAP เท่านั้น — ห้าม assign รายคนในแอป

## Step 4 — Network Policy (Cilium)

Default deny ทุก namespace แล้วเปิดรายเส้น (ตัวอย่างต่อ namespace แอป):

```yaml
# default-deny + อนุญาตเฉพาะ: ingress-nginx → app, app → DB VM, app → DNS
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
    - to: [ { ipBlock: { cidr: 10.0.20.42/32 } } ]      # DB ของตัวเองเท่านั้น
      ports: [ { port: 5432 } ]
    - to: [ { ipBlock: { cidr: 10.0.20.11/32 } }, { ipBlock: { cidr: 10.0.20.12/32 } } ]
      ports: [ { port: 53, protocol: UDP } ]
    - to: [ { namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: kube-system } } } ]
      ports: [ { port: 53, protocol: UDP } ]            # CoreDNS
EOF
```

ใช้ Hubble (`hubble observe --verdict DROPPED`) หา flow ที่ลืมเปิด

## Step 5 — Audit

| ชั้น | ทำอะไร |
|------|--------|
| K8s API | เปิด audit policy (Metadata ทั่วไป, RequestResponse สำหรับ secrets/rbac) → log เข้า Loki |
| Vault | audit device → file → Loki (ทุกการอ่าน secret มีร่องรอย) |
| Keycloak | เปิด event logging (login, admin) → Loki |
| LDAP | olcLogLevel stats → syslog → Loki |
| SSH ทุก VM | auditd + `pam_tty_audit` สำหรับ root session |
| GitOps | ประวัติทั้งหมดคือ git log อยู่แล้ว — บังคับ signed commits สำหรับ repo gitops |

Alert เพิ่มใน Phase 9: login admin นอกเวลา, secret ถูกอ่านผิดปกติ,
`kubectl exec` เข้า pod production, Gatekeeper violation ใหม่

## ✅ ตรวจสอบ

```bash
# 1. หา secret ใน Git: gitleaks detect --source . → ต้องว่าง
# 2. สร้าง pod privileged → Gatekeeper ต้อง deny
# 3. จาก pod moodle: psql ไป DB ของ nextcloud → ต้องโดน NetworkPolicy block
# 4. developer ลอง kubectl -n kube-system get secrets → Forbidden
# 5. อ่าน secret ใน Vault แล้วเห็น audit log ใน Loki
echo "✅ Phase 13 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- ผู้ถือ unseal key ทั้ง 5 (ชื่อ+ลำดับ key) — บันทึกเป็นทางการ
- Break-glass credentials (admin.conf, root token ใหม่ถ้าสร้าง) อยู่ใน Vault
  + ซองปิดผนึกในตู้เซฟ

---

## ✅ Checklist ปิด Phase 13

- [ ] Secret ทุกตัวจาก Phase 2–12 อยู่ใน Vault และถูก rotate แล้ว
- [ ] ไม่มี secret ใน Git (gitleaks ใน CI ของ repo gitops)
- [ ] Gatekeeper โหมด enforce, ไม่มี violation ค้าง
- [ ] kubeconfig ทุกคนเป็น OIDC, RBAC ตามตาราง
- [ ] Default-deny NetworkPolicy ทุก namespace แอป
- [ ] Audit ครบ 6 ชั้น + alert ทำงาน

→ ต่อไป: [Phase 14 — Backup](../phase-14-backup/README.md)
