// Postgres connection pool. Accounts, ratings and match history live here;
// rooms and games stay in memory as before.
import pg from "pg";
import { config } from "../config/config.js";
import { Logger } from "../utils/logger.js";

const logger = new Logger(import.meta.url);

// No DATABASE_URL: the site runs guest-only (no sign-in, ranked or leaderboard)
export const dbEnabled = !!config.DATABASE_URL;

export const pool = dbEnabled
    ? new pg.Pool({ connectionString : config.DATABASE_URL, max : 10 })
    : null;

// an idle client erroring (e.g. Postgres restarted) must not crash the server
pool?.on("error", (err) => logger.error(`Postgres pool error: ${err.message}`));

export const query = (text, params) => pool.query(text, params);

// Runs fn(client) inside BEGIN/COMMIT, rolling back if it throws
export async function withTransaction(fn){
    const client = await pool.connect();
    try{
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
    }catch(err){
        await client.query("ROLLBACK").catch(() => {});
        throw err;
    }finally{
        client.release();
    }
}
