// What search engines and screen readers rely on in the pages
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import express from "express";
import gameRouter from "../src/routes/duel.routes.js";
import { serveNotFound } from "../src/controllers/game.controller.js";
import { fillLeaderboard } from "../src/ranked/leaderboard.js";

const read = (file) => fs.readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8");
const count = (html, re) => (html.match(re) ?? []).length;

test("robots.txt points to the sitemap, and every page in it exists and is indexable", async (t) => {
    const app = express();
    app.use(gameRouter);
    app.use(express.static("public"));
    app.use(serveNotFound);
    const server = app.listen(0, "127.0.0.1");
    t.after(() => { server.closeAllConnections(); server.close(); });
    await new Promise(resolve => server.once("listening", resolve));
    const get = (path) => fetch(`http://127.0.0.1:${server.address().port}${path}`);

    const robots = await get("/robots.txt");
    assert.equal(robots.status, 200);
    assert.match(await robots.text(), /^Sitemap: https:\/\/pvpwordle\.com\/sitemap\.xml$/m);

    const sitemap = await get("/sitemap.xml");
    assert.equal(sitemap.status, 200);
    const urls = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
    assert.ok(urls.length >= 3);
    for(const url of urls){
        const res = await get(new URL(url).pathname);
        assert.equal(res.status, 200, url);
        const html = await res.text();
        assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${url} canonical`);
        assert.doesNotMatch(html, /content="noindex/, url);
    }
});

test("home page: one h1, one main, valid JSON-LD, privacy and contact links", () => {
    const html = read("index.html");
    assert.equal(count(html, /<h1[\s>]/g), 1);
    assert.equal(count(html, /<main[\s>]/g), 1);
    assert.ok(html.indexOf('id="about"') < html.indexOf("</main>"), "How it works is inside main");
    const jsonLd = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
    assert.deepEqual(jsonLd["@graph"].map(x => x.name), ["PvPWordle", "PvPWordle"]);
    assert.match(html, /href="\/privacy"/);
    assert.match(read("privacy.html"), /id="contact"[\s\S]*href="mailto:[^"@]+@pvpwordle\.com"/);
});

test("no page blocks zoom", () => {
    for(const file of fs.readdirSync(new URL("../public/", import.meta.url)).filter(f => f.endsWith(".html"))){
        assert.doesNotMatch(read(file), /user-scalable=no|maximum-scale/, file);
    }
});

test("every sign-in field and the dialog have a name for screen readers", () => {
    const js = read("account.js");
    const inputs = [...js.matchAll(/el\('input', \{([\s\S]*?)\}\)/g)];
    assert.equal(inputs.length, 4);
    for(const [, props] of inputs) assert.match(props, /'aria-label': '/);
    assert.match(js, /'aria-labelledby': 'acct-dialog-title'/);
    assert.equal(count(js, /el\('h2', \{ id: 'acct-dialog-title' \}/g), count(js, /el\('h2'/g));
});

test("home page heading reads as separate words without CSS", () => {
    const h1 = /<h1[\s\S]*?<\/h1>/.exec(read("index.html"))[0];
    assert.equal(h1.replace(/<[^>]+>/g, "").trim().replace(/\s+/g, " "), "player vs player WORDLE");
});

test("the board is in the HTML the server sends, escaped", () => {
    const page = read("leaderboard.html");
    const player = { rank : 1, username : "<b>$& O'Neil", rating : 892, wins : 6, losses : 1, draws : 0 };
    const html = fillLeaderboard(page, [player]);
    assert.doesNotMatch(html, /Loading…/);
    assert.ok(html.includes('<span class="name">&#60;b&#62;$&#38; O&#39;Neil</span>'));
    assert.ok(html.includes('<span class="record">6W 1L 0D</span>'));
});

test("the board has at least six places, with a quip in each empty one", () => {
    const player = (rank) => ({ rank, username : `P${rank}`, rating : 1000 - rank, wins : 5, losses : 0, draws : 0 });
    const board = (n, me) => leaderboardView.board(Array.from({ length : n }, (_, i) => player(i + 1)), { minGames : 5, me });
    for(const n of [0, 1, 3, 4, 6, 9]){
        const html = board(n);
        assert.equal(count(html, /<li /g), Math.max(6, n), `${n} players`);
        assert.equal(count(html, /class="quip"/g), Math.max(0, 6 - n), `${n} players`);
        assert.doesNotMatch(html, /undefined|NaN/);
    }
    assert.equal(count(board(9, "P7"), /you-tag/g), 1);

    // bots carry the bot logo, and one sharing your name isn't you
    const withBot = leaderboardView.board([{ ...player(1), bot : true }, player(2)], { minGames : 5, me : "P1" });
    assert.equal(count(withBot, /alt="Bot"/g), 1);
    assert.equal(count(withBot, /you-tag/g), 0);

    // a tie for first: both look like first place
    const tie = leaderboardView.board([player(1), { ...player(1), username : "Q" }], { minGames : 5 });
    assert.equal(count(tie, /rank-1\b/g), 2);
});

test("the strip above the board says where you stand", () => {
    const players = [{ rank : 1, username : "A", rating : 900 }, { rank : 2, username : "B", rating : 870 }];
    const strip = (you) => leaderboardView.strip(you, players, 5);
    assert.match(strip(null), /Sign in/);
    assert.match(strip({ username : "C", rating : 800, games : 4, rank : null }), /1 more ranked game</);
    assert.match(strip({ ...players[1], games : 9 }), /#2\.<\/strong> 30 points behind A\./);
    assert.match(strip({ ...players[0], games : 9 }), /#1\./);
});

test("Google Fonts links use the wght@ syntax", () => {
    for(const file of fs.readdirSync(new URL("../public/", import.meta.url)).filter(f => f.endsWith(".html"))){
        assert.doesNotMatch(read(file), /fonts\.googleapis\.com[^"]*wght=/, file);
    }
});
