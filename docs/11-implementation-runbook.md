# 11 — Cloud Hosting Implementation Runbook (Phase 1–4 + Vouchers)

ทุกอย่างในเอกสารนี้ **implement แล้วใน repo** — เอกสารนี้คือลำดับการ deploy จริง
(ดูแนวคิดการออกแบบใน docs/10-cloud-hosting-design.md)

## สิ่งที่อยู่ใน repo

| ส่วน | ไฟล์ |
|------|------|
| SQL migrations | `migrations/001-cloud-hosting.sql`, `migrations/002-vouchers.sql` |
| Infra scripts (Phase 1) | `scripts/infra/setup-vlan30.sh`, `create-templates.sh`, `setup-dns-zones.sh` |
| PowerDNS client | `src/lib/powerdns.ts` |
| IPAM | `src/lib/ipam.ts` |
| Provision helpers (quota/vmid/password) | `src/lib/provisioning.ts` |
| Proxmox clone/config/resize/destroy | `src/lib/proxmox.ts` |
| Voucher & credit | `src/lib/vouchers.ts` |
| API — catalog | `GET /api/catalog` |
| API — provision | `GET/POST /api/vms/provision` |
| API — voucher redeem | `POST /api/vouchers/redeem` |
| API — credit balance | `GET /api/billing/credit` |
| API — admin vouchers | `GET/POST/PATCH /api/admin/vouchers` |
| API — admin catalog | `GET/POST/PATCH /api/admin/catalog` |
| UI — Create Instance wizard | `/vms/create` |
| UI — Redeem voucher | หน้า `/billing` (การ์ด Redeem Voucher) |
| UI — Admin vouchers / catalog | `/admin/vouchers`, `/admin/catalog` |
| Workers | `scripts/provision-worker.js`, `scripts/dns-reconcile.js`, `scripts/collect-usage.js` |
| K8s manifests | `k8s/cpanel.yaml`, `k8s/provision-worker.yaml`, `k8s/cronjobs.yaml` |

---

## Phase 1 — Foundation

```bash
# 1. VLAN 30 บนทุก Proxmox node (❗ NIC=ชื่อ interface จริง)
NIC=eno1 bash scripts/infra/setup-vlan30.sh

# 2. สร้าง Linux templates (รันบน node ที่เก็บ template)
STORAGE=local-lvm BRIDGE=vmbr30 bash scripts/infra/create-templates.sh
#    Windows templates 9101/9102 → ทำมือตาม docs/10 §3.2

# 3. DNS zones (รันบน dns1 เท่านั้น)
DOMAIN=nuol.edu.la DNS2_IP=10.0.21.54 bash scripts/infra/setup-dns-zones.sh

# 4. Database migrations (จากเครื่องที่ถึง Panel-db ได้)
psql -h 10.0.20.46 -U cpanel -d cpanel_db -f schema.sql            # ถ้ายังไม่เคยรัน
psql -h 10.0.20.46 -U cpanel -d cpanel_db -f migrations/001-cloud-hosting.sql
psql -h 10.0.20.46 -U cpanel -d cpanel_db -f migrations/002-vouchers.sql

# ❗ แก้ tpl_node ใน os_templates ให้ตรง node จริง:
psql -h 10.0.20.46 -U cpanel -d cpanel_db \
  -c "UPDATE os_templates SET tpl_node = 'pve-node-01';"   # ❗ ชื่อ node จริง

# 5. Firewall — บล็อก VLAN 30 → VLAN 20/21/80 ยกเว้น DNS :53 (ทำที่ router/Proxmox FW)
```

## Phase 2 — Provisioning

```bash
# 1. เพิ่ม env ใน .env.production (ต่อจากของเดิมใน docs/08)
cat >> .env.production << 'EOF'
PDNS_API_URL=http://10.0.21.53:8081        # ❗ dns1 จริง
PDNS_API_KEY=xxxxxxxx                      # ❗ ตรงกับ pdns.conf
PDNS_ZONE=vm.nuol.edu.la
PDNS_REVERSE_ZONE=30.0.10.in-addr.arpa
VM_GATEWAY=10.0.30.1
VM_BRIDGE=vmbr30
VM_NAMESERVERS=10.0.21.53 10.0.21.54
VMID_RANGE_START=2000
CI_USER=nuol
PROXMOX_INSECURE_TLS=1                     # ถ้า Proxmox ใช้ self-signed cert
EOF

# 2. Build + push image ใหม่ (มี scripts/ อยู่ใน image แล้ว)
docker build -t registry.nuol.edu.la/nuol-cpanel:v1.1 .
docker push registry.nuol.edu.la/nuol-cpanel:v1.1

# 3. อัปเดต secret + deploy ทุกอย่าง
kubectl -n cpanel delete secret cpanel-env
kubectl -n cpanel create secret generic cpanel-env --from-env-file=.env.production
kubectl apply -f k8s/cpanel.yaml
kubectl apply -f k8s/provision-worker.yaml

# 4. ทดสอบ: ล็อกอิน panel → My VMs → New VM → เลือก Ubuntu + plan → Launch
#    ตรวจ: kubectl -n cpanel logs deploy/provision-worker -f
#    ตรวจ DNS: dig @10.0.21.53 <name>.vm.nuol.edu.la
```

## Phase 3 — Windows + ความทนทาน

```bash
# 1. Windows templates: ติดตั้ง Win Server 2022/2025 + VirtIO + Cloudbase-Init + sysprep
#    ตาม docs/10 §3.2 แล้ว template เป็น VMID 9101/9102
# 2. เปิดใช้ template ใน catalog (ถูก seed ไว้แล้ว — ตรวจว่า tpl_node ถูก):
#    /admin/catalog → Windows Server 2022/2025 ต้อง active
# 3. Deploy dns-reconcile CronJob:
kubectl apply -f k8s/cronjobs.yaml
# 4. ทดสอบ Windows: Launch win-medium → เก็บ password ที่แสดงครั้งเดียว → RDP เข้า FQDN
# 5. ทดสอบ rollback: ลอง Launch ด้วย template VMID ที่ไม่มีจริง → status ต้องเป็น rolled_back
#    และ IP ถูกคืนเข้า pool (SELECT * FROM ip_pool WHERE status='assigned';)
```

**Quota:** ค่า default ต่อ user = 3 VMs / 8 vCPU / 16 GB RAM / 200 GB disk
ปรับรายคน: `UPDATE users SET quota_vms=10, quota_vcpu=32 WHERE email='...';`

## Phase 4 — Production hardening

```bash
# 1. Proxmox HA (ต้องมี ≥3 nodes + shared storage)
#    - สร้าง pool: pvesh create /pools --poolid customer
#    - จำกัดสิทธิ์ token: pveum aclmod /pool/customer -user cpanel@pve -role PVEVMAdmin
#      (แล้วลบ ACL กว้างที่ / ออก เพื่อไม่ให้ panel แตะ infra VMs)
#    - HA group: Datacenter → HA → Groups → เพิ่ม nodes ทั้งหมด
# 2. PBS backup job สำหรับ pool customer (บน PBS ตาม docs/07):
#    Datacenter → Backup → Add: Pool based, pool=customer, schedule 02:00,
#    retention 7 daily + 4 weekly
# 3. Monitoring:
#    - ติดตั้ง prometheus-pve-exporter ชี้ Proxmox cluster
#    - PowerDNS metrics: pdns.conf มี webserver อยู่แล้ว → scrape :8081/metrics
#    - Alert ที่ควรตั้ง: provision_requests ค้าง status='provisioning' > 15 นาที,
#      ip_pool เหลือ free < 20, PDNS API down
# 4. TLS: ใช้ CA จริงกับ Proxmox แล้วเอา PROXMOX_INSECURE_TLS ออก
```

---

## Voucher Codes (ใช้ Cloud ฟรีไม่ต้องจ่ายเงิน)

**2 แบบ:**

| Type | ผล | เหมาะกับ |
|------|-----|---------|
| `free_access` | ใช้ cloud hosting **ฟรีไม่คิดเงิน** เป็นเวลา N วัน (ต่ออายุซ้ำได้ด้วยโค้ดใหม่) | นักศึกษา/อาจารย์/โครงการ |
| `credit` | เติมเครดิต $N — invoice หักจากเครดิตก่อนเรียกเก็บ | ทดลองใช้/โปรโมชัน |

**Flow:**
1. Admin สร้างโค้ดที่ `/admin/vouchers` (ระบบ generate โค้ดรูปแบบ `NUOL-XXXX-XXXX`)
   — ตั้งจำนวนวันฟรี/จำนวนเงิน, จำกัดจำนวนครั้ง, วันหมดอายุได้
2. ผู้ใช้กรอกโค้ดที่หน้า `/billing` → การ์ด **Redeem Voucher**
3. ระบบบันทึกใน `voucher_redemptions` (1 user ใช้โค้ดเดิมซ้ำไม่ได้ ถ้า per_user_once)
   - `free_access` → ตั้ง/ต่อ `users.billing_exempt_until`
   - `credit` → บวก `users.credit_balance` + ลง ledger `credit_transactions`
4. ตอนออก invoice: user ที่ `billing_exempt_until > NOW()` ไม่ถูกคิดเงิน;
   user มีเครดิต → หักเครดิตก่อน (ทุกการหักต้องลง `credit_transactions`)

**สร้างโค้ดตัวอย่างผ่าน SQL (ทางเลือกนอกจาก UI):**

```sql
-- ฟรี 1 ปี ใช้ได้ 100 คน หมดเขตสิ้นปี
INSERT INTO vouchers (code, description, type, free_days, max_redemptions, expires_at)
VALUES ('NUOL-FREE-2026', 'Student free tier 2026', 'free_access', 365, 100, '2026-12-31');

-- เครดิต $25 ไม่จำกัดจำนวนคน
INSERT INTO vouchers (code, description, type, credit_amount)
VALUES ('NUOL-WELCOME-25', 'Welcome credit', 'credit', 25);
```

---

## ✅ Smoke test ทั้งระบบ

```bash
# 1. Catalog โหลดได้
curl -s https://panel.nuol.edu.la/api/catalog -H "Cookie: nuol_cloud_token=..." | jq

# 2. สร้าง VM Linux → รอ ready → SSH เข้าได้ด้วย key + resolve DNS ได้
dig @10.0.21.53 web01.vm.nuol.edu.la     # ต้องได้ IP ใน 10.0.30.0/24
ssh nuol@web01.vm.nuol.edu.la

# 3. ลบ VM → record หายจาก DNS + IP กลับเข้า pool
# 4. Redeem voucher → เครดิต/exempt ขึ้นที่หน้า billing
# 5. kubectl -n cpanel get cronjobs   # billing-collect + dns-reconcile ต้องมี
```
