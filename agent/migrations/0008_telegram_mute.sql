-- @stockpitai_bot /stop (9 Dec 2026): a chat can turn off every message the bot sends on its own (orders, stops,
-- server outages, funding alerts) without touching the agent. /resume, or linking the chat again, turns them back on.
-- Replies to the chat's own commands still come. One row per muted chat, written only when /stop or /resume changes it.
CREATE TABLE telegram_muted (
  chat_id    TEXT    PRIMARY KEY,
  muted_at   INTEGER NOT NULL  -- unix ms
);
