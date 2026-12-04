-- 4 Dec 2026 (owner): the agent belongs to the account, not to a browser. The server keeps the sealed key in both
-- modes, so any browser the account's wallet signs in to gets the same agent. `mode` says who trades with the key:
-- 'server' ("Run on its own", the cron) or 'ask' ("Ask first", an open page, after the user approves each order).
-- Every row before this was handed over to run on its own, so they start as 'server'.
ALTER TABLE agents ADD COLUMN mode TEXT NOT NULL DEFAULT 'server';

-- Keys the user removed with "Remove agent". A browser that still holds a copy cannot save it back, which would bring
-- a removed agent back to life. One write per removal.
CREATE TABLE removed_keys (
  account INTEGER NOT NULL,
  pubkey  TEXT    NOT NULL,
  at      INTEGER NOT NULL,
  PRIMARY KEY (account, pubkey)
);
