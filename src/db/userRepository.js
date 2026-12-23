// Accounts. A user is identified by email; Google sign-in links to the same row
// when the Google account has the same (verified) email.
import { query } from "./pool.js";
import { generateUsername } from "../utils/usernameUtils.js";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 24;
const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.'-]*$/;
const UNIQUE_VIOLATION = "23505";

// What the browser sees about its own account (email included: it's theirs)
export const toPublicUser = (row) => row && ({
    id : row.id,
    email : row.email,
    username : row.username,
    can_rename : !row.name_changed,
    rating : row.rating,
    games : row.games,
    wins : row.wins,
    losses : row.losses,
    draws : row.draws,
});

// Trims and squeezes spaces. Returns { username } or { error }.
export function cleanUsername(raw){
    const username = String(raw ?? "").trim().replace(/\s+/g, " ");
    if(username.length < USERNAME_MIN || username.length > USERNAME_MAX){
        return { error : `Names are ${USERNAME_MIN}–${USERNAME_MAX} characters.` };
    }
    if(!USERNAME_RE.test(username)){
        return { error : "Use letters, numbers, spaces and - _ . ' only." };
    }
    return { username };
}

// A funny name that fits the length limit; uniqueness is checked by the insert
function randomUsername(attempt){
    let name;
    do{ name = generateUsername(); } while(name.length > USERNAME_MAX);
    // after a few clashes, add a number: "Budget Bard 482"
    if(attempt >= 5){
        name = `${name.slice(0, USERNAME_MAX - 4)} ${Math.floor(100 + Math.random() * 900)}`;
    }
    return name;
}

const isUsernameClash = (err) => err.code === UNIQUE_VIOLATION && err.constraint === "users_username_lower_idx";

export async function getUserById(id){
    const { rows } = await query("SELECT * FROM users WHERE id = $1", [id]);
    return rows[0] ?? null;
}

// Email-code login: the account for this email, created on first login.
// Returns { user, created }.
export async function signInWithEmail(email){
    const { rows } = await query(
        "UPDATE users SET last_login_at = now() WHERE email = $1 RETURNING *", [email]);
    if(rows[0]) return { user : rows[0], created : false };
    return createUser(email, null);
}

// Google login: by Google id first, then by email (linking Google to that
// account), otherwise a new account. Returns { user, created }.
export async function signInWithGoogle({ sub, email }){
    let { rows } = await query(
        "UPDATE users SET last_login_at = now() WHERE google_sub = $1 RETURNING *", [sub]);
    if(rows[0]) return { user : rows[0], created : false };

    ({ rows } = await query(
        "UPDATE users SET google_sub = $2, last_login_at = now() WHERE email = $1 AND google_sub IS NULL RETURNING *",
        [email, sub]));
    if(rows[0]) return { user : rows[0], created : false };

    return createUser(email, sub);
}

async function createUser(email, googleSub){
    for(let attempt = 0; attempt < 20; attempt++){
        try{
            const { rows } = await query(
                `INSERT INTO users (email, google_sub, username) VALUES ($1, $2, $3)
                 ON CONFLICT (email) DO NOTHING RETURNING *`,
                [email, googleSub, randomUsername(attempt)]);
            if(rows[0]) return { user : rows[0], created : true };
            // created by a parallel request a moment ago
            const existing = await query("SELECT * FROM users WHERE email = $1", [email]);
            return { user : existing.rows[0], created : false };
        }catch(err){
            if(!isUsernameClash(err)) throw err;
        }
    }
    throw new Error("Could not find a free username");
}

// Each account can change its name once; saving the same name again doesn't count.
// The check is part of the UPDATE, so two requests at once can't both get through.
// Returns { user } or { error }
export async function renameUser(id, rawName){
    const { username, error } = cleanUsername(rawName);
    if(error) return { error };
    try{
        const { rows } = await query(
            `UPDATE users SET username = $2, name_changed = true
             WHERE id = $1 AND NOT name_changed AND username <> $2 RETURNING *`,
            [id, username]);
        if(rows[0]) return { user : rows[0] };
        const user = await getUserById(id);
        if(!user) return { error : "Account not found." };
        if(user.username === username) return { user };
        return { error : "You've already changed your name once." };
    }catch(err){
        if(isUsernameClash(err)) return { error : "That name is taken." };
        throw err;
    }
}

// Everyone who can be on the leaderboard. Bots ($2) are in their own table.
const RANKED_PLAYERS = `(
    SELECT id, username, rating, games, wins, losses, draws, false AS bot FROM users WHERE games >= $1
    UNION ALL
    SELECT id, name, rating, games, wins, losses, draws, true FROM bots WHERE active AND games >= $1 AND $2::boolean
) AS players`;

// Top players by rating, among those with at least minGames ranked games.
// bots: rank the bots among them too.
export async function getLeaderboard({ limit, minGames, bots = false }){
    const { rows } = await query(
        `SELECT username, rating, games, wins, losses, draws, bot,
                (rank() OVER (ORDER BY rating DESC))::int AS rank
         FROM ${RANKED_PLAYERS}
         ORDER BY rating DESC, games DESC, bot, id
         LIMIT $3`,
        [minGames, bots, limit]);
    return rows;
}

// This player's place on the leaderboard, or null if they haven't played enough
export async function getRank(user, minGames, { bots = false } = {}){
    if(user.games < minGames) return null;
    const { rows } = await query(
        `SELECT count(*)::int + 1 AS rank FROM ${RANKED_PLAYERS} WHERE rating > $3`,
        [minGames, bots, user.rating]);
    return rows[0].rank;
}
