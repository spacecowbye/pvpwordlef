// Draws the leaderboard: a podium for the top three, then a row per player.
// One file for both sides: the server imports it to put the board in the page it
// sends (src/ranked/leaderboard.js), and the page uses it to refresh the board.
globalThis.leaderboardView = (() => {
  // like a Wordle grid, the board never has fewer than six rows; empty ones get a quip
  const MIN_ROWS = 6;
  const WORDS = { 1: 'CHAMP', 2: 'CLOSE', 3: 'THIRD' };
  const CROWN = '<svg class="crown" viewBox="0 0 16 13" aria-hidden="true"><path d="M2 12 1 3.5l4 3L8 1l3 5.5 4-3L14 12z" fill="currentColor"/></svg>';

  const quip = (place, minGames) => ({
    1: "The crown is free. Try hard enough and it's yours.",
    2: 'Nobody here yet. Try hard enough and it could be you.',
    3: `${minGames} ranked games and some effort. That's the whole trick.`,
    4: 'Just off the podium. Painful, but possible.',
    5: "Five letters, fifth place. It's a sign.",
    6: 'The last row. You know the feeling.',
  })[place];

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const record = (p) => `${Number(p.wins)}W ${Number(p.losses)}L ${Number(p.draws)}D`;
  const youTag = (mine) => (mine ? ' <span class="you-tag">You</span>' : '');

  const isMe = (p, me) => !p.bot && p.username === me;
  const botTag = (p) => (p.bot ? ' <img class="bot-tag" src="/bot.svg" alt="Bot" title="Bot" width="18" height="18">' : '');

  // pos: where it stands (2nd left, 1st middle, 3rd right). rank: how it looks, so a tie looks like a tie.
  function podiumSpot(p, pos, me, minGames) {
    const rank = p ? p.rank : pos;
    const mine = !!p && isMe(p, me);
    const word = [...WORDS[rank]].map(letter => `<i>${letter}</i>`).join('');
    const who = p
      ? `<span class="tile" aria-hidden="true">${escapeHtml(p.username[0].toUpperCase())}</span>
        <span class="name">${escapeHtml(p.username)}${botTag(p)}${youTag(mine)}</span>
        <span class="rating">${Number(p.rating)}</span>
        <span class="record">${record(p)}</span>`
      : `<span class="tile" aria-hidden="true">?</span>
        <span class="quip">${quip(pos, minGames)}</span>`;
    return `<li class="spot pos-${pos} rank-${rank}${p ? '' : ' open'}${mine ? ' me' : ''}">
        <span class="sr-only">Rank ${rank}:</span>
        ${p && rank === 1 ? CROWN : ''}${who}
        <span class="step" aria-hidden="true"><b>${rank}</b><span class="word">${word}</span></span>
      </li>`;
  }

  function row(p, place, me, minGames) {
    if (!p) {
      return `<li class="row open"><span class="row-rank">${place}</span><span class="quip">${quip(place, minGames)}</span></li>`;
    }
    const mine = isMe(p, me);
    return `<li class="row${mine ? ' me' : ''}"><span class="row-rank">${Number(p.rank)}</span>
        <span class="row-who"><span class="name">${escapeHtml(p.username)}${botTag(p)}${youTag(mine)}</span><span class="record">${record(p)}</span></span>
        <span class="rating">${Number(p.rating)}</span></li>`;
  }

  // players: best first. me: the signed-in player's username, if any.
  function board(players, { minGames, me = null }) {
    const spots = [1, 2, 3].map(pos => podiumSpot(players[pos - 1], pos, me, minGames));
    const rows = [];
    for (let place = 4; place <= Math.max(MIN_ROWS, players.length); place++) {
      rows.push(row(players[place - 1], place, me, minGames));
    }
    return `<ol class="podium">${spots.join('')}</ol><ol class="rows" start="4">${rows.join('')}</ol>`;
  }

  // The strip above the board. you: { username, rating, games, rank } or null when signed out
  function strip(you, players, minGames) {
    if (!you) {
      return `<p>Sign in to play ranked and claim a spot.</p><button type="button" id="strip-signin">Sign in</button>`;
    }
    const play = '<a class="btn" href="/">Play ranked</a>';
    const left = Math.max(0, minGames - you.games);

    if (!you.rank) {
      if (!left) return `<p><strong>${escapeHtml(you.username)}</strong> ${Number(you.rating)}</p>${play}`;
      // one tile per game needed, filled in as they're played
      const tiles = Array.from({ length: minGames }, (_, i) => `<i${i < you.games ? ' class="done"' : ''}></i>`).join('');
      return `<div><p><strong>${left} more ranked game${left === 1 ? '' : 's'}</strong> to get on the board.</p>
        <span class="progress" aria-hidden="true">${tiles}</span></div>${play}`;
    }

    let line = `Rated ${Number(you.rating)}.`;
    if (you.rank === 1) {
      line = players.length > 1 ? 'Everyone below wants your spot.' : "It's quiet up here. Too quiet.";
    } else if (players.some(p => isMe(p, you.username))) {
      const next = players.filter(p => p.rating > you.rating).at(-1);
      const gap = next ? next.rating - you.rating : 0;
      if (next) line = `${gap} point${gap === 1 ? '' : 's'} behind ${escapeHtml(next.username)}.`;
    }
    return `<p><strong>You're #${Number(you.rank)}.</strong> ${line}</p>${play}`;
  }

  return { board, strip };
})();
