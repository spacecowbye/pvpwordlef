// Applies src/db/migrations/*.sql in name order, each once, at startup.
// Applied names are kept in schema_migrations. An advisory lock stops two
// processes from migrating at the same time.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";
import { Logger } from "../utils/logger.js";

const logger = new Logger(import.meta.url);
const MIGRATIONS_DIR = fileURLToPath(new URL("./migrations/", import.meta.url));
const LOCK_ID = 727274; // any constant, just has to be the same everywhere

export async function migrate(){
    const client = await pool.connect();
    try{
        await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
        await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
            name text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
        )`);
        const { rows } = await client.query("SELECT name FROM schema_migrations");
        const applied = new Set(rows.map(r => r.name));

        const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith(".sql")).sort();
        for(const file of files){
            if(applied.has(file)) continue;
            const sql = fs.readFileSync(MIGRATIONS_DIR + file, "utf8");
            logger.info(`Applying migration ${file}`);
            try{
                await client.query("BEGIN");
                await client.query(sql);
                await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
                await client.query("COMMIT");
            }catch(err){
                await client.query("ROLLBACK").catch(() => {});
                throw new Error(`Migration ${file} failed: ${err.message}`);
            }
        }
    }finally{
        await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {});
        client.release();
    }
}
