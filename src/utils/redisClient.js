// One Redis connection for the whole app (matchmaking queues, login codes, rate limits)
import { Redis } from "ioredis";
import { config } from "../config/config.js";

const redis = config.REDIS_URL ? new Redis(config.REDIS_URL) : new Redis();
export default redis;
