import { test } from "node:test";
import assert from "node:assert/strict";
import { pairByRating, ratingWindow } from "../src/ranked/pairing.js";

const NOW = 1_000_000;
const p = (account_id, rating, waitedMs = 0) => ({ account_id, rating, joinedAt : NOW - waitedMs });
const ids = (pairs) => pairs.map(pair => pair.map(x => x.account_id).sort().join("-")).sort();

test("window starts at 100 and widens by 50 every 10 s", () => {
    assert.equal(ratingWindow(NOW, NOW), 100);
    assert.equal(ratingWindow(NOW - 9_999, NOW), 100);
    assert.equal(ratingWindow(NOW - 10_000, NOW), 150);
    assert.equal(ratingWindow(NOW - 60_000, NOW), 400);
});

test("pairs the closest ratings", () => {
    const pairs = pairByRating([p(1, 800, 3000), p(2, 1200), p(3, 820), p(4, 1180)], NOW);
    assert.deepEqual(ids(pairs), ["1-3", "2-4"]);
});

test("too far apart: nobody is paired until the window has grown", () => {
    const a = p(1, 800), b = p(2, 1000);
    assert.equal(pairByRating([a, b], NOW).length, 0);
    // after 20 s of waiting a's window is 200, enough for the 200 gap
    assert.equal(pairByRating([p(1, 800, 20_000), b], NOW).length, 1);
});

test("never pairs an account with itself, and leaves an odd player waiting", () => {
    assert.equal(pairByRating([p(1, 800), p(1, 800)], NOW).length, 0);
    const pairs = pairByRating([p(1, 800), p(2, 810), p(3, 805)], NOW);
    assert.equal(pairs.length, 1);
});

test("the longest waiter picks first", () => {
    // 2 has waited longest; 1 and 3 are both within range of it, 3 is closer
    const pairs = pairByRating([p(1, 900), p(2, 850, 30_000), p(3, 860)], NOW);
    assert.deepEqual(ids(pairs), ["2-3"]);
});
