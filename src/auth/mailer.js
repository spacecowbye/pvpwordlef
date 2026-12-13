// Sends login codes through Resend (https://resend.com), using plain fetch.
// Without RESEND_API_KEY the code is written to the server log instead, for local dev.
import { config } from "../config/config.js";
import { Logger } from "../utils/logger.js";
import { loginCodeEmailHtml, loginCodeEmailText } from "./emailTemplates.js";

const logger = new Logger(import.meta.url);

export const mailEnabled = !!config.RESEND_API_KEY;

// Email login is offered when mail works, or anywhere but production (code in the log)
export const emailLoginEnabled = mailEnabled || config.NODE_ENV !== "production";

export async function sendLoginCode(email, code){
    if(!mailEnabled){
        logger.warn(`[DEV, no RESEND_API_KEY] Login code for ${email}: ${code}`);
        return;
    }
    const res = await fetch("https://api.resend.com/emails", {
        method : "POST",
        headers : {
            "Authorization" : `Bearer ${config.RESEND_API_KEY}`,
            "Content-Type" : "application/json",
        },
        body : JSON.stringify({
            from : config.MAIL_FROM,
            to : [email],
            subject : `${code} is your pvpWordle code`,
            text : loginCodeEmailText(code),
            html : loginCodeEmailHtml(code),
        }),
        signal : AbortSignal.timeout(10_000),
    });
    if(!res.ok){
        const body = await res.text().catch(() => "");
        throw new Error(`Resend answered ${res.status}: ${body.slice(0, 300)}`);
    }
}
