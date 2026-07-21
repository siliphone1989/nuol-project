# Phase 1 · Chapter 1 — Requirement

ຂໍ້ກຳນົດຂັ້ນຕໍ່າຂອງລະບົບທັງໝົດ ລວບລວມຈາກທຸກ Phase ທີ່ຕາມມາ
ໃຊ້ເປັນເກນຈັດຊື້ ແລະ ກວດຮັບ

## 1. Compute Requirement

ສະຫຼຸບຈາກບໍລິການທັງໝົດ (Proxmox + Ceph + K8s + Identity + Applications):

| ລາຍການ | ຂັ້ນຕໍ່າ | ແນະນຳ |
|--------|---------|--------|
| Proxmox node | 3 ເຄື່ອງ | 3–5 ເຄື່ອງ |
| CPU ຕໍ່ node | 16 cores | 24–32 cores |
| RAM ຕໍ່ node | 128 GB | 256 GB |
| OS disk ຕໍ່ node | 2× 480 GB SSD (RAID1) | 2× 960 GB NVMe |
| Ceph OSD ຕໍ່ node | 2× 2 TB SSD | 4× 4 TB NVMe |
| Backup server (PBS) | 1 ເຄື່ອງ, 8 cores / 32 GB / 20 TB HDD | + off-site replica |

> Ceph ຕ້ອງມີຢ່າງໜ້ອຍ 3 node (replica 3) — ຫ້າມຫຼຸດຕໍ່າກວ່ານີ້

## 2. Network Requirement

| ລາຍການ | ຂັ້ນຕໍ່າ |
|--------|---------|
| Core switch | L3, ຮອງຮັບ VLAN, LACP — 2 ໂຕ (stack/MLAG) |
| Uplink ຕໍ່ Proxmox node | 2× 10 GbE (LACP) ສຳລັບ VM traffic |
| Ceph network ຕໍ່ node | 2× 10 GbE ແຍກຈາກ VM traffic |
| Management | 1 GbE ຕໍ່ເຄື່ອງ + IPMI/iDRAC/iLO |
| Internet uplink | ≥ 200 Mbps, static public IP ≥ 8 ດວງ (/29) |
| Firewall | 2 ໂຕ HA (opensource: OPNsense/pfSense ຫຼື hardware ເດີມທີ່ມີ) |

## 3. Facility Requirement

| ລາຍການ | ຂໍ້ກຳນົດ |
|--------|-----------|
| Rack | 42U ຢ່າງໜ້ອຍ 1 ຕູ້ (ເບິ່ງ Chapter 3) |
| ໄຟຟ້າ | 2 ເຟສແຍກກັນ (A/B feed) ຖ້າເປັນໄປໄດ້ |
| UPS | ຮັບ load ເຕັມ rack ≥ 15 ນາທີ (ເບິ່ງ Chapter 4) |
| ເຄື່ອງປັບອາກາດ | ຮັກສາ 18–27 °C, ຄວາມຊຸ່ມ 40–60 % |
| Access control | ຫ້ອງ server ລັອກ + ບັນທຶກການເຂົ້າອອກ |

## 4. Software Requirement (ທັງໝົດ open source / free)

| ຊັ້ນ | Software |
|------|----------|
| Virtualization | Proxmox VE 8.x, Proxmox Backup Server 3.x |
| Storage | Ceph (ຜ່ານ PVE), Longhorn 1.7+ |
| OS | Ubuntu Server 24.04 LTS |
| Kubernetes | kubeadm v1.31+, containerd, Cilium/Calico, MetalLB |
| DNS | BIND 9.18+ |
| PKI | OpenSSL / step-ca |
| Identity | Keycloak 26+, OpenLDAP 2.6+, FreeRADIUS 3.2+, Shibboleth IdP 5+ |
| GitOps | ArgoCD 2.13+, Helm 3.16+ |
| Monitoring | kube-prometheus-stack, Loki, Tempo |
| Apps | Moodle, Nextcloud, GitLab CE, Wiki.js, Zammad |
| Security | Vault, OPA Gatekeeper |
| Backup | Velero, pgBackRest |

## 5. External Requirement

- ໂດເມນ `nuol.edu.la` ແລະ ສິດແກ້ public DNS (ຫຼື delegate ມາທີ່ Phase 2)
- Google Workspace for Education tenant (ສຳລັບ Phase 10)
- ຕິດຕໍ່ NREN/ໜ່ວຍງານປະສານ eduroam & eduGAIN ລະດັບປະເທດ/ພາກພື້ນ
  (ເລີ່ມເລື່ອງແຕ່ຫົວທີ — ຂະບວນການສະໝັກໃຊ້ເວລາຫຼາຍເດືອນ)

## 6. Team Requirement

| ບົດບາດ | ຈຳນວນຂັ້ນຕໍ່າ | ໜ້າທີ່ |
|--------|---------------|---------|
| Infrastructure lead | 1 | ສະຖາປັດຕະຍະກຳ, ຕັດສິນໃຈ, review |
| System engineer | 2 | ຕິດຕັ້ງ ແລະ ເບິ່ງແຍງ Phase 2–9 |
| Identity engineer | 1 | Phase 10–11 (ສຳຄັນທີ່ສຸດ — federation) |
| Developer | 1 | Control panel, GitOps, Phase 15 |

ຄົນດຽວຮັບຫຼາຍບົດບາດໄດ້ ແຕ່ທຸກບົດບາດຕ້ອງມີຄົນສຳຮອງ (bus factor ≥ 2)

---

## ✅ Checklist ປິດ Chapter 1

- [ ] ຢືນຢັນງົບປະມານກວມ compute/network/facility ຕາມຕາຕະລາງ
- [ ] ໄດ້ public IP block ແລະ ສິດຈັດການໂດເມນແລ້ວ
- [ ] ເລີ່ມຂະບວນການສະໝັກ eduroam/eduGAIN ກັບໜ່ວຍງານປະສານແລ້ວ
- [ ] ກຳນົດທີມ ແລະ ຄົນສຳຮອງຄົບທຸກບົດບາດ

→ ຕໍ່ໄປ: [Chapter 2 — Physical Server](chapter-02-physical-server.md)
