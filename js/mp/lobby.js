// Krillion Multiplayer — lobby: login, home (online users), customisation,
// host settings (32 of them), party create/join/requests/invites/cohosts.
window.MPLobby = (function () {
  'use strict';
  const { esc, fmt, toast, me, root, serverNow } = MPCore;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  const CODE_WORDS = ['KRAIL', 'KELPY', 'REEFY', 'TIDAL', 'SALTY', 'FINTY', 'CLAMS', 'MOONY', 'WAVES', 'DRIFT', 'PLANK', 'KRILL', 'SHRMP', 'CORAL', 'PEARL', 'ABYSS', 'SPONG', 'URCHN', 'BARNL', 'LODST', 'MARLN', 'SQUID', 'OTTUR', 'SEALY', 'WHALE', 'ORCAS', 'MANTA', 'TUNAF', 'CODLY', 'DIVER', 'BOATS', 'GLOAT', 'OCTOP', 'MINEY', 'DIGGY', 'BLOCK', 'PICKX', 'TNTFY', 'LARVA', 'BLOAT'];
  const CODE_LEN = 5; // party codes are exactly 5 letters
  const PARTY_MS = 30 * 60 * 1000; // parties live 30 minutes by default
  let party = null;          // {pid, meta, members, requests, game, typing, round, chatRef}
  let partyUnsub = null, usersCache = [], editingSettings = false, expiryTimer = null;

  // ---------- screens ----------
  const SCREENS = ['login', 'home', 'customize', 'lobby', 'game', 'results'];
  function show(name) {
    SCREENS.forEach(s => { const el = $('#mp-' + s); if (el) el.classList.toggle('active', s === name); });
    document.body.dataset.mpscreen = name;
  }

  // ---------- boot ----------
  function boot() {
    MPCore.init(err => {
      if (err) { show('login'); $('#mp-login-err').textContent = 'Could not reach the multiplayer servers. Check your connection and refresh.'; return; }
      wireLogin(); wireHome(); wireCustomize(); wireSettingsUI(); wireCustomTabs(); wireSfxUI(); wireThemesUI(); wireAIUI();
      MPCore.watchUsers(renderUsers);
      MPCore.watchInbox(onInbox);
      setTimeout(sweepStaleParties, 8000);
      MPThemes.initBg();
      if (me.name) enterHome(); else show('login');
      joinFromURL(); // /multiplayer/party?c=CODE deep links
    });
  }

  // ---------- party deep links (/multiplayer/party?c=CODE) ----------
  function joinFromURL() {
    let code = null;
    try {
      const q = new URLSearchParams(location.search);
      code = q.get('c') || q.get('code') || q.get('party');
      if (!code && /\/multiplayer\/party/.test(location.pathname)) {
        // bare ?=CODE style: take the first 5-letter param value
        q.forEach(v => { if (!code && /^[a-zA-Z0-9]{5}$/.test(v)) code = v; });
      }
    } catch (e) {}
    if (!code || !/^[a-zA-Z0-9]{5}$/.test(code)) return;
    code = code.toUpperCase();
    const tryJoin = () => { if (me.name) joinByCode(code); else setTimeout(tryJoin, 600); };
    tryJoin();
  }
  function partyURL(code) {
    const base = location.pathname.replace(/multiplayer\/(?:index\.html|party(?:\/index\.html)?)$/, 'multiplayer').replace(/\/$/, '');
    return location.origin + base + '/party?c=' + code;
  }
  function pushPartyURL() {
    if (!party) return;
    try { history.replaceState(null, '', 'party?c=' + party.meta.code); } catch (e) {}
  }
  function popURL() {
    try { if (/\/party\?/.test(location.search) || /\/party$/.test(location.pathname)) history.replaceState(null, '', location.pathname.replace(/\/party(\/index\.html)?$/, '')); } catch (e) {}
  }

  // ---------- login ----------
  function wireLogin() {
    $('#mp-name').addEventListener('keydown', e => { if (e.key === 'Enter') $('#mp-guest').click(); });
    $('#mp-guest').addEventListener('click', () => {
      const n = $('#mp-name').value.trim();
      if (!MPCore.validName(n)) return loginErr('Pick a name: 2–16 characters, letters and numbers.');
      me.name = n; MPCore.updateProfileFields();
      if ($('#mp-login-form').classList.contains('open')) { /* typed name applies to account too */ }
      enterHome();
    });
    $('#mp-login-toggle').addEventListener('click', () => {
      const f = $('#mp-login-form'); f.classList.toggle('open');
      $('#mp-login-toggle').textContent = f.classList.contains('open') ? 'CANCEL LOG IN' : 'LOG IN INSTEAD';
    });
    $('#mp-login-submit').addEventListener('click', async () => {
      const n = $('#mp-login-name').value.trim(), p = $('#mp-login-pass').value;
      const btn = $('#mp-login-submit'); btn.disabled = true;
      try {
        if ($('#mp-login-form').dataset.mode === 'register') await MPCore.register(n, p);
        else await MPCore.login(n, p);
        loginErr(''); enterHome();
      } catch (e) { loginErr(e.message || 'Log in failed'); }
      btn.disabled = false;
    });
    $('#mp-login-switch').addEventListener('click', () => {
      const f = $('#mp-login-form');
      const reg = f.dataset.mode !== 'register';
      f.dataset.mode = reg ? 'register' : 'login';
      $('#mp-login-submit').textContent = reg ? 'CREATE ACCOUNT' : 'LOG IN';
      $('#mp-login-switch').textContent = reg ? 'I already have an account' : 'I need to create an account';
    });
  }
  function loginErr(m) { $('#mp-login-err').textContent = m || ''; }
  function enterHome() {
    $('#mp-login').classList.remove('active');
    if (party) { show('lobby'); renderLobby(); return; } // already in a party: don't drop out of it
    show('home');
    MPCore.setStatus('Browsing');
    MPCore.Chat.unbind();
    renderMe();
    renderUsers(usersCache);
    watchOpenParties();
    // coming back after a refresh? hop straight into the party you were in
    const last = localStorage.getItem('krillion.mp.lastParty');
    if (last && !party) {
      MPCore.db.ref('mp/parties/' + last + '/members/' + me.uid).get().then(s => {
        if (s.exists()) { watchParty(last); toast('Back in the party'); }
        else localStorage.removeItem('krillion.mp.lastParty');
      }).catch(() => { localStorage.removeItem('krillion.mp.lastParty'); });
    }
  }

  // ---------- home ----------
  function wireHome() {
    $('#mp-btn-host').addEventListener('click', () => { editingSettings = false; openHostSettings(defaultSettings()); });
    $('#mp-btn-join').addEventListener('click', openJoinCode);
    $('#mp-btn-uni').addEventListener('click', () => MPGame.enterUniversal());
    $('#mp-btn-customize').addEventListener('click', () => { show('customize'); MPCore.setStatus('Customizing'); renderCustomize(); });
    $('#mp-refresh-parties').addEventListener('click', () => watchOpenParties(true));
    $('#mp-open-parties').addEventListener('click', e => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const pid = b.dataset.pid;
      if (b.dataset.act === 'join') joinParty(pid);
      else requestJoin(pid);
    });
    $('#mp-users').addEventListener('click', e => {
      const b = e.target.closest('button[data-invite]'); if (!b) return;
      inviteUser(b.dataset.invite);
    });
  }
  function renderMe() {
    const box = $('#mp-me-row'); if (!box) return;
    box.innerHTML = `${MPFish.html(me.fish, 48)} <span class="mp-user-mid">${MPTag.render(me, {})}<span class="mp-user-status">${me.account ? 'logged in' : 'guest'}</span></span>`;
  }
  function renderUsers(users) {
    usersCache = users;
    const box = $('#mp-users'); if (!box) return;
    const meFirst = users.slice().sort((a, b) => (a.uid === me.uid ? -1 : b.uid === me.uid ? 1 : 0));
    box.innerHTML = meFirst.map(u => `
      <div class="mp-user${u.uid === me.uid ? ' self' : ''}">
        <span class="mp-user-ava">${MPFish.html(u.fish, 34)}</span>
        <span class="mp-user-mid">${MPTag.render(u, {})}<span class="mp-user-status">${statusHTML(u)}</span></span>
        ${u.uid !== me.uid && party ? `<button class="btn small" data-invite="${esc(u.uid)}">INVITE</button>` : ''}
      </div>`).join('') || '<p class="mp-empty">Nobody else is online right now. Share the game with a friend!</p>';
    $('#mp-online-count').textContent = users.length + (users.length === 1 ? ' DIVER ONLINE' : ' DIVERS ONLINE');
  }
  function statusHTML(u) {
    const s = u.status || 'Browsing';
    const icon = /customiz/i.test(s) ? '🎨' : /play/i.test(s) ? '▶' : /host/i.test(s) ? '★' : /part/i.test(s) ? '◈' : /watch/i.test(s) ? '👁' : '·';
    return `${icon} ${esc(s.toLowerCase())}${s === 'Browsing' ? '' : '…'}`;
  }

  let partiesWatch = null;
  // one-time sweep: pre-v3 parties never had an expiry clock. Anything older than
  // 45 minutes with no expiresAt is long-abandoned garbage — clean it up for everyone.
  async function sweepStaleParties() {
    try {
      const snap = await root().child('parties').get();
      const now = serverNow();
      snap.forEach(ch => {
        const m = ch.val() && ch.val().meta;
        if (!m) return;
        if (!m.expiresAt && m.createdAt && now - m.createdAt > 45 * 60000) {
          MPCore.db.ref('mp/parties/' + ch.key).remove();
          if (m.code) MPCore.db.ref('mp/codes/' + m.code).remove();
        }
      });
    } catch (e) { /* read-only rules are fine — skip */ }
  }
  function watchOpenParties(force) {
    if (partiesWatch && !force) return;
    if (partiesWatch) { partiesWatch.off('value', renderParties); partiesWatch = null; }
    partiesWatch = MPCore.db.ref('mp/parties');
    partiesWatch.on('value', renderParties);
  }
  function renderParties(snap) {
    const box = $('#mp-open-parties'); if (!box) return;
    const rows = [];
    snap.forEach(p => {
      const v = p.val(); if (!v || !v.meta) return;
      if (!v.meta.public || v.meta.state === 'ended') return;
      const n = v.members ? Object.keys(v.members).length : 0;
      rows.push({ pid: p.key, meta: v.meta, n });
    });
    rows.sort((a, b) => b.n - a.n);
    box.innerHTML = rows.slice(0, 12).map(r => {
      const t = MPTopics.byKey(r.meta.settings.topic);
      const label = r.meta.settings.topic === 'custom' ? 'Custom' : r.meta.settings.topic === 'mixed' ? 'Mixed' : (t ? t.name : 'Mixed');
      const mine = r.meta.settings.theme === 'mineillion' ? ' ⛏' : '';
      return `<div class="mp-party-row">
        <span class="mp-party-code">${esc(r.meta.code)}</span>
        <span class="mp-party-mid"><b>${esc(label)}${mine}</b><span>${r.n} / ${r.meta.settings.maxPlayers} players · ${r.meta.state === 'playing' ? 'in game' : 'in lobby'}</span></span>
        <span class="mp-party-btns">${r.meta.settings.allowRequests ? `<button class="btn small btn-ghost" data-act="request" data-pid="${r.pid}">REQUEST</button>` : ''}<button class="btn small" data-act="join" data-pid="${r.pid}">JOIN</button></span>
      </div>`;
    }).join('') || '<p class="mp-empty">No open parties right now — host one!</p>';
  }

  function openJoinCode() { $('#modal').hidden = false; $('#modal-title').textContent = 'JOIN WITH CODE'; $('#modal-body').innerHTML = `
    <p class="fine">Ask the host for their ${CODE_LEN}-letter party code.</p>
    <div class="mp-code-entry"><input id="mp-join-code-input2" maxlength="${CODE_LEN}" autocomplete="off" spellcheck="false" placeholder="${'-'.repeat(CODE_LEN)}" aria-label="Party code" style="text-transform:uppercase;letter-spacing:.3em"><button class="btn btn-pink" id="mp-join-code-go2">JOIN ▸</button></div>`;
    const go = () => { const c = $('#mp-join-code-input2').value.trim().toUpperCase(); if (c.length !== CODE_LEN) return toast('Codes are ' + CODE_LEN + ' letters'); closeModal(); joinByCode(c); };
    $('#mp-join-code-go2').onclick = go;
    $('#mp-join-code-input2').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    setTimeout(() => $('#mp-join-code-input2').focus(), 50);
  }
  function closeModal() { $('#modal').hidden = true; }

  async function joinByCode(code) {
    const snap = await root().child('codes/' + code).get();
    if (!snap.exists()) return toast('No party with that code');
    return joinParty(snap.val(), { code: true });
  }

  // ---------- customisation ----------
  function wireCustomize() {
    $('#mp-custom-back').addEventListener('click', () => { MPCore.updateProfileFields(); MPCore.pushAccountProfile(); enterHome(); });
    $('#mp-fish-grid').addEventListener('click', e => {
      const b = e.target.closest('[data-fish]'); if (!b) return;
      me.fish = b.dataset.fish; MPCore.updateProfileFields(); MPCore.pushAccountProfile(); renderCustomize();
    });
    $('#mp-tag-styles').addEventListener('click', e => {
      const b = e.target.closest('[data-style]'); if (!b) return;
      me.tag.style = b.dataset.style; MPCore.updateProfileFields(); MPCore.pushAccountProfile(); renderCustomize();
    });
    ['mp-c1', 'mp-c2'].forEach(id => $('#' + id).addEventListener('input', e => {
      me.tag[id === 'mp-c1' ? 'c1' : 'c2'] = e.target.value; MPCore.updateProfileFields(); renderPreview();
    }));
    $('#mp-name-edit').addEventListener('input', e => {
      const v = e.target.value.trim();
      if (MPCore.validName(v)) { me.name = v; MPCore.updateProfileFields(); }
      renderPreview();
    });
    $('#mp-skin-mode').addEventListener('change', e => {
      me.skin.mode = e.target.value; MPCore.updateProfileFields(); renderCustomize();
    });
    $('#mp-skin-name').addEventListener('input', e => { me.skin.name = e.target.value.trim().slice(0, 24) || 'Steve'; MPCore.updateProfileFields(); renderCustomize(); });
    $('#mp-skin-random').addEventListener('click', () => { me.skin = MPMine.pickRandomSkin(); MPCore.updateProfileFields(); renderCustomize(); });
  }
  function renderCustomize() {
    // fish grid
    $('#mp-fish-grid').innerHTML = MPFish.FISH.map(f => `
      <button class="mp-fish-pick${f.id === me.fish ? ' on' : ''}" data-fish="${f.id}" title="${f.name}">${MPFish.html(f.id, 44)}<span>${f.name}</span></button>`).join('');
    // nametag styles
    $('#mp-tag-styles').innerHTML = MPTag.STYLES.map(s => `
      <button class="mp-style-pick${s.id === me.tag.style ? ' on' : ''}" data-style="${s.id}" title="${s.name}">
        <span class="mp-tag-preview"><span class="mp-tag t-${s.id} sm" style="--t1:${me.tag.c1};--t2:${me.tag.c2}">${esc(me.name || 'YOU')}</span></span>
        <span class="mp-style-name">${s.name}</span>
      </button>`).join('');
    $('#mp-c1').value = me.tag.c1; $('#mp-c2').value = me.tag.c2;
    $('#mp-name-edit').value = me.name || '';
    // mineillion skin panel
    $('#mp-skin-mode').value = me.skin.mode || 'random';
    $('#mp-skin-name-box').style.display = me.skin.mode === 'user' ? '' : 'none';
    if (me.skin.mode === 'user') $('#mp-skin-name').value = me.skin.name || '';
    $('#mp-skin-head').innerHTML = MPMine.headImg(me.skin, 56);
    renderPreview();
  }
  function renderPreview() {
    $('#mp-preview').innerHTML = `${MPFish.html(me.fish, 64)} ${MPTag.render(me, {})}`;
    $('#mp-preview-head').innerHTML = MPMine.headImg(me.skin, 56);
  }

  // ---------- customise v3: tabs, sound pack, themes ----------
  function wireCustomTabs() {
    $('#mp-cust-tabs').addEventListener('click', e => {
      const b = e.target.closest('.mp-tab'); if (!b) return;
      $$('#mp-cust-tabs .mp-tab').forEach(t => t.classList.toggle('active', t === b));
      $$('#mp-customize .mp-tab-panel').forEach(p => { p.hidden = p.dataset.panel !== b.dataset.tab; });
    });
  }
  function wireSfxUI() {
    if (!window.SFX) return;
    const on = $('#mp-sfx-on'), vol = $('#mp-sfx-vol'), volV = $('#mp-sfx-vol-v');
    on.checked = SFX.settings.enabled;
    vol.value = SFX.settings.volume; volV.textContent = Math.round(SFX.settings.volume * 100) + '%';
    on.addEventListener('change', () => { SFX.setEnabled(on.checked); if (on.checked) SFX.play('chime'); });
    vol.addEventListener('input', () => { SFX.setVolume(+vol.value); volV.textContent = Math.round(+vol.value * 100) + '%'; SFX.play('blip'); });
    renderSfxList();
    const box = $('#mp-sfx-list');
    box.addEventListener('change', e => {
      const s = e.target.closest('select.mp-sfx-pick'); if (s) { SFX.assign(s.dataset.ev, s.value); SFX.play(s.value); }
    });
    box.addEventListener('click', e => {
      const b = e.target.closest('.mp-sfx-test'); if (b) SFX.event(b.dataset.ev);
    });
    $('#mp-sfx-reset').addEventListener('click', () => { SFX.events().forEach(ev => SFX.resetEvent(ev)); renderSfxList(); SFX.play('powerup'); toast('Sound pack reset'); });
  }
  function renderSfxList() {
    const box = $('#mp-sfx-list'); if (!box || !window.SFX) return;
    const cur = SFX.settings.events || {};
    box.innerHTML = SFX.events().map(ev => `
      <div class="mp-sfx-row">
        <span class="mp-sfx-ev">${ev}</span>
        <select class="mp-sfx-pick" data-ev="${ev}">${SFX.list().map(n =>
          `<option value="${n}"${(cur[ev] || SFX.eventDefault(ev)) === n ? ' selected' : ''}>${n}</option>`).join('')}</select>
        <button class="btn small btn-ghost mp-sfx-test" data-ev="${ev}">▶</button>
      </div>`).join('');
  }
  function wireThemesUI() {
    if (!window.MPThemes) return;
    renderThemesList();
    $('#mp-theme-upload-btn').addEventListener('click', () => {
      const f = $('#mp-theme-file').files[0];
      if (!f) return toast('Pick an image file first');
      MPThemes.uploadBg(f).then(() => toast('Background set — it stays in your browser')).catch(e => toast(e.message));
    });
    $('#mp-theme-clear-bg').addEventListener('click', () => { MPThemes.clearBg(); toast('Background removed'); });
  }
  function renderThemesList() {
    const box = $('#mp-theme-list'); if (!box) return;
    box.innerHTML = MPThemes.THEMES.map(t => `
      <button class="mp-theme-pick${MPThemes.getMine() === t.key ? ' on' : ''}" data-theme="${t.key}">
        <span class="mp-theme-sw"><i style="background:${t.water[0][1]}"></i><i style="background:${t.water[Math.floor(t.water.length / 2)][1]}"></i><i style="background:${t.water[t.water.length - 1][1]}"></i><i style="background:${(t.bands && t.bands[t.bands.length - 1]) || '#bfe0f0'}"></i></span>
        <span class="mp-theme-name">${t.name}<small>${t.desc}</small></span>
      </button>`).join('');
    box.onclick = e => {
      const b = e.target.closest('[data-theme]'); if (!b) return;
      MPThemes.setMine(b.dataset.theme);
      renderThemesList();
      if (window.SFX) SFX.play('chime');
    };
  }

  // ---------- client-side Groq AI panel (Customise ▸ AI) ----------
  function wireAIUI() {
    if (!window.KAI) return;
    const uiToggle = $('#mp-ai-ui'), keyInp = $('#mp-ai-key'), showBox = $('#mp-ai-key-show'), status = $('#mp-ai-status');
    if (!uiToggle) return;
    uiToggle.checked = KAI.uiEnabled();
    uiToggle.addEventListener('change', () => {
      try { localStorage.setItem('krillion.ai.uiOut', uiToggle.checked ? '1' : '0'); } catch (e) {}
      KAI.setUIShowing(uiToggle.checked);
      toast(uiToggle.checked ? 'AI verdicts will show on screen' : 'AI verdicts only in the console');
    });
    if (showBox) showBox.addEventListener('change', () => { keyInp.type = showBox.checked ? 'text' : 'password'; });
    const refresh = () => KAI.keyStatus().then(st => {
      const where = { browser: 'this browser (typed here)', env: 'the .env file', inline: 'the page', process: 'the process environment', none: 'NOWHERE' }[st.source] || st.source;
      status.innerHTML = st.present
        ? `AI key: <b>${st.masked}</b> · from ${where} · judge: ${st.model} (+ ${st.fallback} fallback)`
        : `<b style="color:#ffd27a">No AI key set.</b> Paste a Groq key (free at console.groq.com) or put GROQ_API_KEY in .env — until then only database answers count.`;
    });
    refresh();
    $('#mp-ai-key-save').addEventListener('click', () => {
      const v = (keyInp.value || '').trim();
      if (window.KrillionEnv) KrillionEnv.setLocal('GROQ_API_KEY', v);
      KAI._internals.reset();
      refresh();
      toast(v ? 'Groq key saved in this browser' : 'Groq key cleared');
    });
    $('#mp-ai-key-clear').addEventListener('click', () => {
      keyInp.value = '';
      if (window.KrillionEnv) KrillionEnv.setLocal('GROQ_API_KEY', '');
      KAI._internals.reset();
      refresh();
      toast('Groq key cleared');
    });
  }

  // ---------- host settings ----------
  function defaultSettings() {
    return {
      topic: 'minecraft', customQs: [], questionCount: 7, shuffle: true,
      layout: 'sideview', mode: 'normal', theme: 'krillion', skins: 'both',
      difficulty: 2, age: 15,
      seconds: 25, readMs: 3, multiplier: 1, streak: true, skip: true, dupes: true,
      pvpNotices: true, revealTyping: true, autoNext: 8, leaderboard: true, showMeta: true,
      maxPlayers: 8, publicParty: true, allowGuests: true, allowRequests: true, spectators: true,
      lateJoin: true, cohostEdit: true, cohostKick: false, cohostStart: true,
      chat: 'always', endScreen: 'both',
      texturePack: 'default', forcedTheme: 'off', partyLife: 30,
      mineMobs: true, tntParty: true, daySpeed: 'normal', slowMode: 0, fastForward: true,
      aiAnswers: true,
    };
  }
  // the 42 host settings
  const SCHEMA = [
    { sec: 'TOPIC & QUESTIONS' },
    { n: 1, key: 'topic', label: 'Topic', type: 'topic' },
    { n: 2, key: 'customQs', label: 'Custom questions & answers', type: 'customqs' },
    { n: 3, key: 'questionCount', label: 'Number of prompts', type: 'select', opts: [[5, '5'], [7, '7'], [10, '10'], [15, '15'], [20, '20'], [-1, '∞ infinite']] },
    { n: 4, key: 'shuffle', label: 'Prompt order', type: 'select', opts: [[true, 'Shuffled'], [false, 'Sequential']] },
    { sec: 'LAYOUT · MODE · THEME' },
    { n: 5, key: 'layout', label: 'Layout', type: 'select', opts: [['sideview', 'Sideview (see other games)'], ['single', 'Single (your screen)'], ['fishhh', 'Fishhh (fishes in the water)']] },
    { n: 6, key: 'mode', label: 'Mode', type: 'select', opts: [['normal', 'Normal'], ['blind', 'Blind (no positions)'], ['pvp-larp', 'PvP Larp (same guess = slower drops a rank)'], ['pvp-extreme', 'PvP Extreme (same rank = slower drops)']] },
    { n: 7, key: 'theme', label: 'Theme', type: 'select', opts: [['krillion', 'Krillion (ocean dive)'], ['mineillion', 'Mineillion (dig the Minecraft world)']] },
    { n: 8, key: 'skins', label: 'Mineillion skins', type: 'select', opts: [['both', 'Ask usernames, allow random'], ['user', 'Usernames only']] },
    { sec: 'SLIDERS' },
    { n: 9, key: 'difficulty', label: 'Difficulty', type: 'diff' },
    { n: 10, key: 'age', label: 'Age', type: 'age' },
    { sec: 'RULES' },
    { n: 11, key: 'seconds', label: 'Seconds per prompt', type: 'range', min: 10, max: 60, step: 5 },
    { n: 12, key: 'readMs', label: 'Read time (seconds)', type: 'range', min: 0, max: 10, step: 1 },
    { n: 13, key: 'multiplier', label: 'Scoring multiplier', type: 'range', min: 0.5, max: 3, step: 0.5 },
    { n: 14, key: 'streak', label: 'Streak bonus (+10)', type: 'check' },
    { n: 15, key: 'skip', label: 'Skip allowed', type: 'check' },
    { n: 16, key: 'dupes', label: 'Same answer allowed for everyone', type: 'check' },
    { n: 17, key: 'pvpNotices', label: 'PvP demotion notices', type: 'check' },
    { n: 18, key: 'revealTyping', label: "Reveal what others typed once you submit", type: 'check' },
    { n: 19, key: 'autoNext', label: 'Auto-advance after reveal (0 = host taps NEXT)', type: 'range', min: 0, max: 15, step: 1 },
    { n: 20, key: 'leaderboard', label: 'Show live leaderboard', type: 'check' },
    { n: 21, key: 'showMeta', label: 'Show category & difficulty', type: 'check' },
    { sec: 'ACCESS & PARTY' },
    { n: 22, key: 'maxPlayers', label: 'Max players', type: 'range', min: 2, max: 20, step: 1 },
    { n: 23, key: 'publicParty', label: 'Public party (visible + joinable in the list)', type: 'check' },
    { n: 24, key: 'allowGuests', label: 'Allow guests to join', type: 'check' },
    { n: 25, key: 'allowRequests', label: 'Allow join requests', type: 'check' },
    { n: 26, key: 'spectators', label: 'Allow spectators', type: 'check' },
    { n: 27, key: 'lateJoin', label: 'Late joiners can play', type: 'check' },
    { n: 28, key: 'cohostEdit', label: 'Co-hosts can edit settings', type: 'check' },
    { n: 29, key: 'cohostKick', label: 'Co-hosts can kick players', type: 'check' },
    { n: 30, key: 'cohostStart', label: 'Co-hosts can start rounds', type: 'check' },
    { sec: 'CHAT & ENDING' },
    { n: 31, key: 'chat', label: 'Chat', type: 'select', opts: [['always', 'Everywhere'], ['lobby', 'Lobby only'], ['off', 'Off']] },
    { n: 32, key: 'endScreen', label: 'End screen', type: 'select', opts: [['podium', 'Podium'], ['log', 'Dive log'], ['both', 'Podium + dive log']] },
    { sec: 'THEME PACK · WORLD · PARTY LIFE (NEW)' },
    { n: 33, key: 'forcedTheme', label: 'Force a visual theme on everyone', type: 'select', opts: [['off', "Everyone keeps their own"], ...MPThemes.THEMES.map(t => [t.key, t.name + ' — ' + t.desc])] },
    { n: 34, key: 'texturePack', label: 'Mineillion texture pack', type: 'select', opts: () => MPTex.PACK_LIST() },
    { n: 35, key: 'mineMobs', label: 'Mineillion mobs (cows, pigs, sheep, skellys)', type: 'check' },
    { n: 36, key: 'daySpeed', label: 'Mineillion day-night speed', type: 'select', opts: [['frozen', 'Frozen at noon'], ['slow', 'Slow (8 min cycle)'], ['normal', 'Normal (4 min cycle)'], ['fast', 'Fast (90 s cycle)']] },
    { n: 37, key: 'tntParty', label: 'TNT drops down the hole on a One in a Krillion', type: 'check' },
    { n: 38, key: 'partyLife', label: 'Party auto-disappears after', type: 'select', opts: [[10, '10 minutes'], [20, '20 minutes'], [30, '30 minutes'], [60, '60 minutes']] },
    { n: 39, key: 'slowMode', label: 'Chat slow mode (seconds between messages)', type: 'range', min: 0, max: 10, step: 1 },
    { n: 40, key: 'showTyping', label: 'Show opponents typing dots (Sideview)', type: 'check' },
    { n: 41, key: 'fastForward', label: 'Dive early once everyone has answered', type: 'check' },
    { sec: 'AI ANSWER VALIDATION' },
    { n: 42, key: 'aiAnswers', label: 'AI answer validation (unfamiliar answers checked by AI right in the browser)', type: 'check' },
  ];
  function wireSettingsUI() {
    $('#mp-settings-close').addEventListener('click', () => { $('#mp-settings').hidden = true; if (party) show('lobby'); else show('home'); });
    $('#mp-settings-save').addEventListener('click', saveSettingsFromForm);
    // start / end buttons
    $('#mp-btn-start').addEventListener('click', () => { if (canStart()) MPGame.hostStart(); });
    $('#mp-btn-end').addEventListener('click', () => {
      if (!party || !isHostish(true)) return;
      confirmEnd();
    });
    $('#mp-invite-open').addEventListener('click', openInviteModal);
    $('#mp-leave').addEventListener('click', () => confirmBox2('Leave this party?', leaveParty));
    // member actions AND join-request accept/deny live under #mp-members; requests render in
    // the sibling #mp-requests box, so both containers share the same delegated handler
    const memberAct = e => {
      const b = e.target.closest('button[data-mact]'); if (!b) return;
      const uid = b.dataset.uid, act = b.dataset.mact;
      if (act === 'kick' && isHostish(party.meta.settings.cohostKick)) doKick(uid);
      if (act === 'promote' && amHost()) promote(uid);
      if (act === 'accept' && isHostish(true)) answerRequest(uid, true);
      if (act === 'deny' && isHostish(true)) answerRequest(uid, false);
    };
    $('#mp-members').addEventListener('click', memberAct);
    $('#mp-requests').addEventListener('click', memberAct);
  }
  let customRows = [];
  function confirmBox2(msg, ok) {
    $('#modal').hidden = false; $('#modal-title').textContent = 'ARE YOU SURE?';
    $('#modal-body').innerHTML = `<p>${esc(msg)}</p><div class="modal-actions"><button class="btn btn-ghost" id="c2no">CANCEL</button><button class="btn btn-pink" id="c2ok">CONFIRM</button></div>`;
    $('#c2no').onclick = closeModal; $('#c2ok').onclick = () => { closeModal(); ok(); };
  }
  function confirmEnd() { confirmBox2('End the game for everyone and return to the party lobby?', () => MPGame.hostEnd()); }

  function openHostSettings(settings, readonly) {
    $('#mp-settings').dataset.from = document.body.dataset.mpscreen === 'lobby' ? 'lobby' : 'home';
    customRows = (settings.customQs || []).map(c => ({ q: c.q || '', a: (c.a || [{ n: '', s: 10 }]).map(x => ({ n: x.n || '', s: x.s || 10 })) }));
    const S = settings;
    const tOpts = MPTopics.TOPICS.map(t => `<option value="${t.key}"${S.topic === t.key ? ' selected' : ''}>${t.name}</option>`).join('')
      + `<option value="mixed"${S.topic === 'mixed' ? ' selected' : ''}>Mixed (everything)</option>`
      + `<option value="custom"${S.topic === 'custom' ? ' selected' : ''}>Custom (write your own)</option>`;
    let html = `<div class="mp-set-head"><span>HOST SETTINGS — dials to turn</span><span class="mp-set-count">${SCHEMA.filter(s => s.n).length} settings</span></div>`;
    for (const row of SCHEMA) {
      if (row.sec) { html += `<h3 class="mp-set-sec">${row.sec}</h3>`; continue; }
      const v = S[row.key];
      const opts = typeof row.opts === 'function' ? row.opts() : row.opts;
      html += `<div class="mp-set-row"><span class="mp-set-n">${row.n}</span><span class="mp-set-label">${row.label}</span><span class="mp-set-input">`;
      if (row.type === 'topic') html += `<select id="mp-settings-topic">${tOpts}</select>`;
      else if (row.type === 'customqs') html += `<span class="fine">added below when Topic = Custom</span>`;
      else if (row.type === 'select') html += `<select id="mp-settings-${row.key}">` + opts.map(([val, name]) => `<option value="${String(val)}"${String(v) === String(val) ? ' selected' : ''}>${name}</option>`).join('') + '</select>';
      else if (row.type === 'check') html += `<label class="tog-row"><input type="checkbox" id="mp-settings-${row.key}" ${v ? 'checked' : ''}><i class="tog"></i></label>`;
      else if (row.type === 'range') html += `<label class="range-row"><input type="range" id="mp-settings-${row.key}" min="${row.min}" max="${row.max}" step="${row.step}" value="${v}"><b id="mp-settings-${row.key}-v">${v}</b></label>`;
      else if (row.type === 'diff') html += `<label class="range-row"><input type="range" id="mp-settings-difficulty" min="0" max="4" step="1" value="${v}"><b id="mp-settings-difficulty-v">${MPTopics.DIFF_NAMES[v]}</b></label>`;
      else if (row.type === 'age') html += `<label class="range-row"><input type="range" id="mp-settings-age" min="5" max="100" step="1" value="${v}"><b id="mp-settings-age-v">${v} yrs</b></label>`;
      html += `</span></div>`;
    }
    html += `<div id="mp-custom-qs" style="display:${S.topic === 'custom' ? '' : 'none'}">
      <h3 class="mp-set-sec">YOUR CUSTOM QUESTIONS</h3>
      <div id="mp-custom-qs-list"></div>
      <button class="btn small btn-ghost" id="mp-custom-qs-add">+ ADD QUESTION</button>
      <p class="fine">Each question needs at least 6 answers. Pick each answer's rarity: 10 everyone blurts · 100 one in a krillion.</p></div>`;
    $('#mp-settings-body').innerHTML = html;
    // wire the freshly rendered bits
    $('#mp-settings-topic').addEventListener('change', e => {
      $('#mp-custom-qs').style.display = e.target.value === 'custom' ? '' : 'none';
      // Mineillion is the default theme when the topic is Minecraft (the host can always switch it back)
      const themeSel = $('#mp-settings-theme');
      if (themeSel && e.target.value === 'minecraft') themeSel.value = 'mineillion';
      else if (themeSel && e.target.value !== 'minecraft' && themeSel.value === 'mineillion') themeSel.value = 'krillion';
    });
    $('#mp-custom-qs-add').addEventListener('click', () => { customRows.push({ q: '', a: [{ n: '', s: 10 }] }); renderCustomQS(); });
    $('#mp-custom-qs-list').addEventListener('click', e => {
      const b = e.target.closest('button[data-cq]'); if (!b) return;
      const [qi, ai, act] = b.dataset.cq.split(':');
      if (act === 'delq') customRows.splice(+qi, 1);
      if (act === 'adda') customRows[+qi].a.push({ n: '', s: 30 });
      if (act === 'dela' && customRows[+qi].a.length > 1) customRows[+qi].a.splice(+ai, 1);
      renderCustomQS();
    });
    bindSettingInputs();
    renderCustomQS();
    $('#mp-settings-save').textContent = party ? 'SAVE SETTINGS' : 'CREATE PARTY ▸';
    $('#mp-settings').hidden = false;
  }
  function bindSettingInputs() {
    $$('#mp-settings-body input[type=range]').forEach(r => {
      if (r.id === 'mp-settings-difficulty') r.addEventListener('input', e => { $('#mp-settings-difficulty-v').textContent = MPTopics.DIFF_NAMES[+e.target.value]; });
      else if (r.id === 'mp-settings-age') r.addEventListener('input', e => { $('#mp-settings-age-v').textContent = e.target.value + ' yrs'; });
      else r.addEventListener('input', e => { const b = $('#mp-settings-' + r.id.split('mp-settings-')[1] + '-v'); if (b) b.textContent = e.target.value; });
    });
    const ageEl = $('#mp-settings-age');
    if (ageEl) ageEl.addEventListener('input', () => {
      const a = +ageEl.value, gta = MPTopics.byKey('gta');
      $('#mp-settings-topic').querySelector('option[value=gta]').disabled = a < (gta ? gta.minAge : 13);
      if (a < 13 && $('#mp-settings-topic').value === 'gta') { $('#mp-settings-topic').value = 'minecraft'; toast('GTA topic needs Age 13+'); }
    });
  }
  function renderCustomQS() {
    const box = $('#mp-custom-qs-list'); if (!box) return;
    box.innerHTML = customRows.map((c, qi) => `
      <div class="mp-cq">
        <input class="mp-cq-q" data-qi="${qi}" placeholder="Question ${qi + 1} — e.g. Name a…" value="${esc(c.q)}" maxlength="140">
        ${c.a.map((a, ai) => `
          <span class="mp-cq-a"><input class="mp-cq-n" data-qi="${qi}" data-ai="${ai}" placeholder="answer" value="${esc(a.n)}" maxlength="60">
          <select class="mp-cq-s" data-qi="${qi}" data-ai="${ai}">${[10, 30, 60, 85, 100].map(s => `<option value="${s}"${a.s === s ? ' selected' : ''}>${s}</option>`).join('')}</select>
          <button class="icon-btn" data-cq="${qi}:${ai}:dela" title="Remove answer">×</button></span>`).join('')}
        <span class="mp-cq-btns"><button class="btn small btn-ghost" data-cq="${qi}:0:adda">+ ANSWER</button><button class="btn small danger" data-cq="${qi}:0:delq">DELETE QUESTION</button></span>
      </div>`).join('');
    box.querySelectorAll('input,select').forEach(inp => inp.addEventListener('input', e => {
      const el = e.target, qi = +el.dataset.qi, ai = +el.dataset.ai;
      if (el.classList.contains('mp-cq-q')) customRows[qi].q = el.value;
      else if (el.classList.contains('mp-cq-n')) customRows[qi].a[ai].n = el.value;
      else if (el.classList.contains('mp-cq-s')) customRows[qi].a[ai].s = +el.value;
    }));
  }
  function readSettingsFromForm() {
    const S = Object.assign({}, party ? party.meta.settings : defaultSettings());
    for (const row of SCHEMA) {
      if (!row.key || row.key === 'customQs') continue;
      const el = $('#mp-settings-' + row.key); if (!el) continue;
      let v;
      if (row.type === 'check') v = el.checked;
      else if (row.type === 'range' || row.type === 'diff' || row.type === 'age') v = +el.value;
      else if (row.type === 'select') v = el.value === 'true' ? true : el.value === 'false' ? false : (isNaN(+el.value) || el.value === '' ? el.value : +el.value);
      else v = el.value;
      S[row.key] = v;
    }
    if (S.topic === 'custom') {
      const qs = customRows.map(c => MPTopics.sanitizeCustom({ q: c.q, a: c.a.map(x => ({ n: x.n, s: x.s })) })).filter(Boolean);
      if (!qs.length) { toast('Custom topic needs at least one valid question (6+ answers each)'); return null; }
      S.customQs = qs;
    }
    S.maxPlayers = Math.max(2, Math.min(20, S.maxPlayers));
    return S;
  }
  async function saveSettingsFromForm() {
    const S = readSettingsFromForm(); if (!S) return;
    // opened from the lobby = edit this party; opened from home = host a fresh party
    const editing = $('#mp-settings').dataset.from === 'lobby';
    if (party && editing) {
      await MPCore.db.ref('mp/parties/' + party.pid + '/meta/settings').set(S);
      // live party flags follow the settings: visibility now, party life (re-arms the clock)
      await MPCore.db.ref('mp/parties/' + party.pid + '/meta').update({
        public: !!S.publicParty,
        expiresAt: Math.max(party.meta.expiresAt || 0, serverNow() + (S.partyLife || 30) * 60000),
      });
      toast('Settings saved'); $('#mp-settings').hidden = true; show('lobby');
      renderLobby();
      return;
    }
    if (party) leaveParty(true); // already in a party: leave it quietly and host a new one
    return createParty(S);
  }

  // ---------- party lifecycle ----------
  async function createParty(S) {
    const pid = 'p' + Math.random().toString(36).slice(2, 10);
    let code = '';
    for (let i = 0; i < 20; i++) { // unique 5-letter code
      const c = CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)];
      const taken = await root().child('codes/' + c).get().catch(() => ({ exists: () => false }));
      if (!taken.exists()) { code = c; break; }
    }
    if (!code) code = Array.from({ length: CODE_LEN }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
    const lifeMin = S.partyLife || 30;
    const meta = { code, hostUid: me.uid, createdAt: serverNow(), expiresAt: serverNow() + lifeMin * 60000, public: !!S.publicParty, state: 'lobby', settings: S };
    const m = memberMe('host');
    await MPCore.db.ref('mp/parties/' + pid).set({ meta, members: { [me.uid]: m } });
    await MPCore.db.ref('mp/codes/' + code).set(pid);
    watchParty(pid);
    toast('Party created — code ' + code);
  }
  const memberMe = role => ({ name: me.name, fish: me.fish, tag: me.tag, skin: me.skin, role, joinedAt: serverNow(), connected: true, score: 0, depth: 0 });
  async function joinParty(pid, opts) {
    if (party && party.pid === pid) return show('lobby');
    if (party) leaveParty(true);
    const snap = await MPCore.db.ref('mp/parties/' + pid).get();
    if (!snap.exists() || !snap.val().meta) return toast('That party is gone');
    const P = snap.val();
    // private parties need the code (or an invite) — the open party list never shows them
    if (P.meta.public === false && !(opts && (opts.invite || opts.code))) return toast('That party is private — you need its code');
    if (P.meta.expiresAt && P.meta.expiresAt < serverNow()) return toast('That party expired');
    const S = P.meta.settings || defaultSettings();
    const members = P.members || {};
    const n = Object.keys(members).length;
    if (me.account == null && S.allowGuests === false) return toast('This party needs logged-in accounts');
    if (n >= S.maxPlayers) {
      if (S.spectators) { await MPCore.db.ref('mp/parties/' + pid + '/members/' + me.uid).set(Object.assign(memberMe('spectator'), { spectator: true })); toast('Party full — joining as spectator'); }
      else return toast('Party is full (' + S.maxPlayers + ' players)');
    } else {
      const playRole = P.meta.state === 'playing' && !S.lateJoin ? 'spectator' : 'player';
      if (playRole === 'spectator' && !S.spectators) return toast('Game already running — no late joiners');
      await MPCore.db.ref('mp/parties/' + pid + '/members/' + me.uid).set(Object.assign(memberMe(playRole), { spectator: playRole === 'spectator' }));
    }
    watchParty(pid);
  }
  async function requestJoin(pid) {
    if (party) return toast('Leave your party first');
    // full profile travels with the request so the host's ACCEPT can add you properly
    await MPCore.db.ref('mp/parties/' + pid + '/requests/' + me.uid)
      .set({ name: me.name, fish: me.fish, tag: me.tag, skin: me.skin, guest: me.account == null, ts: serverNow() });
    if (window.SFX) SFX.event('request');
    toast('Request sent to the host');
  }
  function watchParty(pid) {
    if (partyUnsub) partyUnsub();
    party = { pid, meta: null, members: {}, requests: {}, game: null, typing: {}, round: {}, full: null };
    const ref = MPCore.db.ref('mp/parties/' + pid);
    const cb = snap => {
      const v = snap.val();
      party.full = v;
      if (!v || !v.meta) { // party ended / deleted
        if (party) { toast('The party has ended'); cleanupParty(); } return;
      }
      party.meta = v.meta; party.members = v.members || {};
      party.requests = v.requests || {}; party.game = v.game || null;
      party.typing = v.typing || {}; party.round = v.round || {};
      // party member -> auto-sync their own profile (covers accept/deny and reconnects)
      if (party.members[me.uid] && !party.members[me.uid].skin) {
        MPCore.db.ref('mp/parties/' + pid + '/members/' + me.uid).update({ name: me.name, fish: me.fish, tag: me.tag, skin: me.skin });
      }
      onPartySnapshot();
      expiryTick();
    };
    ref.on('value', cb);
    partyUnsub = () => ref.off('value', cb);
    try { localStorage.setItem('krillion.mp.lastParty', pid); } catch (e) {}
    MPCore.setPartyId(pid);
    MPCore.setStatus('In a party lobby');
    watchOpenParties();
    pushPartyURL();
    clearInterval(expiryTimer);
    expiryTimer = setInterval(expiryTick, 1000);
  }

  // ---------- 30-minute party lifespans ----------
  function expiryTick() {
    const b = $('#mp-expiry');
    if (!b) return;
    if (!party || !party.meta) { b.hidden = true; clearInterval(expiryTimer); return; }
    const exp = party.meta.expiresAt;
    if (!exp) { b.hidden = true; return; }
    const now = serverNow();
    const left = exp - now;
    if (left <= 0) {
      // any host-capable client sweeps the party away; everyone else sees it vanish
      if (isHostish(true)) {
        const pid = party.pid, code = party.meta.code;
        MPCore.db.ref('mp/parties/' + pid).remove();
        MPCore.db.ref('mp/codes/' + code).remove();
      }
      return;
    }
    if (left < 60000) {
      b.hidden = false;
      const s = Math.max(0, Math.ceil(left / 1000));
      $('#mp-expiry-text').innerHTML = `⌛ This party disappears in <b>${s}s</b>`;
      const keep = $('#mp-expiry-keep');
      keep.hidden = false;
      keep.textContent = isHostish() ? 'KEEP +30 MIN' : 'ASK HOST TO KEEP IT';
    } else b.hidden = true;
  }
  function extendParty() {
    if (!party || !party.meta || !isHostish()) return toast('Only the host or a co-host can keep the party alive');
    MPCore.db.ref('mp/parties/' + party.pid + '/meta/expiresAt').set(serverNow() + (party.meta.settings.partyLife || 30) * 60000);
    if (window.SFX) SFX.event('accept');
    toast('Party kept alive for another ' + (party.meta.settings.partyLife || 30) + ' minutes');
  }
  function onPartySnapshot() {
    if (!party) return;
    const meta = party.meta;
    if (meta.state === 'ended') { toast('The host ended the party'); cleanupParty(); return; }
    // forced visual theme: the host's pick overrides everyone's personal theme
    if (meta.settings.forcedTheme && meta.settings.forcedTheme !== 'off') MPThemes.apply(meta.settings.forcedTheme);
    else MPThemes.apply(MPThemes.getMine());
    if (meta.state === 'playing') {
      MPGame.ingestParty(party.full); // game module takes over the screen
      if (meta.settings.chat !== 'off') MPCore.Chat.bind({ ref: MPCore.db.ref('mp/parties/' + party.pid + '/chat'), title: 'PARTY CHAT', enabled: true, slowMs: (meta.settings.slowMode || 0) * 1000 });
      return;
    }
    // lobby view
    if (MPGame.mode) MPGame.exit(false);
    show('lobby');
    renderLobby();
    const chatOn = meta.settings.chat !== 'off';
    if (chatOn) MPCore.Chat.bind({ ref: MPCore.db.ref('mp/parties/' + party.pid + '/chat'), title: 'PARTY CHAT · ' + meta.code, enabled: true, slowMs: (meta.settings.slowMode || 0) * 1000 });
    else MPCore.Chat.unbind();
  }
  function renderLobby() {
    if (!party) return;
    const meta = party.meta, S = meta.settings;
    $('#mp-lobby-sub').innerHTML = `CODE <b>${esc(meta.code)}</b> · ${topicName(S.topic)} · ${S.questionCount < 0 ? '∞' : S.questionCount} prompts · ${esc(modeName(S.mode))}${S.theme === 'mineillion' ? ' · ⛏ MINEILLION' : ''} · <b>${meta.public === false ? 'PRIVATE' : 'PUBLIC'}</b> · link <span class="mp-url-chip">${esc(partyURL(meta.code))}</span>`;
    $('#mp-copy-code').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(meta.code).then(() => toast('Code copied: ' + meta.code)).catch(() => toast('Code: ' + meta.code)); };
    const cp = $('#mp-copy-link');
    if (cp) cp.onclick = () => { const u = partyURL(meta.code); navigator.clipboard && navigator.clipboard.writeText(u).then(() => toast('Party link copied')).catch(() => toast(u)); };
    // members
    const members = Object.entries(party.members).sort((a, b) => roleRank(b[1].role) - roleRank(a[1].role) || a[1].joinedAt - b[1].joinedAt);
    $('#mp-members').innerHTML = members.map(([uid, m]) => `
      <div class="mp-member${m.connected === false ? ' away' : ''}${uid === me.uid ? ' self' : ''}">
        <span class="mp-user-ava">${MPFish.html(m.fish, 34)}</span>
        <span class="mp-user-mid">${MPTag.render(m, {})}<span class="mp-user-status">${roleName(m.role, uid === meta.hostUid)}${m.connected === false ? ' · offline' : ''}</span></span>
        <span class="mp-member-actions">${memberActions(uid, m)}</span>
      </div>`).join('');
    // requests to join
    const reqs = Object.entries(party.requests || {});
    const reqBox = $('#mp-requests');
    if (reqs.length && isHostish(true)) {
      reqBox.hidden = false;
      reqBox.innerHTML = '<h3 class="mp-set-sec">KNOCKING TO JOIN</h3>' + reqs.map(([uid, r]) => `
        <div class="mp-member req"><span class="mp-user-ava">${MPFish.html(r.fish, 30)}</span>
          <span class="mp-user-mid">${MPTag.render(r, {})}</span>
          <span class="mp-member-actions"><button class="btn small btn-pink" data-mact="accept" data-uid="${esc(uid)}">ACCEPT</button>
          <button class="btn small btn-ghost" data-mact="deny" data-uid="${esc(uid)}">DENY</button></span></div>`).join('');
    } else reqBox.hidden = true;
    // host controls
    const hostish = isHostish();
    $('#mp-host-controls').style.display = hostish ? '' : 'none';
    if (hostish) {
      $('#mp-edit-settings').style.display = '';
      $('#mp-settings-guest').textContent = '';
      $('#mp-edit-settings').onclick = () => openHostSettings(Object.assign(defaultSettings(), S));
    } else {
      $('#mp-settings-guest').textContent = settingsSummary(S);
    }
    $('#mp-btn-start').disabled = !canStart();
    $('#mp-btn-start').textContent = meta.state === 'playing' ? 'GAME RUNNING…' : 'START GAME ▸';
    $('#mp-btn-end').style.display = meta.state === 'playing' && isHostish(true) ? '' : 'none';
    const kp = $('#mp-expiry-keep');
    if (kp) kp.onclick = () => extendParty();
  }
  const roleRank = r => r === 'host' ? 3 : r === 'cohost' ? 2 : r === 'player' ? 1 : 0;
  const roleName = (r, isHost) => r === 'host' ? '★ HOST' : r === 'cohost' ? '◆ CO-HOST' : r === 'spectator' ? '👁 WATCHING' : 'DIVER';
  function memberActions(uid, m) {
    if (uid === me.uid) return '<span class="fine">you</span>';
    let out = '';
    if (amHost() && m.role !== 'host') out += `<button class="btn small btn-ghost" data-mact="promote" data-uid="${esc(uid)}" title="Share as co-host">+ CO-HOST</button> `;
    if (isHostish(party.meta.settings.cohostKick) && m.role !== 'host') out += `<button class="btn small danger" data-mact="kick" data-uid="${esc(uid)}">KICK</button>`;
    return out;
  }
  const amHost = () => party && party.meta.hostUid === me.uid;
  const isHostish = (anyHost) => {
    if (!party) return false;
    if (amHost()) return true;
    const m = party.members[me.uid];
    return m && m.role === 'cohost' && (anyHost === true ? true : (anyHost === undefined ? true : !!anyHost));
  };
  function canStart() {
    if (!party) return false;
    const playing = party.meta.state === 'playing';
    if (playing) return false;
    if (amHost()) return true;
    const m = party.members[me.uid];
    return !!(m && m.role === 'cohost' && party.meta.settings.cohostStart);
  }
  function topicName(k) { const t = MPTopics.byKey(k); return t ? t.name : k === 'custom' ? 'Custom' : 'Mixed'; }
  function modeName(m) { return m === 'blind' ? 'Blind' : m === 'pvp-larp' ? 'PvP Larp' : m === 'pvp-extreme' ? 'PvP Extreme' : 'Normal'; }
  function settingsSummary(S) {
    return `${topicName(S.topic)} · ${S.questionCount < 0 ? '∞' : S.questionCount} prompts · ${MPTopics.DIFF_NAMES[S.difficulty]} · age ${S.age} · ${S.seconds}s · ${modeName(S.mode)} · ${S.layout} · ${S.theme === 'mineillion' ? 'Mineillion' : 'Krillion'}`;
  }
  async function doKick(uid) {
    await MPCore.db.ref('mp/parties/' + party.pid + '/members/' + uid).remove();
    await MPCore.sendInvite(uid, { t: 'kick', pid: party.pid, code: party.meta.code });
    toast('Player removed');
  }
  async function promote(uid) {
    await MPCore.db.ref('mp/parties/' + party.pid + '/members/' + uid + '/role').set('cohost');
    const u = party.members[uid]; if (u) MPCore.sendInvite(uid, { t: 'cohost', pid: party.pid, code: party.meta.code });
    toast('Co-host added');
  }
  async function answerRequest(uid, ok) {
    if (!party) return;
    const req = (party.requests || {})[uid];
    await MPCore.db.ref('mp/parties/' + party.pid + '/requests/' + uid).remove();
    if (!ok) { if (window.SFX) SFX.event('deny'); return; }
    if (!req) return; // request vanished (player left) — nothing to accept
    const n = Object.keys(party.members).length;
    const S = party.meta.settings;
    if (n >= S.maxPlayers && !S.spectators) return toast('Party is full');
    // the member entry gets the REQUESTER's own profile — this is what made accept/deny look broken before
    await MPCore.db.ref('mp/parties/' + party.pid + '/members/' + uid).set({
      name: req.name || '?', fish: req.fish || MPFish.DEFAULT, tag: MPTag.valid(req.tag), skin: req.skin || { mode: 'random', name: 'steve' },
      role: party.meta.state === 'playing' && !S.lateJoin ? 'spectator' : 'player',
      joinedAt: serverNow(), connected: false, score: 0, depth: 0,
      spectator: party.meta.state === 'playing' && !S.lateJoin,
    });
    await MPCore.sendInvite(uid, { t: 'accepted', pid: party.pid, code: party.meta.code });
    if (window.SFX) SFX.event('accept');
    toast((req.name || 'Player') + ' joined the party');
  }
  function leaveParty(silent) {
    if (!party) return;
    const pid = party.pid;
    const code = party.meta.code;
    const wasHost = amHost();
    cleanupParty();
    MPCore.db.ref('mp/parties/' + pid + '/members/' + me.uid).remove();
    if (wasHost) { // the host leaving ends (and deletes) the whole party
      MPCore.db.ref('mp/parties/' + pid).remove();
      MPCore.db.ref('mp/codes/' + code).remove();
    }
    if (!silent) { toast('You left the party'); enterHome(); }
  }
  function cleanupParty() {
    if (partyUnsub) { partyUnsub(); partyUnsub = null; }
    clearInterval(expiryTimer); expiryTimer = null;
    const eb = $('#mp-expiry'); if (eb) eb.hidden = true;
    if (MPGame.mode) MPGame.exit(false);
    party = null;
    MPCore.setPartyId(null);
    try { localStorage.removeItem('krillion.mp.lastParty'); } catch (e) {}
    MPCore.Chat.unbind();
    MPCore.setStatus('Browsing');
    show('home');
    popURL();
    MPThemes.apply(MPThemes.getMine());
  }
  // host disappeared? promote the first cohost; if none, end the party.
  // Uses live presence and two consecutive misses, so a reload flap never ends a party.
  let hostMisses = 0;
  function hostWatchdog() {
    if (!party) return;
    const hostUid = party.meta.hostUid;
    const hostOnline = usersCache.some(u => u.uid === hostUid);
    if (hostOnline) { hostMisses = 0; return; }
    if (!usersCache.length) return;             // presence list not loaded yet
    if (++hostMisses < 2) return;
    const cos = Object.entries(party.members).filter(([, x]) => x.role === 'cohost' && x.connected !== false).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    if (cos.length) {
      if (cos[0][0] === me.uid) { MPCore.db.ref('mp/parties/' + party.pid + '/members/' + me.uid + '/role').set('host'); MPCore.db.ref('mp/parties/' + party.pid + '/meta/hostUid').set(me.uid); toast('You are the host now'); }
    } else if (Object.values(party.members).some(x => x.connected !== false)) {
      if (amHost()) MPCore.db.ref('mp/parties/' + party.pid).update({ 'meta/state': 'ended' });
    }
  }
  setInterval(() => { if (party) hostWatchdog(); }, 4000);

  // ---------- invites ----------
  function inviteUser(uid) {
    if (!party) return toast('Join or host a party first');
    if (!isHostish()) return toast('Only the host or a co-host can invite');
    sendMyInvite(uid);
  }
  async function sendMyInvite(uid) {
    await MPCore.sendInvite(uid, { pid: party.pid, code: party.meta.code, host: me.name, topic: topicName(party.meta.settings.topic) });
    toast('Invite sent');
    $('#modal').hidden = true;
  }
  function openInviteModal() {
    if (!party) return;
    const others = usersCache.filter(u => u.uid !== me.uid && !party.members[u.uid]);
    $('#modal').hidden = false; $('#modal-title').textContent = 'INVITE PLAYERS';
    $('#modal-body').innerHTML = `<p class="fine">Party code <b>${esc(party.meta.code)}</b> — or invite online players directly:</p>
      <div id="mp-invite-list">${others.map(u => `
        <div class="mp-user"><span class="mp-user-ava">${MPFish.html(u.fish, 30)}</span>
          <span class="mp-user-mid">${MPTag.render(u, {})}</span>
          <button class="btn small btn-pink" data-invite="${esc(u.uid)}">INVITE</button></div>`).join('') || '<p class="mp-empty">No one else is online.</p>'}</div>`;
    const list = $('#mp-invite-list');
    list.onclick = e => { const b = e.target.closest('button[data-invite]'); if (b) sendMyInvite(b.dataset.invite); };
  }
  function onInbox(v) {
    if (!v) return;
    if (v.t === 'invite' && v.pid) {
      $('#modal').hidden = false; $('#modal-title').textContent = 'PARTY INVITE';
      $('#modal-body').innerHTML = `<p><b>${esc(v.host || 'A host')}</b> invites you to party <b>${esc(v.code || '')}</b> · ${esc(v.topic || '')}</p>
        <div class="modal-actions"><button class="btn btn-ghost" id="inv-no">DECLINE</button><button class="btn btn-pink" id="inv-yes">JOIN ▸</button></div>`;
      $('#inv-no').onclick = () => { MPCore.clearInbox(); closeModal(); };
      $('#inv-yes').onclick = () => { MPCore.clearInbox(); closeModal(); joinParty(v.pid, { invite: true }); };
    } else if (v.t === 'accepted' && v.pid) {
      // your join request was ACCEPTED — hop straight into the party
      MPCore.clearInbox();
      if (window.SFX) SFX.event('join');
      toast('Your join request was accepted!');
      joinParty(v.pid, { invite: true });
    } else if (v.t === 'kick') {
      toast('You were removed from party ' + (v.code || ''));
      if (party && party.pid === v.pid) cleanupParty();
      MPCore.clearInbox();
    } else if (v.t === 'cohost') {
      toast('You are now a CO-HOST of party ' + (v.code || ''));
      MPCore.clearInbox();
    }
  }

  // presence -> member.connected sync
  setInterval(() => {
    if (!party) return;
    for (const [uid, u] of Object.entries(usersCache.length ? Object.fromEntries(usersCache.map(x => [x.uid, x])) : {})) {
      if (party.members[uid] && party.members[uid].connected !== true) {
        MPCore.db.ref('mp/parties/' + party.pid + '/members/' + uid + '/connected').set(true);
      }
    }
    for (const uid of Object.keys(party.members)) {
      if (uid === me.uid) continue;
      if (!usersCache.some(u => u.uid === uid)) {
        const m = party.members[uid];
        if (m && m.connected !== false) MPCore.db.ref('mp/parties/' + party.pid + '/members/' + uid + '/connected').set(false);
      }
    }
  }, 3000);

  return {
    boot, show, enterHome, defaultSettings, openHostSettings,
    get party() { return party; }, amHost, isHostish, canStart, leaveParty, joinParty,
    defaultSettingsFor: defaultSettings,
  };
})();
