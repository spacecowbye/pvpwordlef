import { Logger } from "../utils/logger.js";

export class Room {
    // mode: "casual" (guests, unrated) or "ranked" (two signed-in players, Elo applied)
    constructor(room_id, playersArray, mode = "casual") {
        this.mode = mode;
        this.vsBot = false; // one seat is a bot (src/bot/): never rated
        this.expectedPlayers = [playersArray[0], playersArray[1]];
        this.size = 0;
        this.players = []; // Stores active user_ids who called joinRoom
        this.room_id = room_id;
        this.abandoned_by = null; // user_id of a player who left before the game started (no Game yet)
        this.joinTimer = null;    // both players must reach the duel page in time (roomManager.JOIN_TIMEOUT_MS)
    }
}