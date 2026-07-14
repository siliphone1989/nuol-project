# 09 — Checklist ก่อน Go-Live

ทำตามลำดับ — แต่ละ Phase ต้องผ่านก่อนไป Phase ถัดไป

---

## Phase 1: DNS + Base Network

> 📍 **รันบน: เครื่องใดก็ได้ในระบบ** (หรือ bastion)

```bash
# DNS resolution ทุก hostname
dig @10.0.21.53 panel.nuol.edu.la A +short      # ต้องได้ 10.0.70.100
dig @10.0.21.53 moodle.nuol.edu.la A +short     # ต้องได้ 10.0.70.100
dig @10.0.21.53 keycloak.nuol.edu.la A +short   # ต้องได้ 10.0.70.100
dig @10.0.21.53 wifi.nuol.edu.la A +short       # ต้องได้ 10.0.70.21
dig @10.0.21.54 nuol.edu.la SOA +short          # ต้อง zone transfer มา dns2 แล้ว
```

- [ ] `dig @10.0.21.53` ทุก hostname ได้ IP ถูกต้อง
- [ ] `dig @10.0.21.54` (dns2) resolve ได้เช่นกัน
- [ ] ทุก VM มี `/etc/resolv.conf` หรือ netplan ชี้ไปที่ `10.0.21.53` และ `10.0.21.54`
- [ ] NTP sync ทุก VM

```bash
# ตรวจ NTP (รันบนแต่ละ VM)
timedatectl status | grep "synchronized"
# ต้องเห็น: System clock synchronized: yes
```

- [ ] SSH key-based auth เท่านั้น (ปิด password login)

```bash
grep "PasswordAuthentication no" /etc/ssh/sshd_config
```

---

## Phase 2: Databases

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
apt install -y postgresql-client 2>/dev/null

# ทดสอบ connect ทุก DB
psql -h 10.0.20.41 -U nuol_user  -d nuol_db   -c "SELECT version();" -t
psql -h 10.0.20.42 -U n8n        -d n8n        -c "SELECT version();" -t
psql -h 10.0.20.43 -U keycloak   -d keycloak   -c "SELECT version();" -t
psql -h 10.0.20.44 -U nro_user   -d nro_db     -c "SELECT version();" -t
psql -h 10.0.20.45 -U moodle     -d moodle     -c "SELECT version();" -t
psql -h 10.0.20.46 -U cpanel     -d cpanel_db  -c "SELECT version();" -t
# ต้องได้ 6 บรรทัด: PostgreSQL 16.x...
```

- [ ] Connect ได้ทุก DB VM จาก k8s-cp1
- [ ] FreeRADIUS schema import แล้ว (NUOL-db)
- [ ] cPanel schema import แล้ว (Panel-db)
- [ ] pg_hba.conf อนุญาตเฉพาะ subnet ที่จำเป็น

---

## Phase 3: Kubernetes Cluster

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
# Node status
kubectl get nodes -o wide
# ต้องเห็น: 3 control-plane + 3 workers STATUS=Ready

# Pod status
kubectl get pods -A | grep -v Running | grep -v Completed
# ต้องไม่มี pod ค้าง

# MetalLB
kubectl get ipaddresspools -n metallb-system
kubectl get l2advertisements -n metallb-system

# cert-manager
kubectl get clusterissuers
# ต้องเห็น letsencrypt-prod READY=True

# Ingress NGINX
kubectl get svc -n ingress-nginx
# ต้องมี External IP ในช่วง 10.0.21.200-220

# kube-vip
ping -c 2 10.0.21.100
# ต้องตอบสนอง
```

- [ ] ทุก node `STATUS=Ready`
- [ ] ไม่มี pod ค้าง `CrashLoopBackOff` หรือ `Error`
- [ ] MetalLB pool `10.0.21.200-220` ตั้งค่าแล้ว
- [ ] `letsencrypt-prod` ClusterIssuer `READY=True`
- [ ] Ingress NGINX ได้รับ External IP
- [ ] kube-vip VIP `10.0.21.100` ตอบสนอง
- [ ] Longhorn StorageClass เป็น default

```bash
kubectl get storageclass
# ต้องมี longhorn (default)
```

---

## Phase 4: Services บน K8s

> 📍 **รันบน: bastion หรือ k8s-cp1**

```bash
DOMAIN="nuol.edu.la"

for svc in n8n moodle keycloak grafana jaeger; do
  code=$(curl -sk "https://${svc}.${DOMAIN}/" -o /dev/null -w "%{http_code}")
  echo "${svc}.${DOMAIN}: HTTP ${code}"
done
# ต้องได้ 200 หรือ 302 ทุกตัว
```

- [ ] N8N `https://n8n.nuol.edu.la` — เข้าได้
- [ ] Moodle `https://moodle.nuol.edu.la` — เข้าได้
- [ ] Keycloak `https://keycloak.nuol.edu.la` — เข้าได้
- [ ] Grafana `https://grafana.nuol.edu.la` — เข้าได้
- [ ] Jaeger `https://jaeger.nuol.edu.la` — เข้าได้
- [ ] Keycloak realm `nuol` สร้างแล้ว
- [ ] Keycloak SAML client สำหรับ SimpleSAMLphp สร้างแล้ว

```bash
# ตรวจ cert expiry
for svc in n8n moodle keycloak grafana jaeger panel; do
  expiry=$(echo | openssl s_client -connect "${svc}.${DOMAIN}:443" 2>/dev/null \
    | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  echo "${svc}: expires ${expiry}"
done
```

- [ ] ทุก TLS certificate ไม่ expired และมีอายุ > 30 วัน

---

## Phase 5: Radius / WiFi

> 📍 **รันบน: `radius1` (10.0.71.11)**

```bash
source /root/radius-vars.env

# ทดสอบ auth ผ่าน HA VIP
radtest testuser testpass123 10.0.71.20 0 ${RADIUS_AP_SECRET}
# ต้องได้: Received Access-Accept

# VIP อยู่บน radius1
ip addr show ens18 | grep 10.0.71.20

# ทดสอบ failover
echo "--- ทดสอบ failover ---"
systemctl stop freeradius
sleep 5
ssh root@10.0.71.12 "ip addr show ens18 | grep 10.0.71.20"
# ต้องเห็น VIP ย้ายไป radius2
systemctl start freeradius
sleep 3
ip addr show ens18 | grep 10.0.71.20
# VIP กลับมาที่ radius1

# EAP cert expiry
openssl x509 -in /etc/freeradius/3.0/certs/server.pem -noout -enddate
```

- [ ] `radtest` ได้ `Access-Accept`
- [ ] HA VIP `10.0.71.20` active
- [ ] Keepalived failover ทดสอบแล้ว
- [ ] EAP-TLS certificate ไม่ expired (อายุ 5 ปี)
- [ ] AP ทดสอบ connect ผ่าน VIP ได้

---

## Phase 6: Edge Proxy

> 📍 **รันบน: `edge-proxy1` (10.0.70.11)**

```bash
source /root/proxy-vars.env

# Backend status
echo "show stat" | socat stdio /run/haproxy/admin.sock \
  | awk -F, 'NR>1 && $1!="#" {print $1,$2,$18}' | column -t

# VIP active
ip addr show ens18 | grep 10.0.70.100

# ทดสอบ HTTPS routing
curl -sk "https://10.0.70.100/" -H "Host: panel.${DOMAIN}" \
  -o /dev/null -w "panel.${DOMAIN}: HTTP %{http_code}\n"
curl -sk "https://10.0.70.100/" -H "Host: moodle.${DOMAIN}" \
  -o /dev/null -w "moodle.${DOMAIN}: HTTP %{http_code}\n"

# ทดสอบ failover
echo "--- ทดสอบ failover ---"
systemctl stop haproxy
sleep 5
ssh root@10.0.70.12 "ip addr show ens18 | grep 10.0.70.100"
# ต้องเห็น VIP ย้ายไป proxy2
systemctl start haproxy

# HAProxy stats
curl -s "http://10.0.70.11:9090/stats" \
  -u "admin:${HAPROXY_STATS_PASS}" | grep -c "UP"
```

- [ ] HAProxy HA VIP `10.0.70.100` active
- [ ] Keepalived failover ทดสอบแล้ว
- [ ] HTTPS routing ถูกต้องทุก hostname
- [ ] HAProxy stats accessible
- [ ] TLS certificate sync ไป proxy2 แล้ว

---

## Phase 7: cPanel

> 📍 **รันบน: k8s-cp1 + bastion**

```bash
source /root/cpanel-vars.env

# Pod status
kubectl get pods -n cpanel

# ทดสอบ login
curl -s -X POST "https://panel.${DOMAIN}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"${ADMIN_PASS}\"}" \
  | jq .user.role
# ต้องได้: "admin"

# ทดสอบ nodes API
TOKEN=$(curl -s -X POST "https://panel.${DOMAIN}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"${ADMIN_PASS}\"}" \
  | jq -r .token)

curl -s "https://panel.${DOMAIN}/api/nodes" \
  -H "Authorization: Bearer ${TOKEN}" | jq .data[].node
```

- [ ] Login page `https://panel.nuol.edu.la` เข้าได้
- [ ] Login ด้วย admin@nuol.edu.la สำเร็จ
- [ ] Admin Dashboard แสดง node ทุกตัว
- [ ] Billing page แสดง invoices
- [ ] Proxmox API token ทำงาน (VMs status update ได้)
- [ ] Billing CronJob running

```bash
kubectl get cronjobs -n cpanel
```

---

## Phase 8: Backup

> 📍 **รันบน: `pbs-server` (10.0.80.11)**

```bash
source /root/pbs-vars.env

# PBS datastore
proxmox-backup-manager datastore show main
df -h ${BACKUP_MOUNT}

# MinIO
curl -s http://localhost:9000/minio/health/live && echo "MinIO OK"
docker exec minio mc ls local/
```

> 📍 **รันบน: Proxmox node** (pve-node-01)

```bash
pvesm status | grep pbs-backup
pvesh get /cluster/backup
```

- [ ] PBS datastore `main` สร้างแล้ว
- [ ] Proxmox PVE เพิ่ม PBS เป็น storage แล้ว
- [ ] Backup schedule `02:00` daily ตั้งค่าแล้ว
- [ ] MinIO bucket `longhorn` และ `db-backups` สร้างแล้ว
- [ ] ทดสอบ restore VM อย่างน้อย 1 ครั้ง (Proxmox Web UI)

---

## Phase 9: Monitoring

> 📍 **รันบน: k8s-cp1**

```bash
# Prometheus targets
kubectl port-forward -n monitoring svc/prometheus 9090:9090 &
sleep 2
curl -s http://localhost:9090/api/v1/targets | jq '.data.activeTargets | length'
kill %1

# Grafana
curl -sk "https://grafana.nuol.edu.la/api/health" | jq .database
# ต้องได้: "ok"
```

- [ ] Prometheus scraping ทุก node
- [ ] Grafana dashboard แสดง cluster metrics
- [ ] Alert rules ตั้งค่าแล้ว (disk > 80%, RAM > 90%)
- [ ] Jaeger traces จาก services เข้ามา

---

## Secrets Reference

> **⚠️ เก็บใน Password Manager — ห้าม commit ลง git**

ไฟล์ secrets อยู่บน bastion / k8s-cp1 ตามนี้:

| ไฟล์ | ที่อยู่ | ประกอบด้วย |
|------|---------|----------|
| `dns-vars.env` | dns1-Server `/root/` | PDNS_DB_PASS, PDNS_API_KEY, PDNS_ADMIN_SECRET |
| `db-secrets.env` | bastion/k8s-cp1 `/root/` | passwords ทุก DB (7 ตัว) |
| `radius-vars.env` | radius1 `/root/` | RADIUS_AP_SECRET, EAP_KEY_PASS, KEEPALIVED_RADIUS_PASS |
| `proxy-vars.env` | edge-proxy1 `/root/` | HAPROXY_STATS_PASS, KEEPALIVED_EDGE_PASS |
| `portal-vars.env` | portal-server `/root/` | SAML_ADMIN_PASS, SAML_SECRET_SALT, KEYCLOAK_ADMIN_PASS |
| `pbs-vars.env` | pbs-server `/root/` | PBS_BACKUP_USER_PASS, PBS_TOKEN_SECRET, MINIO_ROOT_PASS |
| `cpanel-vars.env` | k8s-cp1 `/root/` | PROXMOX_TOKEN_SECRET, JWT_SECRET, ADMIN_PASS |

---

## Quick Commands (ใช้บ่อย)

```bash
# ดู cluster health
kubectl get nodes && kubectl get pods -A | grep -Ev "Running|Completed"

# restart deployment
kubectl rollout restart deploy/cpanel -n cpanel

# ดู cert expiry (inline)
DOMAIN="nuol.edu.la"
for svc in panel moodle keycloak n8n grafana jaeger wifi; do
  echo -n "${svc}: "
  echo | openssl s_client -connect "${svc}.${DOMAIN}:443" 2>/dev/null \
    | openssl x509 -noout -enddate 2>/dev/null || echo "N/A"
done

# HAProxy status
echo "show stat" | socat stdio /run/haproxy/admin.sock \
  | awk -F, '{print $1,$2,$18}' | column -t

# Radius log
tail -50 /var/log/freeradius/radius.log

# Keepalived + VIP
systemctl status keepalived --no-pager && ip addr show ens18

# Postgres health check
psql -h 10.0.20.46 -U cpanel -d cpanel_db \
  -c "SELECT count(*) as users FROM users;"

# ดู billing ล่าสุด
psql -h 10.0.20.46 -U cpanel -d cpanel_db \
  -c "SELECT * FROM invoices ORDER BY created_at DESC LIMIT 5;"

# PBS backup tasks
proxmox-backup-manager task list --limit 10

# MinIO disk usage
docker exec minio mc du local/
```
