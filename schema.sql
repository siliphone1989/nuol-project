-- NUOL Cloud Panel — PostgreSQL Schema
-- Target: Panel-db (10.0.20.46)

-- ─── Users ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  proxmox_username TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── VMs (cache / ownership mapping) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vm_ownership (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vmid       INTEGER NOT NULL,
  node       TEXT NOT NULL,
  vm_name    TEXT NOT NULL,
  owner_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (vmid, node)
);

-- ─── Pricing Config ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pricing_config (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cpu_core_per_hour    NUMERIC(10,6) NOT NULL DEFAULT 0.005,
  ram_gb_per_hour      NUMERIC(10,6) NOT NULL DEFAULT 0.003,
  disk_gb_per_hour     NUMERIC(10,6) NOT NULL DEFAULT 0.0001,
  network_gb_per_gb    NUMERIC(10,6) NOT NULL DEFAULT 0.05,
  currency             TEXT NOT NULL DEFAULT 'USD',
  effective_from       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Resource Usage (hourly snapshots) ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS resource_usage (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vmid            INTEGER NOT NULL,
  vm_name         TEXT NOT NULL,
  node            TEXT NOT NULL,
  period_start    TIMESTAMPTZ NOT NULL,
  period_end      TIMESTAMPTZ NOT NULL,
  avg_cpu_cores   NUMERIC(8,4) NOT NULL DEFAULT 0,
  avg_ram_gb      NUMERIC(10,4) NOT NULL DEFAULT 0,
  avg_disk_gb     NUMERIC(12,4) NOT NULL DEFAULT 0,
  network_in_gb   NUMERIC(12,4) NOT NULL DEFAULT 0,
  network_out_gb  NUMERIC(12,4) NOT NULL DEFAULT 0,
  uptime_hours    NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resource_usage_user_period
  ON resource_usage(user_id, period_start, period_end);

-- ─── Invoices ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS invoices (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL,
  user_id        UUID NOT NULL REFERENCES users(id),
  period_start   TIMESTAMPTZ NOT NULL,
  period_end     TIMESTAMPTZ NOT NULL,
  issued_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_at         TIMESTAMPTZ NOT NULL,
  paid_at        TIMESTAMPTZ,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('draft','pending','paid','overdue','cancelled')),
  line_items     JSONB NOT NULL DEFAULT '[]',
  subtotal       NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax            NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_amount     NUMERIC(12,2) NOT NULL DEFAULT 0,
  total          NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency       TEXT NOT NULL DEFAULT 'USD',
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);

-- ─── Payments ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id  UUID NOT NULL REFERENCES invoices(id),
  user_id     UUID NOT NULL REFERENCES users(id),
  amount      NUMERIC(12,2) NOT NULL,
  currency    TEXT NOT NULL DEFAULT 'USD',
  method      TEXT NOT NULL CHECK (method IN ('bank_transfer','credit_card','cash','crypto')),
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','completed','failed','refunded')),
  reference   TEXT NOT NULL DEFAULT '',
  paid_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Seed: default admin + pricing ───────────────────────────────────────────
-- Password: admin1234  (bcrypt hash — change before deploy!)
INSERT INTO users (email, name, password_hash, role, proxmox_username)
VALUES (
  'admin@nuol.edu.la',
  'NUOL Admin',
  '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TsudevrnbkqMUbPAQb5HqrXLKN6',
  'admin',
  'root'
) ON CONFLICT (email) DO NOTHING;

INSERT INTO pricing_config (cpu_core_per_hour, ram_gb_per_hour, disk_gb_per_hour, network_gb_per_gb, currency)
VALUES (0.005, 0.003, 0.0001, 0.05, 'USD')
ON CONFLICT DO NOTHING;
