# 10 — NUOL Cloud Hosting Design (AWS-like Self-Service Cloud)

ออกแบบระบบ web hosting / cloud แบบ self-service คล้าย AWS EC2 บน Proxmox VE
โดยใช้ **Kubernetes เป็นชั้นควบคุม (control layer)** ที่รัน cPanel และ automation services ทั้งหมด
ผู้ใช้เลือก OS ได้เอง (Ubuntu / Windows / Linux อื่น ๆ) และทุก VM ได้ **DNS record อัตโนมัติ** ผ่าน PowerDNS API

> เอกสารนี้ต่อยอดจากโครงสร้างพื้นฐานเดิมใน docs/00–09 — DNS, Databases, K8s, Edge Proxy, PBS ต้องติดตั้งเสร็จก่อน

---

## 1. ภาพรวมสถาปัตยกรรม

```
                        ┌──────────────────────────────────────────────┐
  ผู้ใช้ / นักศึกษา ────►│  panel.nuol.edu.la (HA-Edge-VIP 10.0.70.100)  │
                        │  HAProxy edge-proxy1/2 + Keepalived           │
                        └──────────────────┬───────────────────────────┘
                                           │
              ┌────────────────────────────▼────────────────────────────┐
              │            Kubernetes Cluster (VLAN 21) — Control Layer  │
              │                                                          │
              │  ┌──────────────┐  ┌─────────────────┐  ┌─────────────┐ │
              │  │ cPanel        │  │ provision-worker │  │ billing     │ │
              │  │ (Next.js x2)  │  │ (Deployment)     │  │ (CronJob)   │ │
              │  └──────┬───────┘  └───┬────────┬────┘  └──────┬──────┘ │
              └─────────┼──────────────┼────────┼──────────────┼────────┘
                        │              │        │              │
                        ▼              ▼        ▼              ▼
              ┌──────────────┐  ┌──────────┐  ┌───────────┐  ┌──────────┐
              │ Panel-db      │  │ Proxmox  │  │ PowerDNS  │  │ Proxmox  │
              │ 10.0.20.46    │  │ API      │  │ API :8081 │  │ RRD      │
              └──────────────┘  │ :8006    │  │ dns1/dns2 │  └──────────┘
                                └────┬─────┘  └───────────┘
                                     │ clone template + cloud-init
                                     ▼
              ┌──────────────────────────────────────────────────────────┐
              │        Customer VMs — VLAN 30 (10.0.30.0/24) ใหม่         │
              │  vm-web01.vm.nuol.edu.la   (Ubuntu 24.04)                 │
              │  vm-erp01.vm.nuol.edu.la   (Windows Server 2022)          │
              │  vm-lab02.vm.nuol.edu.la   (AlmaLinux 9)                  │
              └──────────────────────────────────────────────────────────┘
```

**หลักการแบ่งชั้น (เหมือน AWS):**

| ชั้น | เทียบกับ AWS | เทคโนโลยี |
|------|-------------|-----------|
| Portal / Console | AWS Management Console | cPanel (Next.js) บน K8s |
| Control Plane | EC2 API + Route53 API | provision-worker + Proxmox API + PowerDNS API |
| Compute | EC2 Instances | Proxmox QEMU VMs (clone จาก template) |
| DNS | Route53 | PowerDNS + PowerDNS-Admin (dns1/dns2) |
| Billing | Cost Explorer | billing CronJob + Panel-db |
| Backup | EBS Snapshot | Proxmox Backup Server (pbs-server) |

Kubernetes **ไม่ได้รัน workload ของลูกค้า** — หน้าที่ของมันคือเป็นโครงสร้างหลักที่รันตัวควบคุมทั้งหมด
(cPanel, provision-worker, billing, DNS-sync) แบบ HA ส่วน VM ลูกค้ารันตรงบน Proxmox

---

## 2. Network — เพิ่ม VLAN 30 สำหรับ Customer VMs

| Subnet | VLAN | Purpose |
|--------|------|---------|
| 10.0.30.0/24 | VLAN 30 | **Customer VMs (ใหม่)** |

```bash
# บนทุก Proxmox node — เพิ่ม bridge สำหรับ VLAN 30
cat >> /etc/network/interfaces << 'EOF'

auto vmbr30
iface vmbr30 inet manual
    bridge-ports eno1.30        # ❗ เปลี่ยนตาม NIC จริง
    bridge-stp off
    bridge-fd 0
EOF
ifreload -a
```

**IP allocation (IPAM ใน Panel-db):**

| ช่วง | ใช้ทำอะไร |
|------|----------|
| 10.0.30.1 | Gateway (router/firewall) |
| 10.0.30.2–9 | สำรอง infra |
| 10.0.30.10–250 | **Pool จ่ายให้ VM อัตโนมัติ** (~240 VMs) |

Firewall ระหว่าง VLAN: VLAN 30 ห้าม access VLAN 20 (Databases) และ VLAN 21 ยกเว้น DNS port 53
ไปที่ 10.0.21.53/54 — บังคับที่ router หรือ Proxmox firewall (Datacenter → Firewall)

---

## 3. OS Template Catalog

สร้าง template ครั้งเดียวต่อ OS แล้ว clone ทุกครั้งที่ผู้ใช้กด Create (เร็วกว่า install จาก ISO มาก)
Linux ใช้ **cloud-init**, Windows ใช้ **Cloudbase-Init** — ทั้งคู่รับค่า IP/hostname/password จาก Proxmox ได้เหมือนกัน

| Template | VMID | OS | Init system |
|----------|------|----|-----------|
| tpl-ubuntu-2204 | 9001 | Ubuntu 22.04 LTS | cloud-init |
| tpl-ubuntu-2404 | 9002 | Ubuntu 24.04 LTS | cloud-init |
| tpl-debian-12 | 9003 | Debian 12 | cloud-init |
| tpl-alma-9 | 9004 | AlmaLinux 9 | cloud-init |
| tpl-rocky-9 | 9005 | Rocky Linux 9 | cloud-init |
| tpl-win2022 | 9101 | Windows Server 2022 | Cloudbase-Init |
| tpl-win2025 | 9102 | Windows Server 2025 | Cloudbase-Init |

> VMID 9000–9199 สงวนไว้สำหรับ templates, ลูกค้าเริ่มที่ 2000+

### 3.1 สร้าง Linux template (ตัวอย่าง Ubuntu 24.04)

```bash
# บน Proxmox node
cd /var/lib/vz/template
wget https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img

qm create 9002 --name tpl-ubuntu-2404 \
  --memory 2048 --cores 2 --cpu host \
  --net0 virtio,bridge=vmbr30 \
  --scsihw virtio-scsi-pci --agent enabled=1 \
  --serial0 socket --vga serial0

qm importdisk 9002 noble-server-cloudimg-amd64.img local-lvm
qm set 9002 --scsi0 local-lvm:vm-9002-disk-0
qm set 9002 --ide2 local-lvm:cloudinit          # cloud-init drive
qm set 9002 --boot order=scsi0
qm set 9002 --ipconfig0 ip=dhcp                 # ค่าจริงถูก override ตอน clone
qm template 9002

# ทำซ้ำสำหรับ Debian 12, AlmaLinux 9, Rocky 9 (เปลี่ยน URL cloud image + VMID)
# Debian:  https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-genericcloud-amd64.qcow2
# Alma:    https://repo.almalinux.org/almalinux/9/cloud/x86_64/images/AlmaLinux-9-GenericCloud-latest.x86_64.qcow2
# Rocky:   https://dl.rockylinux.org/pub/rocky/9/images/x86_64/Rocky-9-GenericCloud-Base.latest.x86_64.qcow2
```

### 3.2 สร้าง Windows template (ตัวอย่าง Server 2022)

```bash
# 1) สร้าง VM ติดตั้ง Windows ปกติ + VirtIO drivers
qm create 9101 --name tpl-win2022 \
  --memory 8192 --cores 4 --cpu host \
  --net0 virtio,bridge=vmbr30 \
  --scsihw virtio-scsi-pci --agent enabled=1 \
  --bios ovmf --machine q35 --ostype win11 \
  --efidisk0 local-lvm:1,efitype=4m,pre-enrolled-keys=1 \
  --tpmstate0 local-lvm:1,version=v2.0 \
  --scsi0 local-lvm:60 \
  --ide2 local:iso/windows-server-2022.iso,media=cdrom \
  --ide3 local:iso/virtio-win.iso,media=cdrom
```

ใน Windows หลังติดตั้งเสร็จ:
1. ติดตั้ง **VirtIO drivers + QEMU guest agent** จาก virtio-win.iso
2. ติดตั้ง **Cloudbase-Init** (https://cloudbase.it/cloudbase-init/) — เลือก metadata service = `ConfigDrive`
3. เปิด RDP, ตั้ง Windows Update ตามนโยบาย
4. รัน **Sysprep**: `C:\Windows\System32\Sysprep\sysprep.exe /generalize /oobe /shutdown /unattend:C:\Program Files\Cloudbase Solutions\Cloudbase-Init\conf\Unattend.xml`

```bash
# 5) แปลงเป็น template + เพิ่ม cloud-init drive (Cloudbase-Init อ่าน ConfigDrive ตัวเดียวกัน)
qm set 9101 --ide2 local-lvm:cloudinit
qm template 9101
```

---

## 4. Instance Plans (เทียบ EC2 instance types)

เก็บใน Panel-db ให้ admin แก้ราคา/spec ได้จากหน้า admin

| Plan | vCPU | RAM | Disk | เหมาะกับ | เทียบ AWS |
|------|------|-----|------|----------|-----------|
| nano | 1 | 1 GB | 20 GB | ทดลอง/DNS/bot | t3.nano |
| small | 2 | 2 GB | 40 GB | เว็บไซต์เล็ก | t3.small |
| medium | 2 | 4 GB | 60 GB | เว็บ + DB | t3.medium |
| large | 4 | 8 GB | 100 GB | app server | t3.large |
| xlarge | 8 | 16 GB | 200 GB | งานหนัก | t3.xlarge |
| win-medium | 4 | 8 GB | 80 GB | Windows ขั้นต่ำ | — |
| win-large | 8 | 16 GB | 150 GB | Windows + SQL | — |

ราคาคิดจาก `pricing_config` เดิม (ต่อชั่วโมง) — Windows บวก license surcharge ได้ในคอลัมน์ `os_surcharge_per_hour`

---

## 5. Provisioning Flow (อัตโนมัติทั้งเส้น)

```
ผู้ใช้กด "Create Instance" ใน cPanel
  │  เลือก: ชื่อ, OS template, plan, SSH key / Windows password
  ▼
[1] POST /api/vms/provision  (Next.js API)
  │  - ตรวจ quota ของ user
  │  - จอง IP จาก ip_pool (transaction ใน Panel-db)
  │  - จอง VMID ถัดไป (2000+)
  │  - insert provision_requests (status=pending)
  ▼
[2] provision-worker (K8s Deployment — poll Panel-db ทุก 5 วิ หรือ LISTEN/NOTIFY)
  │
  ├─► [2a] Proxmox API: clone template
  │        POST /nodes/{node}/qemu/{tpl_vmid}/clone
  │          { newid, name, full: 1, storage: "local-lvm" }
  │
  ├─► [2b] Proxmox API: ตั้ง spec + cloud-init
  │        PUT /nodes/{node}/qemu/{vmid}/config
  │          { cores, memory,
  │            ipconfig0: "ip=10.0.30.x/24,gw=10.0.30.1",
  │            nameserver: "10.0.21.53 10.0.21.54",
  │            searchdomain: "vm.nuol.edu.la",
  │            ciuser / cipassword / sshkeys }
  │        PUT .../resize  { disk: "scsi0", size: "+40G" }
  │
  ├─► [2c] Proxmox API: start VM
  │        POST /nodes/{node}/qemu/{vmid}/status/start
  │
  ├─► [2d] PowerDNS API: สร้าง DNS record อัตโนมัติ   ◄── หัวใจของ auto-DNS
  │        PATCH /api/v1/servers/localhost/zones/vm.nuol.edu.la.
  │          → A     web01.vm.nuol.edu.la  →  10.0.30.15
  │        PATCH /api/v1/servers/localhost/zones/30.0.10.in-addr.arpa.
  │          → PTR   15.30.0.10.in-addr.arpa  →  web01.vm.nuol.edu.la
  │
  └─► [2e] insert vm_ownership + dns_records, update status=ready
  ▼
[3] cPanel แสดง instance พร้อม FQDN + IP + ปุ่ม Console (noVNC/SPICE ผ่าน Proxmox)
```

**ตอนลบ VM** ทำย้อนกลับ: stop → destroy ผ่าน Proxmox API → ลบ A/PTR ผ่าน PowerDNS API →
คืน IP เข้า pool → mark vm_ownership deleted (เก็บไว้สำหรับ billing history)

**Retry/failure:** ทุก step ใน worker ต้อง idempotent — ถ้าตายกลางทาง status ค้างที่ `provisioning`
worker ตัวใหม่อ่าน `last_step` แล้วทำต่อ หรือ rollback (ลบ VM + คืน IP) แล้ว mark `failed` พร้อม error

---

## 6. Auto-DNS ด้วย PowerDNS API

### 6.1 เตรียม zone (ทำครั้งเดียวบน dns1)

```bash
# Zone สำหรับ customer VMs — แยกจาก nuol.edu.la หลัก เพื่อความปลอดภัย
pdnsutil create-zone vm.nuol.edu.la
pdnsutil add-record vm.nuol.edu.la . SOA 'dns1.nuol.edu.la. hostmaster.nuol.edu.la. 1 10800 3600 604800 300'
pdnsutil add-record vm.nuol.edu.la . NS dns1.nuol.edu.la.
pdnsutil add-record vm.nuol.edu.la . NS dns2.nuol.edu.la.

# Reverse zone สำหรับ VLAN 30
pdnsutil create-zone 30.0.10.in-addr.arpa
pdnsutil add-record 30.0.10.in-addr.arpa . NS dns1.nuol.edu.la.
pdnsutil add-record 30.0.10.in-addr.arpa . NS dns2.nuol.edu.la.

pdnsutil set-meta vm.nuol.edu.la ALSO-NOTIFY 10.0.21.54
pdnsutil set-meta 30.0.10.in-addr.arpa ALSO-NOTIFY 10.0.21.54

# delegate จาก zone หลัก
pdnsutil add-record nuol.edu.la vm NS dns1.nuol.edu.la.
pdnsutil add-record nuol.edu.la vm NS dns2.nuol.edu.la.
```

### 6.2 ตัวอย่าง API call ที่ worker ใช้

```bash
# เพิ่ม A record (จาก provision-worker)
curl -X PATCH http://10.0.21.53:8081/api/v1/servers/localhost/zones/vm.nuol.edu.la. \
  -H "X-API-Key: ${PDNS_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "rrsets": [{
      "name": "web01.vm.nuol.edu.la.",
      "type": "A",
      "ttl": 300,
      "changetype": "REPLACE",
      "records": [{ "content": "10.0.30.15", "disabled": false }]
    }]
  }'

# ลบ record (ตอน destroy VM) — changetype: DELETE
```

- ยิง API ไปที่ **dns1 (primary) เท่านั้น** — dns2 รับผ่าน AXFR/NOTIFY อัตโนมัติ
- TTL 300 วิ เพื่อให้ลบ/ย้าย VM แล้ว DNS อัปเดตเร็ว
- PowerDNS-Admin (port 9191) ยังใช้เป็น Web UI สำหรับ admin ดู/แก้ record ด้วยมือได้ —
  worker กับ PowerDNS-Admin เขียนลง backend PostgreSQL ตัวเดียวกัน ไม่ชนกัน
- ตั้ง cron `dns-reconcile` (K8s CronJob รายวัน): เทียบ `dns_records` ใน Panel-db กับของจริงใน
  PowerDNS แล้วซ่อม drift

### 6.3 ชื่อ FQDN ที่ผู้ใช้ได้

| ผู้ใช้ตั้งชื่อ VM | FQDN อัตโนมัติ |
|------------------|---------------|
| web01 | `web01.vm.nuol.edu.la` |
| erp-test | `erp-test.vm.nuol.edu.la` |

กติกา: ชื่อ lowercase a-z0-9 และ `-`, unique ทั้งระบบ (enforce ที่ API + UNIQUE ใน DB)
ถ้าต้องการโดเมนจริงของหน่วยงาน ให้ admin ชี้ CNAME จาก zone หลักมาหา FQDN นี้ผ่าน PowerDNS-Admin

---

## 7. Schema เพิ่มใน Panel-db (ต่อจาก schema.sql เดิม)

```sql
-- OS templates ที่เปิดให้เลือก
CREATE TABLE os_templates (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL,                    -- "Ubuntu 24.04 LTS"
  os_family    TEXT NOT NULL CHECK (os_family IN ('ubuntu','debian','rhel','windows','other')),
  tpl_vmid     INTEGER NOT NULL,                 -- 9002
  tpl_node     TEXT NOT NULL,                    -- node ที่เก็บ template
  min_disk_gb  INTEGER NOT NULL DEFAULT 20,
  os_surcharge_per_hour NUMERIC(10,6) NOT NULL DEFAULT 0,  -- Windows license
  is_active    BOOLEAN NOT NULL DEFAULT TRUE
);

-- Instance plans
CREATE TABLE plans (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name      TEXT UNIQUE NOT NULL,                -- "medium"
  vcpu      INTEGER NOT NULL,
  ram_gb    INTEGER NOT NULL,
  disk_gb   INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- IPAM pool (VLAN 30)
CREATE TABLE ip_pool (
  ip          INET PRIMARY KEY,                  -- 10.0.30.10 … 10.0.30.250
  status      TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('free','reserved','assigned')),
  vmid        INTEGER,
  assigned_at TIMESTAMPTZ
);

-- คิวงานสร้าง/ลบ VM
CREATE TABLE provision_requests (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  action      TEXT NOT NULL CHECK (action IN ('create','destroy','resize')),
  vm_name     TEXT NOT NULL,
  vmid        INTEGER,
  template_id UUID REFERENCES os_templates(id),
  plan_id     UUID REFERENCES plans(id),
  ip          INET,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','provisioning','ready','failed','rolled_back')),
  last_step   TEXT,                              -- clone|config|start|dns|done
  error       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- DNS records ที่ระบบสร้าง (source of truth ฝั่ง panel — ใช้ reconcile)
CREATE TABLE dns_records (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vmid       INTEGER NOT NULL,
  fqdn       TEXT UNIQUE NOT NULL,               -- web01.vm.nuol.edu.la
  record_type TEXT NOT NULL DEFAULT 'A',
  content    TEXT NOT NULL,                      -- 10.0.30.15
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Quota ต่อ user
ALTER TABLE users
  ADD COLUMN quota_vms  INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN quota_vcpu INTEGER NOT NULL DEFAULT 8,
  ADD COLUMN quota_ram_gb INTEGER NOT NULL DEFAULT 16,
  ADD COLUMN quota_disk_gb INTEGER NOT NULL DEFAULT 200;

-- seed IP pool
INSERT INTO ip_pool (ip)
SELECT ('10.0.30.' || g)::inet FROM generate_series(10, 250) g
ON CONFLICT DO NOTHING;
```

---

## 8. Components ที่ต้อง implement ใน codebase นี้

| ไฟล์/Service | หน้าที่ | สถานะ |
|--------------|--------|-------|
| `src/lib/proxmox.ts` | Proxmox API client | ✅ มีแล้ว — เพิ่ม clone/config/resize/destroy |
| `src/lib/powerdns.ts` | PowerDNS API client (add/delete rrsets) | 🆕 ใหม่ |
| `src/lib/ipam.ts` | จอง/คืน IP จาก ip_pool (SELECT … FOR UPDATE SKIP LOCKED) | 🆕 ใหม่ |
| `src/app/api/vms/provision/route.ts` | รับคำสั่ง create/destroy, ตรวจ quota, เข้าคิว | 🆕 ใหม่ |
| `src/app/api/templates/route.ts` | list OS templates + plans ให้หน้า UI | 🆕 ใหม่ |
| `src/app/(panel)/vms/create/page.tsx` | หน้า wizard เลือก OS/plan/SSH key | 🆕 ใหม่ |
| `scripts/provision-worker.js` | worker loop (รันเป็น K8s Deployment แยก) | 🆕 ใหม่ |
| `scripts/dns-reconcile.js` | ซ่อม DNS drift (K8s CronJob รายวัน) | 🆕 ใหม่ |
| `scripts/collect-usage.js` | billing (K8s CronJob รายชั่วโมง) | ✅ มีแล้ว |

**Env เพิ่มใน `cpanel-env` secret:**

```bash
PDNS_API_URL=http://10.0.21.53:8081
PDNS_API_KEY=xxxxxxxx                 # ❗ ตรงกับ pdns.conf บน dns1
PDNS_ZONE=vm.nuol.edu.la
PDNS_REVERSE_ZONE=30.0.10.in-addr.arpa
VM_BRIDGE=vmbr30
VM_GATEWAY=10.0.30.1
VMID_RANGE_START=2000
```

**Deploy provision-worker บน K8s:**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: provision-worker
  namespace: cpanel
spec:
  replicas: 1          # 1 ตัวพอ — งานคิวใน DB, scale ได้ด้วย SKIP LOCKED
  selector:
    matchLabels: { app: provision-worker }
  template:
    metadata:
      labels: { app: provision-worker }
    spec:
      containers:
      - name: worker
        image: registry.nuol.edu.la/nuol-cpanel:v1.0     # ❗ image เดียวกับ cPanel
        command: ["node", "scripts/provision-worker.js"]
        envFrom:
        - secretRef: { name: cpanel-env }
        resources:
          requests: { memory: "128Mi", cpu: "100m" }
          limits:   { memory: "256Mi", cpu: "250m" }
```

---

## 9. Security

1. **Proxmox token แยกสิทธิ์** — ใช้ `cpanel@pve` เดิม แต่จำกัด ACL ที่ `/vms` + pool `customer`
   เท่านั้น อย่าให้แตะ infra VMs (สร้าง Proxmox pool `customer` แล้ว aclmod เฉพาะ pool)
2. **PDNS API key** เก็บใน K8s Secret เท่านั้น, PowerDNS `webserver-allow-from` จำกัดเป็น
   `10.0.21.0/24` (K8s subnet) แทน `10.0.0.0/8`
3. **VLAN isolation** — VLAN 30 ออก internet ได้ แต่ห้ามเข้า VLAN 20/21/80 (ยกเว้น DNS :53)
4. **Quota + rate limit** ที่ API layer กัน user สร้าง VM รัว ๆ
5. **Windows password** สุ่มตอน provision แสดงครั้งเดียว (แบบ AWS get-password-data) —
   ห้ามเก็บ plaintext ใน DB (เก็บ hash หรือไม่เก็บเลย)
6. cloud-init `sshkeys` เท่านั้นสำหรับ Linux — ปิด password SSH login ใน template

---

## 10. HA / Backup / Monitoring

| เรื่อง | วิธี |
|-------|-----|
| cPanel + worker ตาย | K8s reschedule อัตโนมัติ (replicas + liveness probe) |
| Proxmox node ตาย | Proxmox HA group สำหรับ customer VMs (ต้องมี shared storage — Ceph แนะนำ) |
| DNS ตาย | dns1/dns2 primary–secondary อยู่แล้ว, resolver ใน VM ชี้ทั้งคู่ |
| Backup VM ลูกค้า | PBS job รายวัน pool `customer`, retention 7 daily + 4 weekly |
| Monitoring | Prometheus + Grafana (มี record grafana.nuol.edu.la แล้ว) — เพิ่ม pve-exporter + pdns metrics |

---

## 11. ลำดับการ implement (Roadmap)

> ✅ **ทั้ง 4 phases + ระบบ Voucher ถูก implement แล้ว** — ดูวิธี deploy ใน
> docs/11-implementation-runbook.md

```
Phase 1 — Foundation (สัปดาห์ 1–2)
  ├─ เพิ่ม VLAN 30 + vmbr30 ทุก node, firewall rules
  ├─ สร้าง OS templates ทั้ง 7 ตัว (§3)
  ├─ สร้าง zone vm.nuol.edu.la + reverse zone (§6.1)
  └─ รัน SQL migration (§7) + seed plans/templates/ip_pool

Phase 2 — Provisioning (สัปดาห์ 3–4)
  ├─ src/lib/powerdns.ts + src/lib/ipam.ts + API routes
  ├─ scripts/provision-worker.js (create/destroy Linux ก่อน)
  └─ หน้า Create Instance wizard ใน cPanel

Phase 3 — Windows + ความทนทาน (สัปดาห์ 5–6)
  ├─ Windows provisioning (Cloudbase-Init + สุ่ม password)
  ├─ rollback/retry logic + dns-reconcile CronJob
  └─ quota enforcement + admin หน้าจัดการ templates/plans

Phase 4 — Production hardening
  ├─ Proxmox HA + Ceph (ถ้ามี ≥3 nodes)
  ├─ PBS backup job pool customer
  └─ Monitoring + alert (VM สร้างค้าง > 10 นาที ฯลฯ)
```

---

## ❗ ค่าที่ต้องเปลี่ยนก่อนใช้จริง

| ที่ | ค่า | หมายเหตุ |
|----|-----|---------|
| ทุก node | `eno1.30` | NIC จริงของ VLAN 30 |
| PowerDNS | `PDNS_API_KEY` | ตรงกับ pdns.conf บน dns1 |
| K8s secret | `PDNS_API_URL` | IP dns1 จริง |
| Router | firewall rules | บล็อก VLAN 30 → VLAN 20/21/80 |
| Windows ISO | license | ต้องมี Windows Server license ถูกต้อง |
