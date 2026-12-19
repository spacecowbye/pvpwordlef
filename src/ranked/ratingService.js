// Ranked duels: one live ranked game per account, and Elo when a game ends.
//
// What counts:
//   solved first            -> win / loss
//   both out of guesses     -> draw
//   clock ran out           -> draw
//   left mid-game (20 s)    -> loss for the one who left
//   resigned                -> loss for the one who resigned
//   draw offered + accepted -> draw
//   game never started      -> void, no rating change (no-show, or left before the start).
//                              Those never reach finishGame, so they never get here.
//   against a bot           -> the same, and the bot's own rating changes too (src/bot/)
//   winner went berserk     -> both players' rating change is doubled (gameManager.berserk)
import { Logger } from "../utils/logger.js";
import gameManager, { gameManagerEvents } from "../game/gameManager.js";
import roomManager from "../game/roomManager.js";
import userService from "../services/userService.js";
import { recordRankedMatch } from "../db/matchRepository.js";
import { AnonymousPlayer } from "../classes/AnonymousPlayer.js";
import crypto from "node:crypto";

const logger = new Logger(import.meta.url);

// account_id -> the user_id (per-match player id) of its latest ranked queue entry
const accountToPlayer = new Map();

// A signed-in player joining the ranked queue. The same player object a guest
// gets (so the duel engine treats both alike) plus the account and its rating.
// The user_id is still a fresh random id per match: the duel page sends it back.
// Registered in userService's maps exactly like createAnonymousPlayer does, and
// remembered as this account's live ranked entry.
export function createRankedPlayer(socket, account){
    const user_id = crypto.randomUUID();
    const player = new AnonymousPlayer(user_id, account.username);
    player.account_id = account.id;
    player.rating = account.rating;
    userService.userIdToSocketMap.set(user_id, socket);
    userService.userIdToAnonymousUserMap.set(user_id, player);
    accountToPlayer.set(account.id, user_id);
    return player;
}

// True while this account is waiting in the ranked queue or playing a ranked game
// that hasn't ended. Works out the answer from the queue and room state, so there
// is nothing to clean up when a player leaves, expires or a room is dropped.
export function isAccountBusy(account_id){
    const user_id = accountToPlayer.get(account_id);
    if(!user_id) return false;

    const room_id = roomManager.userIdToRoomMapping.get(user_id);
    if(!room_id){
        // not matched yet: still queued as long as the player object exists
        // (it's removed when they leave the queue or time out in it)
        if(userService.verifyUser(user_id)) return true;
        accountToPlayer.delete(account_id);
        return false;
    }
    const room = roomManager.roomIdToRoomMapping.get(room_id);
    if(!room || room.abandoned_by || gameManager.getResultFor(room_id, user_id)){
        accountToPlayer.delete(account_id);
        return false; // room gone, voided, or finished
    }
    return true;
}

// The unfinished ranked game this account has left (closed the tab, went back), while
// its seat is still held: { room_id, user_id }, so Play ranked can send them back to it.
// null if there is none, or if they still have it open, e.g. on another device.
export function getLeftGame(account_id){
    if(!isAccountBusy(account_id)) return null;
    const user_id = accountToPlayer.get(account_id);
    const room_id = roomManager.userIdToRoomMapping.get(user_id);
    if(!room_id) return null; // still in the queue
    // the duel page's socket, or the home page's if they never reached the duel page
    if(userService.userIdToSocketMap.get(user_id)?.connected) return null;
    return { room_id, user_id };
}

const SCORE = { win : 1, draw : 0.5, loss : 0 };

async function applyRankedResult({ room_id, winner_user_id, reason }){
    const room = roomManager.roomIdToRoomMapping.get(room_id);
    const game = gameManager.roomIdToGameStateMap.get(room_id);
    if(!room || !game || room.mode !== "ranked" || game.ratingRecorded) return;
    game.ratingRecorded = true;

    const players = game.players;
    if(players.length !== 2 || players.some(p => !p.account_id && !p.bot_id)){
        logger.error(`Ranked room ${room_id} has a player with no account, not rating it`);
        return;
    }
    const result = (p) => winner_user_id === null ? "draw" : (winner_user_id === p.user_id ? "win" : "loss");

    // Berserk: halved your own clock, so a win takes double the points off the opponent
    const multiplier = winner_user_id !== null && game.berserk[winner_user_id] ? 2 : 1;
    const changes = await recordRankedMatch({
        room_id,
        reason,
        multiplier,
        answer : game.WORDLE_ANSWER,
        players : players.map(p => ({ account_id : p.account_id, bot_id : p.bot_id, score : SCORE[result(p)], guesses : [...p.attempts] })),
    });
    if(!changes) return; // already recorded

    game.ratingChanges = {};
    for(const [i, p] of players.entries()){
        const change = changes[i];
        game.ratingChanges[p.user_id] = change;
        logger.info(`${p.bot_id ? `Bot ${p.bot_id}` : `Account ${p.account_id}`}: ${change.before} -> ${change.after} (${result(p)}, room ${room_id})`);
        userService.userIdToSocketMap.get(p.user_id)?.emit(`duel:ranked:rating`, change);
    }
}

gameManagerEvents.on(`duel:game_finished`, (payload) => {
    applyRankedResult(payload).catch(err => {
        logger.error(`Could not save ranked result for room ${payload.room_id}: ${err.stack || err}`);
    });
});
