import { Logger } from "../utils/logger.js";
import redis from "../utils/redisClient.js";
import { EventEmitter } from "node:events";
import { getStringForRedis,getObjectFromRedisString } from "../utils/redisUtils.js";
import userService from "./userService.js";
import roomManager from "../game/roomManager.js";
import { pairByRating } from "../ranked/pairing.js";
import { createBotMatch, findRankedBot, BOT_FILL_MS } from "../bot/botPlayer.js";

const filename = import.meta.url;
const logger = new Logger(filename);
const ANONYMOUS_MATCHMAKING_QUEUE_KEY = "fANONYMOUS_MATCHMAKING_QUEUE";
// Signed-in players only, paired by rating (see ranked/pairing.js). Guests never get in here.
const RANKED_MATCHMAKING_QUEUE_KEY = "fRANKED_MATCHMAKING_QUEUE";
const MATCHMAKING_WINDOW_SIZE = 100;
// A player still unmatched after this long is taken out of the queue and told so
export const QUEUE_MAX_AGE_MS = 120_000;
export const matchmakingEvents = new EventEmitter();

export const addToAnonMatchmakingQueue = async ( anonymousPlayer ) => {
    logger.info(`[ANONYMOUS Q] Attempting to add above User to the matchmaking Queue`);

    try{
        const timestamp = Date.now();
        const stringifiedAnonymousPlayer = getStringForRedis(anonymousPlayer);
        await redis.zadd(ANONYMOUS_MATCHMAKING_QUEUE_KEY,timestamp,stringifiedAnonymousPlayer);
        logger.info(`[ANONYMOUS Q]Succedded in putting the anonymous user in the matchmaking queue`);
        matchmakingEvents.emit("matchmaking:anon:queued",anonymousPlayer);
        
        
    }catch(err){
        console.log(err);
        logger.error(`An error occured while trying to add the anonymous user to the redis queue`);
        process.exit(1);
    }
};

// Take one player out of the queue, e.g. they closed the tab while searching.
// Members are the player JSON, so find theirs by user_id. Returns true if it was there.
const removeFromQueue = async ( queueKey, user_id ) => {
    const members = await redis.zrange(queueKey, 0, -1);
    const raw = members.find(member => getObjectFromRedisString(member).user_id === user_id);
    if(!raw){
        return false;
    }
    const removed = await redis.zrem(queueKey, raw);
    if(removed){
        logger.info(`[${queueKey}] Removed ${user_id} from the queue`);
    }
    return removed === 1;
};
export const removeFromAnonMatchmakingQueue = ( user_id ) => removeFromQueue(ANONYMOUS_MATCHMAKING_QUEUE_KEY, user_id);
export const removeFromRankedMatchmakingQueue = ( user_id ) => removeFromQueue(RANKED_MATCHMAKING_QUEUE_KEY, user_id);

// A signed-in player joins the ranked queue. Same "queued" event as the guest queue,
// so the home page handles both the same way.
export const addToRankedMatchmakingQueue = async ( rankedPlayer ) => {
    await redis.zadd(RANKED_MATCHMAKING_QUEUE_KEY, Date.now(), getStringForRedis(rankedPlayer));
    logger.info(`[RANKED Q] ${rankedPlayer.user_id} (account ${rankedPlayer.account_id}, ${rankedPlayer.rating}) joined`);
    matchmakingEvents.emit("matchmaking:anon:queued", rankedPlayer);
};

// Remove everyone who has waited longer than QUEUE_MAX_AGE_MS (score = time they joined)
// and emit matchmaking:anon:expired for each, so their page can stop searching.
const expireStaleQueueEntries = async( queueKey ) => {
    const cutoff = Date.now() - QUEUE_MAX_AGE_MS;
    const stale = await redis.zrangebyscore(queueKey, "-inf", cutoff);
    for(const raw of stale){
        // zrem result guards against a player being matched at the same moment
        const removed = await redis.zrem(queueKey, raw);
        if(!removed) continue;
        const { user_id } = getObjectFromRedisString(raw);
        logger.info(`[ANONYMOUS Q] ${user_id} waited over ${QUEUE_MAX_AGE_MS / 1000}s, removed from the queue`);
        matchmakingEvents.emit("matchmaking:anon:expired", { user_id });
    }
};

const runAnonymousMatchmaking = async() => {
    // stale players must not be paired: their tab may be long gone
    await expireStaleQueueEntries(ANONYMOUS_MATCHMAKING_QUEUE_KEY);

    //Step 1 of matchmaking anonymously, is to find all the people in the queue.    
    const anonymousQueueMembers = await redis.zrange(ANONYMOUS_MATCHMAKING_QUEUE_KEY,
        0,
        MATCHMAKING_WINDOW_SIZE - 1,
        "WITHSCORES"
    )
    if(anonymousQueueMembers.length < 4){
        return;
    }  
    // now we have an array like [object1, score1, object2 , score2 ] so putting that its proper form
    let anonymousQueue = []
    for(let i = 0; i < anonymousQueueMembers.length ; i+=2){
        const rawString = anonymousQueueMembers[i];
        const anonymousPlayer = getObjectFromRedisString(rawString);
        // we have no use of age, we only added that for sorting purposes based on timestamp
        anonymousQueue.push({
            ...anonymousPlayer, _raw : rawString, _score : anonymousQueueMembers[i+1]
        })
    }

    // now we have a queue of players whose adjacent members can be matched and game can be started
    for(let i = 0 ; i < anonymousQueue.length ; i+=2 ){
        logger.info(`Check here`);
        //take the first two players for matchmaking,
        const playerA = anonymousQueue[i];
        const playerB = anonymousQueue[i+1];
        if(!playerB) continue;
        const playerA_stringified = playerA._raw ; 
        const playerB_stringified = playerB._raw ;

        //start to matchmake them
        const tx = redis.multi();
            tx.zrem(ANONYMOUS_MATCHMAKING_QUEUE_KEY,playerA_stringified);
            tx.zrem(ANONYMOUS_MATCHMAKING_QUEUE_KEY,playerB_stringified);

        const results = await tx.exec();
        
        const playerAisRemoved = results[0][1] ; 
        const playerBisRemoved = results[1][1] ;
        if( playerAisRemoved && playerBisRemoved  ){
            if( playerA.user_id && playerB.user_id ){
                logger.info(`Found a match between two Anonymous Players!`);
                logger.info(`Passing context to and starting activating Room Manager`);
                
                const room = roomManager.createRoom(playerA,playerB);
                
                const payload = roomManager.getRoomPayloadForClient(room);
                matchmakingEvents.emit("matchmaking:anon:match_found",payload);

            }
            else{
                logger.error(`Something went very wrong with matchmaking service`);
                logger.error(`Stopping server`);
                process.exit(1);
            }
         
        }else{
                // The other one was removed meanwhile (left, expired). Put back whoever
                // this pass did remove, at their original place, or they'd wait forever.
                logger.warn(`Collision: one player of the pair was already gone, skipping pair`);
                if(playerAisRemoved){
                    await redis.zadd(ANONYMOUS_MATCHMAKING_QUEUE_KEY, playerA._score, playerA_stringified);
                }
                if(playerBisRemoved){
                    await redis.zadd(ANONYMOUS_MATCHMAKING_QUEUE_KEY, playerB._score, playerB_stringified);
                }
        }
    }
}

// Ranked: pair everyone waiting, closest ratings first, no rating limit (ranked/pairing.js)
const runRankedMatchmaking = async() => {
    await expireStaleQueueEntries(RANKED_MATCHMAKING_QUEUE_KEY);

    const members = await redis.zrange(RANKED_MATCHMAKING_QUEUE_KEY, 0, MATCHMAKING_WINDOW_SIZE - 1, "WITHSCORES");
    if(members.length < 4){
        return; // fewer than two players
    }
    const entries = [];
    for(let i = 0; i < members.length; i += 2){
        entries.push({ ...getObjectFromRedisString(members[i]), _raw : members[i], joinedAt : Number(members[i + 1]) });
    }

    for(const [playerA, playerB] of pairByRating(entries)){
        const results = await redis.multi()
            .zrem(RANKED_MATCHMAKING_QUEUE_KEY, playerA._raw)
            .zrem(RANKED_MATCHMAKING_QUEUE_KEY, playerB._raw)
            .exec();
        const removedA = results[0][1];
        const removedB = results[1][1];
        if(removedA && removedB){
            logger.info(`[RANKED Q] Match: ${playerA.rating} vs ${playerB.rating}`);
            const room = roomManager.createRoom(playerA, playerB, "ranked");
            matchmakingEvents.emit("matchmaking:anon:match_found", roomManager.getRoomPayloadForClient(room));
        }else{
            // one of them left meanwhile: put the other back where they were
            if(removedA) await redis.zadd(RANKED_MATCHMAKING_QUEUE_KEY, playerA.joinedAt, playerA._raw);
            if(removedB) await redis.zadd(RANKED_MATCHMAKING_QUEUE_KEY, playerB.joinedAt, playerB._raw);
        }
    }
}

// Anyone still waiting after BOT_FILL_MS (no human came) gets a bot instead.
// Runs after the human pairing, so two waiting humans always meet each other first.
const fillWithBots = async( queueKey, mode ) => {
    const waiting = await redis.zrangebyscore(queueKey, "-inf", Date.now() - BOT_FILL_MS);
    for(const raw of waiting){
        const player = getObjectFromRedisString(raw);
        // before leaving the queue: if the database is down they stay in it for the next pass
        const rankedBot = mode === "ranked" ? await findRankedBot(player) : null;
        // zrem result: only one pass may take them out (they might also be leaving)
        if(!(await redis.zrem(queueKey, raw))) continue;
        const room = createBotMatch(player, mode, rankedBot);
        if(!room) continue;
        matchmakingEvents.emit("matchmaking:anon:match_found", roomManager.getRoomPayloadForClient(room));
    }
}

export const clearMatchmakingQueues = async() => {
        logger.info(`Removing queued players on server start`);
        const removed = await redis.del(ANONYMOUS_MATCHMAKING_QUEUE_KEY, RANKED_MATCHMAKING_QUEUE_KEY);
        logger.info(`Matchmaking queues cleared (${removed} existed)`);
}


// one pass at a time: a slow Redis must not start a second pass on top of the first
let matchmakingRunning = false;
setInterval(async() => {
   if(matchmakingRunning) return;
   matchmakingRunning = true;
   try{
       await runAnonymousMatchmaking();
       await runRankedMatchmaking();
       await fillWithBots(ANONYMOUS_MATCHMAKING_QUEUE_KEY, "casual");
       await fillWithBots(RANKED_MATCHMAKING_QUEUE_KEY, "ranked");
   }catch(err){
       logger.error(`Matchmaking pass failed: ${err.stack || err}`);
   }finally{
       matchmakingRunning = false;
   }
},2100);
