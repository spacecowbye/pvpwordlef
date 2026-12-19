// Accounts: sign in with an emailed code or with Google, the signed-in user, the leaderboard.
//
//   GET   /api/me                  -> { user | null, rank, auth: { email, google_client_id } | null }
//   PATCH /api/me                  { username }          -> { user }
//   POST  /api/auth/request-code   { email }             -> { ok }
//   POST  /api/auth/verify-code    { email, code }       -> { user, created }  (+ session cookie)
//   POST  /api/auth/google         { credential }        -> { user, created }  (+ session cookie)
//   POST  /api/auth/logout                               -> { ok }
//   GET   /api/leaderboard                               -> { players, you, min_games }
//         ?bots=1 ranks the bots too (players with bot: true)
//
// Without DATABASE_URL every route but /api/me answers 503 and the pages hide sign-in.
import express from "express";
import { config } from "../config/config.js";
import { dbEnabled } from "../db/pool.js";
import { Logger } from "../utils/logger.js";
import { getSessionToken, setSessionCookie, clearSessionCookie } from "../auth/cookies.js";
import { createSession, getSessionUser, refreshSessionIfOld, deleteSession } from "../auth/sessions.js";
import { issueCode, cancelCode, checkCode, overLimit } from "../auth/loginCodes.js";
import { sendLoginCode, emailLoginEnabled } from "../auth/mailer.js";
import { verifyGoogleIdToken, googleLoginEnabled } from "../auth/google.js";
import {
    signInWithEmail, signInWithGoogle, renameUser, toPublicUser, getLeaderboard, getRank,
} from "../db/userRepository.js";
import { LEADERBOARD_SIZE, LEADERBOARD_MIN_GAMES } from "../ranked/leaderboard.js";

const logger = new Logger(import.meta.url);
const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Cloudflare puts the visitor's address in CF-Connecting-IP; nginx's X-Real-IP otherwise
const clientIp = (req) => req.get("cf-connecting-ip") || req.get("x-real-ip") || req.socket.remoteAddress || "unknown";

const fail = (res, status, msg) => res.status(status).json({ ok : false, msg });

function cleanEmail(raw){
    const email = String(raw ?? "").trim().toLowerCase();
    return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

// ---------- middleware ----------

router.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
// parsed here (not app-wide) so a bad body reaches this router's error handler below
router.use("/api", express.json({ limit : "10kb" }));

// Writes must come from our own pages: JSON body (a cross-site form can't send
// that without a CORS preflight we never allow) and, when present, our Origin.
function sameOriginJson(req, res, next){
    const origin = req.get("origin");
    if(origin){
        let host = null;
        try{ host = new URL(origin).host; }catch{}
        if(host !== req.get("host")) return fail(res, 403, "Cross-site request refused.");
    }
    if(!req.is("application/json")) return fail(res, 415, "Send JSON.");
    next();
}

function requireDb(req, res, next){
    if(!dbEnabled) return fail(res, 503, "Accounts are switched off on this server.");
    next();
}

// Sets req.user (DB row) when the session cookie is valid
async function loadUser(req, res, next){
    req.user = null;
    if(!dbEnabled) return next();
    const token = getSessionToken(req.headers.cookie);
    if(!token) return next();
    const user = await getSessionUser(token);
    if(!user){
        clearSessionCookie(res); // expired or logged out elsewhere
        return next();
    }
    req.user = user;
    req.sessionToken = token;
    next();
}

function requireUser(req, res, next){
    if(!req.user) return fail(res, 401, "Sign in first.");
    next();
}

async function startSession(res, user){
    const { token, expiresAt } = await createSession(user.id);
    setSessionCookie(res, token, expiresAt);
}

// ---------- routes ----------

router.get("/api/me", loadUser, async (req, res) => {
    const auth = dbEnabled ? {
        email : emailLoginEnabled,
        google_client_id : googleLoginEnabled ? config.GOOGLE_CLIENT_ID : null,
    } : null;
    if(!req.user) return res.json({ user : null, rank : null, auth });

    // keep regular players signed in: extend the session when it's getting old
    const newExpiry = await refreshSessionIfOld(req.sessionToken, req.user.session_expires_at);
    if(newExpiry) setSessionCookie(res, req.sessionToken, newExpiry);

    const rank = await getRank(req.user, LEADERBOARD_MIN_GAMES);
    res.json({ user : toPublicUser(req.user), rank, auth });
});

router.patch("/api/me", requireDb, sameOriginJson, loadUser, requireUser, async (req, res) => {
    const { user, error } = await renameUser(req.user.id, req.body?.username);
    if(error) return fail(res, 400, error);
    res.json({ ok : true, user : toPublicUser(user) });
});

router.post("/api/auth/request-code", requireDb, sameOriginJson, async (req, res) => {
    if(!emailLoginEnabled) return fail(res, 503, "Email sign-in is not set up yet. Use Google.");
    const email = cleanEmail(req.body?.email);
    if(!email) return fail(res, 400, "That doesn't look like an email address.");

    const { code, error } = await issueCode(email, clientIp(req));
    if(error) return fail(res, 429, error);
    try{
        await sendLoginCode(email, code);
    }catch(err){
        logger.error(`Could not send a login code: ${err.message}`);
        await cancelCode(email);
        return fail(res, 502, "Couldn't send the email. Try again in a moment.");
    }
    res.json({ ok : true });
});

router.post("/api/auth/verify-code", requireDb, sameOriginJson, async (req, res) => {
    const email = cleanEmail(req.body?.email);
    if(!email) return fail(res, 400, "That doesn't look like an email address.");
    if(await overLimit(`auth:verify_ip:${clientIp(req)}`, 60, 3600)){
        return fail(res, 429, "Too many tries. Try again later.");
    }

    const outcome = await checkCode(email, String(req.body?.code ?? "").trim());
    if(outcome === "wrong") return fail(res, 400, "That code isn't right.");
    if(outcome === "expired") return fail(res, 400, "That code has expired. Ask for a new one.");
    if(outcome === "too_many") return fail(res, 400, "Too many wrong tries. Ask for a new code.");

    const { user, created } = await signInWithEmail(email);
    await startSession(res, user);
    logger.info(`User ${user.id} signed in with an email code${created ? " (new account)" : ""}`);
    res.json({ ok : true, user : toPublicUser(user), created });
});

router.post("/api/auth/google", requireDb, sameOriginJson, async (req, res) => {
    if(!googleLoginEnabled) return fail(res, 503, "Google sign-in is not set up on this server.");
    if(await overLimit(`auth:google_ip:${clientIp(req)}`, 60, 3600)){
        return fail(res, 429, "Too many tries. Try again later.");
    }
    let identity;
    try{
        identity = await verifyGoogleIdToken(req.body?.credential);
    }catch(err){
        logger.warn(`Google sign-in refused: ${err.message}`);
        return fail(res, 401, "Google sign-in didn't work. Try again.");
    }
    const { user, created } = await signInWithGoogle(identity);
    await startSession(res, user);
    logger.info(`User ${user.id} signed in with Google${created ? " (new account)" : ""}`);
    res.json({ ok : true, user : toPublicUser(user), created });
});

router.post("/api/auth/logout", requireDb, sameOriginJson, async (req, res) => {
    await deleteSession(getSessionToken(req.headers.cookie));
    clearSessionCookie(res);
    res.json({ ok : true });
});

router.get("/api/leaderboard", requireDb, loadUser, async (req, res) => {
    const bots = req.query.bots === "1";
    const players = await getLeaderboard({ limit : LEADERBOARD_SIZE, minGames : LEADERBOARD_MIN_GAMES, bots });
    const you = req.user ? {
        username : req.user.username,
        rating : req.user.rating,
        games : req.user.games,
        rank : await getRank(req.user, LEADERBOARD_MIN_GAMES, { bots }),
    } : null;
    res.json({ ok : true, players, you, min_games : LEADERBOARD_MIN_GAMES });
});

// Unexpected errors on /api: log them, answer JSON instead of an HTML stack page
router.use("/api", (err, req, res, next) => {
    if(err.type === "entity.parse.failed") return fail(res, 400, "Bad JSON.");
    logger.error(`${req.method} ${req.path} failed: ${err.stack || err}`);
    fail(res, 500, "Something went wrong on our side.");
});

export default router;
