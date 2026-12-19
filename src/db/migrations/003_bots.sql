-- Ranked bots. They live in their own tables, never in users: no email, no login.
-- The rows come from src/bot/roster.js at startup; ratings only change through
-- ranked games against people (src/db/matchRepository.js).
CREATE TABLE bots (
    id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       text NOT NULL UNIQUE,
    skill      real NOT NULL CHECK (skill BETWEEN 0 AND 1),
    rating     integer NOT NULL,
    games      integer NOT NULL DEFAULT 0,
    wins       integer NOT NULL DEFAULT 0,
    losses     integer NOT NULL DEFAULT 0,
    draws      integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bots_rating_idx ON bots (rating DESC);

-- The bot's side of a ranked game. The person's side is in match_players.
CREATE TABLE bot_match_players (
    match_id      integer PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    bot_id        integer NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    result        text NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
    guesses       text[] NOT NULL,
    rating_before integer NOT NULL,
    rating_after  integer NOT NULL
);
CREATE INDEX bot_match_players_bot_idx ON bot_match_players (bot_id, match_id DESC);
