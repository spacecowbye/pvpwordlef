import { test } from "node:test";
import assert from "node:assert/strict";
import { newRating, kFactor, expectedScore } from "../src/ranked/elo.js";

test("K is 40 for the first 20 games, then 20", () => {
    assert.equal(kFactor(0), 40);
    assert.equal(kFactor(19), 40);
    assert.equal(kFactor(20), 20);
});

test("equal ratings: +-10 at K=20, +-20 at K=40, draw changes nothing", () => {
    assert.equal(newRating(800, 800, 1, 50), 810);
    assert.equal(newRating(800, 800, 0, 50), 790);
    assert.equal(newRating(800, 800, 1, 0), 820);
    assert.equal(newRating(800, 800, 0.5, 50), 800);
});

test("underdog: 800 beating 1000 gains 15, losing costs 5 (K=20)", () => {
    assert.equal(newRating(800, 1000, 1, 50), 815);
    assert.equal(newRating(800, 1000, 0, 50), 795);
    // and the favourite's side of the same games
    assert.equal(newRating(1000, 800, 0, 50), 985);
    assert.equal(newRating(1000, 800, 1, 50), 1005);
});

test("expected scores of both players add up to 1", () => {
    assert.ok(Math.abs(expectedScore(900, 1234) + expectedScore(1234, 900) - 1) < 1e-12);
});

test("berserk win doubles the change on both sides", () => {
    assert.equal(newRating(800, 800, 1, 50, 2), 820);
    assert.equal(newRating(800, 800, 0, 50, 2), 780);
    assert.equal(newRating(800, 1000, 1, 50, 2), 830);
});
