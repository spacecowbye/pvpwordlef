import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import gameRouter from "../src/routes/duel.routes.js";
import { serveNotFound } from "../src/controllers/game.controller.js";

test("unknown paths get the 404 page, real ones are untouched", async (t) => {
    const app = express();
    app.use(gameRouter);
    app.use(express.static("public"));
    app.use(serveNotFound);
    const server = app.listen(0, "127.0.0.1");
    t.after(() => { server.closeAllConnections(); server.close(); });
    await new Promise(resolve => server.once("listening", resolve));
    const get = (path) => fetch(`http://127.0.0.1:${server.address().port}${path}`);

    for(const path of ["/queue", "/a/b/c", "/duel", "/room"]){
        const res = await get(path);
        assert.equal(res.status, 404, path);
        assert.match(await res.text(), /Not in word list/, path);
    }

    const api = await get("/api/nope");
    assert.equal(api.status, 404);
    assert.deepEqual(await api.json(), { ok : false, msg : "No such endpoint." });

    for(const path of ["/", "/leaderboard", "/room/ABCD", "/duel/abc", "/favicon.svg"]){
        const res = await get(path);
        assert.equal(res.status, 200, path);
        await res.arrayBuffer();
    }
});
