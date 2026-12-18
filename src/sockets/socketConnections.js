import { Logger } from "../utils/logger.js"
import { addToAnonMatchmakingQueue, removeFromAnonMatchmakingQueue, addToRankedMatchmakingQueue, removeFromRankedMatchmakingQueue } from "../services/matchmakingService.js";
import { getSessionToken } from "../auth/cookies.js";
import { getSessionUser } from "../auth/sessions.js";
import { dbEnabled } from "../db/pool.js";
import { getUserById } from "../db/userRepository.js";
import { isAccountBusy, getLeftGame, createRankedPlayer } from "../ranked/ratingService.js";
import  userService  from "../services/userService.js";
import { matchmakingEvents } from "../services/matchmakingService.js";
import roomManager from "../game/roomManager.js";
import gameManager, { gameManagerEvents } from "../game/gameManager.js";
import { ALLOWED_EMOTES, EMOTE_COOLDOWN_MS } from "../utils/emotes.js";
import { registerPartyBroadcasts, registerPartySocketHandlers } from "./partySockets.js";


// TODO -> flow should be event recieved here, triggers and event to go to roomManager.js api


const filepath = import.meta.url;
const logger = new Logger(filepath);


export const registerSocketHandlers = (io) => {
    //socket middleware handling

    // Who is this? The session cookie comes with the handshake. Signed in:
    // socket.data.account = { id, username }. Guests (or a database hiccup) get null
    // and still connect. A page that signs in later reconnects its socket to pick it up.
    io.use(async (socket, next) => {
        socket.data.account = null;
        const token = dbEnabled ? getSessionToken(socket.handshake.headers.cookie) : null;
        if(token){
            try{
                const user = await getSessionUser(token);
                if(user) socket.data.account = { id : user.id, username : user.username };
            }catch(err){
                logger.error(`Could not read the session for socket ${socket.id}: ${err.message}`);
            }
        }
        next();
    });

    // multiplayer rooms (/room/:code) live in partySockets.js
    registerPartyBroadcasts(io);


    matchmakingEvents.on("matchmaking:anon:queued",(payload) => {
        logger.info(`Sending confirmation to client ${payload.user_id} that they have been queued`);
        // missing socket.emit here
        const userSocket = userService.getSocketForAnonymousPlayer(payload.user_id);
        if(userSocket){
            userSocket.emit(`matchmaking:anon:queued`,payload);
        }
        else{
            // TODO Bad Path handling here
        }

    })

    matchmakingEvents.on("matchmaking:anon:match_found",(payload) => {
                logger.info(`Matchmaking Service has found a match`);
                logger.info(payload);
                const { room_id,players } = payload;
                const user_id_playerA = players[0];
                const user_id_playerB = players[1];
                const socketA = userService.getSocketForAnonymousPlayer(user_id_playerA);
                const socketB = userService.getSocketForAnonymousPlayer(user_id_playerB);
                // a bot match looks the same as a human one: the bot is revealed at game over
                socketA?.emit("matchmaking:anon:matched",room_id);
                socketB?.emit("matchmaking:anon:matched",room_id);
    })

    // waited QUEUE_MAX_AGE_MS without a match: already out of the queue, tell the page
    matchmakingEvents.on("matchmaking:anon:expired",({ user_id }) => {
        const userSocket = userService.getSocketForAnonymousPlayer(user_id);
        userSocket?.emit(`matchmaking:anon:expired`);
        if(userSocket) delete userSocket.data.queued_user_id;
        userService.removeAnonymousPlayer(user_id);
    })

    // handle all future gameManagerEvents here
    gameManagerEvents.on(`duel:anon:guess_result`,(payload) => {

        //below user_id,room_id have been verified server-side    
        const {user_id, room_id ,playerGuessResult,opponentGuessObject } = payload;    
        const room_obj = roomManager.roomIdToRoomMapping.get(room_id);
        const opp_user_object_list = room_obj.players.filter((el) => el.user_id !== user_id);
        const opp_user_object = opp_user_object_list[0];
        const opp_user_id = opp_user_object.user_id ; 
        logger.info(`${opp_user_id} is the opponent for ${user_id} in room ${room_id}`);
        
        const socketPlayer = userService.userIdToSocketMap.get(user_id);
        const socketOpponent = userService.userIdToSocketMap.get(opp_user_id);
        
        socketPlayer.emit(`duel:anon:guess_result`,playerGuessResult);
        socketOpponent.emit(`duel:anon:opp_guess_result`,opponentGuessObject);
    });

    // tell each player how the game ended, from their own point of view
    gameManagerEvents.on(`duel:anon:game_over`,(payload) => {
        const { winner_user_id, reason, answer, player_user_ids } = payload;
        for(const user_id of player_user_ids){
            const socketPlayer = userService.userIdToSocketMap.get(user_id);
            if(!socketPlayer) continue;
            const outcome = winner_user_id === null ? "draw" : (winner_user_id === user_id ? "win" : "lose");
            const opponent_name = roomManager.getPlayerNames(payload.room_id, user_id)?.opponent ?? "Opponent";
            // ranked: the rating change follows as duel:ranked:rating once it's saved
            const room = roomManager.roomIdToRoomMapping.get(payload.room_id);
            const bot = !!room?.vsBot;
            const ranked = room?.mode === "ranked" && !bot;
            // bot: the reveal. Until now the bot looked like any other player
            const bot_name = bot ? room.botName : null;
            socketPlayer.emit(`duel:anon:game_over`, { outcome, reason, answer, opponent_name, ranked, bot, bot_name });
        }
    });

    // draw offers: the opponent hears about a new offer; the offerer hears it was
    // declined; both hear when it lapsed. An accepted offer ends the game (game_over).
    gameManagerEvents.on(`duel:draw`,({ type, from, to }) => {
        const socketOf = (id) => userService.userIdToSocketMap.get(id);
        if(type === "offered") socketOf(to)?.emit(`duel:anon:draw_offered`);
        if(type === "declined") socketOf(from)?.emit(`duel:anon:draw_declined`);
        if(type === "expired"){
            socketOf(from)?.emit(`duel:anon:draw_expired`);
            socketOf(to)?.emit(`duel:anon:draw_expired`);
        }
    });

    // Berserk: the player gets their new (halved) time left, the opponent just hears it
    // happened. Same for a berserk player's own clock running out.
    const opponentOf = (room_id, user_id) =>
        roomManager.roomIdToRoomMapping.get(room_id)?.players.find(p => p.user_id !== user_id)?.user_id;
    gameManagerEvents.on(`duel:berserk`,({ room_id, user_id, remaining_ms }) => {
        userService.userIdToSocketMap.get(user_id)?.emit(`duel:anon:berserk`, { remaining_ms });
        userService.userIdToSocketMap.get(opponentOf(room_id, user_id))?.emit(`duel:anon:opp_berserk`);
    });
    gameManagerEvents.on(`duel:out_of_time`,({ room_id, user_id }) => {
        userService.userIdToSocketMap.get(user_id)?.emit(`duel:anon:out_of_time`);
        userService.userIdToSocketMap.get(opponentOf(room_id, user_id))?.emit(`duel:anon:opp_out_of_time`);
    });

    // forward guess rejections and unexpected errors from gameManager to the player who caused them
    gameManagerEvents.on(`duel:anon:invalidGuess`,(payload) => {
        const { user_id, attemptedGuess, reason = "not_a_word" } = payload;
        const socketPlayer = userService.userIdToSocketMap.get(user_id);
        if(socketPlayer){
            socketPlayer.emit(`duel:anon:invalidGuess`, { attemptedGuess, reason });
        }
    });

    gameManagerEvents.on(`duel:anon:UNEXPECED_BEHAVIOIR`,(payload) => {
        const { user_id } = payload;
        const socketPlayer = userService.userIdToSocketMap.get(user_id);
        if(socketPlayer){
            socketPlayer.emit(`duel:anon:UNEXPECED_BEHAVIOIR`);
        }
    });

    io.on("connection",(socket) => {
        logger.info(`A new connection recieved from socket ${socket.id} `)
        registerPartySocketHandlers(socket);

        socket.on("duel:anon:joinRoom",(payload) => {
            logger.info(`Somebody wants to join a duel`);
            const {room_id , user_id } = payload; 
            let verified_room_id = roomManager.verifyRoom(room_id);
            if(!verified_room_id){
                socket.emit(`duel:anon:INVALID_ARGUEMENTS`);
                return ;
            }
            let verified_user_id = roomManager.verifyUser(user_id);
            if(!verified_user_id){
                socket.emit(`duel:anon:INVALID_ARGUEMENTS`);
                return ;
            }
            const isRightUserInRightRoom = roomManager.verifyUserInRoom(room_id,user_id);
            if(!isRightUserInRightRoom){
                socket.emit(`duel:anon:INVALID_ARGUEMENTS`);
                return ;
            }
            // a ranked seat belongs to an account: only that account, signed in, can take it
            if(roomManager.roomIdToRoomMapping.get(verified_room_id)?.mode === "ranked"){
                const seatAccount = userService.verifyUser(verified_user_id)?.account_id;
                if(!socket.data.account || socket.data.account.id !== seatAccount){
                    logger.warn(`Ranked seat ${verified_user_id} refused: socket is not signed in as account ${seatAccount}`);
                    socket.emit(`duel:anon:SIGNED_OUT`);
                    return;
                }
            }

            //todo verify room and user before passing them on.
            const joinResult = roomManager.handleJoinRoom(verified_room_id,verified_user_id, socket);
            const { msg } = joinResult;

            // seated players get both display names for the side panels
            if(msg === "READY_PLAYER_ONE" || msg === "READY_PLAYER_TWO" || msg === "GAME_OVER" || msg === "RESUMED"){
                socket.emit(`duel:anon:PLAYER_NAMES`, roomManager.getPlayerNames(verified_room_id, verified_user_id));
            }

            // remember which seat this socket holds, so a disconnect can start the forfeit timer
            if(msg === "READY_PLAYER_ONE" || msg === "READY_PLAYER_TWO" || msg === "RESUMED"){
                socket.data.user_id = verified_user_id;
                socket.data.room_id = verified_room_id;
            }

            switch(msg){
                case "NO_SUCH_ROOM_ON_SERVER":
                    logger.info(`Emitting event for NO_SUCH_ROOM_ON_SERVER`);
                    socket.emit(`duel:anon:NO_SUCH_ROOM`);
                    return;
                case "READY_PLAYER_ONE":
                    
                    socket.emit(`duel:anon:READY_PLAYER_ONE`);
                    return;
                case "READY_PLAYER_TWO":
                    // clients count down from remaining_ms on their own clock, so clock skew doesn't matter
                    {
                        const game = gameManager.roomIdToGameStateMap.get(verified_room_id);
                        io.to(room_id).emit(`duel:anon:BEGIN_GAME`, {
                            remaining_ms : gameManager.getRemainingMs(game),
                            berserk_window_ms : gameManager.getBerserkWindowMs(game),
                        });
                    }
                    socket.emit(`duel:anon:ROOM_READY`);
                    return;
                case "RESUMED": {
                    const snapshot = gameManager.getSnapshotFor(verified_room_id, verified_user_id);
                    if(!snapshot){
                        // still waiting for the opponent to arrive
                        socket.emit(`duel:anon:READY_PLAYER_ONE`);
                        return;
                    }
                    socket.emit(`duel:anon:RESUME`, snapshot);
                    return;
                }
                case "USER_NOT_EXPECTED":
                    logger.error(`This should not have happened`);
                    logger.error(`How do we have a user verified by the mathchmaking service but unknow here`);
                    socket.emit(`duel:anon:USER_NOT_EXPECTED`);
                    return;
                case "ALREADY_JOINED":
                    logger.warn(`Rejected a second join for ${user_id} in room ${room_id}`);
                    socket.emit(`duel:anon:ALREADY_JOINED`);
                    return;
                case "GAME_OVER":
                    socket.emit(`duel:anon:game_over`, {
                        ...joinResult.result,
                        opponent_name : roomManager.getPlayerNames(verified_room_id, verified_user_id)?.opponent ?? "Opponent",
                    });
                    return;
                case "ROOM_IS_FULL":
                    socket.emit(`duel:anon:IMPROPER_CONDUCT_LAD`);
                    logger.warn(`Somebody tried to join an already full room ${room_id}`);
                    return;                    
            }

        })
        socket.on("duel:anon:SUBMIT_GUESS",(payload, ack) => {
            const reply = typeof ack === "function" ? ack : () => {};
            const {room_id , user_id , attemptedGuess } = payload ?? {};

            // The answer goes to the socket stored for this player on join, not to this
            // one. If they differ (this socket never joined, or an older one still holds
            // the seat) the answer would be lost and the client would wait forever,
            // so tell it to reconnect and rejoin instead.
            const seatSocket = user_id ? userService.userIdToSocketMap.get(user_id) : undefined;
            if(seatSocket && seatSocket !== socket){
                logger.warn(`Guess from ${user_id} on socket ${socket.id}, but socket ${seatSocket.id} holds their seat; asking the client to rejoin`);
                reply({ rejoin : true });
                return;
            }

            // tell the client its guess arrived; without this it can't tell a live socket
            // from one that died while the tab was frozen (iOS background tabs)
            reply();
            let verified_room_id = roomManager.verifyRoom(room_id);
            if(!verified_room_id){
                socket.emit(`duel:anon:INVALID_ARGUEMENTS`);
                return;
            }
            let verified_user_id = roomManager.verifyUser(user_id);
            if(!verified_user_id){
                socket.emit(`duel:anon:INVALID_ARGUEMENTS`);
                return;
            }
            const isRightUserInRightRoom = roomManager.verifyUserInRoom(room_id,user_id);
            if(!isRightUserInRightRoom){
                socket.emit(`duel:anon:INVALID_ARGUEMENTS`);
                return;
            }
            roomManager.handleDuelSocketEvent(verified_room_id,verified_user_id,attemptedGuess);
        })
        
        // client checks its connection is really alive, e.g. after the tab was backgrounded
        socket.on("duel:anon:PING",(ack) => {
            if(typeof ack === "function") ack();
        })

        // a seated player taunts the other one. Only known emote ids are relayed,
        // and the sender comes from socket.data (set on join), never from the payload.
        socket.on("duel:anon:EMOTE",(payload) => {
            const { user_id, room_id } = socket.data;
            if(!user_id || !room_id) return;
            if(userService.userIdToSocketMap.get(user_id) !== socket) return; // stale socket
            const emote = payload?.emote;
            if(!ALLOWED_EMOTES.has(emote)) return;

            const now = Date.now();
            if(now - (socket.data.lastEmoteAt ?? 0) < EMOTE_COOLDOWN_MS) return;
            socket.data.lastEmoteAt = now;

            const room = roomManager.roomIdToRoomMapping.get(room_id);
            const opponent = room?.players.find(p => p.user_id !== user_id);
            if(!opponent) return;
            userService.userIdToSocketMap.get(opponent.user_id)?.emit(`duel:anon:opp_emote`, { emote });
        })

        // Resign and draw offers. Like taunts, the player comes from socket.data (set on
        // join), never from the payload. gameManager checks the game is still running.
        const seatedPlayer = () => {
            const { user_id, room_id } = socket.data;
            if(!user_id || !room_id) return null;
            if(userService.userIdToSocketMap.get(user_id) !== socket) return null; // stale socket
            return { user_id, room_id };
        };
        socket.on("duel:anon:RESIGN",() => {
            const seat = seatedPlayer();
            if(seat) gameManager.resign(seat.room_id, seat.user_id);
        })
        // ack: { ok } or { ok : false, reason, retry_in_ms }
        socket.on("duel:anon:DRAW_OFFER",(ack) => {
            const reply = typeof ack === "function" ? ack : () => {};
            const seat = seatedPlayer();
            if(!seat) return reply({ ok : false, reason : "not_running" });
            reply(gameManager.offerDraw(seat.room_id, seat.user_id));
        })
        // ack: { ok } or { ok : false, reason : "not_running" | "already" | "too_late" }
        socket.on("duel:anon:BERSERK",(ack) => {
            const reply = typeof ack === "function" ? ack : () => {};
            const seat = seatedPlayer();
            if(!seat) return reply({ ok : false, reason : "not_running" });
            reply(gameManager.berserk(seat.room_id, seat.user_id));
        })
        socket.on("duel:anon:DRAW_RESPONSE",(payload) => {
            const seat = seatedPlayer();
            if(seat) gameManager.respondToDraw(seat.room_id, seat.user_id, payload?.accept === true);
        })

        socket.on("matchmaking:anon:join",async() => {
            const anonymousPlayer = userService.createAnonymousPlayer(socket);
            // remembered so a disconnect before a match can take them back out of the queue
            socket.data.queued_user_id = anonymousPlayer.user_id;
            socket.data.queue = "anon";
            await addToAnonMatchmakingQueue(anonymousPlayer);
            logger.info(`Successfully joined the anonymous matchmaking queue with user_id : ${anonymousPlayer.user_id}`);
        })

        // Signed-in players only. Answers through the ack: { ok } or { ok: false, reason }
        // with reason "signed_out" | "already_playing" | "server_error", or "rejoin" plus
        // { room_id, user_id }: they left a game that's still on, the page goes back to it.
        socket.on("matchmaking:ranked:join",async(ack) => {
            const reply = typeof ack === "function" ? ack : () => {};
            const account = socket.data.account;
            if(!account){
                reply({ ok : false, reason : "signed_out" });
                return;
            }
            const leftGame = getLeftGame(account.id);
            if(leftGame){
                logger.info(`Account ${account.id} left room ${leftGame.room_id} unfinished, sending them back`);
                reply({ ok : false, reason : "rejoin", ...leftGame });
                return;
            }
            if(socket.data.queued_user_id || isAccountBusy(account.id)){
                reply({ ok : false, reason : "already_playing" });
                return;
            }
            // fresh row: the rating may have changed since this socket connected
            let user;
            try{
                user = await getUserById(account.id);
            }catch(err){
                logger.error(`Could not load account ${account.id} for ranked: ${err.message}`);
                reply({ ok : false, reason : "server_error" });
                return;
            }
            if(!user){
                reply({ ok : false, reason : "signed_out" });
                return;
            }
            // checked again after the await: a double tap must not queue twice
            if(socket.data.queued_user_id || isAccountBusy(account.id)){
                reply({ ok : false, reason : "already_playing" });
                return;
            }
            const rankedPlayer = createRankedPlayer(socket, user);
            socket.data.queued_user_id = rankedPlayer.user_id;
            socket.data.queue = "ranked";
            reply({ ok : true });
            try{
                await addToRankedMatchmakingQueue(rankedPlayer);
            }catch(err){
                logger.error(`Could not add account ${user.id} to the ranked queue: ${err.message}`);
                userService.removeAnonymousPlayer(rankedPlayer.user_id);
                delete socket.data.queued_user_id;
                socket.emit(`matchmaking:anon:expired`);
            }
        })

        socket.on("disconnect",async(reason) => {
            logger.info(`Socket ${socket.id} has disconnected. Reason: ${reason}`);

            // Home page closed while still searching: take them out of the queue.
            // A matched player's home socket also closes (the page moves to /duel), so
            // only someone with no room yet is removed.
            const queued_user_id = socket.data.queued_user_id;
            if(queued_user_id && !roomManager.userIdToRoomMapping.has(queued_user_id)){
                try{
                    const removeFromQueue = socket.data.queue === "ranked" ? removeFromRankedMatchmakingQueue : removeFromAnonMatchmakingQueue;
                    if(await removeFromQueue(queued_user_id)){
                        userService.removeAnonymousPlayer(queued_user_id);
                    }
                }catch(err){
                    logger.error(`Could not remove ${queued_user_id} from the queue: ${err}`);
                }
                return;
            }

            // a seated duel player leaving an unfinished game gets ABANDON_GRACE_MS to come back
            const { user_id, room_id } = socket.data;
            if(!user_id || !room_id){
                return;
            }
            // an old socket closing after the player already came back on a new one
            if(userService.userIdToSocketMap.get(user_id) !== socket){
                return;
            }
            roomManager.handlePlayerDisconnect(room_id, user_id);
        })
    })
}