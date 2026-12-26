// duel.routes.js

import express from "express";
import { gameController, serveDuelUI, serveHomeUI, serveRoomUI, serveLeaderboardUI, servePrivacyUI, serveTipsUI, serveStartingWordUI, createPartyRoom } from "../controllers/game.controller.js";

const router = express.Router();

router.get('/',serveHomeUI);
router.get('/duel/:room_id',serveDuelUI);
router.get('/room/:code',serveRoomUI);
router.get('/leaderboard',serveLeaderboardUI);
router.get('/privacy',servePrivacyUI);
router.get('/wordle-tips',serveTipsUI);
router.get('/blog/best-wordle-starting-word',serveStartingWordUI);
router.get('/blog',(req, res) => res.redirect(302, '/blog/best-wordle-starting-word')); // only one post so far
router.post('/api/rooms',createPartyRoom);



export default router;


