// Krillion Multiplayer — the synced game engine: party rounds, layouts
// (Sideview / Single / Fishhh), modes (Normal / Blind / PvP Larp / PvP Extreme),
// both themes, infinite Universal and the podium.
window.MPGame = (function () {
  'use strict';
  const { esc, fmt, toast, me, serverNow } = MPCore;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const { TIERS, tierOf } = window.Match;
  const TIER_DOWN = { 100: 85, 85: 60, 60: 30, 30: 10, 10: 10 };

  let mode = null;               // 'party' | 'uni'
  let pid = null, ref = null, unsub = null;
  let G = null;                  // game state (from Firebase)
  let members = {}, settings = null;
  let roundCache = {}, typingCache = {};
  let curRoundKey = null, builtKey = null;
  let submitted = false, tries = [], myTyping = '';
  let myStreak = 0;
  const scoredKeys = new Set();
  let driverTimer = null, loopOn = false;
  let renderer = null, rendererIsMine = null, curZone = -1;
  let lastSkinPrompt = null, endedSoundKey = null, lastTypeWrite = 0, typingTimer = null;
  let lastGameKey = null; // 'pid:startAt' — so a fresh game re-syncs from 0m

  const UNI_SETTINGS = () => ({ topic: 'mixed', difficulty: 2, age: 15, seconds: 25, readMs: 3, multiplier: 1, streak: true, skip: true, dupes: true, revealTyping: true, leaderboard: true, showMeta: true, mode: 'normal', layout: 'single', theme: 'krillion', chat: 'always', autoNext: 7, maxPlayers: 999, lateJoin: true, questionCount: -1, texturePack: 'default', forcedTheme: 'off', mineMobs: true, tntParty: true, daySpeed: 'normal', showTyping: true, fastForward: true, aiAnswers: true });

  // ================= entry / exit =================
  function enterParty(partyPid) {
    if (mode !== 'party' || pid !== partyPid) {
      if (mode === 'uni') teardown(false);
      mode = 'party'; pid = partyPid;
      ref = MPCore.db.ref('mp/parties/' + pid);
      $('#mp-back-lobby').style.display = '';
      $('#mp-uni-side').classList.remove('open');
    }
    MPCore.setStatus('Playing a game');
    startDriver(); startLoop();
  }
  function enterUniversal() {
    teardown(false);
    mode = 'uni'; pid = 'universal';
    ref = MPCore.db.ref('mp/universal');
    unsub = () => ref.off('value', onUniSnap);
    ref.on('value', onUniSnap);
    const meRef = ref.child('players/' + me.uid);
    meRef.onDisconnect().remove();
    meRef.set({ name: me.name, fish: me.fish, tag: me.tag, skin: me.skin, score: 0, depth: 0, streak: 0, joinedAt: serverNow() });
    MPCore.setStatus('Playing Universal');
    $('#mp-back-lobby').style.display = '';
    $('#mp-uni-side').classList.add('open');
    startDriver(); startLoop();
    toast('You joined UNIVERSAL — infinite diving with everyone online');
  }
  function onUniSnap(snap) {
    const v = snap.val() || {};
    members = v.players || {}; settings = UNI_SETTINGS();
    G = v.game || null; roundCache = v.round || {}; typingCache = v.typing || {};
    if (!G) { maybeBootUniversal(); return; }
    ingestCommon();
  }
  // lobby calls this on every party snapshot while state === 'playing'
  function ingestParty(v) {
    enterParty(MPLobby.party ? MPLobby.party.pid : pid);
    members = v.members || {};
    settings = Object.assign(MPLobby.defaultSettings(), (v.meta && v.meta.settings) || {});
    G = v.game || null; roundCache = v.round || {}; typingCache = v.typing || {};
    ingestCommon();
  }
  function ingestCommon() {
    if (!G) { MPLobby.show('game'); $('#mp-stage').innerHTML = '<p class="mp-empty">Waiting for the host to start…</p>'; return; }
    // A brand-new game (host pressed START again, universal reboot) must let the
    // camera return to the surface: drop the monotonic-depth guard's memory.
    const gameKey = pid + ':' + (G.startAt || 0);
    if (gameKey !== lastGameKey) { lastGameKey = gameKey; myDepthShown = null; hudDepth = null; }
    const roundKey = pid + ':' + (G.startAt || 0) + ':' + G.qIndex + ':' + G.phase;
    if (curRoundKey !== roundKey) {
      curRoundKey = roundKey;
      if (G.phase === 'ask') { submitted = false; tries = []; myTyping = ''; builtKey = null; }
    }
    MPLobby.show('game');
    syncChat();
    applyTheme();
    document.body.dataset.mplayout = settings.layout;
    document.body.dataset.mpmode = settings.mode;
    // feed the Mineillion world: other players' shafts + heads at their depth
    if (rendererIsMine) {
      MPMine.setMySkin(me.skin);
      for (const [uid, m] of Object.entries(members || {})) {
        if (uid === me.uid) continue;
        MPMine.Mine.updateMember(uid, { depth: m.depth || 0, skin: m.skin, name: m.name, tag: m.tag });
      }
    }
    if (G.phase === 'ended') { renderEnded(); return; }
    if (G.phase === 'reveal') { renderReveal(); return; }
    renderAsk();
  }
  function teardown(full) {
    if (unsub) { unsub(); unsub = null; }
    clearInterval(driverTimer); driverTimer = null;
    loopOn = false;
    $('#mp-uni-side').classList.remove('open');
    $('#mp-gauge-players').style.display = '';
    chatKey = null;
    if (ref) {
      ref.child('typing/' + me.uid).remove();
      if (mode === 'uni') { ref.child('players/' + me.uid).onDisconnect().cancel(); ref.child('players/' + me.uid).remove(); }
    }
    mode = null; pid = null; ref = null; G = null; members = {}; settings = null;
    roundCache = {}; typingCache = {}; curRoundKey = null; builtKey = null; lastGameKey = null;
    submitted = false; tries = []; myTyping = ''; myStreak = 0; scoredKeys.clear(); tntKeys.clear();
    document.body.classList.remove('mine');
    // back to the lobby/home camera (pinned near the surface)
    if (renderer && renderer.setView) { try { renderer.setView('menu'); } catch (e) {} }
    rendererIsMine = null; curZone = -1; myDepthShown = null; hudDepth = null;
    MPMine.Mine.clearMembers();
    if (full) { $('#ocean').style.display = ''; $('#mine').style.display = 'none'; }
  }
  function exit(toHome) {
    teardown(true);
    if (toHome !== false) {
      MPCore.setPartyId(MPLobby.party ? MPLobby.party.pid : null);
      MPLobby.enterHome();
    }
  }
  function leaveUniversal() { toast('Left Universal'); exit(true); }

  // ================= host driving =================
  function amDriver() {
    if (mode === 'party') {
      const meta = MPLobby.party && MPLobby.party.meta;
      if (!meta) return false;
      if (meta.hostUid === me.uid) return true;
      const m = members[me.uid];
      return !!(m && m.role === 'cohost' && meta.settings && meta.settings.cohostStart);
    }
    const on = Object.entries(members || {});
    if (!on.length) return false;
    return on.map(([u]) => u).sort()[0] === me.uid;
  }
  function startDriver() {
    clearInterval(driverTimer);
    driverTimer = setInterval(() => {
      if (!G) { if (mode === 'uni') maybeBootUniversal(); return; }
      if (!amDriver()) return;
      const now = serverNow();
      if (G.phase === 'ask' && (now > G.deadline + 1200 || allAnsweredEarly(now))) {
        const early = allAnsweredEarly(now); // captured fresh from the latest round snapshot
        ref.child('game').transaction(g => {
          if (!g || g.phase !== 'ask') return undefined;
          if (!(now > g.deadline + 1200 || early)) return undefined;
          g.phase = 'reveal'; g.revealAt = now; return g;
        }, () => { ref.child('typing').remove(); });
      } else if (G.phase === 'reveal' && (G.autoMs || 0) > 0 && now > G.revealAt + G.autoMs + 600) {
        advanceRound();
      }
    }, 600);
  }
  function hostStart() {
    if (mode !== 'party' && !(MPLobby.party)) return;
    const P = MPLobby.party;
    const S = Object.assign(MPLobby.defaultSettings(), P.meta.settings);
    const total = S.questionCount < 0 ? -1 : Math.max(3, S.questionCount);
    const qs = total > 0 ? MPTopics.pickQuestions(S, total) : [];
    const first = total > 0 ? qs[0] : MPTopics.pickRound(S, 0);
    const now = serverNow();
    const game = {
      phase: 'ask', qIndex: 0, total, qs,
      qRef: first, startAt: now, readUntil: now + S.readMs * 1000,
      deadline: now + S.readMs * 1000 + S.seconds * 1000, autoMs: S.autoNext * 1000,
    };
    const partyRef = MPCore.db.ref('mp/parties/' + P.pid);
    const reset = {};
    Object.keys(P.members || {}).forEach(uid => { reset[uid + '/score'] = 0; reset[uid + '/depth'] = 0; reset[uid + '/answered'] = 0; });
    partyRef.child('members').update(reset);
    partyRef.child('round').remove(); partyRef.child('typing').remove();
    partyRef.child('game').set(game);
    partyRef.child('meta/state').set('playing');
    myStreak = 0;
    Sound.click();
  }
  function hostEnd() {
    if (!MPLobby.party) return;
    const partyRef = MPCore.db.ref('mp/parties/' + MPLobby.party.pid);
    partyRef.child('meta/state').set('lobby');
    partyRef.child('game').remove();
    partyRef.child('typing').remove();
    toast('Game ended');
  }
  function advanceRound() {
    if (!G) return;
    const S = settings || MPLobby.defaultSettings();
    const now = serverNow();
    ref.child('game').transaction(cur => {
      if (!cur || cur.phase !== 'reveal' || now <= cur.revealAt + (cur.autoMs || 0) + 600) return undefined;
      const nextIdx = cur.qIndex + 1;
      if (cur.total > 0 && nextIdx >= cur.total) { cur.phase = 'ended'; return cur; }
      let qRef = cur.total > 0 ? ((cur.qs || [])[nextIdx]) || null : MPTopics.pickRound(S, nextIdx);
      if (!qRef && cur.total > 0 && (cur.qs || []).length) qRef = cur.qs[nextIdx % cur.qs.length]; // cycle custom sets smaller than the round count
      if (!qRef) { cur.phase = 'ended'; return cur; }
      const readMs = S.readMs * 1000, secs = S.seconds * 1000;
      const next = { phase: 'ask', qIndex: nextIdx, total: cur.total, qRef, startAt: cur.startAt + 1 + nextIdx, readUntil: now + readMs, deadline: now + readMs + secs, autoMs: cur.autoMs };
      if (cur.qs) next.qs = cur.qs; // never write undefined into Firebase
      return next;
    }, (err, committed) => { if (committed) { ref.child('round').remove(); ref.child('typing').remove(); } });
  }
  // everyone in the party has answered (or the lone player has)? — no need to run out the clock
  function allAnsweredEarly(now) {
    if (!G || G.phase !== 'ask') return false;
    if (now < G.readUntil) return false;                    // never during the reading pause
    if (settings && settings.fastForward === false) return false; // host turned the fast dive off
    const active = Object.entries(members || {}).filter(([, m]) => !memberIsSpectator(m));
    if (!active.length) return false;                       // nobody playing: wait for the clock
    let lastTs = 0;
    for (const [uid] of active) {
      const r = roundCache[uid];
      if (!r) return false;                                 // someone still thinking
      if ((r.ts || 0) > lastTs) lastTs = r.ts;
    }
    return now > lastTs + 1200;                            // short beat, then dive early
  }
  function maybeBootUniversal() {
    if (mode !== 'uni' || !ref || !amDriver() || G) return;
    const now = serverNow();
    ref.child('game').transaction(g => { if (g) return undefined; return { phase: 'ask', qIndex: 0, total: -1, qRef: MPTopics.pickRound(UNI_SETTINGS(), 0), startAt: now, readUntil: now + 3000, deadline: now + 28000, autoMs: 7000 }; });
  }

  // ================= theme =================
  const tntKeys = new Set(); // one TNT per krillion per round
  function applyTheme() {
    const mine = settings.theme === 'mineillion';
    if (mine !== rendererIsMine || !renderer) {
      rendererIsMine = mine;
      document.body.classList.toggle('mine', mine);
      $('#ocean').style.display = mine ? 'none' : '';
      $('#mine').style.display = mine ? '' : 'none';
      renderer = mine ? MPMine.Mine : window.Ocean;
      renderer.init(mine ? $('#mine') : $('#ocean'));
      curZone = -1;
      myDepthShown = null; // fresh renderer: park it at the right depth instantly
    }
    if (mine) {
      MPMine.Mine.setPack(settings.texturePack || 'default');
      MPMine.Mine.setMobs(settings.mineMobs !== false);
      MPMine.Mine.setDaySpeed(settings.daySpeed || 'normal');
    }
    // THE FIX: during a game the camera must follow the player down. The page
    // boots the renderer in 'menu' view (camera pinned near the surface) and
    // nothing ever switched it — so even as your depth grew, the world never
    // sank. Both renderers follow the shrimp/head only in 'game' view.
    if (renderer.setView) { try { renderer.setView('game'); } catch (e) {} }
    // host-forced theme wins over the personal pick
    if (settings.forcedTheme && settings.forcedTheme !== 'off') MPThemes.apply(settings.forcedTheme);
    else if (!mine) MPThemes.apply(MPThemes.getMine());
    $('#mp-hud-label').textContent = mine ? 'BLOCKS' : 'DEPTH';
    if (mine && G && G.phase === 'ask' && lastSkinPrompt !== pid + ':' + G.startAt + ':' + G.qIndex) {
      lastSkinPrompt = pid + ':' + G.startAt + ':' + G.qIndex;
      skinPrompt();
    }
    const my = members[me.uid] || {};
    syncMyDepth(Math.max(0, my.depth || 0));
    if (renderer.zoneIndex) {
      const z = renderer.zoneIndex(Math.max(0, my.depth || 0));
      if (z !== curZone) { const first = curZone === -1; curZone = z; if (!first && my.depth > 0) zoneBanner(); }
    }
  }
  // the map follows you down, exactly like a solo dive: a tweened camera + HUD counting up
  let myDepthShown = null, hudDepth = null;
  function reducedMotion() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function syncMyDepth(d) {
    // keep the HUD ticking while the camera sinks
    renderer.onDepth = (m) => {
      hudDepth = Math.max(0, Math.round(m));
      const el = $('#mp-depth-val'); if (el) el.textContent = fmt(hudDepth);
    };
    // CRITICAL: depth only ever GROWS during a game, but Firebase snapshots can
    // arrive out of order — e.g. your own round write fires a snapshot before
    // your depth write has propagated, so `members[me.uid].depth` is still the
    // old value here. Without this guard the camera was instantly yanked back
    // up, and when the real depth write did land, `d === myDepthShown` made the
    // sync a no-op — you never sank again for the rest of the party.
    if (myDepthShown !== null && d <= myDepthShown) return;
    if (d === myDepthShown) return;
    const deeper = myDepthShown !== null && d > myDepthShown;
    myDepthShown = d;
    if (deeper && !reducedMotion()) {
      // normal-Krillion dive: animate the world scrolling down + the sinking sound
      const dur = renderer.setDepth(d, {}) || 900;
      if (window.Sound) Sound.descend(dur);
    } else {
      renderer.setDepth(d, { instant: true });
    }
  }
  function zoneBanner() {
    const z = renderer.ZONES[curZone];
    if (!z) return;
    const b = $('#zone-banner');
    b.innerHTML = `ENTERING<br><b>${esc(z.name.toUpperCase())}</b><span>${fmt(z.from)}${rendererIsMine ? ' blocks deep' : 'm'}</span>`;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }
  function skinPrompt() {
    const both = settings.skins !== 'user';
    $('#modal').hidden = false; $('#modal-title').textContent = '⛏ MINEILLION SKIN';
    $('#modal-body').innerHTML = `
      <p class="fine">Digging in the Minecraft world — pick your head for the dive!</p>
      <div class="mp-skin-pick"><input id="mp-skin-input" maxlength="24" placeholder="Minecraft username (e.g. Notch)" autocomplete="off">
      <button class="btn btn-pink" id="mp-skin-go">USE SKIN ▸</button></div>
      ${both ? '<button class="btn btn-ghost" id="mp-skin-rand">🎲 OR GO RANDOM</button>' : ''}
      <div id="mp-skin-live" class="mp-skin-live"></div>`;
    const live = () => { const v = $('#mp-skin-input').value.trim(); $('#mp-skin-live').innerHTML = v ? MPMine.headImg({ mode: 'user', name: v }, 64) + `<span class="fine">${esc(v)}</span>` : ''; };
    $('#mp-skin-input').addEventListener('input', live);
    $('#mp-skin-go').addEventListener('click', () => {
      const v = $('#mp-skin-input').value.trim();
      if (!v) return toast(both ? 'Type a username or hit RANDOM' : 'Type a Minecraft username');
      me.skin = { mode: 'user', name: v }; MPCore.updateProfileFields(); $('#modal').hidden = true; syncSkin();
    });
    const rnd = $('#mp-skin-rand');
    if (rnd) rnd.addEventListener('click', () => { me.skin = MPMine.pickRandomSkin(); MPCore.updateProfileFields(); $('#modal').hidden = true; syncSkin(); });
    setTimeout(() => $('#mp-skin-input').focus(), 60);
  }
  function syncSkin() {
    if (!ref) return;
    (mode === 'party' ? ref.child('members/' + me.uid) : ref.child('players/' + me.uid)).update({ skin: me.skin, name: me.name, fish: me.fish, tag: me.tag });
  }
  function avatarHTML(uid, u) {
    u = u || {};
    if (rendererIsMine) return MPMine.headImg(u.skin || me.skin, 40);
    return MPFish.html(u.fish || MPFish.DEFAULT, 40);
  }

  // ================= ask phase =================
  const curQ = () => G ? MPTopics.resolve(G.qRef) : null;
  function memberIsSpectator(m) { return !!((m && m.spectator) || (m && m.role === 'spectator')); }
  function others() {
    return Object.entries(members || {}).filter(([uid]) => uid !== me.uid).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  }
  function canFocusAnswer() {
    // never steal focus from the chat popup (this is what broke typing in chat)
    if (MPCore.Chat.isOpen()) return false;
    const a = document.activeElement;
    if (a && a !== document.body && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return false;
    return true;
  }
  function renderAsk() {
    const q = curQ(); if (!q) return;
    const now = serverNow();
    const reading = now < G.readUntil;
    const my = members[me.uid] || {};
    const spec = memberIsSpectator(my);
    const buildKey = pid + ':' + G.startAt + ':' + G.qIndex + ':' + (spec ? 's' : 'p');
    if (builtKey !== buildKey) { builtKey = buildKey; buildAskDOM(q, spec); }
    // dynamic bits
    const inp = $('#mp-answer');
    if (inp) { inp.disabled = reading || spec || submitted; $('#mp-btn-dive').disabled = reading || spec || submitted; }
    if (!reading && !spec && !submitted && inp !== document.activeElement && canFocusAnswer()) setTimeout(() => inp.focus({ preventScroll: true }), 30);
    $('#mp-q-readystate').textContent = reading ? 'reading · ' + Math.ceil((G.readUntil - now) / 1000) : '';
    $('#mp-depth-val').textContent = fmt(hudDepth != null ? hudDepth : Math.max(0, my.depth || 0));
    $('#mp-score-val').textContent = my.score || 0;
    // everyone else is in — the fast-dive nudge
    const othersLeft = others().filter(([uid, m]) => !memberIsSpectator(m) && !roundCache[uid]);
    const iAmIn = !!roundCache[me.uid];
    const nudge = $('#mp-fast-nudge');
    if (nudge) {
      const waiting = !reading && !spec && !iAmIn && othersLeft.length === 0 && others().some(([uid, m]) => !memberIsSpectator(m));
      nudge.style.display = waiting ? '' : 'none';
    }
    if (settings.leaderboard) renderBoard();
    if (settings.layout === 'single') renderGaugePlayers();
    if (settings.layout === 'sideview') refreshOthersTyping();
    if (mode === 'uni') renderUniSide();
  }
  function buildAskDOM(q, spec) {
    const totalTxt = G.total < 0 ? '∞' : G.total;
    $('#mp-q-no').textContent = `PROMPT ${G.qIndex + 1}${G.total > 0 ? ' OF ' + totalTxt : ''}`;
    $('#mp-q-meta').textContent = settings.showMeta ? `${q.cat || ''} · ${q.diff || ''}`.toUpperCase() : '';
    $('#mp-q-text').textContent = q.q;
    $('#mp-fish-q') && ($('#mp-fish-q').textContent = q.q);
    const stage = $('#mp-stage');
    if (settings.layout === 'fishhh') {
      $('#mp-gauge-players').style.display = 'none';
      stage.innerHTML = `<div class="mp-fishhh">
        <div class="mp-q-box big"><p id="mp-fish-q">${esc(q.q)}</p></div>
        <div id="mp-fish-layer"></div>
        <div class="mp-my-input floating">
          <input id="mp-answer" maxlength="60" autocomplete="off" spellcheck="false" aria-label="Your answer" enterkeyhint="go">
          <button class="btn btn-pink" id="mp-btn-dive">DIVE</button>
        </div>
        <div class="mp-under-row floating2"><p class="feedback" id="mp-feedback"></p><span class="mp-fine" id="mp-q-readystate"></span><span class="mp-fine mp-fast-nudge" id="mp-fast-nudge" style="display:none">⚡ everyone's in — the clock's about to dive!</span></div>
      </div>`;
      positionFish(true);
    } else {
      const remote = settings.layout === 'sideview' ? others().slice(0, 2).map(([uid, m]) => `
        <div class="mp-panel other">
          <div class="mp-panel-head">${avatarHTML(uid, m)} ${MPTag.render(m, { small: true })}${memberIsSpectator(m) ? '<span class="mp-panel-spec">👁</span>' : ''}</div>
          <div class="mp-q-box"><p>${esc(q.q)}</p></div>
          <div class="mp-other-input" data-ouid="${esc(uid)}"></div>
          <div class="mp-other-stats" data-suid="${esc(uid)}">${settings.mode === 'blind' ? '<span class="mp-fine">position hidden</span>' : `<span>${fmt(m.depth || 0)}${settings.theme === 'mineillion' ? ' blocks' : 'm'} · ${m.score || 0} pts</span>`}</div>
        </div>`).join('') : '';
      stage.innerHTML = `<div class="mp-panels">
        <div class="mp-panel you">
          <div class="mp-panel-head">${avatarHTML(me.uid, me)} ${MPTag.render({ name: me.name, tag: me.tag }, { small: true })}<span class="mp-panel-you">YOU</span></div>
          <div class="mp-q-box"><p>${esc(q.q)}</p></div>
          <div class="mp-my-input">
            <input id="mp-answer" maxlength="60" autocomplete="off" spellcheck="false" aria-label="Your answer" enterkeyhint="go">
            <button class="btn btn-pink" id="mp-btn-dive">DIVE</button>
          </div>
          <div class="mp-under-row"><p class="feedback" id="mp-feedback"></p><span class="mp-fine" id="mp-q-readystate"></span><span class="mp-fine mp-fast-nudge" id="mp-fast-nudge" style="display:none">⚡ everyone's in — the clock's about to dive!</span><button class="link-btn small" id="mp-mp-skip">SKIP ▸▸</button></div>
          <ul class="tried" id="mp-tried"></ul>
        </div>${remote}</div>`;
      if (settings.layout === 'single') { $('#mp-gauge-players').style.display = ''; } else $('#mp-gauge-players').style.display = 'none';
    }
    wirePanel();
    const sk = $('#mp-mp-skip'); if (sk) sk.style.display = settings.skip && !spec ? '' : 'none';
  }
  function wirePanel() {
    const inp = $('#mp-answer');
    $('#mp-btn-dive').onclick = () => submit();
    if (inp) {
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
      inp.oninput = () => { myTyping = inp.value; onType(inp.value); if (window.Sound) Sound.key(); if (window.SFX) SFX.event('key'); };
    }
    $('#mp-mp-skip').onclick = () => skip();
    renderTries();
  }
  function renderTries() { const ul = $('#mp-tried'); if (ul) ul.innerHTML = tries.slice(-6).map(t => `<li>${esc(t)}</li>`).join(''); }
  function onType(v) {
    if (!ref || settings.layout !== 'sideview') return;
    const now = Date.now();
    if (now - lastTypeWrite > 400) { lastTypeWrite = now; ref.child('typing/' + me.uid).set(v.slice(0, 60)); }
    else { clearTimeout(typingTimer); typingTimer = setTimeout(() => { lastTypeWrite = Date.now(); ref && ref.child('typing/' + me.uid).set(myTyping.slice(0, 60)); }, 420); }
  }
  function othersInput(uid) {
    const typed = typingCache[uid] || '';
    if (settings.showTyping === false && !submitted) return '<span class="mp-fine">…</span>';
    if (submitted && settings.revealTyping) return typed ? `<span class="mp-typed">“${esc(typed)}”</span>` : '<span class="mp-fine">…</span>';
    return `<span class="mp-mask">${'•'.repeat(Math.min(12, typed.length))}${typed.length ? ' typing…' : '—'}</span>`;
  }
  function refreshOthersTyping() {
    for (const el of $$('#mp-stage .mp-other-input')) el.innerHTML = othersInput(el.dataset.ouid);
    for (const el of $$('#mp-stage .mp-other-stats')) {
      const m = members[el.dataset.suid]; if (!m) continue;
      el.innerHTML = settings.mode === 'blind' ? '<span class="mp-fine">position hidden</span>' : `<span>${fmt(m.depth || 0)}${settings.theme === 'mineillion' ? ' blocks' : 'm'} · ${m.score || 0} pts</span>`;
    }
  }
  function renderGaugePlayers() {
    const box = $('#mp-gauge-players'); if (!box) return;
    if (settings.mode === 'blind') { box.innerHTML = '<p class="mp-fine">positions hidden (Blind)</p>'; return; }
    box.innerHTML = Object.entries(members || {}).sort((a, b) => (b[1].depth || 0) - (a[1].depth || 0))
      .map(([uid, m]) => `<div class="mp-gauge-player">${avatarHTML(uid, m)} ${MPTag.render(m, { small: true })}<b>${fmt(m.depth || 0)}${settings.theme === 'mineillion' ? '' : 'm'}</b></div>`).join('');
  }
  function positionFish(reset) {
    const layer = $('#mp-fish-layer');
    if (!layer || settings.layout !== 'fishhh') return;
    if (settings.mode === 'blind') { layer.innerHTML = '<p class="mp-fine blind-note">BLIND DIVE — the other fish are hidden</p>'; return; }
    const all = Object.entries(members || {}).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
    layer.innerHTML = all.map(([uid, m], i) => `
      <div class="mp-swimmer${uid === me.uid ? ' self' : ''}" data-uid="${esc(uid)}" style="left:${16 + (i * 14) % 58}%">
        ${avatarHTML(uid, m)}${MPTag.render(m, { small: true })}
      </div>`).join('');
  }
  function positionFishLoop() {
    const layer = $('#mp-fish-layer');
    if (!layer || !renderer) return;
    for (const el of layer.querySelectorAll('.mp-swimmer')) {
      const m = members[el.dataset.uid]; if (!m) continue;
      const y = renderer.depthToScreenY(Math.max(0, m.depth || 0));
      el.style.transform = `translateY(${Math.round(y - 30)}px)`;
      el.style.display = y < -80 || y > innerHeight + 80 ? 'none' : '';
    }
  }
  function renderBoard() {
    const box = $('#mp-board'); if (!box) return;
    box.innerHTML = Object.entries(members || {}).filter(([, m]) => !memberIsSpectator(m))
      .sort((a, b) => (b[1].score || 0) - (a[1].score || 0))
      .map(([uid, m], i) => `<span class="mp-board-chip${uid === me.uid ? ' self' : ''}"><b>${i + 1}</b>${esc(m.name || '?')} <i>${m.score || 0}</i></span>`).join('');
  }
  function renderUniSide() {
    const box = $('#mp-uni-players'); if (!box) return;
    const list = Object.entries(members || {}).sort((a, b) => (b[1].score || 0) - (a[1].score || 0));
    box.innerHTML = `<p class="mp-uni-head">UNIVERSAL · ${list.length} DIVING</p>` + list.map(([uid, m], i) => `
      <div class="mp-uni-row${uid === me.uid ? ' self' : ''}"><b>${i + 1}</b>${avatarHTML(uid, m)} ${MPTag.render(m, { small: true })}<span>${fmt(m.depth || 0)}m</span><i>${m.score || 0}</i></div>`).join('');
  }

  // master rAF loop: timer + fish positions
  function startLoop() {
    if (loopOn) return;
    loopOn = true;
    const loop = () => {
      if (!loopOn) return;
      tickTimer();
      if (settings && settings.layout === 'fishhh' && G && G.phase === 'ask') positionFishLoop();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  let lastSec = -1;
  function tickTimer() {
    if (!G || G.phase !== 'ask') return;
    const now = serverNow();
    const reading = now < G.readUntil;
    // keep the input state in sync even when no snapshot arrives
    const inp = $('#mp-answer'), dive = $('#mp-btn-dive');
    const my = members[me.uid] || {};
    const spec = memberIsSpectator(my);
    if (inp) inp.disabled = reading || spec || submitted;
    if (dive) dive.disabled = reading || spec || submitted;
    if (!reading && !spec && !submitted && inp && document.activeElement !== inp && canFocusAnswer()) inp.focus({ preventScroll: true });
    const left = Math.max(0, G.deadline - now);
    const sec = Math.ceil(left / 1000);
    const num = $('#mp-timer-num');
    if (num) num.textContent = reading ? Math.ceil((G.readUntil - now) / 1000) : sec;
    const ring = $('#mp-timer-ring');
    const frac = settings && settings.seconds ? left / (settings.seconds * 1000) : 0;
    if (ring) ring.style.strokeDashoffset = String(157.08 * (1 - (reading ? 1 : Math.max(0, frac))));
    const u = !reading && left <= 5000;
    if (ring) ring.classList.toggle('urgent', u);
    if (num) num.classList.toggle('urgent', u);
    const fill = $('#mp-time-fill'); if (fill) fill.style.width = (reading ? 100 : Math.max(0, frac) * 100) + '%';
    if (!reading && sec !== lastSec && sec <= 5 && sec > 0) { lastSec = sec; Sound.tick(true); if (window.SFX) SFX.event('tick'); }
    if (reading) lastSec = -1;
  }

  // ================= submitting =================
  // Step 3 of the hybrid answer pipeline: database + fuzzy match missed → the
  // secure aiCheck backend re-checks the server DB, the shared AI cache and
  // Groq. The round keeps running while the check is in flight; a late verdict
  // only lands if the round is still open (never scored twice, never unverified).
  let aiChecking = false;
  function submit() {
    const q = curQ();
    if (!G || G.phase !== 'ask' || !q || submitted) return;
    if (serverNow() < G.readUntil) return;
    const inp = $('#mp-answer');
    const val = ((inp && inp.value) || myTyping || '').trim();
    if (!val) return feedback('Type something first!');
    const mc = window.Match.matchContained(q, val); // phrase parity with solo Krillion
    const m = window.Match.matchExact(q, val) || window.Match.match(q, val)
      || (mc ? { answer: mc.answer, contained: true } : null);
    if (!m) {
      const sg = window.Match.suggest(q, val);
      if (sg) feedback(`Did you mean “${sg.label}”? Try that spelling.`);
      else if (window.KAI && settings.aiAnswers !== false) {
        if (aiChecking) { feedback('Still checking your answer…'); return; }
        aiChecking = true;
        feedback('AI is checking your answer…');
        KAI.check({
          scope: mode === 'uni' ? 'uni' : 'party',
          pid: mode === 'uni' ? null : pid,
          qid: (q.id && q.id !== 'inline') ? q.id : null,
          q, // live question object — the Groq call needs its text + examples
          round: { startAt: G.startAt, qIndex: G.qIndex },
          game: mode === 'uni' ? 'uni:' + KAI.hourBucket() : null,
          uid: me.uid, answer: val,
        }).then(v => { aiChecking = false; onAIVerdict(v, q, val); })
          .catch(() => { aiChecking = false; feedback("Couldn't verify that answer — try again."); });
      }
      else {
        if (!tries.includes(val)) { tries.push(val); feedback(`“${val}” isn't on our list. Keep trying!`); }
        else feedback(`Already tried “${val}”.`);
        renderTries(); Sound.wrong();
      }
      return;
    }
    if (settings.dupes === false) {
      const taken = Object.entries(roundCache).some(([uid, r]) => r && r.matched === m.answer.name && uid !== me.uid);
      if (taken) { feedback(`“${m.answer.name}” was taken by someone faster! Pick another.`); Sound.wrong(); return; }
    }
    const pts = m.contained ? window.Match.containedScore(m.answer.score) : m.answer.score;
    writeRound(m.answer, val, (m.label && m.label !== m.answer.name) ? m.label : m.answer.name, pts);
  }
  function onAIVerdict(v, q, val) {
    if (!G || G.phase !== 'ask' || submitted) return; // round moved on — never score late
    if (v.status === 'correct' && v.correct) {
      const a = KAI.answerFor(q, v);
      if (!a) { feedback("Couldn't verify that answer — try again."); return; }
      if (settings.dupes === false) {
        const taken = Object.entries(roundCache).some(([uid, r]) => r && r.matched === a.name && uid !== me.uid);
        if (taken) { feedback(`“${a.name}” was taken by someone faster! Pick another.`); Sound.wrong(); return; }
      }
      KAI.learn(q, v);
      writeRound(a, val, a.name, a.score); // existing scoring engine applies the points
      return;
    }
    if (v.status === 'incorrect' || v.status === 'ai-off') {
      if (!tries.includes(val)) { tries.push(val); feedback(`“${val}” isn't on our list. Keep trying!`); }
      else feedback(`Already tried “${val}”.`);
      renderTries(); Sound.wrong();
      return;
    }
    feedback("Couldn't verify that answer just now — it wasn't scored. Try it again.");
  }
  function writeRound(ans, input, display, ptsOverride) {
    submitted = true; tries = [];
    ref.child('typing/' + me.uid).remove();
    const pts = ptsOverride != null ? ptsOverride : ans.score;
    ref.child('round/' + me.uid).set({ guess: input, matched: ans.name, display, score: pts, ts: serverNow() });
    // Sink NOW — exactly like a solo dive: the deeper your guess, the deeper you
    // go, the moment you submit it (the round keeps running for everyone else;
    // reveal only handles demotion corrections and the streak bonus).
    sinkNow(ans, pts);
    feedback('');
    Sound.correct(pts);
    const t = tierOf(pts);
    if (window.SFX) SFX.event(t.score === 100 ? 'tier100' : t.score === 85 ? 'tier85' : 'correct');
    // One in a Krillion in Mineillion: TNT drops down your shaft and detonates
    if (t.score === 100 && rendererIsMine && settings.tntParty !== false) { MPMine.Mine.tnt('@me'); if (window.SFX) SFX.play('fuse'); }
    toast(`${t.name.toUpperCase()} — “${display}”! Sitting tight for the others…`);
    const inp = $('#mp-answer'); if (inp) inp.value = '';
    refreshOthersTyping();
  }
  // Apply the tier depth + base score to the shared member state right away and
  // animate this player's camera down without waiting for the round snapshot.
  function sinkNow(ans, pts) {
    const t = tierOf(pts);
    const my = Object.assign({}, members[me.uid] || {});
    my.depth = (my.depth || 0) + t.depth;
    my.score = (my.score || 0) + Math.round(pts * (settings.multiplier || 1));
    my.answered = (my.answered || 0) + 1;
    members[me.uid] = my; // local, instant — the write below syncs everyone else
    if (mode === 'party') ref.update({ ['members/' + me.uid + '/score']: my.score, ['members/' + me.uid + '/depth']: my.depth, ['members/' + me.uid + '/answered']: my.answered });
    else ref.child('players/' + me.uid).update({ score: my.score, depth: my.depth });
    syncMyDepth(my.depth); // the descent animation, right now
    if (renderer.zoneIndex) {
      const z = renderer.zoneIndex(my.depth);
      if (z !== curZone) { const first = curZone === -1; curZone = z; if (!first) zoneBanner(); }
    }
  }
  function skip() {
    if (!G || G.phase !== 'ask' || submitted) return;
    submitted = true;
    ref.child('round/' + me.uid).set({ guess: '', matched: null, display: '', score: 0, ts: serverNow(), skip: true });
    Sound.miss();
  }
  function feedback(msg) { const f = $('#mp-feedback'); if (f) { f.textContent = msg; f.classList.toggle('ai-wait', msg === 'AI is checking your answer…'); } }

  // ================= reveal =================
  function demotions() {
    const out = {};
    if (settings.mode !== 'pvp-larp' && settings.mode !== 'pvp-extreme') return out;
    const entries = Object.entries(roundCache).map(([uid, r]) => Object.assign({ uid }, r)).filter(e => e.score > 0).sort((a, b) => a.ts - b.ts);
    for (let i = 1; i < entries.length; i++) {
      const e = entries[i];
      let why = null;
      if (settings.mode === 'pvp-larp') { if (entries.slice(0, i).some(p => p.matched && p.matched === e.matched)) why = 'someone typed your answer first'; }
      else if (entries.slice(0, i).some(p => tierOf(p.score).key === tierOf(e.score).key)) why = 'someone hit that rank first';
      if (why) out[e.uid] = why;
    }
    return out;
  }
  function roundPoints(uid, dem) {
    const r = roundCache[uid]; if (!r || !r.score) return 0;
    let s = r.score;
    if (dem[uid]) s = TIER_DOWN[s] || 10;
    s = Math.round(s * (settings.multiplier || 1));
    return s;
  }
  function renderReveal() {
    const dem = demotions();
    const q = curQ();
    const mineR = roundCache[me.uid] || {};
    // anyone's One in a Krillion gets a TNT down their Mineillion shaft
    if (rendererIsMine && settings.tntParty !== false) {
      const rk = pid + ':' + G.startAt + ':' + G.qIndex;
      for (const [uid, r] of Object.entries(roundCache)) {
        if (r && r.score === 100 && !tntKeys.has(rk + ':' + uid)) { tntKeys.add(rk + ':' + uid); MPMine.Mine.tnt(uid); }
      }
    }
    const myScore = roundPoints(me.uid, dem);
    const myBase = mineR.score ? (dem[me.uid] ? TIER_DOWN[mineR.score] : mineR.score) : 0;
    const myT = myBase ? tierOf(myBase) : null;
    const streak = settings.streak && myStreak > 1 ? ` · 🔥 ×${myStreak}` : '';
    let html = `<div class="mp-reveal">
      <p class="mp-q-no-rev">PROMPT ${G.qIndex + 1}${G.total > 0 ? ' OF ' + G.total : ''} — THE CATCH</p>
      <div class="mp-q-box"><p>${q ? esc(q.q) : ''}</p></div>
      <div class="mp-rev-mid" style="--tc:${myT ? myT.color : '#8aa0b8'}">
        <p class="mp-tier-name">${myT ? myT.name.toUpperCase() : (mineR.skip ? 'SKIPPED' : "TIME'S UP")}</p>
        <p class="mp-rev-ans">${mineR.display ? `“${esc(mineR.display)}”` : '—'}</p>
        <p class="mp-rev-pts"><b>+${myScore} PTS</b> · ${rendererIsMine ? 'dug' : 'sinks'} ${myT ? fmt(myT.depth) : 0}${rendererIsMine ? ' blocks' : 'm'}${streak}</p>
        ${dem[me.uid] && settings.pvpNotices ? `<p class="mp-demoted">▼ DEMOTED — ${esc(dem[me.uid])}</p>` : ''}
      </div>
      <div class="mp-rev-grid">`;
    for (const [uid, m] of Object.entries(members).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0))) {
      const r = roundCache[uid] || {};
      const base = r.score ? (dem[uid] ? TIER_DOWN[r.score] : r.score) : 0;
      const t = base ? tierOf(base) : null;
      html += `<div class="mp-rev-card${uid === me.uid ? ' self' : ''}" style="--tc:${t ? t.color : '#5f7593'}">
        <div class="mp-rev-head">${avatarHTML(uid, m)} ${MPTag.render(m, { small: true })}</div>
        <p class="mp-rev-guess">${r.display ? `“${esc(r.display)}”` : r.skip ? 'skipped' : 'no answer'}</p>
        <p class="mp-rev-tier">${t ? `${t.name.toUpperCase()} · +${roundPoints(uid, dem)}` : '+0'}</p>
        ${dem[uid] && settings.pvpNotices ? `<p class="mp-demoted">▼ ${esc(dem[uid])}</p>` : ''}
      </div>`;
    }
    html += '</div>';
    const auto = (G.autoMs || 0) > 0 ? `next prompt in ${Math.max(0, Math.ceil((G.revealAt + G.autoMs - serverNow()) / 1000))}s` : (amDriver() ? '' : 'waiting for the host…');
    html += `<div class="mp-rev-actions">${amDriver() && !(G.autoMs > 0) ? '<button class="btn" id="mp-rev-next">NEXT ▸</button>' : ''}<span class="mp-fine">${auto}</span></div></div>`;
    $('#mp-stage').innerHTML = html;
    $('#mp-q-no').textContent = `PROMPT ${G.qIndex + 1} RESULTS`;
    if (settings.leaderboard) renderBoard();
    if (mode === 'uni') renderUniSide();
    const nxt = $('#mp-rev-next'); if (nxt) nxt.onclick = () => advanceRound();
    applyMyScore(mineR, dem);
  }
  // Reveal-time corrections only: PvP demotions (points already applied at guess
  // time get trimmed to the demoted tier) and the streak bonus. Depth and base
  // score were applied the moment the answer was submitted (sinkNow).
  function applyMyScore(r, dem) {
    const key = pid + ':' + G.startAt + ':' + G.qIndex;
    if (scoredKeys.has(key)) return;
    scoredKeys.add(key);
    myStreak = r && r.score ? myStreak + 1 : 0;
    let delta = 0;
    if (dem[me.uid] && r.score) {
      const mult = settings.multiplier || 1;
      delta -= Math.round(r.score * mult);                              // un-apply the full-tier points
      delta += Math.round((TIER_DOWN[r.score] || 10) * mult);           // re-apply at the demoted tier
    }
    if (settings.streak && myStreak > 1) delta += 10;
    if (delta !== 0) {
      const my = Object.assign({}, members[me.uid] || {});
      my.score = (my.score || 0) + delta;
      members[me.uid] = my;
      if (mode === 'party') ref.update({ ['members/' + me.uid + '/score']: my.score });
      else ref.child('players/' + me.uid).update({ score: my.score });
      $('#mp-score-val').textContent = my.score;
    }
  }

  // ================= ended =================
  function renderEnded() {
    const key = pid + ':' + G.startAt;
    const fresh = endedSoundKey !== key;
    endedSoundKey = key;
    const list = Object.entries(members).filter(([, m]) => !memberIsSpectator(m)).sort((a, b) => (b[1].score || 0) - (a[1].score || 0));
    const medal = ['🥇', '🥈', '🥉'];
    let html = `<div class="mp-ended"><p class="mp-ended-title">${rendererIsMine ? '⛏ DIG COMPLETE' : 'DIVE COMPLETE'}</p>`;
    if (settings.endScreen !== 'log') {
      html += '<div class="mp-podium">' + list.slice(0, 3).map(([uid, m], i) =>
        `<div class="mp-pod mp-pod${i + 1}"><span class="mp-pod-medal">${medal[i]}</span>${avatarHTML(uid, m)}${MPTag.render(m, {})}<b>${m.score || 0}</b><span class="mp-fine">${fmt(m.depth || 0)}${rendererIsMine ? ' blocks' : 'm'}</span></div>`).join('') + '</div>';
    }
    if (settings.endScreen !== 'podium') {
      html += '<h3 class="mp-set-sec">FINAL STANDINGS</h3><ol class="mp-final-list">' + list.map(([uid, m], i) =>
        `<li><b>${i + 1}</b> ${MPTag.render(m, { small: true })}<span>${fmt(m.depth || 0)}${rendererIsMine ? ' blocks' : 'm'} · ${m.answered || 0} caught</span><i>${m.score || 0}</i></li>`).join('') + '</ol>';
    }
    if (amDriver() && mode === 'party') html += '<div class="mp-rev-actions"><button class="btn" id="mp-again">BACK TO LOBBY ▸</button></div>';
    html += '</div>';
    $('#mp-stage').innerHTML = html;
    const b = $('#mp-again'); if (b) b.onclick = () => hostEnd();
    if (fresh) Sound.finish();
  }

  // ================= chat =================
  let chatKey = null;
  function syncChat() {
    if (!settings) return;
    const key = mode + ':' + pid + ':' + settings.chat;
    if (key === chatKey) return;
    chatKey = key;
    if (mode === 'party' && settings.chat === 'always') MPCore.Chat.bind({ ref: MPCore.db.ref('mp/parties/' + pid + '/chat'), title: 'PARTY CHAT', enabled: true });
    else if (mode === 'uni') MPCore.Chat.bind({ ref: MPCore.db.ref('mp/universal/chat'), title: 'UNIVERSAL CHAT', enabled: true });
    else MPCore.Chat.unbind();
  }

  // ================= wiring =================
  function wire() {
    const bl = $('#mp-back-lobby');
    if (bl) bl.onclick = () => {
      if (mode === 'uni') return leaveUniversal();
      if (MPLobby.party) { MPGame.exit(false); MPLobby.show('lobby'); }
      else exit(true);
    };
    const ul = $('#mp-uni-leave');
    if (ul) ul.onclick = () => leaveUniversal();
  }

  return {
    enterParty, ingestParty, enterUniversal, exit, leaveUniversal, hostStart, hostEnd, wire,
    get state() { return G; }, get mode() { return mode; },
  };
})();
