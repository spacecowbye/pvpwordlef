import test from "node:test";
import assert from "node:assert/strict";
import { ROSTER, pickBot } from "../src/bot/roster.js";

test("roster: unique names, and a stronger bot never starts lower", () => {
    assert.equal(new Set(ROSTER.map(b => b.name)).size, ROSTER.length);
    for(let i = 1; i < ROSTER.length; i++){
        assert.ok(ROSTER[i].skill > ROSTER[i - 1].skill && ROSTER[i].rating > ROSTER[i - 1].rating, ROSTER[i].name);
    }
});

test("a player gets one of the closest bots, not one that's busy", () => {
    const bots = ROSTER.map((b, i) => ({ ...b, id : i + 1 }));
    for(let r = 0; r < 1; r += 0.1) assert.ok(Math.abs(pickBot(bots, 800, new Set(), () => r).rating - 800) <= 40);
    const first = pickBot(bots, 800, new Set(), () => 0);
    assert.notEqual(pickBot(bots, 800, new Set([first.id]), () => 0).id, first.id);
    // all busy: share one rather than leave the player waiting
    assert.ok(pickBot(bots, 800, new Set(bots.map(b => b.id))));
});
