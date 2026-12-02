-- @stockpitai_bot. A chat is linked to an agent through a one-time code made on the site by the key's owner.
-- chat_id is cleared when the agent is forgotten (the row is deleted).
ALTER TABLE agents ADD COLUMN chat_id TEXT;
CREATE INDEX agents_chat_id ON agents (chat_id);

CREATE TABLE telegram_links (
  code    TEXT    PRIMARY KEY, -- 16 random bytes, url-safe base64
  account INTEGER NOT NULL,
  expires INTEGER NOT NULL     -- unix ms
);
