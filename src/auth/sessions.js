// Login sessions. The browser holds a random token in an httpOnly cookie; the
// database only stores its sha256, so the sessions table alone can't log anyone in.
import crypto from "node:crypto";
import { query } from "../db/pool.js";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000;
// a session used with less than this left is extended back to the full 30 days
const REFRESH_BELOW_MS = 15 * 24 * 60 * 60_000;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Returns { token, expiresAt }
export async function createSession(user_id){
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await query("INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)",
        [hashToken(token), user_id, expiresAt]);
    return { token, expiresAt };
}

// The signed-in user for this token, or null. Includes session_expires_at.
export async function getSessionUser(token){
    if(!token || token.length > 100) return null;
    const { rows } = await query(
        `SELECT u.*, s.expires_at AS session_expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.id = $1 AND s.expires_at > now()`,
        [hashToken(token)]);
    return rows[0] ?? null;
}

// Returns the new expiry if the session was extended, otherwise null
export async function refreshSessionIfOld(token, expiresAt){
    if(new Date(expiresAt).getTime() - Date.now() > REFRESH_BELOW_MS) return null;
    const newExpiry = new Date(Date.now() + SESSION_TTL_MS);
    await query("UPDATE sessions SET expires_at = $2 WHERE id = $1", [hashToken(token), newExpiry]);
    return newExpiry;
}

export async function deleteSession(token){
    if(!token) return;
    await query("DELETE FROM sessions WHERE id = $1", [hashToken(token)]);
}

export async function deleteExpiredSessions(){
    const { rowCount } = await query("DELETE FROM sessions WHERE expires_at <= now()");
    return rowCount;
}
