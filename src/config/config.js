import dotenv from "dotenv";
import { Logger } from "../utils/logger.js";





const filepath = import.meta.url
const logger = new Logger(filepath)
dotenv.config();


logger.info("Loading in Environment variables from config");
export const config = {
    NODE_ENV : process.env.NODE_ENV,
    PORT : Number(process.env.PORT) || 7001,
    // e.g. redis://redis:6379 in Docker; unset means localhost:6379
    REDIS_URL : process.env.REDIS_URL,
    // e.g. postgres://pvpwordle:secret@db:5432/pvpwordle. Unset: accounts, ranked and
    // the leaderboard are switched off and the site runs guest-only, as before.
    DATABASE_URL : process.env.DATABASE_URL,
    // Email login codes go out through Resend. Unset: the code is written to the log
    // instead (dev only; in production the email option is hidden).
    RESEND_API_KEY : process.env.RESEND_API_KEY,
    MAIL_FROM : process.env.MAIL_FROM || "PvPWordle <login@example.com>",
    // OAuth client id from Google Cloud ("Web application"). Unset: no Google button.
    GOOGLE_CLIENT_ID : process.env.GOOGLE_CLIENT_ID,
}
// never print secrets
console.log({
    ...config,
    DATABASE_URL : config.DATABASE_URL ? "(set)" : undefined,
    RESEND_API_KEY : config.RESEND_API_KEY ? "(set)" : undefined,
});
logger.info("Finished loading in environment variables from config");
