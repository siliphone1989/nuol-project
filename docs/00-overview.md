# NUOL Cloud Infrastructure — Installation Overview

## Network Layout

| Subnet | VLAN | Purpose |
|--------|------|---------|
| 10.0.20.0/24 | VLAN 20 | Databases |
| 10.0.21.0/24 | VLAN 21 | Kubernetes / Core |
| 10.0.70.0/24 | VLAN 70 | Edge / Portal |
| 10.0.71.0/24 | VLAN 71 | Radius / WiFi |
| 10.0.80.0/24 | VLAN 80 | Backup |

## VM Inventory

| VM Name | IP | Role |
|---------|----|------|
| k8s-cp1 | 10.0.21.11/24 | K8s Control Plane + Services |
| k8s-cp2 | 10.0.21.12/24 | K8s Control Plane |
| k8s-cp3 | 10.0.21.13/24 | K8s Control Plane |
| k8s-w1  | 10.0.21.21/24 | K8s Worker |
| k8s-w2  | 10.0.21.22/24 | K8s Worker |
| k8s-w3  | 10.0.21.23/24 | K8s Worker |
| radius1 | 10.0.71.11/24 | FreeRADIUS Primary |
| radius2 | 10.0.71.12/24 | FreeRADIUS Secondary |
| NUOL-db | 10.0.20.41/24 | PostgreSQL — nuol.edu.la |
| N8n-db  | 10.0.20.42/24 | PostgreSQL — N8N |
| keycloak-db | 10.0.20.43/24 | PostgreSQL — Keycloak |
| NRO-db  | 10.0.20.44/24 | PostgreSQL — Foreign clients |
| Moodle-db | 10.0.20.45/24 | PostgreSQL — Moodle |
| Panel-db | 10.0.20.46/24 | PostgreSQL — cPanel |
| edge-proxy1 | 10.0.70.11/24 | HAProxy Active |
| edge-proxy2 | 10.0.70.12/24 | HAProxy Active |
| pbs-server | 10.0.80.11/24 | Proxmox Backup Server |
| Portal-Server | 10.0.70.21/24 | Let's Wi-Fi / Eduroam |
| dns1-Server | 10.0.21.53/24 | PowerDNS Primary |
| dns2-Server | 10.0.21.54/24 | PowerDNS Secondary |

## Virtual IPs

| Name | IP | Tool |
|------|----|------|
| k8s-VIP | 10.0.21.100 | kube-vip |
| MetalLB Pool | 10.0.21.200–220 | MetalLB |
| HA-Edge-VIP | 10.0.70.100 | Keepalived |
| HA-Radius-VIP | 10.0.71.20 | Keepalived |

## Installation Order

```
1. dns1-Server / dns2-Server       ← DNS ต้องพร้อมก่อน
2. NUOL-db / N8n-db / keycloak-db / NRO-db / Moodle-db / Panel-db
3. radius1 / radius2
4. k8s-cp1 / k8s-cp2 / k8s-cp3    ← Control plane
5. k8s-w1 / k8s-w2 / k8s-w3       ← Workers
6. edge-proxy1 / edge-proxy2
7. Portal-Server
8. pbs-server
9. Deploy cPanel (Panel-db ต้องพร้อมแล้ว)
```

## สรุป: รันคำสั่งบน VM ไหน

> **หลักการ:** command ที่สร้าง VM รันบน Proxmox node, command ที่ config service รันบน VM นั้น

| คู่มือ | Command ที่รันบน Proxmox node | Command ที่รันใน VM |
|--------|-------------------------------|---------------------|
| 01 — DNS | `pvesh create` (สร้าง VM) | dns1-Server (10.0.21.53), dns2-Server (10.0.21.54) |
| 02 — DB | `pvesh create` (สร้าง VM) | VM แต่ละตัว (10.0.20.41–46) |
| 03 — Radius | `pvesh create` (สร้าง VM) | radius1 (10.0.71.11), radius2 (10.0.71.12) |
| 04 — K8s | `pvesh create` (สร้าง VM) | k8s-cp1 (init), cp2/cp3/w1/w2/w3 (join) |
| 05 — Edge Proxy | `pvesh create` (สร้าง VM) | edge-proxy1 (10.0.70.11), edge-proxy2 (10.0.70.12) |
| 06 — Portal | `pvesh create` (สร้าง VM) | Portal-Server (10.0.70.21); Keycloak บน k8s-cp1 |
| 07 — PBS | `pvesh create` (สร้าง VM) | pbs-server (10.0.80.11); Proxmox storage บน pve-node |
| 08 — cPanel | — | k8s-cp1 (build/deploy); Panel-db (schema import) |

> ทุกไฟล์คู่มือ 01–08 มี label **📍 รันบน:** บอกชื่อ VM และ IP ก่อนทุก code block

## Base OS

ทุก VM ใช้ **Ubuntu 22.04 LTS** (หรือ Debian 12)

### ❗ ค่าที่ต้องเปลี่ยนก่อนติดตั้ง

| ตัวแปร | ค่าตัวอย่าง | ต้องเปลี่ยนเป็น |
|--------|------------|----------------|
| `YOUR_DOMAIN` | `nuol.edu.la` | โดเมนจริง |
| `YOUR_PROXMOX_HOST` | `10.0.21.11` | IP Proxmox จริง |
| `DB_PASSWORD` | `changeme123` | รหัสผ่านแข็งแรง |
| `RADIUS_SECRET` | `radiussecret` | secret ระหว่าง AP กับ RADIUS |
| `JWT_SECRET` | `change-me-jwt` | random string 32+ ตัว |
| `KEYCLOAK_ADMIN_PASS` | `admin` | รหัสผ่าน Keycloak admin |
| `MOODLE_ADMIN_PASS` | `admin` | รหัสผ่าน Moodle admin |

---
→ ดูรายละเอียดแต่ละ VM ใน docs/01 ถึง docs/09
