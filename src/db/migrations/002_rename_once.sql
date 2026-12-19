-- Accounts start with a random name and may change it once.
-- Earlier changes weren't recorded, so everyone who already has an account gets one too.
ALTER TABLE users ADD COLUMN name_changed boolean NOT NULL DEFAULT false;
