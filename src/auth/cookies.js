import { config } from "../config/config.js";

export const SESSION_COOKIE = "pvp_session";

// "a=1; b=2" -> { a: "1", b: "2" }
export function parseCookies(header){
    const cookies = {};
    for(const part of String(header ?? "").split(";")){
        const eq = part.indexOf("=");
        if(eq < 0) continue;
        const name = part.slice(0, eq).trim();
        if(!name || name in cookies) continue;
        try{
            cookies[name] = decodeURIComponent(part.slice(eq + 1).trim());
        }catch{
            // malformed value: ignore it
        }
    }
    return cookies;
}

export const getSessionToken = (cookieHeader) => parseCookies(cookieHeader)[SESSION_COOKIE] || null;

// httpOnly: page scripts can't read it. SameSite=Lax: not sent on cross-site POSTs.
// Secure in production (the site is https through Cloudflare).
const cookieOptions = () => ({
    httpOnly : true,
    secure : config.NODE_ENV === "production",
    sameSite : "lax",
    path : "/",
});

export function setSessionCookie(res, token, expiresAt){
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), expires : expiresAt });
}

export function clearSessionCookie(res){
    res.clearCookie(SESSION_COOKIE, cookieOptions());
}
