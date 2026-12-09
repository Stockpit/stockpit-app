-- @stockpitai_bot funding alerts (8 Dec 2026): any private chat may ask to be told when a stock perp's yearly funding
-- crosses a level. Free, no agent or link needed; at most 3 per chat. A positive level fires when funding rises to it or
-- above, a negative one when it falls to it or below. `armed` goes to 0 when the alert fires and back to 1 once funding
-- is back on the other side, so a chat is told once per crossing, and rows are written only when that flag changes.
CREATE TABLE funding_alerts (
  chat_id    TEXT    NOT NULL,
  symbol     TEXT    NOT NULL,  -- Lighter symbol, upper case
  apr        REAL    NOT NULL,  -- % a year, at the current hourly rate
  armed      INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,  -- unix ms
  PRIMARY KEY (chat_id, symbol)
);
