-- One row per Lighter account handed to "Run on its own". The seed is sealed (AES-GCM, AGENT_SEAL_KEY).
-- Writes are budgeted (shared 50M/month): a tick writes `note` only when it changes, `day_equity` once a day,
-- and a receipt only when something was sent.
CREATE TABLE agents (
  account     INTEGER PRIMARY KEY,
  wallet      TEXT    NOT NULL,
  slot        INTEGER NOT NULL,
  pubkey      TEXT    NOT NULL,
  seed_sealed TEXT    NOT NULL,
  markets     TEXT    NOT NULL, -- JSON array, read from the key's lock on Lighter at hand-over
  valid_until INTEGER NOT NULL, -- the key's lock expiry, unix seconds
  rule        TEXT    NOT NULL, -- JSON CarryRule
  limits      TEXT    NOT NULL, -- JSON Limits
  status      TEXT    NOT NULL CHECK (status IN ('running', 'stopped')),
  note        TEXT,             -- what the last tick decided, in words
  day         TEXT,             -- UTC date of day_equity
  day_equity  REAL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE receipts (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  account INTEGER NOT NULL,
  at      INTEGER NOT NULL,
  body    TEXT    NOT NULL -- JSON Receipt
);
CREATE INDEX receipts_account_at ON receipts (account, at DESC);
