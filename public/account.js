// Sign-in, shared by the home page and the leaderboard.
//
// Put <div id="account-slot"></div> in the top bar. This file fills it with a
// Leaderboard link and either "Sign in" or a Profile button (a menu with your
// name, rating and record, Pick your own name / Sign out), and owns the sign-in dialog:
//   Google button, or email -> 6-digit code. No passwords, no username step:
//   new accounts get a funny name, changeable once from the menu. Right after
//   sign-up a "pick your name" step offers the change (or keeping the funny
//   one), and until the name is changed a dot on the Profile chip points at it;
//   opening the menu once clears the dot.
//
// window.account:
//   .state             { user, rank, auth } from /api/me (null until loaded)
//   .ready             Promise that resolves once the first /api/me answered
//   .openSignIn()      opens the dialog
// 'account:change' fires on window after load, sign-in, sign-out and rename.
(() => {
  const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';

  const state = { user: null, rank: null, auth: null };
  let resolveReady;
  const ready = new Promise(r => { resolveReady = r; });

  // ---------- helpers ----------

  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children) if (child !== null && child !== undefined) node.append(child);
    return node;
  };

  async function api(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.msg || `Something went wrong (${res.status}).`);
    return data;
  }

  function changed() {
    renderSlot();
    window.dispatchEvent(new CustomEvent('account:change', { detail: state }));
  }

  async function load() {
    try {
      const data = await api('GET', '/api/me');
      state.user = data.user;
      state.rank = data.rank;
      state.auth = data.auth;
    } catch (err) {
      console.error('Could not load the account:', err);
    }
    changed();
    resolveReady();
  }

  // ---------- styles ----------

  function injectStyles() {
    if (document.getElementById('account-styles')) return;
    const css = `
      #account-slot { display: flex; align-items: center; gap: 14px; font-family: 'Outfit', sans-serif; }
      .acct-link {
        color: var(--muted); font-size: 13px; text-decoration: none; letter-spacing: 0.04em;
        background: none; border: 0; padding: 4px 2px; cursor: pointer; font-family: inherit;
      }
      .acct-link:hover { color: var(--text); }
      .acct-signin {
        background: none; color: var(--text); border: 1px solid #333; border-radius: 20px;
        padding: 6px 14px; font: 600 13px 'Outfit', sans-serif; cursor: pointer; letter-spacing: 0.04em;
      }
      .acct-signin:hover { border-color: var(--green); }
      .acct-chip-wrap { position: relative; }
      .acct-chip {
        position: relative; display: flex; align-items: center; gap: 7px;
        background: #161616; color: var(--text); border: 1px solid #3a3a3a; border-radius: 20px;
        padding: 6px 12px 6px 10px; font: 600 13px 'Outfit', sans-serif; letter-spacing: 0.04em;
        cursor: pointer; transition: border-color .15s, background .15s;
      }
      .acct-chip:hover, .acct-chip[aria-expanded="true"] { border-color: var(--green); background: #1c1c1c; }
      .acct-chip svg { width: 15px; height: 15px; flex: none; }
      .acct-chip .caret { width: 10px; height: 10px; color: var(--muted); transition: transform .15s; }
      .acct-chip[aria-expanded="true"] .caret { transform: rotate(180deg); }
      .acct-chip .nudge-dot {
        position: absolute; top: 3px; right: 3px; width: 8px; height: 8px; border-radius: 50%;
        background: var(--green); box-shadow: 0 0 0 2px #161616;
      }
      .acct-menu button.nudge { color: var(--green); font-weight: 600; }
      .acct-menu button.nudge small { display: block; color: var(--muted); font-weight: 400; font-size: 12px; margin-top: 2px; }
      .acct-dialog .name-now { color: var(--text); font-weight: 600; }
      .acct-menu .who { margin: 6px 10px 2px; color: var(--text); font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
      .acct-menu .who .rating { margin-left: 6px; color: var(--green); font-family: monospace; font-weight: 700; }
      .acct-menu {
        position: absolute; right: 0; top: calc(100% + 6px); z-index: 50; min-width: 180px;
        background: #0f0f0f; border: 1px solid #262626; border-radius: 10px; padding: 6px;
        box-shadow: 0 10px 30px rgba(0,0,0,.6); text-align: left; cursor: default;
      }
      .acct-menu p { margin: 6px 10px 8px; color: var(--muted); font-size: 12px; line-height: 1.5; }
      .acct-menu button {
        display: block; width: 100%; background: none; border: 0; border-radius: 6px; color: var(--text);
        text-align: left; padding: 8px 10px; font: 14px 'Outfit', sans-serif; cursor: pointer;
      }
      .acct-menu button:hover { background: #1a1a1a; }

      .acct-overlay {
        position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; padding: 18px;
        background: rgba(0,0,0,.72); animation: acctFade .2s ease;
      }
      .acct-dialog {
        position: relative; width: min(100%, 360px); background: #0b0b0b; border: 1px solid #222;
        border-radius: 14px; padding: 26px 24px 22px; color: var(--text); font-family: 'Outfit', sans-serif;
        text-align: center;
      }
      .acct-dialog h2 { margin: 0 0 6px; font-size: 20px; font-weight: 600; }
      .acct-dialog .sub { margin: 0 0 20px; color: var(--muted); font-size: 14px; line-height: 1.5; }
      .acct-close {
        position: absolute; top: 10px; right: 12px; background: none; border: 0; color: var(--muted);
        font-size: 22px; line-height: 1; cursor: pointer; padding: 4px;
      }
      .acct-close:hover { color: var(--text); }
      .acct-google { display: flex; justify-content: center; min-height: 44px; }
      .acct-or {
        display: flex; align-items: center; gap: 10px; margin: 18px 0; color: var(--muted);
        font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase;
      }
      .acct-or::before, .acct-or::after { content: ''; flex: 1; height: 1px; background: #222; }
      .acct-dialog form { display: flex; flex-direction: column; gap: 10px; }
      .acct-input {
        width: 100%; background: #000; color: var(--text); border: 1px solid #2a2a2a; border-radius: 10px;
        padding: 12px 14px; font: 16px 'Outfit', sans-serif; text-align: center;
      }
      .acct-input:focus { border-color: var(--green); }
      .acct-input.code { font-family: monospace; font-size: 26px; letter-spacing: 0.4em; padding-left: 0.4em; }
      .acct-submit {
        background: var(--green-btn, #477a43); color: #fff; border: 0; border-radius: 24px; padding: 12px 18px;
        font: 700 14px 'Outfit', sans-serif; letter-spacing: 0.12em; text-transform: uppercase; cursor: pointer;
      }
      .acct-submit:hover { background: var(--green-btn-hover, #3f6d3b); }
      .acct-submit:disabled { opacity: .55; cursor: wait; }
      .acct-error { min-height: 18px; margin: 4px 0 0; color: #e57373; font-size: 13px; }
      .acct-small { margin-top: 14px; display: flex; justify-content: center; gap: 16px; }
      .acct-small button { background: none; border: 0; color: var(--muted); font: 13px 'Outfit', sans-serif; cursor: pointer; text-decoration: underline; }
      .acct-small button:hover { color: var(--text); }
      .acct-small button:disabled { opacity: .5; cursor: default; text-decoration: none; }
      @keyframes acctFade { from { opacity: 0; } to { opacity: 1; } }
    `;
    document.head.append(el('style', { id: 'account-styles' }, css));
  }

  // ---------- top bar ----------

  let closeMenu = null;

  // Has this browser already pointed this account at "Change name"?
  const nudgeKey = (u) => `acct:name-nudge-seen:${u.id}`;
  const needsNameNudge = (u) => {
    if (!u?.can_rename) return false;
    try { return !localStorage.getItem(nudgeKey(u)); } catch { return false; }
  };
  const nudgeSeen = (u) => {
    try { localStorage.setItem(nudgeKey(u), '1'); } catch { /* private mode */ }
  };

  function renderSlot() {
    const slot = document.getElementById('account-slot');
    if (!slot) return;
    closeMenu?.();
    slot.replaceChildren();

    if (!location.pathname.startsWith('/leaderboard') && state.auth) {
      slot.append(el('a', { class: 'acct-link', href: '/leaderboard' }, 'Leaderboard'));
    }
    if (!state.auth) return; // accounts are off on this server

    if (!state.user) {
      slot.append(el('button', { class: 'acct-signin', type: 'button', onclick: () => openSignIn() }, 'Sign in'));
      return;
    }

    const chip = el('button', { class: 'acct-chip', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
    chip.innerHTML =
      '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
      '<path d="M2.5 14.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      'Profile' +
      '<svg class="caret" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (needsNameNudge(state.user)) {
      chip.append(el('span', { class: 'nudge-dot', 'aria-hidden': 'true' }));
      chip.setAttribute('aria-label', 'Profile (you can pick your own name)');
    }
    const wrap = el('div', { class: 'acct-chip-wrap' }, chip);
    chip.addEventListener('click', () => { if (closeMenu) closeMenu(); else openMenu(wrap, chip); });
    slot.append(wrap);
  }

  function openMenu(wrap, chip) {
    const u = state.user;
    // the dot did its job once the menu is open
    if (needsNameNudge(u)) { nudgeSeen(u); chip.querySelector('.nudge-dot')?.remove(); chip.removeAttribute('aria-label'); }
    const record = u.games ? `${u.wins}W ${u.losses}L ${u.draws}D` : 'No ranked games yet';
    const rank = state.rank ? `#${state.rank} on the leaderboard` : 'Play 5 ranked games to get on the leaderboard';
    const menu = el('div', { class: 'acct-menu', role: 'menu' },
      el('p', { class: 'who' }, u.username, el('span', { class: 'rating' }, String(u.rating))),
      el('p', {}, `${record}. ${rank}.`),
      // one change per account
      ...(u.can_rename ? [el('button', { class: 'nudge', type: 'button', role: 'menuitem', onclick: () => { closeMenu(); openRename(); } },
        'Pick your own name', el('small', {}, 'Your random name can be changed once'))] : []),
      el('button', { type: 'button', role: 'menuitem', onclick: () => { closeMenu(); signOut(); } }, 'Sign out'));
    wrap.append(menu);
    chip.setAttribute('aria-expanded', 'true');

    const onOutside = (e) => { if (!wrap.contains(e.target)) closeMenu(); };
    const onKey = (e) => { if (e.key === 'Escape') closeMenu(); };
    setTimeout(() => document.addEventListener('click', onOutside));
    document.addEventListener('keydown', onKey);
    closeMenu = () => {
      menu.remove();
      chip.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onOutside);
      document.removeEventListener('keydown', onKey);
      closeMenu = null;
    };
  }

  async function signOut() {
    try {
      await api('POST', '/api/auth/logout', {});
    } catch (err) {
      console.error('Sign out failed:', err);
    }
    state.user = null;
    state.rank = null;
    changed();
  }

  // ---------- dialog ----------

  let overlay = null;

  function openDialog(...content) {
    closeDialog();
    const dialog = el('div', { class: 'acct-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'acct-dialog-title' },
      el('button', { class: 'acct-close', type: 'button', 'aria-label': 'Close', onclick: closeDialog }, '×'),
      ...content);
    overlay = el('div', { class: 'acct-overlay', onclick: (e) => { if (e.target === overlay) closeDialog(); } }, dialog);
    document.body.append(overlay);
    document.addEventListener('keydown', onDialogKey);
    return dialog;
  }

  function onDialogKey(e) {
    if (e.key === 'Escape') closeDialog();
  }

  function closeDialog() {
    overlay?.remove();
    overlay = null;
    document.removeEventListener('keydown', onDialogKey);
  }

  // A form with one input (and maybe a second one to repeat it), a submit button and an error line.
  // onSubmit(value) returns nothing on success, or throws (its message is shown).
  function oneFieldForm({ input, repeat, buttonText, onSubmit }) {
    const error = el('p', { class: 'acct-error', role: 'alert' });
    const button = el('button', { class: 'acct-submit', type: 'submit' }, buttonText);
    const form = el('form', {}, input, ...(repeat ? [repeat] : []), button, error);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (button.disabled) return;
      error.textContent = '';
      button.disabled = true;
      try {
        await onSubmit(input.value.trim());
      } catch (err) {
        error.textContent = err.message;
      } finally {
        button.disabled = false;
      }
    });
    return form;
  }

  async function signedIn(data) {
    state.user = data.user;
    closeDialog();
    await load(); // fresh rank, and fires account:change
    // brand-new account: offer to swap the random name straight away
    if (data.created && state.user?.can_rename) openRename({ welcome: true });
  }

  function openSignIn() {
    if (!state.auth) return;
    const parts = [
      el('h2', { id: 'acct-dialog-title' }, 'Sign in'),
      el('p', { class: 'sub' }, 'Get a rating, play ranked and climb the leaderboard. No password needed.'),
    ];

    if (state.auth.google_client_id) {
      const holder = el('div', { class: 'acct-google' });
      parts.push(holder);
      renderGoogleButton(holder);
      if (state.auth.email) parts.push(el('div', { class: 'acct-or' }, 'or'));
    }

    if (state.auth.email) {
      const input = el('input', {
        class: 'acct-input', type: 'email', name: 'email', 'aria-label': 'Email address', autocomplete: 'email',
        placeholder: 'you@gmail.com', required: true, inputmode: 'email',
      });
      parts.push(oneFieldForm({
        input,
        buttonText: 'Email me a code',
        onSubmit: async (email) => {
          await api('POST', '/api/auth/request-code', { email });
          openCodeStep(email);
        },
      }));
    }

    if (!state.auth.google_client_id && !state.auth.email) {
      parts.push(el('p', { class: 'sub' }, 'Sign-in isn\'t set up on this server yet.'));
    }

    const dialog = openDialog(...parts);
    dialog.querySelector('input')?.focus();
  }

  function openCodeStep(email) {
    const input = el('input', {
      class: 'acct-input code', type: 'text', name: 'code', 'aria-label': '6-digit code', autocomplete: 'one-time-code',
      inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: '6', placeholder: '••••••', required: true,
    });
    const form = oneFieldForm({
      input,
      buttonText: 'Sign in',
      onSubmit: async (code) => signedIn(await api('POST', '/api/auth/verify-code', { email, code })),
    });
    // a full code typed or pasted: sign in straight away
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 6);
      if (input.value.length === 6) form.requestSubmit();
    });

    const resend = el('button', { type: 'button' }, 'Send a new code');
    resend.addEventListener('click', async () => {
      resend.disabled = true;
      const error = form.querySelector('.acct-error');
      try {
        await api('POST', '/api/auth/request-code', { email });
        error.textContent = '';
        resend.textContent = 'Sent';
      } catch (err) {
        error.textContent = err.message;
      }
      setTimeout(() => { resend.disabled = false; resend.textContent = 'Send a new code'; }, 30_000);
    });

    const dialog = openDialog(
      el('h2', { id: 'acct-dialog-title' }, 'Check your email'),
      el('p', { class: 'sub' }, `We sent a 6-digit code to ${email}. It works for 10 minutes.`),
      form,
      el('div', { class: 'acct-small' },
        el('button', { type: 'button', onclick: () => openSignIn() }, 'Different email'),
        resend));
    dialog.querySelector('input').focus();
  }

  // welcome: shown right after sign-up, with a way to keep the random name
  function openRename({ welcome = false } = {}) {
    const input = el('input', {
      class: 'acct-input', type: 'text', name: 'username', 'aria-label': 'Name', maxlength: '24', minlength: '3',
      autocomplete: 'nickname', required: true, placeholder: 'New name',
    });
    // there is no second chance, so a typo has to be made twice to get through
    const repeat = el('input', {
      class: 'acct-input', type: 'text', name: 'username-again', 'aria-label': 'Type the new name again', maxlength: '24',
      autocomplete: 'off', required: true, placeholder: 'Type it again',
    });
    const tidy = (name) => name.trim().replace(/\s+/g, ' '); // as the server does
    const current = state.user.username;
    const intro = welcome
      ? el('p', { class: 'sub' }, 'You\'re signed in as ', el('span', { class: 'name-now' }, current),
          '. Pick your own name now, or keep this one. You can change it once, and it\'s shown to opponents and on the leaderboard (3–24 characters).')
      : el('p', { class: 'sub' }, 'You can only change it once, so pick one you like. 3–24 characters, shown to opponents and on the leaderboard.');
    const keep = welcome
      ? el('div', { class: 'acct-small' },
          el('button', { type: 'button', onclick: () => { nudgeSeen(state.user); closeDialog(); renderSlot(); } }, `Keep "${current}"`))
      : null;
    const dialog = openDialog(
      el('h2', { id: 'acct-dialog-title' }, welcome ? 'Welcome! Pick your name' : 'Change name'),
      intro,
      oneFieldForm({
        input,
        repeat,
        buttonText: 'Save',
        onSubmit: async (username) => {
          if (tidy(username) !== tidy(repeat.value)) {
            repeat.focus();
            throw new Error("The two names don't match.");
          }
          const data = await api('PATCH', '/api/me', { username });
          state.user = data.user;
          closeDialog();
          changed();
        },
      }),
      keep);
    dialog.querySelector('input').focus();
  }

  // ---------- Google ----------

  let googleScript = null;

  function loadGoogle() {
    if (window.google?.accounts?.id) return Promise.resolve();
    googleScript ??= new Promise((resolve, reject) => {
      const s = el('script', { src: GOOGLE_SCRIPT, async: true });
      s.onload = resolve;
      s.onerror = () => { googleScript = null; reject(new Error('Could not load Google sign-in.')); };
      document.head.append(s);
    });
    return googleScript;
  }

  let googleInitialised = false;

  async function renderGoogleButton(holder) {
    try {
      await loadGoogle();
    } catch (err) {
      holder.append(el('p', { class: 'acct-error' }, err.message));
      return;
    }
    if (!googleInitialised) {
      google.accounts.id.initialize({
        client_id: state.auth.google_client_id,
        callback: onGoogleCredential,
        ux_mode: 'popup',
      });
      googleInitialised = true;
    }
    if (!holder.isConnected) return; // dialog closed while the script loaded
    google.accounts.id.renderButton(holder, {
      theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 280,
    });
  }

  async function onGoogleCredential({ credential }) {
    try {
      await signedIn(await api('POST', '/api/auth/google', { credential }));
    } catch (err) {
      if (!overlay) return alert(err.message);
      let error = overlay.querySelector('.acct-error');
      if (!error) {
        error = el('p', { class: 'acct-error', role: 'alert' });
        overlay.querySelector('.acct-dialog').append(error);
      }
      error.textContent = err.message;
    }
  }

  // ---------- start ----------

  window.account = { state, ready, openSignIn, reload: load };
  injectStyles();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();
