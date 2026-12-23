-- Bots no longer in src/bot/roster.js are retired, not deleted, so past games keep their
-- opponent. syncBots sets this at every startup.
ALTER TABLE bots ADD COLUMN active boolean NOT NULL DEFAULT true;
