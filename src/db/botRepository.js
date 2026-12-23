// The ranked bots' own table. Their ratings change in matchRepository, like everyone's.
import { query } from "./pool.js";

// Adds roster bots that aren't in the table yet, and updates the skill of those that
// are. Bots no longer on the roster are retired. Ratings and records are left alone.
export async function syncBots(roster){
    await query(
        `INSERT INTO bots (name, skill, rating)
         SELECT * FROM unnest($1::text[], $2::real[], $3::integer[])
         ON CONFLICT (name) DO UPDATE SET skill = EXCLUDED.skill`,
        [roster.map(b => b.name), roster.map(b => b.skill), roster.map(b => b.rating)]);
    await query("UPDATE bots SET active = (name = ANY($1::text[]))", [roster.map(b => b.name)]);
}

export async function getBots(){
    const { rows } = await query("SELECT id, name, skill, rating, games FROM bots WHERE active");
    return rows;
}
