// Saves a finished ranked duel and applies Elo, all in one transaction.
import { withTransaction } from "./pool.js";
import { newRating } from "../ranked/elo.js";

const RESULT_NAME = { 1 : "win", 0.5 : "draw", 0 : "loss" };

// People and bots are in separate tables; the rest of the bookkeeping is the same
const PEOPLE = { table : "users", history : "match_players", historyId : "user_id" };
const BOTS = { table : "bots", history : "bot_match_players", historyId : "bot_id" };
const sideOf = (p) => p.bot_id ? { ...BOTS, id : p.bot_id } : { ...PEOPLE, id : p.account_id };

// players: exactly two of { account_id or bot_id, score (1 | 0.5 | 0), guesses: string[] },
// at most one of them a bot.
// multiplier: 2 when the winner went berserk, else 1. It scales both players' change.
// Returns [{ before, after, delta, multiplier }, ...] in the order of players, or null if this room was
// already recorded (a result is never applied twice).
export async function recordRankedMatch({ room_id, reason, answer, players, multiplier = 1 }){
    const sides = players.map(sideOf);
    const people = sides.filter(s => s.table === "users");
    if(sides.length !== 2 || sides.some(s => !s.id) || !people.length || people[0].id === people[1]?.id){
        throw new Error("recordRankedMatch needs two different accounts, or an account and a bot");
    }

    return withTransaction(async (client) => {
        // lock both rows, people before bots and then in id order, so two games finishing
        // at once can't deadlock or both start from the same old rating
        const lockOrder = [...sides].sort((x, y) => y.table.localeCompare(x.table) || x.id - y.id);
        for(const side of lockOrder){
            const { rows } = await client.query(
                `SELECT rating, games FROM ${side.table} WHERE id = $1 FOR UPDATE`, [side.id]);
            if(!rows[0]) throw new Error(`Ranked player ${side.id} missing from ${side.table}`);
            side.row = rows[0];
        }

        const inserted = await client.query(
            `INSERT INTO matches (room_id, reason, answer) VALUES ($1, $2, $3)
             ON CONFLICT (room_id) DO NOTHING RETURNING id`,
            [room_id, reason, answer]);
        if(!inserted.rows[0]) return null;
        const match_id = inserted.rows[0].id;

        const changes = sides.map((side, i) => {
            const before = side.row.rating;
            const after = newRating(before, sides[1 - i].row.rating, players[i].score, side.row.games, multiplier);
            return { before, after, delta : after - before, multiplier };
        });

        for(const [i, side] of sides.entries()){
            const { score, guesses } = players[i];
            const { before, after } = changes[i];
            await client.query(
                `UPDATE ${side.table} SET rating = $2, games = games + 1,
                    wins = wins + $3, losses = losses + $4, draws = draws + $5
                 WHERE id = $1`,
                [side.id, after, score === 1 ? 1 : 0, score === 0 ? 1 : 0, score === 0.5 ? 1 : 0]);
            await client.query(
                `INSERT INTO ${side.history} (match_id, ${side.historyId}, result, guesses, rating_before, rating_after)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [match_id, side.id, RESULT_NAME[score], guesses, before, after]);
        }
        return changes;
    });
}
