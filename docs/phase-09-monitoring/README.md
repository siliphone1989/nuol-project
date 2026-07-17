# Phase 9 — Monitoring

ติดตั้ง **Prometheus · Grafana · Loki · Tempo · Alertmanager**
(ทั้งหมด deploy ผ่าน GitOps จาก Phase 8)

## หลักการ

- **Metrics** — Prometheus scrape ทุกอย่าง: K8s, node, PVE, PBS, BIND,
  FreeRADIUS, HAProxy, UPS (NUT)
- **Logs** — Loki + Alloy/Promtail เก็บ log ทุก pod + syslog จาก VM
- **Traces** — Tempo รับ OTLP (แอปที่รองรับ + Ingress)
- **Alerts** — Alertmanager → email + Telegram/Matrix ห้องทีม
- เก็บทุกอย่างใน VLAN 40 (บน K8s) — exporters บน VM คุยข้าม VLAN
  ตาม flow matrix (VLAN 80 สำรองไว้สำหรับ collector นอก K8s ถ้าต้องมี)

## Step 1 — kube-prometheus-stack

เพิ่ม `gitops/apps/monitoring.yaml` (ตัวอย่างอยู่ใน Phase 8) + values หลัก:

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
# gitops/apps/loki.yaml → chart grafana/loki (SingleBinary + Longhorn PVC ก็พอเริ่มต้น)
# gitops/apps/alloy.yaml → chart grafana/alloy (DaemonSet เก็บ log ทุก node)
```

- VM นอก K8s (dns, ldap, rad, lb, pve): ติดตั้ง `alloy` ชี้ syslog/journal
  → Loki endpoint (ผ่าน Ingress `loki.int.nuol.edu.la` จำกัด source IP)

## Step 3 — Tempo

```yaml
# gitops/apps/tempo.yaml → chart grafana/tempo (monolithic + Longhorn PVC)
```

- เปิด OpenTelemetry ที่ Ingress NGINX (`enable-opentracing`/OTLP) และแอป
  ที่รองรับ → ส่งไป `tempo.monitoring:4317`

## Step 4 — Exporters นอก cluster

| Target | Exporter | ติดตั้งบน |
|--------|----------|-----------|
| ทุก VM | node_exporter | ทุก VM (ansible/สคริปต์เดียวกัน) |
| Proxmox | pve-exporter | nuol-mgmt01 |
| PBS | มี metrics ในตัว (`/api2/json/status/metrics`) | — |
| BIND | bind_exporter | dns01/02 |
| HAProxy | เปิด `stats socket` + haproxy_exporter | lb01/02 |
| FreeRADIUS | radius_exporter (Phase 11 แล้วค่อยเพิ่ม) | rad01/02 |
| UPS | nut_exporter | nuol-mgmt01 |
| LDAP | openldap_exporter | ldap01/02 |

เพิ่มเป็น `ScrapeConfig`/`additionalScrapeConfigs` ใน values (ผ่าน PR)

## Step 5 — Dashboards + Alerts ขั้นต่ำ

Dashboards (import จาก grafana.com id มาตรฐาน): K8s cluster, node,
Longhorn, Ceph (จาก PVE), NGINX Ingress, BIND, HAProxy, UPS

Alert ขั้นต่ำที่ต้องมีก่อนปิด Phase:

| Alert | เงื่อนไข |
|-------|----------|
| NodeDown | node_exporter หาย > 3 นาที |
| CephHealthWarn | ceph != HEALTH_OK |
| LonghornVolumeDegraded | replica < 3 |
| CertExpiringSoon | cert หมดใน < 14 วัน |
| UPSOnBattery | UPS จ่ายจากแบต |
| DiskWillFillIn4h | predict_linear ดิสก์เต็มใน 4 ชม. |
| BackupJobFailed | PBS/Velero job ล้มเหลว |
| RadiusAuthFailureSpike | (หลัง Phase 11) auth fail พุ่งผิดปกติ |

## ✅ ตรวจสอบ

```bash
# 📍 รันบน: nuol-mgmt01
# 1. Grafana https://grafana.int.nuol.edu.la — ทุก dashboard มีข้อมูล
# 2. Prometheus targets: ทุกตัว UP (รวม exporters นอก cluster)
# 3. Loki: query log ของ pod และ syslog ของ dns01 เจอ
# 4. Tempo: เห็น trace จาก Ingress
# 5. ทดสอบ alert จริง: ปิด node_exporter 1 ตัว → email/แชทต้องเด้ง
echo "✅ Phase 9 ผ่าน"
```

## ❗ สรุปค่าที่ต้องบันทึก

- Grafana admin password (จะย้ายไป SSO ใน Phase 10)
- SMTP / bot token ของช่องทางแจ้งเตือน

---

## ✅ Checklist ปิด Phase 9

- [ ] ทุก target UP — cluster + VM ทุกตัว + อุปกรณ์ (UPS)
- [ ] Log จากทุก pod และทุก VM query ได้ใน Loki
- [ ] Alert ขั้นต่ำครบตาราง และทดสอบยิงจริงแล้ว
- [ ] Retention: metrics 30 วัน, logs 30 วัน — พื้นที่พอ (ดู Longhorn)
- [ ] ทุกอย่าง deploy ผ่าน GitOps, ไม่มีของ apply มือ

→ ต่อไป: [Phase 10 — Identity](../phase-10-identity/README.md)
