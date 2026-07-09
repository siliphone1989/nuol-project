# 08 — cPanel (NUOL Cloud Management Panel)

cPanel รัน Next.js เชื่อมกับ Proxmox API และ Panel-db (10.0.20.46)

---

## Step 1: เตรียม codebase

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** หรือ bastion ที่มี kubectl + docker

```bash
git clone https://github.com/siliphone1989/nuol-project.git /opt/nuol-project
cd /opt/nuol-project

# สร้าง .env.production
cat > .env.production << 'EOF'
PROXMOX_HOST=https://10.0.21.11:8006          # ❗ Proxmox node IP หรือ cluster VIP
PROXMOX_TOKEN_ID=root@pam!cpanel              # ❗ สร้าง API token ใน Proxmox (Step 2)
PROXMOX_TOKEN_SECRET=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx  # ❗ จาก Proxmox

DATABASE_URL=postgresql://cpanel:CPANEL_DB_PASS@10.0.20.46:5432/cpanel_db  # ❗
JWT_SECRET=your-super-secure-jwt-secret-min-32-characters-here              # ❗ random 32+

NEXT_PUBLIC_APP_URL=https://panel.nuol.edu.la  # ❗ domain จริง
NODE_ENV=production
EOF
```

---

## Step 2: สร้าง Proxmox API Token

> 📍 **รันบน: Proxmox node** (SSH เข้า pve-node-01 หรือ Web UI)

```bash
# สร้าง API User
pveum user add cpanel@pve --comment "cPanel API User"
pveum passwd cpanel@pve   # ตั้ง password

# สร้าง API Token
pveum user token add cpanel@pve cpanel-token --privsep 0
# ❗ บันทึก Token ID และ Secret จาก output

# ตั้งสิทธิ์ (อ่าน + จัดการ VM)
pveum aclmod / -user cpanel@pve -role PVEVMAdmin
pveum aclmod /storage -user cpanel@pve -role PVEDatastoreAdmin
```

> แล้วนำ Token ID และ Secret ไปใส่ใน `.env.production` (Step 1)

---

## Step 3: Init Database บน Panel-db

> 📍 **รันบน: `Panel-db` (10.0.20.46)** หรือ จาก k8s-cp1 ผ่าน psql client

```bash
# ตรวจสอบ Panel-db พร้อม
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "\l"

# Import schema
psql -h 10.0.20.46 -U cpanel -d cpanel_db -f /opt/nuol-project/schema.sql

# ตรวจสอบ tables
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "\dt"
```

> 📍 **รันบน: `k8s-cp1`** หรือ เครื่องที่มี Node.js

```bash
# สร้าง bcrypt hash สำหรับ admin password
node -e "
const bcrypt = require('bcryptjs');
const hash = bcrypt.hashSync('YOUR_ADMIN_PASSWORD', 12);   // ❗ เปลี่ยน password
console.log(hash);
"

# Insert admin user
psql -h 10.0.20.46 -U cpanel -d cpanel_db << 'EOSQL'
INSERT INTO users (email, name, password_hash, role, proxmox_username)
VALUES (
  'admin@nuol.edu.la',
  'NUOL Admin',
  '\$2b\$12\$HASH_FROM_ABOVE',    -- ❗ ใส่ hash จาก node command ข้างบน
  'admin',
  'root'
) ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash;

-- ตั้ง pricing
INSERT INTO pricing_config (cpu_core_per_hour, ram_gb_per_hour, disk_gb_per_hour, network_gb_per_gb, currency)
VALUES (0.005, 0.003, 0.0001, 0.05, 'USD')
ON CONFLICT DO NOTHING;
EOSQL
```

---

## Step 4: Build Docker Image

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)** หรือ build server ที่มี Docker และ push ไป registry

```bash
cd /opt/nuol-project

# Build
docker build -t registry.nuol.edu.la/nuol-cpanel:v1.0 .    # ❗ เปลี่ยน registry
docker push registry.nuol.edu.la/nuol-cpanel:v1.0
```

---

## Step 5: Deploy บน K8s

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
# สร้าง namespace และ secret จาก .env.production
kubectl create namespace cpanel
kubectl create secret generic cpanel-env \
  --from-env-file=.env.production \
  --namespace cpanel

# Deploy
cat << 'EOF' | kubectl apply -f -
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
        image: registry.nuol.edu.la/nuol-cpanel:v1.0     # ❗ เปลี่ยน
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
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - panel.nuol.edu.la                                   # ❗ เปลี่ยน
    secretName: cpanel-tls
  rules:
  - host: panel.nuol.edu.la                              # ❗ เปลี่ยน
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
```

---

## Step 6: ลงทะเบียน VM และ User ใน cPanel

> 📍 **รันบน: k8s-cp1 หรือ bastion** (psql client)

```bash
psql -h 10.0.20.46 -U cpanel -d cpanel_db << 'EOSQL'
-- เพิ่ม user
INSERT INTO users (email, name, password_hash, role, proxmox_username)
VALUES (
  'user@nuol.edu.la',             -- ❗ เปลี่ยน
  'User Name',
  '\$2b\$12\$HASH',               -- ❗ bcrypt hash ของ password
  'user',
  'proxmox_username'               -- ❗ Proxmox username ของ user
);

-- Assign VM ให้ user
INSERT INTO vm_ownership (vmid, node, vm_name, owner_id)
SELECT 201, 'pve-node-01', 'dev-server',
       (SELECT id FROM users WHERE email = 'user@nuol.edu.la');
EOSQL
```

---

## Step 7: Cron Job สำหรับ Billing

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
cat << 'EOF' | kubectl apply -f -
apiVersion: batch/v1
kind: CronJob
metadata:
  name: billing-collect
  namespace: cpanel
spec:
  schedule: "0 * * * *"
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: billing
            image: registry.nuol.edu.la/nuol-cpanel:v1.0   # ❗ เปลี่ยน
            command: ["node", "scripts/collect-usage.js"]
            envFrom:
            - secretRef:
                name: cpanel-env
          restartPolicy: OnFailure
EOF
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
# ดู pods
kubectl get pods -n cpanel

# ดู logs
kubectl logs -n cpanel deploy/cpanel
```

> 📍 **รันบน: bastion หรือ browser**

```bash
# ทดสอบ login
curl -X POST https://panel.nuol.edu.la/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@nuol.edu.la","password":"YOUR_ADMIN_PASSWORD"}'

# ดู database
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "SELECT email, role FROM users;"
```

---

## ❗ ค่าที่ต้องเปลี่ยนทุกจุด

| ที่ | ค่า | หมายเหตุ |
|----|-----|---------|
| `.env.production` | `PROXMOX_HOST` | Proxmox cluster VIP หรือ node IP |
| `.env.production` | `PROXMOX_TOKEN_ID` | จาก pveum token add (Step 2) |
| `.env.production` | `PROXMOX_TOKEN_SECRET` | จาก pveum token add (Step 2) |
| `.env.production` | `DATABASE_URL` | ใส่ password Panel-db จริง |
| `.env.production` | `JWT_SECRET` | random 32+ chars |
| `.env.production` | `NEXT_PUBLIC_APP_URL` | domain จริง |
| DB (Step 3) | admin password | hash ด้วย bcrypt |
| K8s (Step 5) | image registry | ตั้ง registry จริง |
| K8s (Step 5) | `panel.nuol.edu.la` | domain จริง |
