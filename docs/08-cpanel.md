# 08 — cPanel (NUOL Cloud Management Panel)

cPanel รัน Next.js 2 replicas บน K8s เชื่อมกับ Proxmox API + Panel-db (10.0.20.46)

**ต้องมีก่อน:**
- Panel-db พร้อม (docs/02)
- K8s cluster + Ingress NGINX + cert-manager พร้อม (docs/04)
- Proxmox API token สร้างแล้ว (Step 1 ด้านล่าง)

---

## ⚙️ กำหนดค่าก่อนเริ่ม

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/db-secrets.env   # จาก bastion (docs/02) — ต้องการ CPANEL_DB_PASS

cat > /root/cpanel-vars.env << EOF
DOMAIN="nuol.edu.la"
PROXMOX_HOST="https://10.0.21.100:8006"   # kube-vip หรือ node IP
PROXMOX_TOKEN_ID="cpanel@pve!cpanel-token" # จะได้จาก Step 1
PROXMOX_TOKEN_SECRET=""                    # จะได้จาก Step 1
CPANEL_DB_PASS="${CPANEL_DB_PASS}"
JWT_SECRET="$(openssl rand -base64 48)"
ADMIN_EMAIL="admin@nuol.edu.la"
ADMIN_PASS="$(openssl rand -base64 16)"
REGISTRY="registry.nuol.edu.la"           # เปลี่ยนเป็น registry จริง หรือ docker.io/username
IMAGE_TAG="v1.0"
EOF
chmod 600 /root/cpanel-vars.env
cat /root/cpanel-vars.env

echo "→ ทำ Step 1 ก่อน แล้วเติม PROXMOX_TOKEN_SECRET"
```

---

## Step 1: สร้าง Proxmox API Token

> 📍 **รันบน: Proxmox node ใดก็ได้** (pve-node-01) หรือผ่าน Web UI

```bash
# สร้าง API User
pveum user add cpanel@pve --comment "cPanel API User"

# สร้าง API Token (--privsep 0 = ใช้สิทธิ์เดียวกับ user)
pveum user token add cpanel@pve cpanel-token --privsep 0

# ❗ บันทึก Token ID และ Secret จาก output (แสดงครั้งเดียว)

# ตั้งสิทธิ์ VM + Storage
pveum aclmod / --user cpanel@pve --role PVEVMAdmin
pveum aclmod /storage --user cpanel@pve --role PVEDatastoreAdmin

echo "→ นำ Token ID และ Secret ไปใส่ใน /root/cpanel-vars.env บน k8s-cp1"
```

```bash
# บน k8s-cp1: เติม secret ที่ได้
# แก้ไขบรรทัด PROXMOX_TOKEN_SECRET ใน /root/cpanel-vars.env
nano /root/cpanel-vars.env
```

---

## Step 2: Clone Project และสร้าง .env.production

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/cpanel-vars.env

git clone https://github.com/siliphone1989/nuol-project.git /opt/nuol-project
cd /opt/nuol-project

cat > .env.production << EOF
PROXMOX_HOST=${PROXMOX_HOST}
PROXMOX_TOKEN_ID=${PROXMOX_TOKEN_ID}
PROXMOX_TOKEN_SECRET=${PROXMOX_TOKEN_SECRET}
DATABASE_URL=postgresql://cpanel:${CPANEL_DB_PASS}@10.0.20.46:5432/cpanel_db
JWT_SECRET=${JWT_SECRET}
NEXT_PUBLIC_APP_URL=https://panel.${DOMAIN}
NODE_ENV=production
EOF
chmod 600 .env.production

echo "✅ .env.production สร้างแล้ว"
```

---

## Step 3: Init Database + สร้าง Admin User

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/cpanel-vars.env

# Import schema
psql -h 10.0.20.46 -U cpanel -d cpanel_db \
  -f /opt/nuol-project/schema.sql
echo "✅ Schema imported"

# ตรวจสอบ tables
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "\dt"

# สร้าง bcrypt hash สำหรับ admin password
apt install -y nodejs npm 2>/dev/null || true
cd /opt/nuol-project && npm install --ignore-scripts 2>/dev/null || true

ADMIN_HASH=$(node -e "
const bcrypt = require('bcryptjs');
console.log(bcrypt.hashSync('${ADMIN_PASS}', 12));
")

echo "Admin password hash: ${ADMIN_HASH}"

# Insert admin user + pricing config
psql -h 10.0.20.46 -U cpanel -d cpanel_db << EOSQL
INSERT INTO users (email, name, password_hash, role, proxmox_username)
VALUES (
  '${ADMIN_EMAIL}',
  'NUOL Admin',
  '${ADMIN_HASH}',
  'admin',
  'root'
) ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash;

INSERT INTO pricing_config (cpu_core_per_hour, ram_gb_per_hour, disk_gb_per_hour, network_gb_per_gb, currency)
VALUES (0.005, 0.003, 0.0001, 0.05, 'USD')
ON CONFLICT DO NOTHING;
EOSQL

echo "✅ Admin user: ${ADMIN_EMAIL} / (see ADMIN_PASS in cpanel-vars.env)"
```

---

## Step 4: Build Docker Image

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** — ต้องมี Docker daemon

```bash
source /root/cpanel-vars.env

cd /opt/nuol-project

docker build -t ${REGISTRY}/nuol-cpanel:${IMAGE_TAG} .
docker push ${REGISTRY}/nuol-cpanel:${IMAGE_TAG}

echo "✅ Image pushed: ${REGISTRY}/nuol-cpanel:${IMAGE_TAG}"
```

> ถ้าไม่มี private registry ให้ push ไป Docker Hub แทน:
> `docker build -t siliphone1989/nuol-cpanel:v1.0 .`
> `docker push siliphone1989/nuol-cpanel:v1.0`

---

## Step 5: Deploy บน K8s

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/cpanel-vars.env

# สร้าง namespace + secret
kubectl create namespace cpanel --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic cpanel-env \
  --from-env-file=/opt/nuol-project/.env.production \
  --namespace cpanel \
  --dry-run=client -o yaml | kubectl apply -f -

# Deploy
cat << EOF | kubectl apply -f -
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cpanel
  namespace: cpanel
spec:
  replicas: 2
  selector:
    matchLabels:
      app: cpanel
  template:
    metadata:
      labels:
        app: cpanel
    spec:
      containers:
      - name: cpanel
        image: ${REGISTRY}/nuol-cpanel:${IMAGE_TAG}
        ports:
        - containerPort: 3000
        envFrom:
        - secretRef:
            name: cpanel-env
        livenessProbe:
          httpGet:
            path: /api/auth/login
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /api/auth/login
            port: 3000
          initialDelaySeconds: 10
          periodSeconds: 5
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
---
apiVersion: v1
kind: Service
metadata:
  name: cpanel
  namespace: cpanel
spec:
  selector:
    app: cpanel
  ports:
  - port: 80
    targetPort: 3000
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: cpanel
  namespace: cpanel
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/proxy-body-size: "0"
    nginx.ingress.kubernetes.io/proxy-read-timeout: "60"
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - panel.${DOMAIN}
    secretName: cpanel-tls
  rules:
  - host: panel.${DOMAIN}
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: cpanel
            port:
              number: 80
EOF

echo "→ รอ pods ready..."
kubectl wait --namespace cpanel \
  --for=condition=ready pod \
  -l app=cpanel \
  --timeout=120s

echo "✅ cPanel deployed: https://panel.${DOMAIN}"
```

---

## Step 6: Billing CronJob

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/cpanel-vars.env

cat << EOF | kubectl apply -f -
apiVersion: batch/v1
kind: CronJob
metadata:
  name: billing-collect
  namespace: cpanel
spec:
  schedule: "0 * * * *"
  concurrencyPolicy: Forbid
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: billing
            image: ${REGISTRY}/nuol-cpanel:${IMAGE_TAG}
            command: ["node", "scripts/collect-usage.js"]
            envFrom:
            - secretRef:
                name: cpanel-env
          restartPolicy: OnFailure
EOF

echo "✅ Billing CronJob: ทุกชั่วโมง"
```

---

## Step 7: เพิ่ม User + VM (ตัวอย่าง)

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** หรือ bastion

```bash
source /root/cpanel-vars.env

# สร้าง hash สำหรับ user ใหม่
USER_EMAIL="user@nuol.edu.la"
USER_PASS="$(openssl rand -base64 12)"
USER_HASH=$(node -e "const b=require('bcryptjs');console.log(b.hashSync('${USER_PASS}',12));")

psql -h 10.0.20.46 -U cpanel -d cpanel_db << EOSQL
INSERT INTO users (email, name, password_hash, role, proxmox_username)
VALUES (
  '${USER_EMAIL}',
  'Staff User',
  '${USER_HASH}',
  'user',
  'nuol_staff'
) ON CONFLICT (email) DO NOTHING;

-- Assign VM ให้ user
INSERT INTO vm_ownership (vmid, node, vm_name, owner_id)
SELECT 201, 'pve-node-01', 'dev-server',
       (SELECT id FROM users WHERE email = '${USER_EMAIL}')
ON CONFLICT DO NOTHING;
EOSQL

echo "✅ User: ${USER_EMAIL} / ${USER_PASS}"
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/cpanel-vars.env

# Pods status
kubectl get pods -n cpanel
kubectl get ingress -n cpanel

# Logs
kubectl logs -n cpanel deploy/cpanel --tail=50

# ทดสอบ login API
curl -s -X POST "https://panel.${DOMAIN}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"${ADMIN_PASS}\"}" \
  | jq .

# ดู users ใน DB
psql -h 10.0.20.46 -U cpanel -d cpanel_db \
  -c "SELECT email, role, created_at FROM users;"
```

---

## ❗ สรุปค่าที่ต้องบันทึก

| ค่า | ที่อยู่ | หมายเหตุ |
|-----|---------|---------|
| `PROXMOX_TOKEN_ID` | `/root/cpanel-vars.env` | `cpanel@pve!cpanel-token` |
| `PROXMOX_TOKEN_SECRET` | `/root/cpanel-vars.env` | จาก pveum token add |
| `JWT_SECRET` | `/root/cpanel-vars.env` | ห้ามเปลี่ยนหลัง deploy |
| `ADMIN_EMAIL` / `ADMIN_PASS` | `/root/cpanel-vars.env` | login ครั้งแรก |
| `CPANEL_DB_PASS` | `/root/db-secrets.env` | จาก docs/02 |
