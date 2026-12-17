import { Logger } from "../utils/logger.js";

import { getRandomWordforWordle } from "../utils/gameUtils.js";
const filename = import.meta.url ;
const logger = new Logger(filename);

// export class Room {
//     constructor(room_id, playersArray) {
//         this.expectedPlayers = [playersArray[0], playersArray[1]];
//         this.size = 0;
//         this.players = []; // Stores active user_ids who called joinRoom
//         this.room_id = room_id;
//     }
// }
export class Game{
    // this is the entire game state by itself

    // Room is an object here
    constructor(Room){
        logger.info(`Creating a new game Object from an existing Room object`);
        //only two quick states? is the game being played or not, for now abandoned and everything go to Finished.
        this.possbile_status ={ 
            UNFINISHED : "UNFINISHED",
            FINISHED : "FINISHED"
        }
        this.room_status = this.possbile_status.UNFINISHED ; 
        // Set together with room_status = FINISHED, by gameManager.finishGame
        this.winner_user_id = null; // null on a draw
        this.end_reason = null;     // "solved" | "out_of_attempts" | "abandoned" | "timeout"
                                    // | "resigned" | "draw_agreed"
        // A pending draw offer: { from : user_id, timer }, or null (gameManager.offerDraw)
        this.drawOffer = null;
        this.lastDrawOfferAt = {};  // user_id -> ms, for the cooldown between offers
        // Shared match clock, set by gameManager.startGame
        this.started_at = null;     // ms timestamp (server clock)
        this.ends_at = null;        // ms timestamp (server clock)
        this.clockTimer = null;
        // Players who went berserk: user_id -> { ends_at, timer }. Their own clock,
        // half of what was left when they pressed it (gameManager.berserk)
        this.berserk = {};
        this.room_id = Room.room_id;
        this.mode = Room.mode;            // "casual" | "ranked"
        this.vsBot = !!Room.vsBot;        // bot games are never rated
        this.botName = Room.botName ?? null; // the bot's real nickname, revealed at the end
        this.ratingChanges = null;        // ranked only, once saved: { [user_id]: { before, after, delta } }
        this.players = Room.players;
        this.WORDLE_ANSWER = getRandomWordforWordle();
        logger.info(`[WORDLE] For room_id ${this.room_id} the answer words is ${this.WORDLE_ANSWER}`);
        console.log(this);
    }
}
