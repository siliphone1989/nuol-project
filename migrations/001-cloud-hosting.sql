-- Migration 001 — Cloud Hosting (Phase 1)
-- Run after schema.sql:  psql -h 10.0.20.46 -U cpanel -d cpanel_db -f migrations/001-cloud-hosting.sql

-- ─── OS Templates ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS os_templates (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL,
  os_family    TEXT NOT NULL CHECK (os_family IN ('ubuntu','debian','rhel','windows','other')),
  tpl_vmid     INTEGER UNIQUE NOT NULL,
  tpl_node     TEXT NOT NULL,
  min_disk_gb  INTEGER NOT NULL DEFAULT 20,
  os_surcharge_per_hour NUMERIC(10,6) NOT NULL DEFAULT 0,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Instance Plans ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS plans (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT UNIQUE NOT NULL,
  vcpu       INTEGER NOT NULL,
  ram_gb     INTEGER NOT NULL,
  disk_gb    INTEGER NOT NULL,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── IPAM Pool (VLAN 30) ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ip_pool (
  ip          INET PRIMARY KEY,
  status      TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('free','reserved','assigned')),
  vmid        INTEGER,
  assigned_at TIMESTAMPTZ
);

-- ─── Provisioning Queue ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS provision_requests (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  action      TEXT NOT NULL CHECK (action IN ('create','destroy')),
  vm_name     TEXT NOT NULL,
  vmid        INTEGER,
  node        TEXT,
  template_id UUID REFERENCES os_templates(id),
  plan_id     UUID REFERENCES plans(id),
  ip          INET,
  fqdn        TEXT,
  ssh_keys    TEXT,
  cipassword  TEXT,          -- cleared by worker right after cloud-init config is applied
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','provisioning','ready','failed','rolled_back')),
  last_step   TEXT,          -- clone | config | resize | start | dns | done
  error       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provision_requests_status ON provision_requests(status);

-- ─── DNS Records (panel-side source of truth, used by dns-reconcile) ─────────
CREATE TABLE IF NOT EXISTS dns_records (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vmid        INTEGER NOT NULL,
  fqdn        TEXT UNIQUE NOT NULL,
  record_type TEXT NOT NULL DEFAULT 'A',
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Extend vm_ownership with hosting metadata ───────────────────────────────
ALTER TABLE vm_ownership
  ADD COLUMN IF NOT EXISTS ip           INET,
  ADD COLUMN IF NOT EXISTS fqdn         TEXT,
  ADD COLUMN IF NOT EXISTS plan_id      UUID REFERENCES plans(id),
  ADD COLUMN IF NOT EXISTS template_id  UUID REFERENCES os_templates(id),
  ADD COLUMN IF NOT EXISTS deleted_at   TIMESTAMPTZ;

-- ─── Per-user quotas ──────────────────────────────────────────────────────────
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS quota_vms     INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS quota_vcpu    INTEGER NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS quota_ram_gb  INTEGER NOT NULL DEFAULT 16,
  ADD COLUMN IF NOT EXISTS quota_disk_gb INTEGER NOT NULL DEFAULT 200;

-- ─── Seeds ────────────────────────────────────────────────────────────────────

INSERT INTO plans (name, vcpu, ram_gb, disk_gb) VALUES
  ('nano',       1,  1,  20),
  ('small',      2,  2,  40),
  ('medium',     2,  4,  60),
  ('large',      4,  8,  100),
  ('xlarge',     8,  16, 200),
  ('win-medium', 4,  8,  80),
  ('win-large',  8,  16, 150)
ON CONFLICT (name) DO NOTHING;

-- ❗ เปลี่ยน tpl_node ให้ตรงกับ node ที่เก็บ template จริง
INSERT INTO os_templates (name, os_family, tpl_vmid, tpl_node, min_disk_gb, os_surcharge_per_hour) VALUES
  ('Ubuntu 22.04 LTS',      'ubuntu',  9001, 'pve-node-01', 20, 0),
  ('Ubuntu 24.04 LTS',      'ubuntu',  9002, 'pve-node-01', 20, 0),
  ('Debian 12',             'debian',  9003, 'pve-node-01', 20, 0),
  ('AlmaLinux 9',           'rhel',    9004, 'pve-node-01', 20, 0),
  ('Rocky Linux 9',         'rhel',    9005, 'pve-node-01', 20, 0),
  ('Windows Server 2022',   'windows', 9101, 'pve-node-01', 60, 0.02),
  ('Windows Server 2025',   'windows', 9102, 'pve-node-01', 60, 0.02)
ON CONFLICT (tpl_vmid) DO NOTHING;

-- IP pool 10.0.30.10 – 10.0.30.250
INSERT INTO ip_pool (ip)
SELECT ('10.0.30.' || g)::inet FROM generate_series(10, 250) g
ON CONFLICT DO NOTHING;
