-- Exits in "Ask first" (owner, 15 Dec 2026): the user approves every position that opens, and our server closes it at the
-- stop, the take profit or the rule's close level, also with every page closed. One row per position opened through
-- Stockpit, so a position opened by hand on Lighter is never touched. Written when an order is approved, deleted once
-- Lighter shows the position is gone: two writes per position.
CREATE TABLE guards (
  account INTEGER NOT NULL,
  market  INTEGER NOT NULL,
  side    TEXT    NOT NULL CHECK (side IN ('long', 'short')),
  by      TEXT    NOT NULL CHECK (by IN ('rule', 'own')), -- 'own': the user's own order, closed only at stop or take profit
  at      INTEGER NOT NULL,                               -- unix ms it was approved
  PRIMARY KEY (account, market)
);
