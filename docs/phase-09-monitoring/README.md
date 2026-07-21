# Phase 9 — Monitoring

ຕິດຕັ້ງ **Prometheus · Grafana · Loki · Tempo · Alertmanager**
(ທັງໝົດ deploy ຜ່ານ GitOps ຈາກ Phase 8)

## ຫຼັກການ

- **Metrics** — Prometheus scrape ທຸກຢ່າງ: K8s, node, PVE, PBS, BIND,
  FreeRADIUS, HAProxy, UPS (NUT)
- **Logs** — Loki + Alloy/Promtail ເກັບ log ທຸກ pod + syslog ຈາກ VM
- **Traces** — Tempo ຮັບ OTLP (ແອັບທີ່ຮອງຮັບ + Ingress)
- **Alerts** — Alertmanager → email + Telegram/Matrix ຫ້ອງທີມ
- ເກັບທຸກຢ່າງໃນ VLAN 40 (ເທິງ K8s) — exporters ເທິງ VM ລົມຂ້າມ VLAN
  ຕາມ flow matrix (VLAN 80 ສຳຮອງໄວ້ສຳລັບ collector ນອກ K8s ຖ້າຕ້ອງມີ)

## Step 1 — kube-prometheus-stack

ເພີ່ມ `gitops/apps/monitoring.yaml` (ຕົວຢ່າງຢູ່ໃນ Phase 8) + values ຫຼັກ:

```yaml
# gitops/values/monitoring/values.yaml
grafana:
  ingress:
    enabled: true
    ingressClassName: nginx
    hosts: [ grafana.int.nuol.edu.la ]
    tls: [ { hosts: [grafana.int.nuol.edu.la], secretName: grafana-tls } ]
    annotations: { cert-manager.io/cluster-issuer: internal-ca }
  persistence: { enabled: true, storageClassName: longhorn, size: 10Gi }
prometheus:
  prometheusSpec:
    retention: 30d
    storageSpec:
      volumeClaimTemplate:
        spec: { storageClassName: longhorn, resources: { requests: { storage: 100Gi } } }
alertmanager:
  config:
    receivers:
      - name: team
        email_configs: [ { to: "noc@nuol.edu.la" } ]
    route: { receiver: team, group_by: [alertname, namespace] }
```

## Step 2 — Loki + log collector

```yaml
# gitops/apps/loki.yaml → chart grafana/loki (SingleBinary + Longhorn PVC ກໍພໍເລີ່ມຕົ້ນ)
# gitops/apps/alloy.yaml → chart grafana/alloy (DaemonSet ເກັບ log ທຸກ node)
```

- VM ນອກ K8s (dns, ldap, rad, lb, pve): ຕິດຕັ້ງ `alloy` ຊີ້ syslog/journal
  → Loki endpoint (ຜ່ານ Ingress `loki.int.nuol.edu.la` ຈຳກັດ source IP)

## Step 3 — Tempo

```yaml
# gitops/apps/tempo.yaml → chart grafana/tempo (monolithic + Longhorn PVC)
```

- ເປີດ OpenTelemetry ທີ່ Ingress NGINX (`enable-opentracing`/OTLP) ແລະ ແອັບ
  ທີ່ຮອງຮັບ → ສົ່ງໄປ `tempo.monitoring:4317`

## Step 4 — Exporters ນອກ cluster

| Target | Exporter | ຕິດຕັ້ງເທິງ |
|--------|----------|-----------|
| ທຸກ VM | node_exporter | ທຸກ VM (ansible/script ດຽວກັນ) |
| Proxmox | pve-exporter | nuol-mgmt01 |
| PBS | ມີ metrics ໃນຕົວ (`/api2/json/status/metrics`) | — |
| BIND | bind_exporter | dns01/02 |
| HAProxy | ເປີດ `stats socket` + haproxy_exporter | lb01/02 |
| FreeRADIUS | radius_exporter (Phase 11 ແລ້ວຈຶ່ງເພີ່ມ) | rad01/02 |
| UPS | nut_exporter | nuol-mgmt01 |
| LDAP | openldap_exporter | ldap01/02 |

ເພີ່ມເປັນ `ScrapeConfig`/`additionalScrapeConfigs` ໃນ values (ຜ່ານ PR)

## Step 5 — Dashboards + Alerts ຂັ້ນຕໍ່າ

Dashboards (import ຈາກ grafana.com id ມາດຕະຖານ): K8s cluster, node,
Longhorn, Ceph (ຈາກ PVE), NGINX Ingress, BIND, HAProxy, UPS

Alert ຂັ້ນຕໍ່າທີ່ຕ້ອງມີກ່ອນປິດ Phase:

| Alert | ເງື່ອນໄຂ |
|-------|----------|
| NodeDown | node_exporter ຫາຍ > 3 ນາທີ |
| CephHealthWarn | ceph != HEALTH_OK |
| LonghornVolumeDegraded | replica < 3 |
| CertExpiringSoon | cert ໝົດອາຍຸໃນ < 14 ວັນ |
| UPSOnBattery | UPS ຈ່າຍໄຟຈາກແບັດ |
| DiskWillFillIn4h | predict_linear disk ເຕັມໃນ 4 ຊມ. |
| BackupJobFailed | PBS/Velero job ລົ້ມເຫຼວ |
| RadiusAuthFailureSpike | (ຫຼັງ Phase 11) auth fail ພຸ່ງຜິດປົກກະຕິ |

## ✅ ກວດສອບ

```bash
# 📍 ແລ່ນເທິງ: nuol-mgmt01
# 1. Grafana https://grafana.int.nuol.edu.la — ທຸກ dashboard ມີຂໍ້ມູນ
# 2. Prometheus targets: ທຸກໂຕ UP (ລວມ exporters ນອກ cluster)
# 3. Loki: query log ຂອງ pod ແລະ syslog ຂອງ dns01 ພົບ
# 4. Tempo: ເຫັນ trace ຈາກ Ingress
# 5. ທົດສອບ alert ແທ້: ປິດ node_exporter 1 ໂຕ → email/ແຊັດຕ້ອງເດັ້ງ
echo "✅ Phase 9 ຜ່ານ"
```

## ❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ

- Grafana admin password (ຈະຍ້າຍໄປ SSO ໃນ Phase 10)
- SMTP / bot token ຂອງຊ່ອງທາງແຈ້ງເຕືອນ

---

## ✅ Checklist ປິດ Phase 9

- [ ] ທຸກ target UP — cluster + VM ທຸກໂຕ + ອຸປະກອນ (UPS)
- [ ] Log ຈາກທຸກ pod ແລະ ທຸກ VM query ໄດ້ໃນ Loki
- [ ] Alert ຂັ້ນຕໍ່າຄົບຕາຕະລາງ ແລະ ທົດສອບຍິງແທ້ແລ້ວ
- [ ] Retention: metrics 30 ວັນ, logs 30 ວັນ — ພື້ນທີ່ພໍ (ເບິ່ງ Longhorn)
- [ ] ທຸກຢ່າງ deploy ຜ່ານ GitOps, ບໍ່ມີຂອງ apply ດ້ວຍມື

→ ຕໍ່ໄປ: [Phase 10 — Identity](../phase-10-identity/README.md)
