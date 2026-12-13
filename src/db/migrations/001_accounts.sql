-- Accounts, sessions and ranked match history.

CREATE TABLE users (
    id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         text NOT NULL UNIQUE,           -- always stored lowercased
    google_sub    text UNIQUE,                    -- Google account id, once they use Google sign-in
    username      text NOT NULL,
    rating        integer NOT NULL DEFAULT 800,
    games         integer NOT NULL DEFAULT 0,     -- ranked games only
    wins          integer NOT NULL DEFAULT 0,
    losses        integer NOT NULL DEFAULT 0,
    draws         integer NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_login_at timestamptz NOT NULL DEFAULT now()
);
-- "Bard" and "bard" can't both exist
CREATE UNIQUE INDEX users_username_lower_idx ON users (lower(username));
CREATE INDEX users_rating_idx ON users (rating DESC);

-- id is sha256(cookie token), so a leaked table can't be used to log in
CREATE TABLE sessions (
    id         text PRIMARY KEY,
    user_id    integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- One row per finished ranked duel. Written once, when the game ends.
CREATE TABLE matches (
    id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id     text NOT NULL UNIQUE,             -- also stops a result being applied twice
    reason      text NOT NULL,                    -- solved | out_of_attempts | timeout | abandoned
    answer      text NOT NULL,
    finished_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE match_players (
    match_id      integer NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    user_id       integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    result        text NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
    guesses       text[] NOT NULL,
    rating_before integer NOT NULL,
    rating_after  integer NOT NULL,
    PRIMARY KEY (match_id, user_id)
);
CREATE INDEX match_players_user_idx ON match_players (user_id, match_id DESC);
