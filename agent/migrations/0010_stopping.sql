-- Stop is a promise to close everything. 1 from the moment the user presses it until a later minute finds nothing open in
-- the key's markets; the cron keeps closing meanwhile. Until 15 Dec 2026 one failed read left the agent stopped with its
-- position open and nobody on it.
ALTER TABLE agents ADD COLUMN stopping INTEGER NOT NULL DEFAULT 0;
