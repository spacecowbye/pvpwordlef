// 6-digit email login codes, kept in Redis (they only live 10 minutes anyway).
//   - one live code per email; asking again replaces it
//   - 5 wrong tries and the code is burnt
//   - single use
// Send limits: 1 code per email per minute, 5 per email per hour, 10 per IP per hour.
import crypto from "node:crypto";
import redis from "../utils/redisClient.js";

const CODE_TTL_S = 10 * 60;
const MAX_ATTEMPTS = 5;

const codeKey = (email) => `auth:code:${email}`;
const attemptsKey = (email) => `auth:code_attempts:${email}`;
const hashCode = (email, code) => crypto.createHash("sha256").update(`${email}:${code}`).digest("hex");

// Counts one hit in a fixed window; true when the limit is exceeded
export async function overLimit(key, limit, windowSeconds){
    const count = await redis.incr(key);
    if(count === 1) await redis.expire(key, windowSeconds);
    return count > limit;
}

// Returns { code } or { error, retryAfter? }
export async function issueCode(email, ip){
    // 1 per minute per email: SET NX succeeds only if no code was sent in the last 60 s
    const fresh = await redis.set(`auth:code_cooldown:${email}`, "1", "EX", 60, "NX");
    if(!fresh) return { error : "Wait a minute before asking for another code.", retryAfter : 60 };
    if(await overLimit(`auth:code_hour:${email}`, 5, 3600)){
        return { error : "Too many codes for this email. Try again in an hour." };
    }
    if(await overLimit(`auth:code_ip:${ip}`, 10, 3600)){
        return { error : "Too many codes from this network. Try again in an hour." };
    }

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    await redis.multi()
        .set(codeKey(email), hashCode(email, code), "EX", CODE_TTL_S)
        .del(attemptsKey(email))
        .exec();
    return { code };
}

// Forget a code that never reached the user (the email failed to send)
export async function cancelCode(email){
    await redis.del(codeKey(email), `auth:code_cooldown:${email}`);
}

// Returns "ok" | "wrong" | "expired" | "too_many"
export async function checkCode(email, code){
    if(!/^\d{6}$/.test(String(code ?? ""))) return "wrong";
    const stored = await redis.get(codeKey(email));
    if(!stored) return "expired";

    // counted atomically, so parallel guesses can't get past the limit
    const [[, attempts]] = await redis.multi()
        .incr(attemptsKey(email)).expire(attemptsKey(email), CODE_TTL_S).exec();
    if(attempts > MAX_ATTEMPTS){
        await redis.del(codeKey(email));
        return "too_many";
    }

    const given = Buffer.from(hashCode(email, code));
    if(!crypto.timingSafeEqual(given, Buffer.from(stored))) return "wrong";

    // single use: only the request that actually deletes it wins
    const deleted = await redis.del(codeKey(email));
    if(!deleted) return "expired";
    await redis.del(attemptsKey(email));
    return "ok";
}
