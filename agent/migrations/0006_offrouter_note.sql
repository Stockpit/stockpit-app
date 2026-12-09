-- The market note's model moves from Workers AI to OffRouter (owner, 7 Dec 2026, src/offrouter.ts). The daily cap is now
-- in dollars, and an AI note keeps the id of the receipt OffRouter signed for it. ai_budget stays as the record of the
-- Workers AI neurons spent before this change; nothing reads or writes it any more.
ALTER TABLE market_note ADD COLUMN receipt TEXT; -- OffRouter receipt id of an AI note, NULL for a note code wrote

-- Dollars OffRouter charged for notes per UTC day (X-OffRouter-Charge-USD), checked against the cap before each call.
CREATE TABLE ai_spend (
  day TEXT PRIMARY KEY, -- YYYY-MM-DD, UTC
  usd REAL NOT NULL
);
