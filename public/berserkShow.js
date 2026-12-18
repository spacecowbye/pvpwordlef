// The berserk moment in a duel, shown to both players:
//   1. the war helmet flies from whoever pressed it to the clock above the board
//   2. it floats up, shaking and throwing sparks
//   3. it explodes: the helmet splits in two (half the time!) and tiles fly everywhere
//   4. a strip between the board and the letters says what it means (over the taunts)
//
// Nothing ever covers the grid: the layer has a hole cut out where the board is.
// It's all decoration and ignores taps, so typing is never blocked.
// Used by duel.html: berserkShow.play({ from, title, text, onImpact }), berserkShow.stop().
(() => {
  const FLY_MS   = 420;
  const FLOAT_MS = 730;
  const IMPACT_MS = FLY_MS + FLOAT_MS; // berserkSound.play(mine, IMPACT_MS) lands its boom here
  const CARD_MS  = 3600;
  const SHARDS   = 26;
  const COLOURS  = ['#e8742c', '#ffb347', '#e63946', '#f4f0ea', '#b59f3b'];

  let current = null; // the show on screen, if any: { finish }

  const CSS = `
    .bz-stage { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 9000; }
    .bz-stage > * { position: absolute; }
    .bz-flash {
      inset: 0; opacity: 0;
      background: radial-gradient(circle at var(--x) var(--y), rgba(255,179,71,.55), rgba(232,116,44,.22) 35%, transparent 70%);
    }
    .bz-centred { left: var(--x); top: var(--y); width: var(--size); height: var(--size); margin: calc(var(--size) / -2) 0 0 calc(var(--size) / -2); }
    .bz-glow { opacity: 0; border-radius: 50%; background: radial-gradient(circle, rgba(255,179,71,.75), rgba(232,116,44,.35) 40%, transparent 68%); }
    .bz-ring { opacity: 0; border: 5px solid #ffb347; border-radius: 50%; }
    .bz-helmet { opacity: 0; filter: drop-shadow(0 4px 10px rgba(0,0,0,.6)); }
    .bz-helmet i {
      position: absolute; inset: 0;
      background: linear-gradient(#ffb347, #e8742c 55%, #c8451f);
      -webkit-mask: url(/berserk.svg) center / contain no-repeat;
      mask: url(/berserk.svg) center / contain no-repeat;
    }
    .bz-helmet .l { clip-path: inset(0 50% 0 0); }
    .bz-helmet .r { clip-path: inset(0 0 0 50%); }
    .bz-shard { left: var(--x); top: var(--y); border-radius: 3px; opacity: 0; }
    .bz-card {
      left: var(--card-x);
      width: min(94vw, 540px);
      transform: translateX(-50%);
      display: flex; align-items: center; justify-content: center; gap: 12px;
      padding: 6px 12px;
      border: 2px solid #e8742c; border-radius: 12px;
      background: #0e0a08;
      box-shadow: 0 4px 24px rgba(232,116,44,.35);
      color: #f4f0ea; text-align: left;
      font-family: 'Clear Sans', 'Helvetica Neue', Arial, sans-serif;
    }
    .bz-word { display: flex; flex: none; gap: 3px; }
    .bz-word span {
      width: 20px; height: 20px; display: grid; place-items: center;
      border-radius: 3px; background: #b9501a; color: #fff;
      font-size: 13px; font-weight: 700;
    }
    .bz-title { font-size: 15px; font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; }
    .bz-text  { font-size: 12.5px; line-height: 1.35; color: #cfc9c0; }
    .bz-short { display: none; color: #f08a48; }
    @media (max-width: 560px) {   /* no room for the tiles: the word goes in the title */
      .bz-word { display: none; }
      .bz-short { display: inline; }
      .bz-card { text-align: center; }
    }
  `;

  function el(className, parent) {
    const node = document.createElement('div');
    node.className = className;
    parent.append(node);
    return node;
  }

  const rand = (min, max) => min + Math.random() * (max - min);
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Little squares bursting out of (or, while charging, dripping off) the helmet
  function shard(stage, { spread, size, duration }) {
    const s = el('bz-shard', stage);
    const px = rand(size[0], size[1]);
    s.style.width = s.style.height = `${px}px`;
    s.style.background = COLOURS[Math.floor(Math.random() * COLOURS.length)];
    const angle = rand(0, Math.PI * 2);
    const dist = rand(spread * 0.45, spread);
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    const spin = rand(-540, 540);
    s.animate([
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', easing: 'cubic-bezier(.1, .8, .3, 1)' },
      { opacity: 1, transform: `translate(${dx}px, ${dy}px) rotate(${spin * 0.7}deg) scale(1)`, offset: 0.55, easing: 'ease-in' },
      { opacity: 0, transform: `translate(${dx * 1.15}px, ${dy + spread * 0.55}px) rotate(${spin}deg) scale(.4)` },
    ], { duration: rand(duration * 0.75, duration), fill: 'both' });
  }

  function showCard(stage, title, text, still) {
    const card = el('bz-card', stage);
    const word = el('bz-word', card);
    [...'BERSERK'].forEach((letter, i) => {
      const tile = document.createElement('span');
      tile.textContent = letter;
      word.append(tile);
      if (still) return;
      tile.animate([
        { opacity: 0, transform: `translateY(-60px) rotate(${rand(-50, 50)}deg) scale(1.8)` },
        { opacity: 1, transform: 'none' },
      ], { duration: 260, delay: 60 + i * 45, easing: 'cubic-bezier(.34, 1.56, .64, 1)', fill: 'both' });
    });
    const words = el('bz-words', card);
    const heading = el('bz-title', words);
    const short = document.createElement('span');
    short.className = 'bz-short';
    short.textContent = 'Berserk! ';
    heading.append(short, title); // as text: the title holds the opponent's own name
    el('bz-text', words).textContent = text;

    // Just above the letters, over the taunts. If it's too tall for that it grows
    // down, never up into the grid.
    const board = document.getElementById('game-board').getBoundingClientRect();
    const taunts = document.getElementById('taunts').getBoundingClientRect();
    card.style.top = `${Math.max(board.bottom + 4, taunts.bottom - card.offsetHeight)}px`;

    const shown = { opacity: 1, transform: 'translateX(-50%)' };
    card.animate([
      { opacity: 0, transform: still ? shown.transform : 'translateX(-50%) scale(.6)', easing: 'ease-out' },
      { ...shown, offset: 0.07 },
      { ...shown, offset: 0.92 },
      { opacity: 0, transform: still ? shown.transform : 'translateX(-50%) translateY(-14px)' },
    ], { duration: CARD_MS, fill: 'both' });
  }

  // from:     DOMRect the helmet starts at
  // title, text: what the card says
  // onImpact: called once at the explosion (or straight away if the show is cut short)
  function play({ from, title, text, onImpact }) {
    stop(); // a second berserk right after the first takes over
    if (!document.getElementById('bz-css')) {
      const style = document.createElement('style');
      style.id = 'bz-css';
      style.textContent = CSS;
      document.head.append(style);
    }

    const still = calm();
    const board = document.getElementById('game-board');
    const b = board.getBoundingClientRect();
    const c = document.getElementById('match-clock').getBoundingClientRect();
    const cx = c.left + c.width / 2;
    const size = Math.min(96, Math.max(60, b.width * 0.28));
    const boomY = Math.max(size * 0.75, c.top + c.height / 2 - size * 0.35); // stay on screen
    const rise = Math.max(0, c.top + c.height / 2 - boomY);

    const stage = el('bz-stage', document.body);
    stage.setAttribute('aria-hidden', 'true'); // duel.html puts the same words in #status
    const set = (name, value) => stage.style.setProperty(name, value);
    set('--x', `${cx}px`);
    set('--y', `${boomY}px`); // where it blows up
    set('--size', `${size}px`);
    set('--card-x', `${b.left + b.width / 2}px`);
    // the hole: everything but the board's rectangle (evenodd leaves the inner one out)
    const W = window.innerWidth, H = window.innerHeight, pad = 3;
    stage.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z`
      + `M${b.left - pad} ${b.top - pad}H${b.right + pad}V${b.bottom + pad}H${b.left - pad}Z")`;

    const timers = [];
    let hit = false;
    const show = {
      finish() {
        timers.forEach(clearTimeout);
        stage.remove();
        if (current === show) current = null;
        if (!hit) { hit = true; onImpact?.(); }
      },
    };
    current = show;
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));

    if (still) {
      hit = true;
      onImpact?.();
      showCard(stage, title, text, true);
      at(CARD_MS, show.finish);
      return;
    }

    const flash  = el('bz-flash', stage);
    const glow   = el('bz-glow bz-centred', stage);
    const ring   = el('bz-ring bz-centred', stage);
    const helmet = el('bz-helmet bz-centred', stage);
    const left  = document.createElement('i');
    const right = document.createElement('i');
    left.className = 'l';
    right.className = 'r';
    helmet.append(left, right);

    // 1 + 2: fly to the clock, then float up, shaking harder and harder
    const startX = from ? from.left + from.width / 2 - cx : 0;
    const startY = from ? from.top + from.height / 2 - boomY : rise;
    const frames = [
      { offset: 0, opacity: 0, transform: `translate(${startX}px, ${startY}px) scale(.15) rotate(-220deg)`, easing: 'cubic-bezier(.2, .8, .3, 1)' },
      { offset: FLY_MS / IMPACT_MS, opacity: 1, transform: `translate(0, ${rise}px) scale(1.05) rotate(0deg)`, easing: 'linear' },
    ];
    const STEPS = 12;
    for (let i = 1; i <= STEPS; i++) {
      const p = i / STEPS;
      const tilt = (i % 2 ? 1 : -1) * (2 + 11 * p);
      frames.push({
        offset: Math.min(1, (FLY_MS + FLOAT_MS * p) / IMPACT_MS),
        opacity: 1,
        transform: `translate(${tilt * 0.5}px, ${rise * (1 - p)}px) scale(${1.05 + 0.4 * p * p}) rotate(${tilt}deg)`,
        easing: 'linear',
      });
    }
    // easing sits on the keyframes: on the whole animation it would shift their offsets in time
    helmet.animate(frames, { duration: IMPACT_MS, fill: 'both' });
    glow.animate([
      { opacity: 0, transform: `translateY(${rise}px) scale(.4)` },
      { opacity: 1, transform: 'translateY(0) scale(2.1)' },
    ], { duration: FLOAT_MS, delay: FLY_MS, easing: 'ease-in', fill: 'both' });
    for (let ms = FLY_MS + 150; ms < IMPACT_MS; ms += 90) {
      at(ms, () => shard(stage, { spread: size * 0.9, size: [3, 7], duration: 500 }));
    }

    // 3 + 4: boom
    at(IMPACT_MS, () => {
      hit = true;
      onImpact?.();

      flash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'both' });
      glow.animate([
        { opacity: 1, transform: 'scale(2.1)' },
        { opacity: 0, transform: 'scale(4)' },
      ], { duration: 420, easing: 'ease-out', fill: 'both' });
      ring.animate([
        { opacity: 1, transform: 'scale(.3)' },
        { opacity: 0, transform: 'scale(3.4)' },
      ], { duration: 620, easing: 'cubic-bezier(.1, .7, .3, 1)', fill: 'both' });

      // the halves take over from the whole helmet
      helmet.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'none' }], { duration: 1, fill: 'both' });
      [[left, -1], [right, 1]].forEach(([half, dir]) => half.animate([
        { opacity: 1, transform: 'scale(1.45)', easing: 'cubic-bezier(.1, .8, .4, 1)' },
        { opacity: 1, transform: `translate(${dir * size * 0.9}px, ${-size * 0.5}px) rotate(${dir * 70}deg) scale(1.25)`, offset: 0.4, easing: 'ease-in' },
        { opacity: 0, transform: `translate(${dir * size * 1.5}px, ${size * 1.6}px) rotate(${dir * 200}deg) scale(.9)` },
      ], { duration: 950, fill: 'both' }));

      for (let i = 0; i < SHARDS; i++) shard(stage, { spread: b.width * 0.85, size: [7, 20], duration: 1000 });

      board.animate([0, -5, 4, -3, 2, 0].map((x, i) => ({ transform: `translate(${x}px, 0)` }))
        .concat({ transform: 'none' }), { duration: 420 });

      at(120, () => showCard(stage, title, text, false));
      at(120 + CARD_MS, show.finish);
    });
  }

  function stop() { current?.finish(); }

  window.berserkShow = { play, stop, IMPACT_MS };
})();
