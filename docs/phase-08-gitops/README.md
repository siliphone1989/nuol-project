# Phase 8 — GitOps

```
GitHub  →  ArgoCD  →  Helm  →  Kubernetes
```

ຕັ້ງແຕ່ປິດ Phase ນີ້: **ທຸກຢ່າງເທິງ K8s ຕ້ອງ deploy ຜ່ານ Git ເທົ່ານັ້ນ**
`kubectl apply` ດ້ວຍມື = ຜິດ SOP (ຍົກເວັ້ນ emergency ຕາມ runbook Phase 16)

## Prerequisites

- Phase 7 ສຳເລັດ (Ingress + cert-manager)
- GitHub repo — ໃຊ້ repo ຫຼັກ `oheif-laos` ຫຼື ແຍກ repo `oheif-gitops` ກໍໄດ້
  (ແນະນຳແຍກ ເພື່ອໃຫ້ສິດ deploy ແຍກຈາກສິດແກ້ເອກະສານ)

## Repo Structure (gitops)

```
gitops/
├── bootstrap/
│   └── root-app.yaml            # App-of-Apps — ArgoCD ເບິ່ງໄຟລ໌ນີ້ໂຕດຽວ
├── apps/                        # Application CR ຕໍ່ service (1 ໄຟລ໌ = 1 app)
│   ├── ingress-nginx.yaml
│   ├── cert-manager.yaml
│   ├── longhorn.yaml
│   ├── monitoring.yaml          # Phase 9
│   ├── keycloak.yaml            # Phase 10
│   ├── moodle.yaml …            # Phase 12
│   └── …
└── values/                      # Helm values ຕໍ່ service
    ├── monitoring/values.yaml
    └── …
```

## Step 1 — ຕິດຕັ້ງ ArgoCD

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl -n argocd wait pod --all --for=condition=Ready --timeout=300s

# Ingress: argocd.int.nuol.edu.la (issuer: internal-ca), ເປີດ grpc/ssl-passthrough ຕາມຄູ່ມື ArgoCD
# ລະຫັດເລີ່ມຕົ້ນ:
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d
echo "✅ ArgoCD ພ້ອມ — ປ່ຽນລະຫັດ admin ທັນທີ (ຈະຍ້າຍໄປ Keycloak SSO ໃນ Phase 10)"
```

## Step 2 — ເຊື່ອມ GitHub

```bash
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01
# ໃຊ້ deploy key ແບບ read-only ຕໍ່ repo (ຫ້າມໃຊ້ personal token ຂອງໃຜຄົນໜຶ່ງ)
ssh-keygen -t ed25519 -N "" -f /root/argocd-deploy-key -C argocd@nuol
# → ເພີ່ມ public key ເປັນ Deploy Key (read-only) ໃນ GitHub repo
argocd repo add git@github.com:<org>/oheif-gitops.git \
  --ssh-private-key-path /root/argocd-deploy-key
echo "✅ repo ເຊື່ອມແລ້ວ"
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
# 📍 ແລ່ນເທິງ: nuol-k8s-cp01 — ຄັ້ງດຽວເທົ່ານັ້ນ ຫຼັງຈາກນີ້ທຸກຢ່າງມາຈາກ Git
kubectl apply -f bootstrap/root-app.yaml
argocd app list
echo "✅ App-of-Apps ເຮັດວຽກ"
```

ຕົວຢ່າງ Application ທີ່ຊີ້ Helm chart + values:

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
      targetRevision: 65.5.0            # pin version ສະເໝີ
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

## Step 4 — ຍ້າຍຂອງເກົ່າເຂົ້າ GitOps

ສິ່ງທີ່ຕິດຕັ້ງດ້ວຍມືໃນ Phase 5–7 ຕ້ອງຖືກ adopt ເຂົ້າ Git ທັງໝົດ:

- [ ] ingress-nginx, cert-manager + ClusterIssuers
- [ ] longhorn + RecurringJobs, snapshot class
- [ ] metallb + IPAddressPool
- [ ] metrics-server

ວິທີ: ຂຽນ Application CR ຊີ້ chart/version/values ດຽວກັບທີ່ຕິດຕັ້ງໄວ້
→ sync → ກວດ `argocd app diff` ຫວ່າງ → ຖືວ່າ adopt ສຳເລັດ

## ກົດ workflow

1. ແກ້ values/app ໃນ branch → Pull Request → review ຢ່າງໜ້ອຍ 1 ຄົນ → merge
2. ArgoCD auto-sync ຈາກ `main` ພາຍໃນ ~3 ນາທີ
3. Rollback = `git revert` (ບໍ່ແມ່ນກົດປຸ່ມໃນ UI — Git ຄືຄວາມຈິງສະເໝີ)
4. **pin `targetRevision` ຂອງທຸກ chart** — upgrade ເຮັດຜ່ານ PR ຕາມ SOP Phase 16

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-mgmt01
argocd app list                        # ທຸກ app Synced + Healthy
# ທົດສອບ selfHeal: kubectl scale deploy <ຫຍັງຈັກໂຕ> --replicas=5
#   → ArgoCD ຕ້ອງດຶງກັບເປັນຄ່າໃນ Git ເອງ
# ທົດສອບ workflow: ແກ້ values ຜ່ານ PR → merge → ເຫັນ rollout ແທ້
echo "✅ Phase 8 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- ArgoCD admin password (ຈົນກວ່າຈະຍ້າຍໄປ SSO)
- Deploy key ສ່ວນ private (ເກັບໃນ Vault ຫຼັງ Phase 13)

---

## ✅ Checklist ປິດ Phase 8

- [ ] App-of-Apps ເຮັດວຽກ, ທຸກ app Synced/Healthy
- [ ] ຂອງຈາກ Phase 5–7 adopt ເຂົ້າ Git ຄົບ, `app diff` ຫວ່າງ
- [ ] Branch protection + review ບັງຄັບເທິງ repo gitops
- [ ] ທີມຮັບຊາບ: ຫ້າມ `kubectl apply` ດ້ວຍມື ນັບຈາກນີ້

→ ຕໍ່ໄປ: [Phase 9 — Monitoring](../phase-09-monitoring/README.md)
