import { Game } from "../classes/Game.js";
import { Logger } from "../utils/logger.js";
import { evaluateGuessAgainstAnswer, isGuessValid, } from "../utils/gameUtils.js";
import { EventEmitter } from "node:events";



export const gameManagerEvents = new EventEmitter();

// Both players share one match clock. When it runs out and nobody has solved it, it's a draw.
export const GAME_DURATION_MS = 8 * 60_000;
// A draw offer stands this long, then lapses. Each player can offer once per cooldown.
export const DRAW_OFFER_MS = 20_000;
export const DRAW_OFFER_COOLDOWN_MS = 30_000;
// Berserk is only allowed this soon after the game starts (and before your first guess)
export const BERSERK_WINDOW_MS = 15_000;
const filename = import.meta.url;
const logger = new Logger(filename);


// GameManager is like Room Manager should be all knowing and single instance only,
// get game data, manipulate it save it and send to consumers

class GameManager{

    constructor(){
        logger.info(`Initialsing Game Manager service`);
        //stores mapping of room_id to game state
        this.roomIdToGameStateMap = new Map();
    }

    evaluate(room_id,user_id, cleaned_guess)
    {
        //TODO room_id has been verified before it reaches here??
        // user_id has been verified and does exist in the system.
        //cleaned_guess is verified to be real and lowercased and trimmed.
        try{
            const gameState = this.roomIdToGameStateMap.get(room_id);
            if(!gameState){
                // opponent hasn't joined yet, so there is no game. Always answer: the
                // client locks input after submitting and waits for a reply.
                gameManagerEvents.emit(`duel:anon:invalidGuess`, { room_id, user_id, attemptedGuess : cleaned_guess, reason : "not_started" });
                return;
            }
            if(gameState.room_status === gameState.possbile_status.FINISHED){
                return; // game_over was already sent to both players
            }
            if(this.getRemainingMs(gameState) <= 0){
                // clock ran out but the timer hasn't fired yet: too late for this guess
                this.finishGame(gameState, null, "timeout");
                return;
            }
        
            const playerList = gameState.players.filter( element => user_id === element.user_id);
            const WORDLE_ANSWER = gameState.WORDLE_ANSWER
            
            //filter returns a jst list obv but we know there is a single player only
            const player = playerList[0];
            
            if(!player){
                throw new Error("No Such Player in Room");
            }
            if(this.getRemainingMs(gameState, user_id) <= 0){
                // went berserk and their own clock ran out; the opponent plays on
                gameManagerEvents.emit(`duel:anon:invalidGuess`, { room_id, user_id, attemptedGuess : cleaned_guess, reason : "out_of_time" });
                return;
            }
            // can player actually make a guess as per attempts or is game finished?
            console.log(`Player attempt count is : ${player.attemptCount}`);
            const attemptCount = Number(player.attemptCount);
            if( attemptCount < 6 ){
                logger.info(`Adding ${cleaned_guess} to ${user_id}'s attempt list`);
                player.attempts.push(cleaned_guess);
                player.attemptCount = player.attempts.length;
                const guessResultList =  evaluateGuessAgainstAnswer(cleaned_guess,WORDLE_ANSWER);
                
                let guessResultMetadata = {};
                guessResultMetadata["user_id"] = user_id;
                guessResultMetadata["room_id"] = room_id;
                //todo add data about user_id's current row to show the arrow on the right row.
                guessResultMetadata["playerGuessResult"] = guessResultList[0];
                guessResultMetadata["opponentGuessObject"] = {
                    opponentCurrentRow : player.attemptCount,
                    opponentGuess : guessResultList[1]
                }
                gameManagerEvents.emit(`duel:anon:guess_result`,guessResultMetadata);
                this.checkForGameOver(gameState, room_id, user_id, guessResultList[0]);
                return ;
            }
            else{
                logger.error(`Exceeded attempt count`);
                gameManagerEvents.emit(`duel:anon:invalidGuess`, { room_id, user_id, attemptedGuess : cleaned_guess, reason : "no_attempts_left" });
                return;
            }
        }
        catch ( err ){
            logger.warn(`Something very bad happened here`);
            console.log(err);
            gameManagerEvents.emit(`duel:anon:UNEXPECED_BEHAVIOIR`, { room_id, user_id });    
        }
       

    }   
        
    // Ends the game when this guess solved it, or when both players are done.
    checkForGameOver(gameState, room_id, user_id, guessResult){
        const solved = guessResult.every(letter => letter.status === "correct");
        if(solved){
            this.finishGame(gameState, user_id, "solved");
            return;
        }
        this.endIfBothDone(gameState);
    }

    // A player is done when they've used all 6 guesses or (berserk) their own clock ran out
    isPlayerDone(gameState, player){
        return player.attempts.length >= 6 || this.getRemainingMs(gameState, player.user_id) <= 0;
    }

    // Nobody can guess any more: a draw. Returns true if it ended the game.
    endIfBothDone(gameState){
        if(!gameState.players.every(p => this.isPlayerDone(gameState, p))) return false;
        const allGuessed = gameState.players.every(p => p.attempts.length >= 6);
        this.finishGame(gameState, null, allGuessed ? "out_of_attempts" : "timeout");
        return true;
    }

    // Time left to go berserk, 0 once the window has closed
    getBerserkWindowMs(gameState){
        if(!gameState?.started_at) return 0;
        return Math.max(0, gameState.started_at + BERSERK_WINDOW_MS - Date.now());
    }

    // Berserk, as on lichess: in the first BERSERK_WINDOW_MS, before their first guess, a player can halve the time they
    // have left. Their own clock then runs out early (they stop, the opponent plays on),
    // but a win in ranked doubles the rating change (ratingService).
    // Tells players through gameManagerEvents "duel:berserk" { room_id, user_id, remaining_ms }.
    // Returns { ok : true } or { ok : false, reason : "not_running" | "already" | "too_late" }.
    berserk(room_id, user_id){
        const gameState = this.getRunningGame(room_id);
        const player = gameState?.players.find(p => p.user_id === user_id);
        if(!player || gameState.players.length < 2) return { ok : false, reason : "not_running" };
        if(gameState.berserk[user_id]) return { ok : false, reason : "already" };
        if(player.attempts.length > 0 || this.getBerserkWindowMs(gameState) <= 0) return { ok : false, reason : "too_late" };
        const remaining = this.getRemainingMs(gameState);
        if(remaining <= 0) return { ok : false, reason : "not_running" };

        const remaining_ms = Math.floor(remaining / 2);
        gameState.berserk[user_id] = {
            ends_at : Date.now() + remaining_ms,
            timer : setTimeout(() => this.playerOutOfTime(room_id, user_id), remaining_ms),
        };
        logger.info(`${user_id} went berserk in room ${room_id}: ${Math.round(remaining_ms / 1000)}s left`);
        gameManagerEvents.emit(`duel:berserk`, { room_id, user_id, remaining_ms });
        return { ok : true };
    }

    // A berserk player's own clock ran out. The game goes on for the opponent, unless
    // they're done too. Tells players through "duel:out_of_time" { room_id, user_id }.
    playerOutOfTime(room_id, user_id){
        const gameState = this.getRunningGame(room_id);
        if(!gameState || this.endIfBothDone(gameState)) return;
        logger.info(`${user_id} ran out of berserk time in room ${room_id}`);
        gameManagerEvents.emit(`duel:out_of_time`, { room_id, user_id });
    }

    // The only place a game ends: stores the result on the Game, then tells both players.
    finishGame(gameState, winner_user_id, reason){
        clearTimeout(gameState.clockTimer);
        gameState.clockTimer = null;
        clearTimeout(gameState.drawOffer?.timer);
        gameState.drawOffer = null;
        Object.values(gameState.berserk).forEach(b => clearTimeout(b.timer));
        gameState.room_status = gameState.possbile_status.FINISHED;
        gameState.winner_user_id = winner_user_id;
        gameState.end_reason = reason;
        logger.info(`Room ${gameState.room_id} finished: ${reason}, winner ${winner_user_id ?? "none"}`);

        gameManagerEvents.emit(`duel:anon:game_over`, {
            room_id : gameState.room_id,
            winner_user_id,
            reason,
            answer : gameState.WORDLE_ANSWER,
            player_user_ids : gameState.players.map(p => p.user_id)
        });
        // finished games only (not pre-start forfeits): ranked/ratingService applies Elo from this
        gameManagerEvents.emit(`duel:game_finished`, { room_id : gameState.room_id, winner_user_id, reason });
    }

    // Milliseconds left on the match clock (0 once it has run out). With a user_id:
    // that player's own time, which is shorter if they went berserk.
    getRemainingMs(gameStateOrRoomId, user_id = null){
        const gameState = typeof gameStateOrRoomId === "string"
            ? this.roomIdToGameStateMap.get(gameStateOrRoomId)
            : gameStateOrRoomId;
        if(!gameState || !gameState.ends_at){
            return 0;
        }
        const ends_at = Math.min(gameState.ends_at, gameState.berserk[user_id]?.ends_at ?? Infinity);
        return Math.max(0, ends_at - Date.now());
    }

    // The clock ran out with nobody having solved it
    endGameByTimeout(room_id){
        const gameState = this.roomIdToGameStateMap.get(room_id);
        if(!gameState || gameState.room_status === gameState.possbile_status.FINISHED){
            return;
        }
        this.finishGame(gameState, null, "timeout");
    }

    // Stored result of a finished game, from one player's point of view, or null if
    // there is no finished game for this room.
    getResultFor(room_id, user_id){
        const gameState = this.roomIdToGameStateMap.get(room_id);
        if(!gameState || gameState.room_status !== gameState.possbile_status.FINISHED){
            return null;
        }
        const winner = gameState.winner_user_id;
        return {
            outcome : winner === null ? "draw" : (winner === user_id ? "win" : "lose"),
            reason : gameState.end_reason,
            answer : gameState.WORDLE_ANSWER,
            ranked : gameState.mode === "ranked" && !gameState.vsBot,
            bot : gameState.vsBot,
            bot_name : gameState.vsBot ? gameState.botName : null, // the reveal
            // null until the result is saved (a moment after the game ends)
            rating_change : gameState.ratingChanges?.[user_id] ?? null,
        };
    }

    // The whole game from one player's point of view, so a client can draw the board in
    // one go (no animations) after a reload or reconnect. Rebuilt from the stored guesses,
    // so it also covers results that were sent while the player's socket was down.
    // Returns null if the room has no game or this player isn't in it.
    //
    // {
    //   room_id, status : "UNFINISHED" | "FINISHED",
    //   remaining_ms : your time left (0 once finished; shorter if you went berserk)
    //   berserk_window_ms : time left to go berserk (0 once closed)
    //   you      : { name, attemptCount, berserk, rows : [[{ letter, status } x5], ...] },
    //   opponent : { name, attemptCount, berserk },  // their colours are a one-off animation; only
    //                                       // the count (their arrow) stays on screen
    //   draw_offer : null | "from_you" | "to_you"                         // a pending draw offer
    //   result   : null | { outcome, reason, answer }                       // answer only once finished
    // }
    getSnapshotFor(room_id, user_id){
        const gameState = this.roomIdToGameStateMap.get(room_id);
        if(!gameState){
            return null;
        }
        const player = gameState.players.find(p => p.user_id === user_id);
        const opponent = gameState.players.find(p => p.user_id !== user_id);
        if(!player || !opponent){
            return null;
        }


        return {
            room_id,
            status : gameState.room_status,
            remaining_ms : gameState.room_status === gameState.possbile_status.FINISHED ? 0 : this.getRemainingMs(gameState, user_id),
            berserk_window_ms : this.getBerserkWindowMs(gameState),
            you : {
                name : player.username,
                attemptCount : player.attempts.length,
                berserk : !!gameState.berserk[user_id],
                // evaluateGuessAgainstAnswer returns [letters + statuses, statuses only]
                rows : player.attempts.map(guess => evaluateGuessAgainstAnswer(guess, gameState.WORDLE_ANSWER)[0]),
            },
            opponent : {
                name : opponent.username,
                attemptCount : opponent.attempts.length,
                berserk : !!gameState.berserk[opponent.user_id],
            },
            // a draw offer still waiting for an answer: "from_you" | "to_you" | null
            draw_offer : !gameState.drawOffer ? null : (gameState.drawOffer.from === user_id ? "from_you" : "to_you"),
            result : this.getResultFor(room_id, user_id),
        };
    }

    // A running game, or null if there is none or it's over
    getRunningGame(room_id){
        const gameState = this.roomIdToGameStateMap.get(room_id);
        if(!gameState || gameState.room_status === gameState.possbile_status.FINISHED) return null;
        return gameState;
    }

    // The player gives up: the other player wins. Rated like any loss in ranked.
    resign(room_id, user_id){
        const gameState = this.getRunningGame(room_id);
        if(!gameState || !gameState.players.some(p => p.user_id === user_id)) return false;
        const opponent = gameState.players.find(p => p.user_id !== user_id);
        logger.info(`${user_id} resigned in room ${room_id}`);
        this.finishGame(gameState, opponent ? opponent.user_id : null, "resigned");
        return true;
    }

    // Draw offers. The other player accepts or declines; unanswered, it lapses after
    // DRAW_OFFER_MS. Offering while the opponent's own offer is pending accepts it.
    // Tells players through gameManagerEvents "duel:draw" { room_id, type, from, to }
    // with type "offered" | "declined" | "expired" (socketConnections passes it on).
    // Returns { ok : true } or { ok : false, reason : "not_running" | "pending" | "cooldown", retry_in_ms }.
    offerDraw(room_id, user_id){
        const gameState = this.getRunningGame(room_id);
        const opponent = gameState?.players.find(p => p.user_id !== user_id);
        if(!gameState || !opponent || !gameState.players.some(p => p.user_id === user_id)){
            return { ok : false, reason : "not_running" };
        }
        const pending = gameState.drawOffer;
        if(pending?.from === opponent.user_id){
            this.respondToDraw(room_id, user_id, true); // both want a draw
            return { ok : true };
        }
        if(pending) return { ok : false, reason : "pending" };

        const since = Date.now() - (gameState.lastDrawOfferAt[user_id] ?? 0);
        if(since < DRAW_OFFER_COOLDOWN_MS){
            return { ok : false, reason : "cooldown", retry_in_ms : DRAW_OFFER_COOLDOWN_MS - since };
        }
        gameState.lastDrawOfferAt[user_id] = Date.now();
        gameState.drawOffer = {
            from : user_id,
            timer : setTimeout(() => {
                if(gameState.drawOffer?.from !== user_id) return;
                gameState.drawOffer = null;
                gameManagerEvents.emit(`duel:draw`, { room_id, type : "expired", from : user_id, to : opponent.user_id });
            }, DRAW_OFFER_MS),
        };
        logger.info(`${user_id} offered a draw in room ${room_id}`);
        gameManagerEvents.emit(`duel:draw`, { room_id, type : "offered", from : user_id, to : opponent.user_id });
        return { ok : true };
    }

    // The player the offer was made to answers it. Returns false if there's nothing to answer.
    respondToDraw(room_id, user_id, accept){
        const gameState = this.getRunningGame(room_id);
        const offer = gameState?.drawOffer;
        if(!offer || offer.from === user_id || !gameState.players.some(p => p.user_id === user_id)) return false;
        clearTimeout(offer.timer);
        gameState.drawOffer = null;
        if(accept){
            logger.info(`Draw agreed in room ${room_id}`);
            this.finishGame(gameState, null, "draw_agreed");
        }else{
            gameManagerEvents.emit(`duel:draw`, { room_id, type : "declined", from : offer.from, to : user_id });
        }
        return true;
    }

    // A player left mid-game: the other player wins by forfeit.
    // Returns false if there is no running game to end.
    endGameByAbandon(room_id, quitter_user_id){
        const gameState = this.roomIdToGameStateMap.get(room_id);
        if(!gameState || gameState.room_status === gameState.possbile_status.FINISHED){
            return false;
        }
        const opponent = gameState.players.find(p => p.user_id !== quitter_user_id);
        logger.info(`${quitter_user_id} abandoned room ${room_id} mid-game`);
        this.finishGame(gameState, opponent ? opponent.user_id : null, "abandoned");
        return true;
    }

    //input is room object
    startGame(Room){
        logger.info(`Starting game for room_id ${Room.room_id}`);
        const gameState = new Game(Room);
        this.roomIdToGameStateMap.set(Room.room_id,gameState);
        gameState.started_at = Date.now();
        gameState.ends_at = gameState.started_at + GAME_DURATION_MS;
        gameState.clockTimer = setTimeout(() => this.endGameByTimeout(Room.room_id), GAME_DURATION_MS);
        // a bot in this room starts guessing now (src/bot/botPlayer.js)
        gameManagerEvents.emit(`duel:game_started`, { room_id : Room.room_id });
    }
    processEvent(room_id,user_id,attemptedGuess){
        // all 3 arguements have been verified before reaching this state
        if(!room_id || !user_id || !attemptedGuess){
            logger.warn(`Something went wrong here`);
            process.exit(1);
        }
        
        const cleaned_guess = attemptedGuess.trim().toLowerCase();
        //validate the guess
        const isValidGuess = isGuessValid(attemptedGuess);

        if(!isValidGuess){
            logger.warn(`Despite client side validation somebody made an invalid guess`);
            gameManagerEvents.emit(`duel:anon:invalidGuess`, { room_id, user_id, attemptedGuess })
            return ;
        }
        logger.info(`Attempted guess by ${user_id}: "${cleaned_guess}" is valid`);

        //fetching game object stored for room_id
        logger.info(`Calling evauluate function in game Manager`);
        
        //modifys the game state object directly in memory
        this.evaluate(room_id,user_id,cleaned_guess); 

    }
}

const gameManager = new GameManager();
export default gameManager;

