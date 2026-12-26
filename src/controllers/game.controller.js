import { Logger } from "../utils/logger.js"
import roomManager from "../game/roomManager.js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { sendPage } from "../utils/pageVersioning.js";
import partyManager from "../party/partyManager.js";
import { dbEnabled } from "../db/pool.js";
import { getLeaderboard } from "../db/userRepository.js";
import { LEADERBOARD_SIZE, LEADERBOARD_MIN_GAMES, fillLeaderboard } from "../ranked/leaderboard.js";

const filename = import.meta.url; 
const logger = new Logger(filename);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const gameController = async(req,res) => {

    const room_id = req.params?.room_id ; 
    if(!room_id){
        return res.status(400).json({
            ok : false,
            msg : "Improper Room Id"
        })
    }
    logger.info(`A new duel started on ${room_id}`);

    //if(roomManager.verifyRoomExists())    
    return res.status(200).json({
        "success" : true,
        "data" : "hello World"
    });
}

export const serveDuelUI = (req, res) => {
    logger.info(`Serving duel.html file to client`);
    sendPage(res, "duel.html");
};

// home page; goes through sendPage (not express.static) so its script URLs are versioned
export const serveHomeUI = (req, res) => {
    sendPage(res, "index.html");
};

// Multiplayer room page. A bad or expired code is handled by the page itself
// (the JOIN answer says NO_SUCH_ROOM), so this always serves it.
export const serveRoomUI = (req, res) => {
    sendPage(res, "room.html");
};

// Global ranked leaderboard, sent with its rows in place; the page then refreshes
// them from /api/leaderboard. Without a working database it goes out without rows.
export const serveLeaderboardUI = async (req, res) => {
    let players = null;
    if(dbEnabled){
        try{
            players = await getLeaderboard({ limit : LEADERBOARD_SIZE, minGames : LEADERBOARD_MIN_GAMES });
        }catch(err){
            logger.error(`Leaderboard rows left out of the page: ${err.message}`);
        }
    }
    sendPage(res, "leaderboard.html", players && (html => fillLeaderboard(html, players)));
};

// What we store about players, and how to reach us
export const servePrivacyUI = (req, res) => {
    sendPage(res, "privacy.html");
};

// How ranked play works
export const serveRankedInfoUI = (req, res) => {
    sendPage(res, "ranked-wordle.html");
};

// Articles, mostly for people arriving from a search
export const serveTipsUI = (req, res) => {
    sendPage(res, "wordle-tips.html");
};

export const serveStartingWordUI = (req, res) => {
    sendPage(res, "best-wordle-starting-word.html");
};

export const serveVowelStartersUI = (req, res) => {
    sendPage(res, "why-not-adieu-or-audio.html");
};

// Lists the articles; add new ones to blog.html by hand
export const serveBlogUI = (req, res) => {
    sendPage(res, "blog.html");
};

// Any path nothing else answered. Must be registered last, after express.static.
export const serveNotFound = (req, res) => {
    res.status(404);
    if(req.path === "/api" || req.path.startsWith("/api/")) return res.json({ ok : false, msg : "No such endpoint." });
    sendPage(res, "404.html");
};

// "Play with friends" on the home page: make an empty room and hand back its code.
// The first person to open /room/:code (the creator) becomes the host.
export const createPartyRoom = (req, res) => {
    const room = partyManager.createRoom();
    if(!room){
        return res.status(503).json({ ok : false, msg : "Too many rooms open right now. Try again in a few minutes." });
    }
    res.set("Cache-Control", "no-store");
    return res.status(201).json({ ok : true, code : room.code });
};