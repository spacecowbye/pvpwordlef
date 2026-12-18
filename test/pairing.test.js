import { test } from "node:test";
import assert from "node:assert/strict";
import { pairByRating } from "../src/ranked/pairing.js";

const NOW = 1_000_000;
const p = (account_id, rating, waitedMs = 0) => ({ account_id, rating, joinedAt : NOW - waitedMs });
const ids = (pairs) => pairs.map(pair => pair.map(x => x.account_id).sort().join("-")).sort();

test("pairs the closest ratings", () => {
    const pairs = pairByRating([p(1, 800, 3000), p(2, 1200), p(3, 820), p(4, 1180)]);
    assert.deepEqual(ids(pairs), ["1-3", "2-4"]);
});

test("two waiting humans are paired at once, however far apart their ratings", () => {
    assert.equal(pairByRating([p(1, 800), p(2, 901)]).length, 1);
    assert.equal(pairByRating([p(1, 400), p(2, 2400)]).length, 1);
});

test("never pairs an account with itself, and leaves an odd player waiting", () => {
    assert.equal(pairByRating([p(1, 800), p(1, 800)]).length, 0);
    const pairs = pairByRating([p(1, 800), p(2, 810), p(3, 805)]);
    assert.equal(pairs.length, 1);
});

test("the longest waiter picks first", () => {
    // 2 has waited longest; 1 and 3 are both free, 3 is closer
    const pairs = pairByRating([p(1, 900), p(2, 850, 30_000), p(3, 860)]);
    assert.deepEqual(ids(pairs), ["2-3"]);
});
