# PvPWordle

Real-time head-to-head Wordle. Two anonymous players are matched from the home page, land in a duel room at `/duel/:room_id`, and race to solve the same hidden word. Each player sees the opponent's progress as colours only, never the opponent's letters.

**Status:** work in progress. Duels run end to end (matchmaking, joining, guessing, animations). A game ends when someone solves the word (the first solver wins), both players run out of attempts (a draw), a player's duel tab disconnects and doesn't come back within 20 seconds (the other player wins by forfeit), a player resigns (the other wins), or both agree to a draw. **Resign** (tap twice to confirm) and **Offer draw** sit under your name beside the board (on phones, in the top bar). A draw offer lapses after 20 seconds unanswered; each player can offer once every 30 seconds, and offering while the opponent's offer is pending accepts it. Bots answer draw offers too: usually yes when their own game is going badly, rarely when they're close. Reloading or reopening the duel link within those 20 seconds resumes the game. Not yet done: match timer. See `todo.md` and `notes_to_self/plans.md`.

## Stack

- Node.js (ES modules), Express 5, Socket.IO 4
- Redis (via `ioredis`) for the matchmaking queues, login codes and rate limits
- Postgres (via `pg`) for accounts, ratings and ranked match history
- `winston` for logging, `dotenv` for config
- Plain HTML/JS on the client, no build step

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start Redis on the default address, `localhost:6379`. `ioredis` connects there with no config, and the server exits if it can't write to the queue.
3. Copy `.env.sample` to `.env` and fill it in (every setting is explained there).
   For accounts locally, start Postgres and make the database once:
   ```bash
   brew services start postgresql@18
   createdb pvpwordle
   ```
   Tables are created at startup (`src/db/migrations/`). Without `DATABASE_URL` the site
   runs guest-only: no sign-in, ranked or leaderboard. Without `RESEND_API_KEY`, email
   login codes are printed in the server log instead of being sent.
   The server listens on port 7001 (`PORT` overrides it).
   The allowed-word list is `src/utils/allowedWords.txt`, loaded into memory at startup. Only the server checks guesses.
4. Run the server:
   ```bash
   npm start        # node src/index.js
   npm run dev      # nodemon, restarts on change
   ```
   Then open `http://localhost:7001/`.

## Deploy (Docker Compose + nginx)

The stack is four containers: **nginx** published on host port 7001, the Node **app**, **redis**, and **db** (Postgres 16, data in the `pgdata` volume).
Before the first deploy, create `.env` next to `docker-compose.yml` from `.env.sample`; at least `POSTGRES_PASSWORD` is required. nginx proxies everything to the app, including Socket.IO WebSockets. All images are multi-arch, so it builds natively on a Raspberry Pi (64-bit OS).

On the Pi:

```bash
curl -fsSL https://get.docker.com | sh      # once: install Docker + Compose
sudo usermod -aG docker $USER               # once: then log out and back in
git clone <your repo> pvpWordle && cd pvpWordle
./deploy.sh                                 # build and start
```

| Command | What it does |
| --- | --- |
| `./deploy.sh` | build the app image, start or restart everything, wait for health, test `nginx.conf` and recreate nginx, check the site through nginx |
| `./deploy.sh --pull` | `git pull` first, then the same as above |
| `./deploy.sh status` | container status and health |
| `./deploy.sh logs` | follow the app logs |
| `./deploy.sh down` | stop and remove the containers |
| `./stop.sh` | stop and remove the containers (`--image` also deletes the app image) |

The port is fixed: the app listens on 7001 inside Docker, and nginx is published as `7001:80` on the host. The public domain reaches it through Cloudflare Tunnel (`cloudflared` on the Pi), whose public hostname points at `http://localhost:7001` in the Cloudflare dashboard.

Containers restart on their own after a reboot (`restart: unless-stopped`).

Files: `Dockerfile`, `docker-compose.yml`, `nginx.conf`, `deploy.sh`.

Notes:
- Run **one** app container only. Rooms and games live in that process's memory.
- Redeploying restarts the app, which ends any games in progress.
- HTTPS is handled by Cloudflare; nginx and the app speak plain HTTP.
- Locally, the app reads `REDIS_URL` (default `localhost:6379`). Compose sets it to `redis://redis:6379`.
- Back up the database with `./backup-db.sh` (keeps the newest 14 dumps in `backups/`; cron line and restore command at the top of the script).

## How a match works

1. **Home (`public/index.html`).** Clicking **Quick duel · 1v1** emits `matchmaking:anon:join` (Play ranked uses `matchmaking:ranked:join`). The server stores the player in a Redis sorted set, scored by timestamp.
2. **Matchmaking (`src/services/matchmakingService.js`).** Runs every 2.1 seconds, pairs the two oldest queued players, creates a room, and tells both clients to go to `/duel/<room_id>`.
3. **Duel room (`/duel/:room_id`).** The page emits `duel:anon:joinRoom`. Each player has a random sarcastic name such as "Discount Shakespeare" (`src/utils/usernameUtils.js`). The server sends both names (`duel:anon:PLAYER_NAMES`), shown on cards either side of the board; the arrows beside the board show which row each player is on. The first player waits. When the second joins, the server emits `duel:anon:ROOM_READY` and starts a game with a random answer.
4. **Guessing.** The client emits `duel:anon:SUBMIT_GUESS`. The server checks the word against the allowed list (rejecting it with `duel:anon:invalidGuess`), evaluates it and sends:
   - the guessing player the letters and statuses (`duel:anon:guess_result`)
   - the opponent only the statuses and the row number (`duel:anon:opp_guess_result`)
5. **Animations (`public/duelDynamicUi.js`, `public/duel.html`).** Your own row flips to reveal. The opponent's row is animated in colour only, then their arrow moves down. Key input is ignored while any animation is playing.

Full event list and payloads: `notes_to_self/Sockets.md`.

## Accounts, ranked and the leaderboard

Guests can play everything, unrated, and only ever meet other guests. Signing in adds a rating, ranked duels and the leaderboard at `/leaderboard`.

- **Sign in** (top right on the home page): "Continue with Google", or an email address and the 6-digit code mailed to it. No passwords and no username step. A new account gets a unique funny name, which can be changed once. Right after sign-up a "Welcome! Pick your name" step offers the change (or keeping the funny name), and until the name is changed a green dot on the Profile chip points at **Pick your own name** in the menu; opening the menu once clears the dot (remembered per account in `localStorage`). Google and email sign-in with the same address are the same account.
- **Play ranked** (signed in only) uses its own queue, `matchmaking:ranked:join`, and pairs the closest ratings. There is no rating limit: two waiting humans always play each other rather than a bot. One ranked game or queue entry per account at a time; clicking Play ranked within 20 seconds of leaving an unfinished game goes back to that game.
- **Elo:** everyone starts at 800. K is 40 for the first 20 ranked games, then 20. Solving first is a win; both out of guesses, the clock running out or an agreed draw is a draw; resigning or leaving mid-game is a loss. Games that never started (no-show, or left before the start) don't count. The result dialog shows the change, e.g. "Rating 816 (+16)".
- **Leaderboard:** the top 100 players with at least 5 ranked games, bots left out unless you switch them on. Locally, `npm run seed` fills it with sample players and `npm run seed -- --clear` removes them; it refuses any database that is not on localhost.

Code: `src/routes/auth.routes.js` (API, listed at the top), `src/auth/` (sessions, codes, mail, Google token check), `src/db/` (pool, migrations, queries), `src/ranked/` (Elo, pairing, saving results), `public/account.js` (top bar + sign-in dialog), `public/leaderboard.html`. Tests: `npm test`.

**Ranked explainer:** `public/ranked-wordle.html` (`/ranked-wordle`) states the start rating, K factor examples, clock and berserk rules; update it when those change.

**Articles:** `public/wordle-tips.html` (`/wordle-tips`), `public/best-wordle-starting-word.html` (`/blog/best-wordle-starting-word`) and `public/why-not-adieu-or-audio.html` (`/blog/why-not-adieu-or-audio`), listed on `public/blog.html` (`/blog`). Their numbers were worked out from `src/utils/wordList.js` and the bot solver, so recheck them if that list changes. A new page needs a route in `src/routes/duel.routes.js`, a line in `public/sitemap.xml` and an entry in `public/blog.html`.

Setting up the outside services (values go in `.env`, see `.env.sample`):
- **Google:** Google Cloud Console → APIs & Services → Credentials → OAuth client ID, type "Web application". Authorized JavaScript origins: your `https://` domain and `http://localhost:7001`. Copy the client ID into `GOOGLE_CLIENT_ID`; the client secret isn't needed.
- **Resend (email codes):** verify your sending domain (add its DNS records in Cloudflare), create an API key for `RESEND_API_KEY`, and set `MAIL_FROM` to an address on that domain. Until then, production shows only the Google button.

## Bots (while the site is quiet)

Anyone still waiting in either queue after 9 seconds gets a bot instead (`src/bot/`). Two waiting humans are always paired with each other first.

- The bot is an ordinary duel player with a fake socket, so the clock, results, forfeits and taunts work unchanged. **It stays undercover until the game ends:** the queue screen says "Opponent found" and it plays under a normal random name. At game over its card flips to its real nickname ("Ctrl+Alt+Defeat", "Toaster With Opinions") labelled **Bot** with the bot logo (`public/bot.svg`). The server keeps the real name back until `game_over` (`bot`, `bot_name`).
- **Ranked bots are lasting characters** (`src/bot/roster.js`): 5 bots, each with a fixed skill and its own row in the `bots` table, separate from `users`. A player gets one of the two closest in rating. A bot taken off the roster is retired at the next startup: its row and history stay, but it plays no more and leaves the leaderboard. The game is rated for both sides, so bots win and lose points too. They only ever play people. Their side of each game is in `bot_match_players`.
- **Leaderboard:** bots are hidden unless **Show bots** is switched on (`/api/leaderboard?bots=1`), and then carry the bot logo. They need 5 games like everyone else. The page sent to crawlers never includes them.
- **Quick-duel bots** are made up on the spot with skill 0.5 and nothing is rated.
- **How they guess** (`src/bot/botSolver.js`): they keep the answers that fit their colours and play the word that splits those into the most groups, even one that can't be the answer. Low skill means more random and sloppy guesses. Skill 0.5 solves 98% of words in 3.8 guesses on average, 1.0 solves all of them in 3.3. After a quicker first word they think about 11 to 67 s per guess, depending on skill. When the opponent is one step from solving it they speed up and only play words that could win. They never accept a draw once the opponent is out of guesses.

## Rooms with friends (2–6 players)

**Play with friends** on the home page calls `POST /api/rooms` and opens `/room/:code`. The first person in is the host, and everyone else joins from the shared link. In the lobby, players pick their names, and the host presses Start once at least two are connected. Everyone races the same word. You see your own board with the usual flips. Each other player is just an arrow beside your board in their colour, with no names, letters or colours shown. That colour is theirs on every screen: their name in the lobby and results, and their text taunts, which pop up above their arrow. The round ends when everyone has solved it or used up their guesses, or the 8-minute clock runs out. Players are placed in the order they solved. The results show everyone's colour grid, and the host can start another round.

Code: `src/party/partyManager.js` (game logic), `src/sockets/partySockets.js` (events, listed at the top), `public/room.html` + `public/room.js`. Rooms are separate from the duel code.

## Project layout

```
src/
  index.js                      entrypoint: Express + Socket.IO + startup
  config/config.js              reads .env
  routes/duel.routes.js         GET /duel/:room_id
  controllers/game.controller.js serves public/duel.html
  sockets/socketConnections.js  all socket event handlers
  services/
    matchmakingService.js       Redis queue, pairs players every 2.1s
    userService.js              user_id -> socket and user object maps
  game/
    roomManager.js              rooms, membership, verification
    gameManager.js              guess processing, emits result events
  classes/
    AnonymousPlayer.js          player data
    Room.js                     room data
    Game.js                     game state (answer, status, players)
  utils/
    gameUtils.js                word list, guess evaluation
    wordList.js                 answer words
    allowedWords.txt            allowed guesses, loaded into memory
    redisUtils.js              JSON helpers for Redis
    randomUtils.js              room id generation
    usernameUtils.js            random "<word> <animal>" display names
    logger.js                   winston logger

public/
  index.html                    home page, matchmaking
  duel.html                     game page: layout, styles, main script
  duelDynamicUi.js              board reveal, opponent animations, toasts
  duelSocketEvents.js           socket.io client wiring
  berserkShow.js                the berserk explosion and its explainer strip, kept off the grid (both players see it)
  berserkSound.js               its sound
```

## Known issues

