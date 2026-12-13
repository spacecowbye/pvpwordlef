// Checks the ID token that Google's "Sign in with Google" button hands the page.
// The token is a JWT signed by Google (RS256). We check the signature against
// Google's published keys, then that it was issued by Google, for our client id,
// hasn't expired, and has a verified email. No extra npm package needed.
import crypto from "node:crypto";
import { config } from "../config/config.js";

const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const CLOCK_SKEW_S = 60;

export const googleLoginEnabled = !!config.GOOGLE_CLIENT_ID;

// kid -> KeyObject, refreshed when Google's Cache-Control says so
let keys = new Map();
let keysExpireAt = 0;
let lastFetchAt = 0;

async function fetchKeys(){
    lastFetchAt = Date.now();
    const res = await fetch(CERTS_URL, { signal : AbortSignal.timeout(5000) });
    if(!res.ok) throw new Error(`Google certs answered ${res.status}`);
    const { keys : jwks } = await res.json();
    keys = new Map(jwks.map(jwk => [jwk.kid, crypto.createPublicKey({ key : jwk, format : "jwk" })]));
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
    keysExpireAt = Date.now() + maxAge * 1000;
}

async function getKey(kid){
    // unknown kid: Google may have rotated keys, refetch (at most once a minute)
    if(Date.now() >= keysExpireAt || (!keys.has(kid) && Date.now() - lastFetchAt > 60_000)){
        await fetchKeys();
    }
    return keys.get(kid);
}

const decodePart = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

// Returns { sub, email }. Throws if the token isn't good.
export async function verifyGoogleIdToken(idToken){
    if(!googleLoginEnabled) throw new Error("Google sign-in is not configured");
    const parts = String(idToken ?? "").split(".");
    if(parts.length !== 3 || idToken.length > 4096) throw new Error("Malformed token");

    const header = decodePart(parts[0]);
    if(header.alg !== "RS256") throw new Error(`Unexpected alg ${header.alg}`);
    const key = await getKey(header.kid);
    if(!key) throw new Error("Unknown signing key");

    const signedOk = crypto.verify(
        "sha256",
        Buffer.from(`${parts[0]}.${parts[1]}`),
        key,
        Buffer.from(parts[2], "base64url"));
    if(!signedOk) throw new Error("Bad signature");

    const claims = decodePart(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    if(!ISSUERS.has(claims.iss)) throw new Error("Wrong issuer");
    if(claims.aud !== config.GOOGLE_CLIENT_ID) throw new Error("Wrong audience");
    if(typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_S < now) throw new Error("Expired");
    if(typeof claims.iat === "number" && claims.iat - CLOCK_SKEW_S > now) throw new Error("Issued in the future");
    if(!claims.sub || !claims.email) throw new Error("Missing sub or email");
    if(claims.email_verified !== true && claims.email_verified !== "true") throw new Error("Email not verified");

    return { sub : String(claims.sub), email : String(claims.email).toLowerCase() };
}
