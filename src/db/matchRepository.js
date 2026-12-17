// Saves a finished ranked duel and applies Elo, all in one transaction.
import { withTransaction } from "./pool.js";
import { newRating } from "../ranked/elo.js";

const RESULT_NAME = { 1 : "win", 0.5 : "draw", 0 : "loss" };

// players: exactly two of { account_id, score (1 | 0.5 | 0), guesses: string[] }.
// multiplier: 2 when the winner went berserk, else 1. It scales both players' change.
// Returns Map(account_id -> { before, after, delta, multiplier }), or null if this room was
// already recorded (a result is never applied twice).
export async function recordRankedMatch({ room_id, reason, answer, players, multiplier = 1 }){
    const [a, b] = players;
    if(!a || !b || a.account_id === b.account_id){
        throw new Error("recordRankedMatch needs two different accounts");
    }

    return withTransaction(async (client) => {
        // lock both rows in id order, so two games finishing at once can't deadlock
        // or both start from the same old rating
        const { rows } = await client.query(
            "SELECT id, rating, games FROM users WHERE id = ANY($1) ORDER BY id FOR UPDATE",
            [[a.account_id, b.account_id]]);
        if(rows.length !== 2) throw new Error(`Ranked players missing from users: ${a.account_id}, ${b.account_id}`);
        const byId = new Map(rows.map(r => [r.id, r]));

        const inserted = await client.query(
            `INSERT INTO matches (room_id, reason, answer) VALUES ($1, $2, $3)
             ON CONFLICT (room_id) DO NOTHING RETURNING id`,
            [room_id, reason, answer]);
        if(!inserted.rows[0]) return null;
        const match_id = inserted.rows[0].id;

        const changes = new Map();
        for(const [me, opp] of [[a, b], [b, a]]){
            const mine = byId.get(me.account_id);
            const theirs = byId.get(opp.account_id);
            const after = newRating(mine.rating, theirs.rating, me.score, mine.games, multiplier);
            changes.set(me.account_id, { before : mine.rating, after, delta : after - mine.rating, multiplier });
        }

        for(const p of players){
            const { before, after } = changes.get(p.account_id);
            await client.query(
                `UPDATE users SET rating = $2, games = games + 1,
                    wins = wins + $3, losses = losses + $4, draws = draws + $5
                 WHERE id = $1`,
                [p.account_id, after, p.score === 1 ? 1 : 0, p.score === 0 ? 1 : 0, p.score === 0.5 ? 1 : 0]);
            await client.query(
                `INSERT INTO match_players (match_id, user_id, result, guesses, rating_before, rating_after)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [match_id, p.account_id, RESULT_NAME[p.score], p.guesses, before, after]);
        }
        return changes;
    });
}
