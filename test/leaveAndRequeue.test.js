// Leaving a ranked game and clicking Play ranked goes back to that game while it's on.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL = ""; // dotenv keeps it empty: never touch a real database here
const { dbEnabled } = await import("../src/db/pool.js");
assert.equal(dbEnabled, false);
const { default : roomManager } = await import("../src/game/roomManager.js");
const { default : gameManager } = await import("../src/game/gameManager.js");
const { createRankedPlayer, isAccountBusy, getLeftGame } = await import("../src/ranked/ratingService.js");

let nextAccount = 1;
const fakeSocket = () => ({ connected : true, sent : [], join(){}, emit(event, payload){ this.sent.push({ event, payload }); } });

// Two matched players. vsBot: the result is never rated, so nothing is saved.
function match(){
    const [a, b] = [1, 2].map(() => {
        const account_id = nextAccount++;
        const home = fakeSocket();
        const player = createRankedPlayer(home, { id : account_id, username : `p${account_id}`, rating : 800 });
        return { account_id, user_id : player.user_id, player, home };
    });
    const room = roomManager.createRoom(a.player, b.player, "ranked", { vsBot : true });
    const join = (p) => {
        p.home.connected = false;
        p.duel = fakeSocket();
        return roomManager.handleJoinRoom(room.room_id, p.user_id, p.duel);
    };
    const leave = (p) => {
        p.duel.connected = false;
        roomManager.handlePlayerDisconnect(room.room_id, p.user_id);
    };
    return { a, b, room, join, leave };
}

test("left mid-game: Play ranked finds the game, and the seat is given back", () => {
    const { a, b, room, join, leave } = match();
    join(a); join(b);
    leave(a);
    assert.deepEqual(getLeftGame(a.account_id), { room_id : room.room_id, user_id : a.user_id });
    assert.equal(gameManager.getResultFor(room.room_id, a.user_id), null); // not forfeited
    assert.equal(join(a).msg, "RESUMED");
    assert.equal(getLeftGame(a.account_id), null); // open again
    assert.equal(isAccountBusy(a.account_id), true);
    gameManager.resign(room.room_id, a.user_id); // stops the clock
});

test("game over: nothing to go back to, free to queue", () => {
    const { a, b, room, join, leave } = match();
    join(a); join(b);
    leave(a);
    clearTimeout(a.player.abandonTimer);
    roomManager.abandonAfterGrace(room.room_id, a.user_id); // the 20 s ran out
    assert.equal(getLeftGame(a.account_id), null);
    assert.equal(isAccountBusy(a.account_id), false);
    assert.equal(gameManager.getResultFor(room.room_id, b.user_id).outcome, "win");
});

test("matched but never opened the duel page: can still go there", () => {
    const { a, b, room, join } = match();
    join(b);
    assert.equal(getLeftGame(a.account_id), null); // home page still open, on its way
    a.home.connected = false;
    assert.equal(getLeftGame(a.account_id).room_id, room.room_id);
    assert.equal(join(a).msg, "READY_PLAYER_TWO");
    gameManager.resign(room.room_id, a.user_id);
});

test("only waiting in the queue: no game to go back to, still busy", () => {
    const account_id = nextAccount++;
    createRankedPlayer(fakeSocket(), { id : account_id, username : "q", rating : 800 });
    assert.equal(getLeftGame(account_id), null);
    assert.equal(isAccountBusy(account_id), true);
});
