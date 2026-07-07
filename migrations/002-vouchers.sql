-- Migration 002 — Voucher Codes & Credit
-- psql -h 10.0.20.46 -U cpanel -d cpanel_db -f migrations/002-vouchers.sql

-- ─── Credit balance on users ─────────────────────────────────────────────────
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS credit_balance       NUMERIC(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS billing_exempt_until TIMESTAMPTZ;

-- ─── Vouchers ─────────────────────────────────────────────────────────────────
-- type = 'credit'      → เติมเครดิต credit_amount USD เข้า balance ผู้ใช้
-- type = 'free_access' → ใช้ cloud ฟรี (ไม่คิดเงิน) เป็นเวลา free_days วัน
CREATE TABLE IF NOT EXISTS vouchers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT UNIQUE NOT NULL,
  description     TEXT,
  type            TEXT NOT NULL CHECK (type IN ('credit','free_access')),
  credit_amount   NUMERIC(12,4),
  free_days       INTEGER,
  max_redemptions INTEGER,                  -- NULL = ไม่จำกัด
  redeemed_count  INTEGER NOT NULL DEFAULT 0,
  per_user_once   BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at      TIMESTAMPTZ,              -- NULL = ไม่หมดอายุ
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT voucher_payload CHECK (
    (type = 'credit'      AND credit_amount > 0) OR
    (type = 'free_access' AND free_days > 0)
  )
);

CREATE TABLE IF NOT EXISTS voucher_redemptions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id     UUID NOT NULL REFERENCES vouchers(id),
  user_id        UUID NOT NULL REFERENCES users(id),
  credit_granted NUMERIC(12,4) NOT NULL DEFAULT 0,
  free_days      INTEGER NOT NULL DEFAULT 0,
  redeemed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (voucher_id, user_id)
);

-- ─── Credit ledger (ทุกการเปลี่ยนแปลง balance ต้องมีรายการที่นี่) ─────────────
CREATE TABLE IF NOT EXISTS credit_transactions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id),
  amount     NUMERIC(12,4) NOT NULL,        -- + เติม / - หักจาก invoice
  reason     TEXT NOT NULL,                 -- 'voucher' | 'invoice' | 'admin_adjust'
  ref_id     UUID,                          -- voucher_id หรือ invoice id
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_tx_user ON credit_transactions(user_id, created_at);
