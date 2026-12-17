// How the bot picks its guesses. Pure functions, no game state.
//
// The bot keeps the answers that still fit everything it has seen, and picks one.
// skill (0..1) sets how well it picks:
//   - with probability `skill` it takes the best-scoring candidate (common letters)
//   - otherwise a random candidate
//   - and with probability (1 - skill) it plays sloppy: a word that only respects
//     its green letters, which wastes a guess or two, like a human would
// Measured over every answer word: skill 0.15 solves 80% in 4.4 guesses on average,
// 0.5 solves 94% in 4.0 (about a typical player), 0.9 solves 99% in 3.6.
import ANSWER_WORD_LIST from "../utils/wordList.js";

export const ANSWERS = ANSWER_WORD_LIST.map(w => w.toLowerCase());

// Good human-style first words
const OPENERS = ["crane", "slate", "trace", "crate", "stare", "raise", "arise", "adieu", "audio", "least", "roast", "later", "heart", "plant"];

// Wordle colours for guess vs answer: "g" green, "y" yellow, "-" grey (duplicates handled)
export function pattern(guess, answer){
    const result = ["-", "-", "-", "-", "-"];
    const left = answer.split("");
    for(let i = 0; i < 5; i++){
        if(guess[i] === answer[i]){
            result[i] = "g";
            left[i] = null;
        }
    }
    for(let i = 0; i < 5; i++){
        if(result[i] === "g") continue;
        const j = left.indexOf(guess[i]);
        if(j !== -1){
            result[i] = "y";
            left[j] = null;
        }
    }
    return result.join("");
}

// The server's guess result ([{ letter, status }]) as a pattern string
export const patternFromResult = (letters) =>
    letters.map(l => l.status === "correct" ? "g" : l.status === "present" ? "y" : "-").join("");

// words that would have produced exactly this pattern for this guess
export const filterCandidates = (candidates, guess, pat) => candidates.filter(w => pattern(guess, w) === pat);

// Words whose green positions match: the sloppy, half-thought-through guess
function greensOnly(history){
    const greens = {};
    for(const { guess, pat } of history){
        for(let i = 0; i < 5; i++) if(pat[i] === "g") greens[i] = guess[i];
    }
    return ANSWERS.filter(w => Object.entries(greens).every(([i, ch]) => w[i] === ch));
}

// Best candidate: covers the letters most common among the remaining candidates
function bestCandidate(candidates){
    const freq = {};
    for(const w of candidates) for(const ch of new Set(w)) freq[ch] = (freq[ch] ?? 0) + 1;
    let best = candidates[0];
    let bestScore = -1;
    for(const w of candidates){
        let score = 0;
        for(const ch of new Set(w)) score += freq[ch];
        if(score > bestScore){ best = w; bestScore = score; }
    }
    return best;
}

const pick = (list, random) => list[Math.floor(random() * list.length)];

// history: [{ guess, pat }] so far. Returns the next guess: an opener or an answer
// word, all of which are in allowedWords.txt.
export function chooseGuess(history, skill, random = Math.random){
    const guessed = new Set(history.map(h => h.guess));
    if(history.length === 0) return pick(OPENERS, random);

    let candidates = ANSWERS;
    for(const { guess, pat } of history) candidates = filterCandidates(candidates, guess, pat);
    candidates = candidates.filter(w => !guessed.has(w));
    if(candidates.length === 0){
        // shouldn't happen (the answer is always in ANSWERS); guess anything new
        return pick(ANSWERS.filter(w => !guessed.has(w)), random);
    }
    if(candidates.length === 1) return candidates[0];

    if(random() < 1 - skill){
        const sloppy = greensOnly(history).filter(w => !guessed.has(w));
        if(sloppy.length) return pick(sloppy, random);
    }
    return random() < skill ? bestCandidate(candidates) : pick(candidates, random);
}

// Seconds the bot "thinks" before a guess: slower at low skill, with jitter.
// skill 0.5 averages ~36 s a guess, about 2.5 minutes to solve, like a person.
export function thinkMs(skill, guessNumber, random = Math.random){
    const mean = guessNumber === 0
        ? 8_000 + 8_000 * (1 - skill)            // the opener comes quickly
        : 55_000 - 37_000 * skill;               // 55 s at skill 0, 18 s at skill 1
    return Math.round(mean * (0.6 + 0.8 * random()));
}

// Ranked: stronger against higher-rated players. 800 (everyone's start) is an even
// game at 0.5; +-400 rating moves it to the ends. Quick duel always uses 0.5.
export const skillForRating = (rating) => Math.min(0.9, Math.max(0.15, 0.5 + ((rating ?? 800) - 800) / 800));
