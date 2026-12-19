// The ranked bots' own table. Their ratings change in matchRepository, like everyone's.
import { query } from "./pool.js";

// Adds roster bots that aren't in the table yet, and updates the skill of those that
// are. Ratings and records are left alone.
export async function syncBots(roster){
    await query(
        `INSERT INTO bots (name, skill, rating)
         SELECT * FROM unnest($1::text[], $2::real[], $3::integer[])
         ON CONFLICT (name) DO UPDATE SET skill = EXCLUDED.skill`,
        [roster.map(b => b.name), roster.map(b => b.skill), roster.map(b => b.rating)]);
}

export async function getBots(){
    const { rows } = await query("SELECT id, name, skill, rating, games FROM bots");
    return rows;
}
