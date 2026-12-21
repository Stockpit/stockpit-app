-- Autopilot opens positions only for wallets holding 1,000,000 $STOCKPIT (owner, 15 Dec 2026). The last UTC day the
-- wallet's balance was read and was enough, or NULL when the last read was too low or none was made yet. One write per
-- agent per day.
ALTER TABLE agents ADD COLUMN holder_day TEXT;
