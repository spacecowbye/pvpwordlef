// Fills the leaderboard of a database on this computer with sample players.
//   npm run seed              add them (running it again resets them)
//   npm run seed -- --clear   remove them
// Only ever touches its own rows (seed-*@example.invalid), and only on localhost.
import { config } from "../src/config/config.js";
import { pool, withTransaction } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";

const PLAYERS = [
    // name, rating, wins, losses, draws
    ["Maya", 1284, 41, 12, 3],
    ["Leo", 1231, 36, 14, 2],
    ["Priya", 1187, 33, 15, 4],
    ["Sam", 1142, 29, 16, 1],
    ["Nora", 1096, 25, 15, 2],
    ["Ben", 1058, 22, 16, 3],
    ["Zoe", 1013, 19, 15, 0],
    ["Arjun", 967, 16, 13, 2],
    ["Ella", 921, 12, 10, 1],
    ["Max", 874, 9, 8, 0],
    ["Ivy", 826, 6, 6, 1],
    ["Tom", 779, 3, 5, 0],
];

const host = config.DATABASE_URL ? new URL(config.DATABASE_URL).hostname : null;
if(config.NODE_ENV === "production" || !["localhost", "127.0.0.1", "[::1]"].includes(host)){
    console.error("Not seeding: this only runs against a database on localhost, outside production.");
    process.exit(1);
}

const clear = process.argv.includes("--clear");
await migrate();
const added = await withTransaction(async (client) => {
    await client.query("DELETE FROM users WHERE email LIKE 'seed-%@example.invalid'");
    if(clear) return 0;
    let n = 0;
    for(const [name, rating, wins, losses, draws] of PLAYERS){
        // a real local account may already have the name: leave it alone
        const { rowCount } = await client.query(
            `INSERT INTO users (email, username, rating, games, wins, losses, draws)
             VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
            [`seed-${name.toLowerCase()}@example.invalid`, name, rating, wins + losses + draws, wins, losses, draws]);
        n += rowCount;
    }
    return n;
});
console.log(clear ? "Sample players removed." : `${added} sample players on the board.`);
await pool.end();
