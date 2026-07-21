# Phase 1 · Chapter 6 — VLAN Design

ຜັງ VLAN ມາດຕະຖານຂອງ OHEIF-LAOS — ທຸກ Phase ຖັດຈາກນີ້ອ້າງອີງຕາຕະລາງນີ້
ກົດ IP: **VLAN NN → 10.0.NN.0/24** (ຈື່ງ່າຍ ກວດງ່າຍ)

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

| VLAN | ຊື່ | Subnet | Gateway | ໃຊ້ສຳລັບ |
|------|------|--------|---------|-----------|
| 10 | Management | 10.0.10.0/24 | 10.0.10.1 | BMC, switch mgmt, PVE mgmt, jump host, NUT |
| 20 | Server | 10.0.20.0/24 | 10.0.20.1 | VM ທົ່ວໄປ: DNS, CA, LDAP, DB, Keycloak, Shibboleth, FreeRADIUS |
| 30 | Storage | 10.0.30.0/24 | — (L2 only) | Ceph public + cluster network |
| 40 | Kubernetes | 10.0.40.0/24 | 10.0.40.1 | K8s nodes, API VIP, MetalLB pool |
| 50 | WiFi | 10.0.50.0/24 | 10.0.50.1 | Client SSID **NUOL-WiFi** (DHCP) |
| 60 | eduroam | 10.0.60.0/24 | 10.0.60.1 | Client SSID **eduroam** (DHCP, ແຍກຈາກ 50 ເດັດຂາດ) |
| 70 | DMZ | 10.0.70.0/24 | 10.0.70.1 (FW) | Edge LB (HAProxy/Keepalived), reverse proxy ຫັນໜ້າ internet |
| 80 | Monitoring | 10.0.80.0/24 | 10.0.80.1 | Prometheus targets/exporters, syslog (ຖ້າແຍກອອກນອກ K8s) |
| 90 | Backup | 10.0.90.0/24 | 10.0.90.1 | PBS, backup target (Velero/Longhorn/pgBackRest S3) |

## IP Allocation ພາຍໃນ subnet (ທຸກ VLAN)

| ຊ່ວງ | ໃຊ້ສຳລັບ |
|------|-----------|
| .1 | Gateway (SVI ຫຼື firewall) |
| .2–.9 | Network equipment |
| .10–.99 | Static — servers / VMs |
| .100–.199 | VIP / MetalLB / LB pool |
| .200–.254 | DHCP (ສະເພາະ VLAN 50, 60) |

## Static IP Assignment ຫຼັກ (ຈອງລ່ວງໜ້າ)

| IP | ເຄື່ອງ / VIP |
|----|----------------|
| 10.0.10.10 | nuol-mgmt01 (jump host, NUT) |
| 10.0.10.11–13 | nuol-pve01–03 (PVE mgmt) |
| 10.0.10.21–24 | BMC pve01–03, pbs01 |
| 10.0.20.11–12 | nuol-dns01–02 |
| 10.0.20.15 | nuol-ca01 (Intermediate CA) |
| 10.0.20.21–22 | nuol-ldap01–02 |
| 10.0.20.25 | nuol-idp01 (Shibboleth) |
| 10.0.20.31–32 | nuol-rad01–02 |
| 10.0.20.35 | Keycloak (ຖ້າຢູ່ນອກ K8s) / reserved |
| 10.0.20.41–49 | nuol-db01–NN (PostgreSQL) |
| 10.0.20.100 | RADIUS VIP (Keepalived) |
| 10.0.30.11–13 | pve01–03 (Ceph) |
| 10.0.40.11–13 | nuol-k8s-cp01–03 |
| 10.0.40.21–29 | nuol-k8s-w01–NN |
| 10.0.40.100 | K8s API VIP (kube-vip) |
| 10.0.40.101–150 | MetalLB pool |
| 10.0.70.11–12 | nuol-lb01–02 (HAProxy) |
| 10.0.70.100 | Edge VIP (Keepalived) — public DNS ຊີ້ມາທີ່ນີ້ (ຜ່ານ NAT) |
| 10.0.90.11 | nuol-pbs01 |
| 10.0.90.21 | S3/MinIO backup target |

## Inter-VLAN Flow Matrix (default deny — ເປີດສະເພາະນີ້)

| ຈາກ | ໄປ | Port | ເຫດຜົນ |
|------|----|------|--------|
| ທຸກ VLAN | 20 (dns01/02) | 53/udp,tcp | DNS |
| 50, 60 | 20 (RADIUS VIP) | 1812,1813/udp | WiFi auth |
| 70 (LB) | 40 (MetalLB pool) | 80,443 | Ingress backend |
| 40 | 20 (DB, LDAP, Keycloak) | 5432, 389/636, 8443 | App → identity/DB |
| 80 | 10,20,40,70,90 | 9100, exporter ports | Scrape metrics |
| 20,40 | 90 | 8007, 9000 | Backup ໄປ PBS / S3 |
| 10 (jump) | ທຸກ VLAN | 22 | Admin SSH |
| WAN | 70 (Edge VIP) | 80,443 | Public web |
| WAN (eduroam FLR) | 20 (RADIUS VIP) | 1812,1813/udp | eduroam roaming |

> **ຂໍ້ບັງຄັບ:** VLAN 50 (NUOL-WiFi) ກັບ VLAN 60 (eduroam) ຫ້າມລົມກັນເອງ
> ແລະ ຫ້າມເຂົ້າ VLAN 10/30/90 ທຸກກໍລະນີ — client ແຂກ eduroam ໄດ້ພຽງ internet + DNS

---

## ✅ Checklist ປິດ Chapter 6 (ແລະ ປິດ Phase 1)

- [ ] ສ້າງ VLAN 10–90 ເທິງ core switch + trunk ຄົບທຸກ uplink
- [ ] SVI/gateway ຕາມຕາຕະລາງ, DHCP ສະເພາະ VLAN 50/60
- [ ] Flow matrix ຕັ້ງເປັນ ACL/firewall rule ແລ້ວ — ທົດສອບ default deny ແທ້
- [ ] ຈອງ static IP ຕາມຕາຕະລາງໃນລະບົບ IPAM (ຫຼືໄຟລ໌ `docs/evidence/ipam.md`)
- [ ] ທົດສອບ: client VLAN 50 ping VLAN 60 ບໍ່ໄດ້, ping 8.8.8.8 ໄດ້

→ ຕໍ່ໄປ: [Phase 2 — DNS](../phase-02-dns/README.md)
