-- Holder extras (owner, 15 Dec 2026).
-- The vote on /token: one row per wallet and vote. `at` is the time inside the signed message, so an older signature never
-- replaces a newer choice. `counted` stays NULL until the vote closes and the wallet's balance is read again: 1 the vote
-- counts, 0 the wallet no longer holds enough.
CREATE TABLE votes (
  vote    TEXT    NOT NULL,
  wallet  TEXT    NOT NULL,
  choice  TEXT    NOT NULL,
  at      INTEGER NOT NULL,
  counted INTEGER,
  PRIMARY KEY (vote, wallet)
);

-- The daily summary: the last New York day this agent's chat was handled, and whether the chat turned it off.
ALTER TABLE agents ADD COLUMN summary_day TEXT;
ALTER TABLE agents ADD COLUMN summary_off INTEGER NOT NULL DEFAULT 0;
