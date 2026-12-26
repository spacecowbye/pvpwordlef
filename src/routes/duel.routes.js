// duel.routes.js

import express from "express";
import { gameController, serveDuelUI, serveHomeUI, serveRoomUI, serveLeaderboardUI, servePrivacyUI, serveTipsUI, serveStartingWordUI, serveVowelStartersUI, serveBlogUI, serveRankedInfoUI, createPartyRoom } from "../controllers/game.controller.js";

const router = express.Router();

router.get('/',serveHomeUI);
router.get('/duel/:room_id',serveDuelUI);
router.get('/room/:code',serveRoomUI);
router.get('/leaderboard',serveLeaderboardUI);
router.get('/privacy',servePrivacyUI);
router.get('/ranked-wordle',serveRankedInfoUI);
router.get('/wordle-tips',serveTipsUI);
router.get('/blog/best-wordle-starting-word',serveStartingWordUI);
router.get('/blog/why-not-adieu-or-audio',serveVowelStartersUI);
router.get('/blog',serveBlogUI);
router.post('/api/rooms',createPartyRoom);



export default router;


