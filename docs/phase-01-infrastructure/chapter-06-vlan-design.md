# Phase 1 · Chapter 6 — VLAN Design

ผัง VLAN มาตรฐานของ OHEIF-LAOS — ทุก Phase ถัดจากนี้อ้างอิงตารางนี้
กติกา IP: **VLAN NN → 10.0.NN.0/24** (จำง่าย ตรวจง่าย)

## VLAN Table

```
VLAN 10   Management
VLAN 20   Server
VLAN 30   Storage
VLAN 40   Kubernetes
VLAN 50   WiFi
VLAN 60   eduroam
VLAN 70   DMZ
VLAN 80   Monitoring
VLAN 90   Backup
```

| VLAN | ชื่อ | Subnet | Gateway | ใช้สำหรับ |
|------|------|--------|---------|-----------|
| 10 | Management | 10.0.10.0/24 | 10.0.10.1 | BMC, switch mgmt, PVE mgmt, jump host, NUT |
| 20 | Server | 10.0.20.0/24 | 10.0.20.1 | VM ทั่วไป: DNS, CA, LDAP, DB, Keycloak, Shibboleth, FreeRADIUS |
| 30 | Storage | 10.0.30.0/24 | — (L2 only) | Ceph public + cluster network |
| 40 | Kubernetes | 10.0.40.0/24 | 10.0.40.1 | K8s nodes, API VIP, MetalLB pool |
| 50 | WiFi | 10.0.50.0/24 | 10.0.50.1 | Client SSID **NUOL-WiFi** (DHCP) |
| 60 | eduroam | 10.0.60.0/24 | 10.0.60.1 | Client SSID **eduroam** (DHCP, แยกจาก 50 เด็ดขาด) |
| 70 | DMZ | 10.0.70.0/24 | 10.0.70.1 (FW) | Edge LB (HAProxy/Keepalived), reverse proxy หันหน้า internet |
| 80 | Monitoring | 10.0.80.0/24 | 10.0.80.1 | Prometheus targets/exporters, syslog (ถ้าแยกออกนอก K8s) |
| 90 | Backup | 10.0.90.0/24 | 10.0.90.1 | PBS, backup target (Velero/Longhorn/pgBackRest S3) |

## IP Allocation ภายใน subnet (ทุก VLAN)

| ช่วง | ใช้สำหรับ |
|------|-----------|
| .1 | Gateway (SVI หรือ firewall) |
| .2–.9 | Network equipment |
| .10–.99 | Static — servers / VMs |
| .100–.199 | VIP / MetalLB / LB pool |
| .200–.254 | DHCP (เฉพาะ VLAN 50, 60) |

## Static IP Assignment หลัก (จองล่วงหน้า)

| IP | เครื่อง / VIP |
|----|----------------|
| 10.0.10.10 | nuol-mgmt01 (jump host, NUT) |
| 10.0.10.11–13 | nuol-pve01–03 (PVE mgmt) |
| 10.0.10.21–24 | BMC pve01–03, pbs01 |
| 10.0.20.11–12 | nuol-dns01–02 |
| 10.0.20.15 | nuol-ca01 (Intermediate CA) |
| 10.0.20.21–22 | nuol-ldap01–02 |
| 10.0.20.25 | nuol-idp01 (Shibboleth) |
| 10.0.20.31–32 | nuol-rad01–02 |
| 10.0.20.35 | Keycloak (ถ้าอยู่นอก K8s) / reserved |
| 10.0.20.41–49 | nuol-db01–NN (PostgreSQL) |
| 10.0.20.100 | RADIUS VIP (Keepalived) |
| 10.0.30.11–13 | pve01–03 (Ceph) |
| 10.0.40.11–13 | nuol-k8s-cp01–03 |
| 10.0.40.21–29 | nuol-k8s-w01–NN |
| 10.0.40.100 | K8s API VIP (kube-vip) |
| 10.0.40.101–150 | MetalLB pool |
| 10.0.70.11–12 | nuol-lb01–02 (HAProxy) |
| 10.0.70.100 | Edge VIP (Keepalived) — public DNS ชี้มาที่นี่ (ผ่าน NAT) |
| 10.0.90.11 | nuol-pbs01 |
| 10.0.90.21 | S3/MinIO backup target |

## Inter-VLAN Flow Matrix (default deny — เปิดเฉพาะนี้)

| จาก | ไป | Port | เหตุผล |
|------|----|------|--------|
| ทุก VLAN | 20 (dns01/02) | 53/udp,tcp | DNS |
| 50, 60 | 20 (RADIUS VIP) | 1812,1813/udp | WiFi auth |
| 70 (LB) | 40 (MetalLB pool) | 80,443 | Ingress backend |
| 40 | 20 (DB, LDAP, Keycloak) | 5432, 389/636, 8443 | App → identity/DB |
| 80 | 10,20,40,70,90 | 9100, exporter ports | Scrape metrics |
| 20,40 | 90 | 8007, 9000 | Backup ไป PBS / S3 |
| 10 (jump) | ทุก VLAN | 22 | Admin SSH |
| WAN | 70 (Edge VIP) | 80,443 | Public web |
| WAN (eduroam FLR) | 20 (RADIUS VIP) | 1812,1813/udp | eduroam roaming |

> **ข้อบังคับ:** VLAN 50 (NUOL-WiFi) กับ VLAN 60 (eduroam) ห้ามคุยกันเอง
> และห้ามเข้า VLAN 10/30/90 ทุกกรณี — client แขก eduroam ได้แค่ internet + DNS

---

## ✅ Checklist ปิด Chapter 6 (และปิด Phase 1)

- [ ] สร้าง VLAN 10–90 บน core switch + trunk ครบทุก uplink
- [ ] SVI/gateway ตามตาราง, DHCP เฉพาะ VLAN 50/60
- [ ] Flow matrix ตั้งเป็น ACL/firewall rule แล้ว — ทดสอบ default deny จริง
- [ ] จอง static IP ตามตารางในระบบ IPAM (หรือไฟล์ `docs/evidence/ipam.md`)
- [ ] ทดสอบ: client VLAN 50 ping VLAN 60 ไม่ได้, ping 8.8.8.8 ได้

→ ต่อไป: [Phase 2 — DNS](../phase-02-dns/README.md)
