// Elo for ranked duels.
//   E  = 1 / (1 + 10^((Ropp - Rme) / 400))
//   R' = R + K * (S - E),  S = 1 win, 0.5 draw, 0 loss
// K is 40 for a player's first 20 ranked games (ratings settle fast), then 20.
// Examples at K=20: 800 vs 800 is +-10; 800 beats 1000 is +15, loses is -5.

export const START_RATING = 800;
export const PROVISIONAL_GAMES = 20;

export const kFactor = (gamesPlayed) => gamesPlayed < PROVISIONAL_GAMES ? 40 : 20;

export const expectedScore = (rating, opponentRating) =>
    1 / (1 + 10 ** ((opponentRating - rating) / 400));

// score: 1 | 0.5 | 0. gamesPlayed: ranked games before this one.
// multiplier: 2 when the winner went berserk (gameManager.berserk), for both players.
export function newRating(rating, opponentRating, score, gamesPlayed, multiplier = 1){
    return Math.round(rating + multiplier * kFactor(gamesPlayed) * (score - expectedScore(rating, opponentRating)));
}
