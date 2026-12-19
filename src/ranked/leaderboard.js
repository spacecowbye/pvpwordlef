// The leaderboard's size and entry rule, and putting the board in the page the
// server sends, so crawlers that don't run JavaScript see the players too.
import "../../public/leaderboardView.js"; // sets globalThis.leaderboardView

export const LEADERBOARD_SIZE = 100;
// fewer ranked games than this and you're not on the board yet
export const LEADERBOARD_MIN_GAMES = 5;

const PLACEHOLDER = '<p class="empty">Loading…</p>';

export const fillLeaderboard = (html, players) =>
    html.replace(PLACEHOLDER, () => leaderboardView.board(players, { minGames : LEADERBOARD_MIN_GAMES }));
