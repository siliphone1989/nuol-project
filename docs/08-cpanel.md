# 08 — cPanel (NUOL Cloud Management Panel)

cPanel รัน Next.js เชื่อมกับ Proxmox API และ Panel-db (10.0.20.46)

---

## Step 1: Deploy บน K8s (Production)

```bash
# Clone project
git clone https://github.com/siliphone1989/nuol-project.git /opt/nuol-project
cd /opt/nuol-project

# สร้าง .env.production
cat > .env.production << 'EOF'
PROXMOX_HOST=https://10.0.21.11:8006          # ❗ Proxmox node IP หรือ cluster VIP
PROXMOX_TOKEN_ID=root@pam!cpanel              # ❗ สร้าง API token ใน Proxmox
PROXMOX_TOKEN_SECRET=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx  # ❗ จาก Proxmox

DATABASE_URL=postgresql://cpanel:CPANEL_DB_PASS@10.0.20.46:5432/cpanel_db  # ❗
JWT_SECRET=your-super-secure-jwt-secret-min-32-characters-here              # ❗ random

NEXT_PUBLIC_APP_URL=https://panel.nuol.edu.la  # ❗ domain จริง
NODE_ENV=production
EOF
```

## Step 2: สร้าง Proxmox API Token

```bash
# รันบน Proxmox node (10.0.21.11)
pveum user add cpanel@pve --comment "cPanel API User"
pveum passwd cpanel@pve   # ตั้ง password

# สร้าง API Token
pveum user token add cpanel@pve cpanel-token --privsep 0

# ตั้งสิทธิ์ (อ่าน + จัดการ VM)
pveum aclmod / -user cpanel@pve -role PVEVMAdmin
pveum aclmod /storage -user cpanel@pve -role PVEDatastoreAdmin

# บันทึก token ID และ secret จาก output แล้วใส่ใน .env
```

## Step 3: Init Database

```bash
# ตรวจสอบ Panel-db พร้อม
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "\l"

# Import schema
psql -h 10.0.20.46 -U cpanel -d cpanel_db -f schema.sql

# ตรวจสอบ tables
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "\dt"

# สร้าง admin user ด้วย bcrypt password
node -e "
const bcrypt = require('bcryptjs');
const hash = bcrypt.hashSync('YOUR_ADMIN_PASSWORD', 12);   // ❗ เปลี่ยน password
console.log(hash);
"

# Insert admin
psql -h 10.0.20.46 -U cpanel -d cpanel_db << 'EOSQL'
INSERT INTO users (email, name, password_hash, role, proxmox_username)
VALUES (
  'admin@nuol.edu.la',            -- ❗ เปลี่ยน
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

## Step 4: Build Docker Image

```bash
cd /opt/nuol-project

# Build
docker build -t nuol-cpanel:latest .

# หรือ tag สำหรับ registry
docker build -t registry.nuol.edu.la/nuol-cpanel:v1.0 .    # ❗ เปลี่ยน registry
docker push registry.nuol.edu.la/nuol-cpanel:v1.0
```

## Step 5: Deploy บน K8s

```bash
# สร้าง secret จาก .env.production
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

## Step 6: ลงทะเบียน VM ใน cPanel

```bash
# หลัง deploy ล็อกอินเป็น admin แล้วเพิ่ม users และ VM ownership ใน DB
psql -h 10.0.20.46 -U cpanel -d cpanel_db << 'EOSQL'
-- เพิ่ม user
INSERT INTO users (email, name, password_hash, role, proxmox_username)
VALUES (
  'user@nuol.edu.la',             -- ❗ เปลี่ยน
  'User Name',
  '\$2b\$12\$HASH',               -- ❗ bcrypt hash ของ password
  'user',
  'proxmox_username'               -- ❗ Proxmox username
);

-- Assign VM ให้ user
INSERT INTO vm_ownership (vmid, node, vm_name, owner_id)
SELECT 201, 'pve-node-01', 'dev-server',
       (SELECT id FROM users WHERE email = 'user@nuol.edu.la');
EOSQL
```

## Step 7: ตั้งค่า Cron สำหรับ Billing

```bash
# สร้าง Cron Job ใน K8s เพื่อ poll Proxmox RRD ทุกชั่วโมง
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
            image: registry.nuol.edu.la/nuol-cpanel:v1.0   # ❗
            command: ["node", "scripts/collect-usage.js"]
            envFrom:
            - secretRef:
                name: cpanel-env
          restartPolicy: OnFailure
EOF
```

## ✅ ตรวจสอบ

```bash
# ดู pods
kubectl get pods -n cpanel

# ดู logs
kubectl logs -n cpanel deploy/cpanel

# ทดสอบ login
curl -X POST https://panel.nuol.edu.la/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@nuol.edu.la","password":"YOUR_ADMIN_PASSWORD"}'

# ดู database
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "SELECT email, role FROM users;"
```

## ❗ ค่าที่ต้องเปลี่ยนทุกจุด

| ที่ | ค่า | หมายเหตุ |
|----|-----|---------|
| `.env.production` | `PROXMOX_HOST` | Proxmox cluster VIP |
| `.env.production` | `PROXMOX_TOKEN_ID` | จาก pveum token add |
| `.env.production` | `PROXMOX_TOKEN_SECRET` | จาก pveum token add |
| `.env.production` | `DATABASE_URL` | ใส่ password Panel-db จริง |
| `.env.production` | `JWT_SECRET` | random 32+ chars |
| `.env.production` | `NEXT_PUBLIC_APP_URL` | domain จริง |
| DB | admin email/password | hash ด้วย bcrypt |
| K8s | image registry | ตั้ง registry จริง |
| K8s | `panel.nuol.edu.la` | domain จริง |
