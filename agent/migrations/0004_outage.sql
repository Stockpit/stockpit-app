-- When the agent could not run (Lighter unreachable, or any other error), so its Telegram chat hears about it once.
-- At most three writes per outage: when it starts, when the chat is told, when it ends.
ALTER TABLE agents ADD COLUMN failing_since INTEGER; -- unix ms of the first failed tick in a row, NULL while it runs
ALTER TABLE agents ADD COLUMN failing_told INTEGER NOT NULL DEFAULT 0; -- 1 once the chat was told about this outage
