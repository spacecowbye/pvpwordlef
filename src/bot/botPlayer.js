// Bot opponents. While the site is quiet, a player who has waited BOT_FILL_MS in
// either queue gets a bot instead (matchmakingService.fillWithBots).
//
// The bot is an ordinary duel player with a fake socket: the engine "emits" to it
// like to anyone, and the fake socket hands those events to the Bot below. It
// guesses through the same path as a human (roomManager.handleDuelSocketEvent),
// so the clock, results, forfeits and taunts all work unchanged.
//
// Quick-duel bots are made up on the spot. Ranked bots are lasting characters with their
// own rating (roster.js, the bots table), and the game is rated for both sides. Either
// way the player is told at the end: game_over reveals the bot and its real nickname.
import crypto from "node:crypto";
import { Logger } from "../utils/logger.js";
import roomManager from "../game/roomManager.js";
import gameManager, { gameManagerEvents } from "../game/gameManager.js";
import userService from "../services/userService.js";
import { AnonymousPlayer } from "../classes/AnonymousPlayer.js";
import { generateBotName, generateUsernameExcept } from "../utils/usernameUtils.js";
import { getBots } from "../db/botRepository.js";
import { pickBot } from "./roster.js";
import { chooseGuess, patternFromResult, isNearlySolved, thinkMs } from "./botSolver.js";

const logger = new Logger(import.meta.url);

// How long a player waits for a human before a bot steps in
export const BOT_FILL_MS = 9_000;

const QUICK_DUEL_SKILL = 0.5;
const TAUNT_COOLDOWN_MS = 8_000;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// room_id -> Bot, while its game is on
const bots = new Map();

class Bot {
    constructor(player, skill){
        this.player = player;
        this.skill = skill;
        this.room_id = null;
        this.history = [];      // [{ guess, pat }]
        this.pending = null;    // the guess sent, waiting for its result
        this.timer = null;
        this.guessAt = 0;       // when the timer goes off (ms)
        this.hurry = false;     // the opponent is about to solve it
        this.opponentOut = false; // the opponent has used all six guesses
        this.done = false;
        this.lastTauntAt = 0;
        // what the engine sees as this player's socket
        this.socket = {
            id : `bot:${player.user_id}`,
            data : {},
            join(){},
            leave(){},
            emit : (event, payload) => this.onEvent(event, payload),
        };
    }

    onEvent(event, payload){
        switch(event){
            case "duel:anon:guess_result": {
                if(!this.pending) return;
                const pat = patternFromResult(payload);
                this.history.push({ guess : this.pending, pat });
                this.pending = null;
                if(pat === "ggggg") this.taunt(["easy", "laugh"], 0.6);
                else if(pat.split("g").length - 1 >= 3) this.taunt(["slow", "turtle", "yawn"], 0.3);
                this.scheduleNext();
                return;
            }
            case "duel:anon:opp_guess_result":
                this.watchOpponent(payload);
                return;
            case "duel:anon:invalidGuess":
                // not_started can't happen (the bot only guesses once the game is on);
                // anything else: try another word
                this.pending = null;
                this.scheduleNext();
                return;
            case "duel:anon:opp_emote":
                // taunted: sometimes taunt back, after a human-ish pause
                if(Math.random() < 0.35){
                    setTimeout(() => this.taunt(["laugh", "clown", "yawn"], 1), 1500 + Math.random() * 2000);
                }
                return;
            case "duel:anon:draw_offered":
                // think it over like a person would, then answer
                setTimeout(() => this.answerDraw(), 2000 + Math.random() * 3000);
                return;
            case "duel:anon:game_over":
                this.stop();
                return;
        }
    }

    // The opponent's colours, as any player sees them. Once they're nearly there the bot
    // speeds up and goes for the word; once they're out of guesses it can take its time.
    watchOpponent({ opponentCurrentRow, opponentGuess }){
        this.opponentOut = opponentCurrentRow >= 6;
        const wasHurrying = this.hurry;
        this.hurry = !this.opponentOut && (wasHurrying || isNearlySolved(patternFromResult(opponentGuess)));
        if(this.hurry && !wasHurrying && this.timer){
            this.setGuessTimer(Math.max(1500, (this.guessAt - Date.now()) * 0.6));
        }
    }

    // Takes a draw when its own game is going badly, rarely when it's close to the word,
    // and never when the opponent is out of guesses: from there it can only win or draw.
    // Turning one down sometimes comes with a "Nice try".
    answerDraw(){
        if(this.done) return;
        const bestGreens = Math.max(0, ...this.history.map(h => h.pat.split("g").length - 1));
        const chance = this.opponentOut ? 0
                     : this.history.length === 0 ? 0.2
                     : bestGreens >= 3 ? 0.05
                     : bestGreens === 2 ? 0.35
                     : this.history.length >= 3 ? 0.7 : 0.4;
        const accept = Math.random() < chance;
        gameManager.respondToDraw(this.room_id, this.player.user_id, accept);
        if(!accept) this.taunt(["nice", "laugh"], 0.5);
    }

    start(){
        logger.info(`Bot ${this.player.username} (skill ${this.skill.toFixed(2)}) starts in room ${this.room_id}`);
        this.scheduleNext();
    }

    scheduleNext(){
        if(this.done || this.history.length >= 6) return;
        this.setGuessTimer(thinkMs(this.skill, this.history.length, Math.random, { hurry : this.hurry }));
    }

    setGuessTimer(ms){
        clearTimeout(this.timer);
        this.guessAt = Date.now() + ms;
        this.timer = setTimeout(() => this.guess(), ms);
    }

    guess(){
        this.timer = null;
        const game = gameManager.roomIdToGameStateMap.get(this.room_id);
        if(this.done || !game || game.room_status === game.possbile_status.FINISHED){
            this.stop();
            return;
        }
        this.pending = chooseGuess(this.history, this.skill, Math.random, { hurry : this.hurry });
        roomManager.handleDuelSocketEvent(this.room_id, this.player.user_id, this.pending);
    }

    // Sends one of these taunts to the human with the given probability
    taunt(choices, probability){
        if(this.done) return; // a winning taunt is sent before game_over arrives
        const now = Date.now();
        if(now - this.lastTauntAt < TAUNT_COOLDOWN_MS || Math.random() >= probability) return;
        const room = roomManager.roomIdToRoomMapping.get(this.room_id);
        const human = room?.players.find(p => p.user_id !== this.player.user_id);
        if(!human) return;
        this.lastTauntAt = now;
        userService.userIdToSocketMap.get(human.user_id)?.emit(`duel:anon:opp_emote`, { emote : pick(choices) });
    }

    stop(){
        this.done = true;
        clearTimeout(this.timer);
        this.timer = null;
        bots.delete(this.room_id);
    }
}

// A ranked bot for this queued player: { id, name, skill, rating }
export async function findRankedBot(queuedPlayer){
    const busyIds = new Set([...bots.values()].map(b => b.player.bot_id));
    const bot = pickBot(await getBots(), queuedPlayer.rating, busyIds);
    if(!bot) throw new Error("The bots table is empty");
    return bot;
}

// Pairs a queued player (the Redis copy from the queue) with a new bot and takes
// the bot's seat straight away; the game starts when the human opens the duel page.
// mode: "casual" | "ranked"; ranked needs the bot from findRankedBot.
// Returns the room, or null if the player is gone.
export function createBotMatch(queuedPlayer, mode, rankedBot = null){
    const human = userService.verifyUser(queuedPlayer.user_id);
    if(!human) return null; // left the queue a moment ago

    // Undercover until the game ends: a normal player name (and, in ranked, the bot's own
    // rating). game_over reveals the bot and its real nickname.
    const player = new AnonymousPlayer(crypto.randomUUID(), generateUsernameExcept(human.username));
    const botName = rankedBot?.name ?? generateBotName(human.username);
    if(rankedBot){
        player.bot_id = rankedBot.id;
        player.rating = rankedBot.rating;
    }
    const bot = new Bot(player, rankedBot?.skill ?? QUICK_DUEL_SKILL);

    userService.userIdToSocketMap.set(player.user_id, bot.socket);
    userService.userIdToAnonymousUserMap.set(player.user_id, player);

    const room = roomManager.createRoom(queuedPlayer, player, mode, { vsBot : true, botName });
    bot.room_id = room.room_id;
    bots.set(room.room_id, bot);
    roomManager.handleJoinRoom(room.room_id, player.user_id, bot.socket);
    logger.info(`No human for ${queuedPlayer.user_id} after ${BOT_FILL_MS / 1000}s: bot ${botName} (as "${player.username}") in room ${room.room_id} (${mode})`);
    return room;
}

// The human arrived and the game began: the bot starts thinking
gameManagerEvents.on(`duel:game_started`, ({ room_id }) => {
    bots.get(room_id)?.start();
});
