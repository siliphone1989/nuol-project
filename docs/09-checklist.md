# 09 — Checklist ก่อน Go-Live

## Phase 1: Infrastructure

- [ ] DNS servers (dns1 / dns2) ทดสอบ resolve ได้ทุก hostname
- [ ] ทุก VM มี /etc/resolv.conf ชี้ไปที่ 10.0.21.53, 10.0.21.54
- [ ] Firewall (ufw) เปิดเฉพาะ port ที่จำเป็น
- [ ] NTP sync ทุก VM (`timedatectl status` → synchronized: yes)
- [ ] SSH key-based auth เท่านั้น (ปิด password login)

## Phase 2: Database

- [ ] ทุก PostgreSQL VM listen บน IP ที่ถูกต้อง
- [ ] pg_hba.conf เปิดเฉพาะ subnet ที่ต้องการ
- [ ] ทดสอบ connect จาก K8s node ไปแต่ละ DB
- [ ] Backup cron ทำงาน (`/etc/cron.daily/pg-backup`)
- [ ] Panel-db มี schema ครบ (`\dt` ใน psql)

## Phase 3: Kubernetes

- [ ] `kubectl get nodes` — ทุก node STATUS=Ready
- [ ] `kubectl get pods -A` — ไม่มี pod ค้าง CrashLoopBackOff
- [ ] MetalLB pool ตั้งค่าแล้ว — `kubectl get ipaddresspools -n metallb-system`
- [ ] cert-manager ClusterIssuer สร้างแล้ว
- [ ] Ingress NGINX ได้รับ External IP จาก MetalLB
- [ ] Longhorn StorageClass = default
- [ ] kube-vip VIP (10.0.21.100) ตอบสนอง

## Phase 4: Services บน K8s

- [ ] N8N เข้าได้ที่ https://n8n.nuol.edu.la
- [ ] Moodle เข้าได้ที่ https://moodle.nuol.edu.la
- [ ] Keycloak เข้าได้ที่ https://keycloak.nuol.edu.la
- [ ] Grafana เข้าได้ที่ https://grafana.nuol.edu.la
- [ ] Jaeger เข้าได้ที่ https://jaeger.nuol.edu.la
- [ ] Keycloak realm `nuol` สร้างแล้ว
- [ ] Keycloak realm `nro` (foreign) สร้างแล้ว

## Phase 5: Radius / WiFi

- [ ] FreeRADIUS ทดสอบ auth ด้วย `radtest`
- [ ] HA VIP 10.0.71.20 ตอบสนอง
- [ ] Keepalived failover ทดสอบแล้ว (stop radius1 → VIP ย้ายไป radius2)
- [ ] EAP-TLS certificate ถูกต้อง (ไม่ expired)
- [ ] AP ทดสอบ connect ได้ผ่าน VIP

## Phase 6: Edge Proxy

- [ ] HAProxy HA VIP 10.0.70.100 ตอบสนอง
- [ ] Keepalived failover ทดสอบแล้ว
- [ ] HTTPS certificate ถูกต้อง (ไม่ expired)
- [ ] ทุก subdomain route ถูกต้อง

## Phase 7: cPanel

- [ ] Login page เข้าได้ที่ https://panel.nuol.edu.la
- [ ] Admin login ด้วย admin@nuol.edu.la
- [ ] Admin Dashboard แสดงทุก node
- [ ] All Servers page แสดงทุก VM ครบ
- [ ] Billing page แสดง invoice ถูกต้อง
- [ ] Proxmox API token ทำงาน (VMs status update)

## Phase 8: Backup

- [ ] PBS datastore สร้างแล้ว
- [ ] Proxmox PVE เพิ่ม PBS เป็น storage แล้ว
- [ ] Backup schedule ทำงานอัตโนมัติ
- [ ] ทดสอบ restore VM อย่างน้อย 1 ครั้ง

## Phase 9: Monitoring

- [ ] Prometheus scraping ทุก node
- [ ] Grafana dashboard แสดง cluster metrics
- [ ] Alert rules ตั้งค่าแล้ว (disk > 80%, RAM > 90%)
- [ ] Jaeger traces จาก services เข้ามา

---

## Passwords / Secrets Reference

> **⚠️ เก็บไฟล์นี้ใน Password Manager หรือ Vault — ห้าม commit ลง git**

สร้างไฟล์ `/root/nuol-secrets.txt` บน bastion host:

```
DNS:
  pdns_password=
  pdns_api_key=

Databases:
  NUOL-db:    nuol_user / 
  N8n-db:     n8n / 
  keycloak-db: keycloak / 
  NRO-db:     nro_user / 
  Moodle-db:  moodle / 
  Panel-db:   cpanel / 

Radius:
  radius_db_pass=
  radius_ap_secret=
  eduroam_nro_secret=
  keepalived_pass=

K8s:
  redis_password=
  n8n_admin_pass=
  n8n_db_pass=
  n8n_encryption_key=
  moodle_admin_pass=
  moodle_db_pass=
  grafana_admin_pass=

Keycloak:
  admin_pass=
  keycloak_db_pass=

Edge Proxy:
  haproxy_stats_pass=
  keepalived_edge_pass=

Portal:
  simplesaml_admin_pass=
  simplesaml_secret_salt=

PBS:
  pbs_user_pass=
  pbs_token_secret=
  minio_root_pass=

cPanel:
  admin_email=
  admin_password=
  jwt_secret=
  proxmox_token_id=
  proxmox_token_secret=
  cpanel_db_pass=
```

---

## Quick Commands (ใช้บ่อย)

```bash
# ดู cluster health
kubectl get nodes && kubectl get pods -A | grep -v Running

# ดู cert expiry
kubectl get certificates -A
echo | openssl s_client -connect panel.nuol.edu.la:443 2>/dev/null | openssl x509 -noout -dates

# restart deployment
kubectl rollout restart deploy/cpanel -n cpanel

# ดู HAProxy status
echo "show stat" | socat stdio /run/haproxy/admin.sock | awk -F, '{print $1,$2,$18}'

# ดู Radius log
tail -100f /var/log/freeradius/radius.log

# ดู Keepalived status
systemctl status keepalived && ip addr show ens18

# Postgres health
psql -h 10.0.20.46 -U cpanel -d cpanel_db -c "SELECT count(*) FROM users;"
```
