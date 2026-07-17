# Phase 8 — GitOps

```
GitHub  →  ArgoCD  →  Helm  →  Kubernetes
```

ตั้งแต่ปิด Phase นี้: **ทุกอย่างบน K8s ต้อง deploy ผ่าน Git เท่านั้น**
`kubectl apply` มือ = ผิด SOP (ยกเว้น emergency ตาม runbook Phase 16)

## Prerequisites

- Phase 7 เสร็จ (Ingress + cert-manager)
- GitHub repo — ใช้ repo หลัก `oheif-laos` หรือแยก repo `oheif-gitops` ก็ได้
  (แนะนำแยก เพื่อให้สิทธิ์ deploy แยกจากสิทธิ์แก้เอกสาร)

## Repo Structure (gitops)

```
gitops/
├── bootstrap/
│   └── root-app.yaml            # App-of-Apps — ArgoCD ดูไฟล์นี้ตัวเดียว
├── apps/                        # Application CR ต่อ service (1 ไฟล์ = 1 app)
│   ├── ingress-nginx.yaml
│   ├── cert-manager.yaml
│   ├── longhorn.yaml
│   ├── monitoring.yaml          # Phase 9
│   ├── keycloak.yaml            # Phase 10
│   ├── moodle.yaml …            # Phase 12
│   └── …
└── values/                      # Helm values ต่อ service
    ├── monitoring/values.yaml
    └── …
```

## Step 1 — ติดตั้ง ArgoCD

```bash
# 📍 รันบน: nuol-k8s-cp01
kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl -n argocd wait pod --all --for=condition=Ready --timeout=300s

# Ingress: argocd.int.nuol.edu.la (issuer: internal-ca), เปิด grpc/ssl-passthrough ตามคู่มือ ArgoCD
# รหัสเริ่มต้น:
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d
echo "✅ ArgoCD พร้อม — เปลี่ยนรหัส admin ทันที (จะย้ายไป Keycloak SSO ใน Phase 10)"
```

## Step 2 — เชื่อม GitHub

```bash
# 📍 รันบน: nuol-k8s-cp01
# ใช้ deploy key แบบ read-only ต่อ repo (ห้ามใช้ personal token ของใครคนใดคนหนึ่ง)
ssh-keygen -t ed25519 -N "" -f /root/argocd-deploy-key -C argocd@nuol
# → เพิ่ม public key เป็น Deploy Key (read-only) ใน GitHub repo
argocd repo add git@github.com:<org>/oheif-gitops.git \
  --ssh-private-key-path /root/argocd-deploy-key
echo "✅ repo เชื่อมแล้ว"
```

## Step 3 — App-of-Apps

```yaml
# gitops/bootstrap/root-app.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: root
  namespace: argocd
spec:
  project: default
  source:
    repoURL: git@github.com:<org>/oheif-gitops.git
    targetRevision: main
    path: apps
  destination:
    server: https://kubernetes.default.svc
    namespace: argocd
  syncPolicy:
    automated: { prune: true, selfHeal: true }
```

```bash
# 📍 รันบน: nuol-k8s-cp01 — ครั้งเดียวเท่านั้น หลังจากนี้ทุกอย่างมาจาก Git
kubectl apply -f bootstrap/root-app.yaml
argocd app list
echo "✅ App-of-Apps ทำงาน"
```

ตัวอย่าง Application ที่ชี้ Helm chart + values:

```yaml
# gitops/apps/monitoring.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata: { name: monitoring, namespace: argocd }
spec:
  project: default
  sources:
    - repoURL: https://prometheus-community.github.io/helm-charts
      chart: kube-prometheus-stack
      targetRevision: 65.5.0            # pin version เสมอ
      helm:
        valueFiles: [ $values/values/monitoring/values.yaml ]
    - repoURL: git@github.com:<org>/oheif-gitops.git
      targetRevision: main
      ref: values
  destination: { server: https://kubernetes.default.svc, namespace: monitoring }
  syncPolicy:
    automated: { prune: true, selfHeal: true }
    syncOptions: [ CreateNamespace=true ]
```

## Step 4 — ย้ายของเดิมเข้า GitOps

สิ่งที่ติดตั้งมือใน Phase 5–7 ต้องถูก adopt เข้า Git ทั้งหมด:

- [ ] ingress-nginx, cert-manager + ClusterIssuers
- [ ] longhorn + RecurringJobs, snapshot class
- [ ] metallb + IPAddressPool
- [ ] metrics-server

วิธี: เขียน Application CR ชี้ chart/version/values เดียวกับที่ติดตั้งไว้
→ sync → ตรวจ `argocd app diff` ว่าง → ถือว่า adopt สำเร็จ

## กติกา workflow

1. แก้ values/app ใน branch → Pull Request → review อย่างน้อย 1 คน → merge
2. ArgoCD auto-sync จาก `main` ภายใน ~3 นาที
3. Rollback = `git revert` (ไม่ใช่กดปุ่มใน UI — Git คือความจริงเสมอ)
4. **pin `targetRevision` ของทุก chart** — upgrade ทำผ่าน PR ตาม SOP Phase 16

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-mgmt01
argocd app list                        # ทุก app Synced + Healthy
# ทดสอบ selfHeal: kubectl scale deploy <อะไรสักตัว> --replicas=5
#   → ArgoCD ต้องดึงกลับเป็นค่าใน Git เอง
# ทดสอบ workflow: แก้ values ผ่าน PR → merge → เห็น rollout จริง
echo "✅ Phase 8 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- ArgoCD admin password (จนกว่าจะย้ายไป SSO)
- Deploy key ส่วน private (เก็บใน Vault หลัง Phase 13)

---

## ✅ Checklist ปิด Phase 8

- [ ] App-of-Apps ทำงาน, ทุก app Synced/Healthy
- [ ] ของจาก Phase 5–7 adopt เข้า Git ครบ, `app diff` ว่าง
- [ ] Branch protection + review บังคับบน repo gitops
- [ ] ทีมรับทราบ: ห้าม `kubectl apply` มือ นับจากนี้

→ ต่อไป: [Phase 9 — Monitoring](../phase-09-monitoring/README.md)
