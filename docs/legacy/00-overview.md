# NUOL Cloud Infrastructure — Installation Overview

## Network Layout

| Subnet | VLAN | Purpose |
|--------|------|---------|
| 10.0.20.0/24 | VLAN 20 | Databases |
| 10.0.21.0/24 | VLAN 21 | Kubernetes / Core |
| 10.0.70.0/24 | VLAN 70 | Edge / Portal |
| 10.0.71.0/24 | VLAN 71 | Radius / WiFi |
| 10.0.80.0/24 | VLAN 80 | Backup |

---

## VM Inventory

| VM Name | IP | Role |
|---------|----|------|
| dns1-Server | 10.0.21.53/24 | PowerDNS Primary |
| dns2-Server | 10.0.21.54/24 | PowerDNS Secondary |
| k8s-cp1 | 10.0.21.11/24 | K8s Control Plane |
| k8s-cp2 | 10.0.21.12/24 | K8s Control Plane |
| k8s-cp3 | 10.0.21.13/24 | K8s Control Plane |
| k8s-w1 | 10.0.21.21/24 | K8s Worker |
| k8s-w2 | 10.0.21.22/24 | K8s Worker |
| k8s-w3 | 10.0.21.23/24 | K8s Worker |
| NUOL-db | 10.0.20.41/24 | PostgreSQL — nuol_db, radius |
| N8n-db | 10.0.20.42/24 | PostgreSQL — n8n |
| keycloak-db | 10.0.20.43/24 | PostgreSQL — keycloak |
| NRO-db | 10.0.20.44/24 | PostgreSQL — nro_db |
| Moodle-db | 10.0.20.45/24 | PostgreSQL — moodle |
| Panel-db | 10.0.20.46/24 | PostgreSQL — cpanel_db |
| radius1 | 10.0.71.11/24 | FreeRADIUS Primary (MASTER) |
| radius2 | 10.0.71.12/24 | FreeRADIUS Secondary (BACKUP) |
| edge-proxy1 | 10.0.70.11/24 | HAProxy MASTER |
| edge-proxy2 | 10.0.70.12/24 | HAProxy BACKUP |
| Portal-Server | 10.0.70.21/24 | SimpleSAMLphp + Let's Wi-Fi CAT |
| pbs-server | 10.0.80.11/24 | Proxmox Backup Server + MinIO |

---

## Virtual IPs (HA)

| Name | IP | Tool | ใช้โดย |
|------|----|------|--------|
| k8s-VIP | 10.0.21.100 | kube-vip | K8s API endpoint |
| MetalLB Pool | 10.0.21.200–220 | MetalLB | Ingress NGINX External IP |
| HA-Edge-VIP | 10.0.70.100 | Keepalived | DNS A record ทุก subdomain |
| HA-Radius-VIP | 10.0.71.20 | Keepalived | Access Point → RADIUS |

---

## Services บน K8s (Ingress NGINX)

| Service | URL | Namespace |
|---------|-----|-----------|
| N8N | https://n8n.nuol.edu.la | n8n |
| Moodle | https://moodle.nuol.edu.la | moodle |
| Keycloak | https://keycloak.nuol.edu.la | keycloak |
| Grafana | https://grafana.nuol.edu.la | monitoring |
| Jaeger | https://jaeger.nuol.edu.la | observability |
| cPanel | https://panel.nuol.edu.la | cpanel |

---

## Installation Order

```
1. docs/01  dns1-Server, dns2-Server          ← DNS ต้องพร้อมก่อนทุกอย่าง
2. docs/02  NUOL-db, N8n-db, keycloak-db,
            NRO-db, Moodle-db, Panel-db       ← DB พร้อมก่อน services
3. docs/03  radius1, radius2                  ← ต้องการ NUOL-db
4. docs/04  k8s-cp1/2/3 + k8s-w1/2/3         ← K8s cluster + services ทั้งหมด
5. docs/05  edge-proxy1, edge-proxy2          ← ต้องการ MetalLB IP จาก docs/04
6. docs/06  Portal-Server + Keycloak          ← ต้องการ K8s + NUOL-db
7. docs/07  pbs-server                        ← ทำได้ตั้งแต่ต้น (independent)
8. docs/08  cPanel deploy (บน K8s)            ← ต้องการ Panel-db + K8s
9. docs/09  Go-Live Checklist
```

---

## รูปแบบการใช้คู่มือ

ทุกไฟล์ docs/01–08 ใช้รูปแบบเดียวกัน:

1. **`⚙️ กำหนดค่าก่อนเริ่ม`** — รันบล็อกนี้ก่อนเสมอ สร้าง `/root/xxx-vars.env` ด้วยรหัสผ่านสุ่มอัตโนมัติ
2. **`📍 รันบน: ชื่อ VM (IP)`** — ทุก code block ระบุว่าต้องรันบนเครื่องไหน
3. **`✅ echo`** — ทุก step มี confirmation echo
4. **`✅ ตรวจสอบ`** — section สุดท้ายของแต่ละไฟล์ รันหลัง install เสร็จ
5. **`❗ สรุปค่าที่ต้องบันทึก`** — รายการ secrets ทั้งหมดของ service นั้น

### Pattern การใช้ตัวแปร

```bash
# Step แรกของทุก guide: สร้างไฟล์ secrets
cat > /root/xxx-vars.env << EOF
VAR1="$(openssl rand -base64 24)"
VAR2="$(openssl rand -hex 16)"
EOF
chmod 600 /root/xxx-vars.env

# ทุก Step ถัดไป: source ก่อนรัน
source /root/xxx-vars.env
# จากนั้นใช้ ${VAR1} ${VAR2} ในคำสั่งต่างๆ
```

---

## Base OS

- ทุก VM ใช้ **Ubuntu 22.04 LTS** (ยกเว้น pbs-server ใช้ Debian 12 / PBS ISO)
- Kernel: 5.15 LTS หรือใหม่กว่า
- ภาษา: `en_US.UTF-8`, timezone: `Asia/Vientiane`

### ตั้งค่า base ทุก VM หลัง install (ทำก่อน Step อื่น)

```bash
timedatectl set-timezone Asia/Vientiane
timedatectl set-ntp true

# SSH hardening
sed -i 's/#PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config
systemctl restart sshd

apt update && apt upgrade -y
apt install -y curl wget git vim htop ufw
```

---

→ เริ่มต้นด้วย [docs/01-dns-servers.md](01-dns-servers.md)
