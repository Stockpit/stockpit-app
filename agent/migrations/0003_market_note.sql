-- The shared market note (PLAN section 13): one row, rewritten every 15 minutes (96 writes a day).
CREATE TABLE market_note (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  text     TEXT    NOT NULL,
  source   TEXT    NOT NULL CHECK (source IN ('ai', 'code')), -- 'code' when the model's note could not be used
  paused   INTEGER NOT NULL,          -- 1 when the daily neuron cap stopped the model call
  facts    TEXT    NOT NULL,          -- JSON string[]: the facts code picked, numbers and units included
  snapshot TEXT    NOT NULL,          -- JSON {symbol: funding % a year}, to say what changed next time
  read_at  INTEGER NOT NULL,          -- unix ms of the Lighter read
  made_at  INTEGER NOT NULL           -- unix ms the note was written
);

-- Workers AI neurons spent on notes per UTC day, checked against the daily cap before each call (1 write per note).
CREATE TABLE ai_budget (
  day     TEXT PRIMARY KEY, -- YYYY-MM-DD, UTC
  neurons REAL NOT NULL
);
