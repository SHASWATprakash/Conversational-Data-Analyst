PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY,
  branch_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  customer_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  segment TEXT NOT NULL CHECK (segment IN ('retail', 'sme'))
);

CREATE TABLE IF NOT EXISTS onboarding_applications (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  segment TEXT NOT NULL CHECK (segment IN ('retail', 'sme')),
  status TEXT NOT NULL CHECK (status IN ('approved', 'rejected', 'pending')),
  rejection_reason TEXT,
  submitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  amount_inr REAL NOT NULL CHECK (amount_inr > 0),
  txn_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'failed', 'pending')),
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_applications_submitted_at
  ON onboarding_applications(submitted_at);
CREATE INDEX IF NOT EXISTS idx_applications_branch_status
  ON onboarding_applications(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_transactions_customer
  ON transactions(customer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at
  ON transactions(occurred_at);
