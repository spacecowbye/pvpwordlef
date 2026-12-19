// The leaderboard's size and entry rule, and its rows as HTML.
// The rows go into the page the server sends, so crawlers that don't run
// JavaScript see the players too; leaderboard.html's script then refreshes them.

export const LEADERBOARD_SIZE = 100;
// fewer ranked games than this and you're not on the board yet
export const LEADERBOARD_MIN_GAMES = 5;

const PLACEHOLDER = '<p class="empty">Loading…</p>';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Same markup as renderBoard() in public/leaderboard.html: change both together
export function leaderboardHtml(players){
    if(!players.length) return '<p class="empty">Nobody has played enough ranked games yet.<br>Be the first.</p>';
    const rows = players.map(p => {
        const cell = (value, cls) => `<td class="${cls}">${escapeHtml(value)}</td>`;
        return `<tr${p.rank <= 3 ? ` class="top-${p.rank}"` : ""}>`
            + cell(p.rank, "rank") + cell(p.username, "name") + cell(p.rating, "num rating")
            + cell(p.wins, "num hide-sm") + cell(p.losses, "num hide-sm") + cell(p.draws, "num hide-sm")
            + "</tr>";
    });
    return `<table><thead><tr><th>#</th><th>Player</th><th class="num">Rating</th>`
        + `<th class="num hide-sm">W</th><th class="num hide-sm">L</th><th class="num hide-sm">D</th></tr></thead>`
        + `<tbody>${rows.join("")}</tbody></table>`;
}

// Puts the rows where the page says "Loading…"
export const fillLeaderboard = (html, players) => html.replace(PLACEHOLDER, () => leaderboardHtml(players));
