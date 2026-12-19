import express from "express"
import { Logger } from "./utils/logger.js";
import { createServer } from "node:http"
import { Server } from "socket.io";
import { registerSocketHandlers } from "./sockets/socketConnections.js";
import gameRouter from "./routes/duel.routes.js";
import { serveNotFound } from "./controllers/game.controller.js";
import authRouter from "./routes/auth.routes.js";
import { clearMatchmakingQueues } from "./services/matchmakingService.js";
import { config } from "./config/config.js";
import { dbEnabled } from "./db/pool.js";
import { migrate } from "./db/migrate.js";
import { deleteExpiredSessions } from "./auth/sessions.js";
import { syncBots } from "./db/botRepository.js";
import { ROSTER } from "./bot/roster.js";
import "./ranked/ratingService.js"; // applies Elo when a ranked duel ends


const filename = import.meta.url
const logger = new Logger(filename);

const app = express();
const server = createServer(app);

const io = new Server(server,
  {
    pingTimeout : 30000,
    pingInterval : 25000
  }
);

const PORT = config.PORT;

app.use(authRouter);
app.use(gameRouter);
app.use(express.static("public"));
app.use(serveNotFound); // last: everything above gets its chance first


// accounts: bring the database schema up to date before taking any traffic
if(dbEnabled){
  await migrate();
  await syncBots(ROSTER);
  logger.info(`Database ready`);
  const sweepSessions = () => deleteExpiredSessions()
    .then(n => n && logger.info(`Removed ${n} expired sessions`))
    .catch(err => logger.error(`Session cleanup failed: ${err.message}`));
  sweepSessions();
  setInterval(sweepSessions, 24 * 60 * 60_000).unref();
}else{
  logger.warn(`DATABASE_URL is not set: sign-in, ranked and the leaderboard are off`);
}

// clear Queue on server restart
await clearMatchmakingQueues()


//socket stuff here
registerSocketHandlers(io);




server.listen(PORT,()=>{
  logger.info(`Server started on Port ${PORT}`);
})
