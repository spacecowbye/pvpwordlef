// How the bot picks its guesses. Pure functions, no game state.
//
// The bot keeps the answers that still fit everything it has seen, and picks one.
// skill (0..1) sets how well it picks:
//   - often, at low skill, it plays sloppy: a word that only respects its green
//     letters, which wastes a guess or two, like a human would
//   - with probability `skill` it plays the best guess: the word that splits the
//     remaining answers into the most groups. That may be a word that can't be the
//     answer, e.g. to tell LIGHT, MIGHT, NIGHT and SIGHT apart in one go
//   - otherwise a random word that still fits
// A duel is a race, so once the opponent is nearly there (`hurry`) it stops
// gathering information, only plays words that could win now, and thinks less.
import ANSWER_WORD_LIST from "../utils/wordList.js";

export const ANSWERS = ANSWER_WORD_LIST.map(w => w.toLowerCase());

// Good human-style first words. A strong bot mostly sticks to the best few.
const OPENERS = ["crane", "slate", "trace", "crate", "stare", "raise", "arise", "adieu", "audio", "least", "roast", "later", "heart", "plant"];
const BEST_OPENERS = ["slate", "trace", "crate", "crane", "stare"];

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

// Same colours as pattern(), as a number from 0 to 242: the search below compares
// up to a few hundred thousand pairs, and building strings for that is too slow.
const left = new Int8Array(128);
function patternId(guess, answer){
    for(let i = 0; i < 5; i++) left[answer.charCodeAt(i)] = 0;
    for(let i = 0; i < 5; i++){
        if(guess.charCodeAt(i) !== answer.charCodeAt(i)) left[answer.charCodeAt(i)]++;
    }
    let id = 0;
    for(let i = 0; i < 5; i++){
        const ch = guess.charCodeAt(i);
        id *= 3;
        if(ch === answer.charCodeAt(i)) id += 2;
        else if(left[ch] > 0){ left[ch]--; id += 1; }
    }
    // leave the table clean for the next pair
    for(let i = 0; i < 5; i++) left[answer.charCodeAt(i)] = 0;
    return id;
}

// With more answers left than this, only those answers are tried as guesses. Keeps
// the search to a few milliseconds, and an outside word rarely helps that early.
const PROBE_MAX_CANDIDATES = 100;

// The guess that splits the candidates into the most groups, so the next guess knows
// the most. Between equals, one that could itself be the answer.
function bestGuess(candidates, guessed, onlyCandidates){
    if(candidates.length <= 2) return candidates[0];
    const fits = new Set(candidates);
    const pool = onlyCandidates || candidates.length > PROBE_MAX_CANDIDATES
        ? candidates
        : [...candidates, ...ANSWERS.filter(w => !fits.has(w) && !guessed.has(w))];
    const seenAt = new Int32Array(243).fill(-1);
    let best = candidates[0];
    let bestScore = -1;
    pool.forEach((guess, n) => {
        let score = fits.has(guess) ? 0.5 : 0;
        for(const answer of candidates){
            const id = patternId(guess, answer);
            if(seenAt[id] !== n){ seenAt[id] = n; score++; }
        }
        if(score > bestScore){ best = guess; bestScore = score; }
    });
    return best;
}

const pick = (list, random) => list[Math.floor(random() * list.length)];

// history: [{ guess, pat }] so far. hurry: the opponent is about to solve it.
// Returns the next guess: an opener or an answer word, all of which are in allowedWords.txt.
export function chooseGuess(history, skill, random = Math.random, { hurry = false } = {}){
    const guessed = new Set(history.map(h => h.guess));
    if(history.length === 0) return pick(random() < skill ? BEST_OPENERS : OPENERS, random);

    let candidates = ANSWERS;
    for(const { guess, pat } of history) candidates = filterCandidates(candidates, guess, pat);
    candidates = candidates.filter(w => !guessed.has(w));
    if(candidates.length === 0){
        // shouldn't happen (the answer is always in ANSWERS); guess anything new
        return pick(ANSWERS.filter(w => !guessed.has(w)), random);
    }
    if(candidates.length === 1) return candidates[0];

    if(random() < (1 - skill) ** 1.5){
        const sloppy = greensOnly(history).filter(w => !guessed.has(w));
        if(sloppy.length) return pick(sloppy, random);
    }
    if(random() >= skill) return pick(candidates, random);
    const lastGuess = history.length === 5; // nothing to learn for any more
    return bestGuess(candidates, guessed, hurry || lastGuess);
}

// The opponent's colours ("g" green, "y" yellow, "-" grey) show they're nearly there:
// four greens, or all five letters found
export const isNearlySolved = (pat) => {
    const greens = pat.split("g").length - 1;
    return greens >= 4 || (greens === 3 && !pat.includes("-"));
};

// Milliseconds the bot "thinks" before a guess: slower at low skill, with jitter.
// skill 0.5 averages ~36 s a guess, about 2.5 minutes to solve, like a person.
export function thinkMs(skill, guessNumber, random = Math.random, { hurry = false } = {}){
    const mean = guessNumber === 0
        ? 8_000 + 8_000 * (1 - skill)            // the opener comes quickly
        : 55_000 - 37_000 * skill;               // 55 s at skill 0, 18 s at skill 1
    return Math.round(mean * (hurry ? 0.6 : 1) * (0.6 + 0.8 * random()));
}
