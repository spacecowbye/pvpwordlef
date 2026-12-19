import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pattern, chooseGuess, filterCandidates, thinkMs, isNearlySolved, ANSWERS } from "../src/bot/botSolver.js";

// what the server accepts as a guess
const ALLOWED = new Set(readFileSync(new URL("../src/utils/allowedWords.txt", import.meta.url), "utf8")
    .split("\n").map(w => w.trim().toLowerCase()).filter(Boolean));

test("pattern matches Wordle's rules, duplicates included", () => {
    assert.equal(pattern("crane", "crane"), "ggggg");
    assert.equal(pattern("slate", "crane"), "--g-g");
    // only one E in the answer: the second E in the guess is grey
    assert.equal(pattern("geese", "those"), "---gg");
    assert.equal(pattern("eerie", "plead"), "y----");
    assert.equal(pattern("llama", "hello"), "yy---");
});

test("filtering always keeps the real answer", () => {
    for(const answer of ANSWERS.slice(0, 200)){
        const kept = filterCandidates(ANSWERS, "crane", pattern("crane", answer));
        assert.ok(kept.includes(answer));
    }
});

// Plays every answer word (fixed random seed) and returns guesses used, or 7 for a fail
function play(answer, skill, random){
    const history = [];
    for(let turn = 0; turn < 6; turn++){
        const guess = chooseGuess(history, skill, random);
        const pat = pattern(guess, answer);
        if(pat === "ggggg") return turn + 1;
        history.push({ guess, pat });
    }
    return 7;
}

function seeded(seed){
    return () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };
}

function stats(skill){
    const random = seeded(42);
    const results = ANSWERS.map(answer => play(answer, skill, random));
    const solved = results.filter(n => n <= 6);
    return {
        solveRate : solved.length / results.length,
        avgGuesses : solved.reduce((a, b) => a + b, 0) / solved.length,
    };
}

test("strength: strong nearly always solves, average plays like a person, weak misses more", () => {
    const strong = stats(0.9);
    const average = stats(0.5);
    const weak = stats(0.15);
    assert.ok(strong.solveRate > 0.99, `strong solve rate ${strong.solveRate}`);
    assert.ok(strong.avgGuesses < 3.5, `strong guesses ${strong.avgGuesses}`);
    assert.ok(average.solveRate > 0.96, `average solve rate ${average.solveRate}`);
    assert.ok(average.avgGuesses > 3.6 && average.avgGuesses < 4, `average guesses ${average.avgGuesses}`);
    assert.ok(weak.solveRate < 0.88, `weak solve rate ${weak.solveRate}`);
    assert.ok(weak.avgGuesses > strong.avgGuesses + 0.5, `weak ${weak.avgGuesses} vs strong ${strong.avgGuesses}`);
});

test("only ever guesses words the server accepts, never repeats", () => {
    const random = seeded(7);
    for(const answer of ANSWERS.slice(0, 300)){
        const history = [];
        for(let turn = 0; turn < 6; turn++){
            const guess = chooseGuess(history, 0.3, random);
            assert.ok(ALLOWED.has(guess), guess);
            assert.ok(!history.some(h => h.guess === guess), `repeated ${guess}`);
            const pat = pattern(guess, answer);
            if(pat === "ggggg") break;
            history.push({ guess, pat });
        }
    }
});

test("thinking time: quick opener, slower at low skill", () => {
    const mid = () => 0.5;
    assert.ok(thinkMs(0.5, 0, mid) < 15_000);
    assert.ok(thinkMs(0.2, 2, mid) > thinkMs(0.9, 2, mid));
});

test("tells look-alike words apart with one probe, but goes for the win when hurried", () => {
    const history = [{ guess : "eight", pat : pattern("eight", "night") }];
    const fits = filterCandidates(ANSWERS, "eight", history[0].pat);
    assert.ok(fits.length >= 4, `${fits}`);
    const random = () => 0.5;
    const groups = (guess) => new Set(fits.map(w => pattern(guess, w))).size;
    const probe = chooseGuess(history, 1, random);
    assert.ok(groups(probe) > Math.max(...fits.map(groups)), probe);
    assert.ok(fits.includes(chooseGuess(history, 1, random, { hurry : true })));
    assert.ok(thinkMs(0.5, 2, random, { hurry : true }) < thinkMs(0.5, 2, random));
});

test("knows when the opponent is nearly there", () => {
    assert.ok(isNearlySolved("ggg-g"));
    assert.ok(isNearlySolved("gyygg"));
    assert.ok(!isNearlySolved("ggg--"));
    assert.ok(!isNearlySolved("yyyyy"));
});
