// Krillion — BOATING GOATING (/boatinggoating)
// Easter-egg multiplayer boat race. Double-click the boat on the title ocean to get here.
// WASD / arrows to steer, dodge octopuses and sharks, catch treasure, survive storms
// (arrow-combo minigame), and keep moving by answering Krillion questions —
// one in a krillion buys you 1000 m of boating. Boat → raft → fish… and then you lose.
window.MPBoat = (function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + (s || 0) * 69069) | 0; h = (h ^ (h >>> 13)) | 0; h = Math.imul(h, 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const { tierOf } = window.Match;
  const TIERS = window.Match.TIERS;
  const DIST_FOR_SCORE = { 10: 150, 30: 350, 60: 600, 85: 750, 100: 1000 };

  // ---------- canvas ----------
  let cv, ctx, W, H, t0 = performance.now();
  const cam = { x: 0, y: 0 };
  const me_ = {
    x: 0, y: 0, vx: 0, vy: 0, face: 1, dist: 800, travelled: 0, state: 'boat',
    stageHp: { boat: 3, raft: 2, fish: 1 },
    question: null, qOpen: false, qTries: [], storm: null, hurtT: 0, dead: false,
    goats: 0, shake: 0, krillEaten: 0, chests: 0, answersLanded: 0,
  };
  const keys = {};
  let entities = [];       // octopus / shark / dolphin / treasure / rock
  let players = new Map(); // other boaters
  let weather = { kind: 'clear', t: 0, next: 25000 + Math.random() * 30000 };
  let particles = [];
  let rainDrops = [];
  let dbRef = null, myRef = null, unsub = null, lastSync = 0, running = true;

  function resize() { W = cv.width = window.innerWidth; H = cv.height = window.innerHeight; }

  // ---------- entity spawning (procedural along the route) ----------
  // the sea gets meaner the further you go: more hazards, faster sharks
  function difficulty() { return clamp(1 + me_.travelled / 6000, 1, 2.2); }
  function spawnEntities() {
    // keep entities in the window ahead of the camera; krill clouds drift in between
    while (entities.length < 16 + Math.floor(difficulty() * 4)) {
      const x = cam.x + W + 200 + Math.random() * 1600;
      const y = 60 + Math.random() * (H - 140);
      const r = Math.random();
      let e;
      if (r < 0.20) e = { kind: 'octo', x, y, vx: 0, vy: 0, hp: 1, r: 26 };
      else if (r < 0.42) e = { kind: 'shark', x, y, vx: -(60 + Math.random() * 80) * difficulty(), vy: 0, r: 24, ph: Math.random() * 9 };
      else if (r < 0.55) e = { kind: 'dolphin', x, y, vx: 120 + Math.random() * 90, vy: 0, r: 22, ph: Math.random() * 9 };
      else if (r < 0.64) e = { kind: 'treasure', x, y, vx: -20, vy: 0, r: 18 };
      else if (r < 0.85) e = { kind: 'krill', x, y, vx: -34, vy: 0, r: 16, n: 3 + Math.floor(Math.random() * 4), ph: Math.random() * 9 };
      else e = { kind: 'rock', x, y, vx: -26, vy: 0, r: 22 + Math.random() * 18 };
      entities.push(e);
    }
    entities = entities.filter(e => e.x > cam.x - 300 && !e.dead);
  }

  // ---------- weather cycle ----------
  function updateWeather(dt) {
    weather.t += dt;
    if (weather.kind !== 'storm' && weather.t > weather.next) { startStorm(); }
    if (weather.kind === 'storm') {
      // storm lasts until the minigame resolves, max 30 s
      if (weather.t > 30000 && !me_.storm) endStorm(false);
    }
    // rain visuals
    if (weather.kind === 'storm' || weather.kind === 'cloudy') {
      for (let i = 0; i < (weather.kind === 'storm' ? 6 : 2); i++) rainDrops.push({ x: Math.random() * (W + 200) - 100, y: -10, v: 500 + Math.random() * 300 });
    }
    rainDrops.forEach(d => { d.x -= dt * 220; d.y += dt * d.v; });
    rainDrops = rainDrops.filter(d => d.y < H + 10);
  }
  function startStorm() {
    weather.kind = 'storm'; weather.t = 0;
    if (window.SFX) { SFX.play('thunder'); SFX.event('storm'); }
    if (!me_.dead) openStormMinigame();
  }
  function endStorm() { weather.kind = 'clear'; weather.t = 0; weather.next = 40000 + Math.random() * 45000; rainDrops.length = 0; }

  // ---------- storm minigame: perfect arrow combos ----------
  function openStormMinigame() {
    const combo = Array.from({ length: 6 }, () => ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'][Math.floor(Math.random() * 4)]);
    me_.storm = { combo, idx: 0, expires: performance.now() + 9000, hits: 0 };
    $('#boat-storm').hidden = false;
    renderStorm();
  }
  function renderStorm() {
    const s = me_.storm;
    const el = $('#boat-storm');
    el.innerHTML = `<h3>⛈ STORM! STEER THROUGH THE WAVES</h3><p class="fine">press the arrows in order — fast!</p>
      <div class="boat-combo">${s.combo.map((k, i) => `<span class="boat-arw${i < s.idx ? ' done' : i === s.idx ? ' now' : ''}">${k.replace('Arrow', '') === 'Up' ? '▲' : k.replace('Arrow', '') === 'Down' ? '▼' : k.replace('Arrow', '') === 'Left' ? '◂' : '▸'}</span>`).join('')}</div>
      <p class="fine" id="boat-storm-note">${s.combo.length - s.idx} to go</p>`;
  }
  function stormKey(e) {
    const s = me_.storm; if (!s) return false;
    if (e.key === s.combo[s.idx]) {
      s.idx++; s.hits++;
      if (window.SFX) SFX.event('key');
      if (s.idx >= s.combo.length) { resolveStorm(true); return true; }
      renderStorm();
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      if (window.SFX) SFX.event('wrong');
      resolveStorm(false);
    }
    return true;
  }
  function resolveStorm(won) {
    const s = me_.storm; me_.storm = null;
    $('#boat-storm').hidden = true;
    endStorm();
    if (won) {
      toast('You steered through the storm!');
      me_.dist += 100; // bonus
      if (window.SFX) SFX.event('accept');
    } else {
      // failed the combo: you must land a Rare (600 m+) answer NOW or the boat is wrecked
      toast('The storm batters your boat — land a Rare (600m+) answer!');
      openQuestion(true);
    }
  }

  // ---------- krillion questions power your distance ----------
  const QS = () => (window.KRILLION && KRILLION.questions) || [];
  function pickQuestion() {
    const pool = QS();
    if (!pool.length) return null;
    const q = pool[Math.floor(Math.random() * pool.length)];
    return { id: q.id, q: q.q, a: q.a };
  }
  function resolveQ(ref) {
    const pool = QS();
    return pool.find(q => q.id === ref.id) || null;
  }
  function openQuestion(stormAfter) {
    const ref = pickQuestion(); if (!ref) return;
    me_.qOpen = true; me_.question = ref; me_.questionStorm = !!stormAfter; me_.qTries = [];
    $('#boat-question').hidden = false;
    const full = resolveQ(ref);
    $('#boat-q-text').textContent = ref.q;
    $('#boat-q-cat').textContent = full ? (full.cat || 'General').toUpperCase() + ' · ' + (full.diff || 'medium').toUpperCase() : '';
    const tr = $('#boat-q-tried'); tr.hidden = true; tr.innerHTML = '';
    const inp = $('#boat-q-input'); inp.value = ''; inp.disabled = false;
    $('#boat-q-note').textContent = stormAfter ? 'STORM DAMAGE — need 600 m+ (Rare or rarer) to save the boat' : 'answer to fill your distance meter';
    setTimeout(() => inp.focus(), 40);
    if (window.SFX) SFX.event('question');
  }
  function renderQTries() {
    const tr = $('#boat-q-tried'); if (!tr) return;
    tr.hidden = !me_.qTries.length;
    tr.innerHTML = me_.qTries.slice(-6).map(t => `<li>${esc(t)}</li>`).join('');
  }
  function tryAnswer() {
    const inp = $('#boat-q-input');
    const q = me_.question && resolveQ(me_.question);
    const val = inp.value.trim();
    if (!q || !val) return;
    const m = window.Match.matchExact(q, val) || window.Match.match(q, val) || window.Match.matchContained(q, val);
    if (!m) {
      // Step 3 of the hybrid answer pipeline: Groq (client-side) checks unfamiliar answers
      if (window.KAI) {
        if (me_.aiChecking) { $('#boat-q-note').textContent = 'Still checking your answer…'; return; }
        me_.aiChecking = true;
        $('#boat-q-note').textContent = 'AI is checking your answer…';
        KAI.check({ scope: 'boat', qid: q.id, q, game: 'boat:' + KAI.hourBucket(), uid: (window.MPCore && MPCore.me.uid) || KAI.uid(), answer: val })
          .then(v => { me_.aiChecking = false; onBoatAI(v, q, val); })
          .catch(() => { me_.aiChecking = false; $('#boat-q-note').textContent = "Couldn't verify that answer — try again."; });
      } else {
        if (!me_.qTries.includes(val)) me_.qTries.push(val);
        renderQTries();
        $('#boat-q-note').textContent = `"${val}" isn't on the list — try again!`;
        if (window.SFX) SFX.event('wrong');
      }
      return;
    }
    landAnswer(m.answer, val);
  }
  function onBoatAI(v, q, val) {
    if (!me_.question || !me_.qOpen) return; // the question closed — never score late
    if (v.status === 'correct' && v.correct) {
      const a = KAI.answerFor(q, v);
      if (!a) { $('#boat-q-note').textContent = "Couldn't verify that answer — try again."; return; }
      KAI.learn(q, v);
      landAnswer(a, val);
      return;
    }
    if (v.status === 'incorrect' || v.status === 'ai-off') {
      if (!me_.qTries.includes(val)) me_.qTries.push(val);
      renderQTries();
      $('#boat-q-note').textContent = `"${val}" isn't on the list — try again!`; if (window.SFX) SFX.event('wrong'); return;
    }
    $('#boat-q-note').textContent = "Couldn't verify that answer just now — try it again.";
  }
  function landAnswer(ans, val) {
    const t = tierOf(ans.score);
    const gain = DIST_FOR_SCORE[ans.score] || 150;
    me_.dist += gain; me_.qOpen = false; me_.answersLanded++;
    $('#boat-question').hidden = true;
    toast(`${t.name.toUpperCase()} — ${ans.name} (+${gain} m)`);
    if (window.SFX) SFX.event(ans.score === 100 ? 'tier100' : ans.score === 85 ? 'tier85' : 'correct');
    if (window.SFX && ans.score === 100) SFX.play('levelup');
    // the sea celebrates: splash of sparks around the boat
    for (let i = 0; i < (ans.score >= 60 ? 26 : 12); i++) particles.push({ x: me_.x - me_.face * 20, y: me_.y - 14, vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 120, life: 0.9 + Math.random() * 0.5, col: t.color });
    // One in a Krillion: a goat of legend joins the crew
    if (ans.score === 100 && me_.state === 'boat' && me_.goats < 8) { me_.goats++; toast(`A GOAT OF LEGEND BOARDS THE SHIP (${me_.goats} aboard)`); }
    // failed storm + sub-600 m answer = the boat is wrecked
    if (me_.questionStorm && gain < 600) { me_.questionStorm = false; damage('The storm wrecked your boat'); }
    else me_.questionStorm = false;
  }

  // ---------- boat stages ----------
  const STAGES = ['boat', 'raft', 'fish'];
  function damage(reason) {
    if (me_.dead) return;
    me_.hurtT = 1; me_.shake = 0.8;
    const i = STAGES.indexOf(me_.state);
    if (window.SFX) SFX.event('boatHit');
    // impact splash
    for (let k = 0; k < 14; k++) particles.push({ x: me_.x, y: me_.y + 8, vx: (Math.random() - 0.5) * 200, vy: -40 - Math.random() * 100, life: 0.7, col: '#cfe4f5' });
    if (i >= STAGES.length - 1) { // at fish and hit → you lose
      me_.dead = true;
      showGameOver(reason);
      if (window.SFX) SFX.event('fail');
      return;
    }
    me_.state = STAGES[i + 1];
    if (me_.goats > 0) { toast(reason + ` — and ${me_.goats === 1 ? 'your goat bailed' : me_.goats + ' goats bailed'}!`); me_.goats = 0; }
    else toast(reason + ' — you are now on a ' + (me_.state === 'raft' ? 'RAFT' : 'FISH. Your own two fins.'));
  }
  // ---------- game over: stats + personal best (stays in this browser) ----------
  const BEST_KEY = 'krillion.boat.best';
  function best() { try { return JSON.parse(localStorage.getItem(BEST_KEY) || 'null') || { travelled: 0 }; } catch (e) { return { travelled: 0 }; } }
  function showGameOver(reason) {
    const b = best();
    const record = me_.travelled > (b.travelled || 0);
    if (record) { b.travelled = Math.round(me_.travelled); b.state = me_.state; try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) {} }
    $('#boat-over').hidden = false;
    $('#boat-over-text').innerHTML = `💀 YOU LOST<br><span>${esc(reason || 'the sea claimed you')}</span><br>travelled <b>${fmt(me_.travelled)} m</b>${record ? ' · <b style="color:#9ef9a6">NEW PERSONAL BEST</b>' : ` · best ${fmt(b.travelled || 0)} m`}<br><span class="fine">${me_.answersLanded} answer${me_.answersLanded === 1 ? '' : 's'} landed · ${me_.krillEaten} krill eaten · ${me_.chests} chest${me_.chests === 1 ? '' : 's'} raised · ${me_.goats} goat${me_.goats === 1 ? '' : 's'} lost to the sea</span>`;
  }
  function restart() {
    me_.x = 0; me_.y = H / 2; me_.vx = 0; me_.vy = 0; me_.dist = 800; me_.travelled = 0;
    me_.state = 'boat'; me_.dead = false; me_.qOpen = false; me_.storm = null; me_.qTries = [];
    me_.goats = 0; me_.shake = 0; me_.krillEaten = 0; me_.chests = 0; me_.answersLanded = 0;
    entities = []; particles = [];
    $('#boat-over').hidden = true;
    endStorm();
    if (window.SFX) SFX.event('start');
  }

  // ---------- multiplayer ----------
  function joinMP() {
    if (!window.firebase || !MPCore.me) return;
    dbRef = MPCore.db.ref('mp/boating');
    myRef = dbRef.child('players/' + MPCore.me.uid);
    myRef.onDisconnect().remove();
    myRef.set({ name: MPCore.me.name || 'Boater', fish: MPCore.me.fish, tag: MPCore.me.tag, x: 0, y: 0, dist: 800, travelled: 0, state: 'boat', goats: 0, ts: Date.now() });
    MPCore.setStatus('Boating');
    const cb = snap => {
      players = new Map();
      snap.forEach(ch => { const v = ch.val(); if (ch.key !== MPCore.me.uid) players.set(ch.key, v); });
      renderStandings();
    };
    dbRef.child('players').on('value', cb);
    unsub = () => dbRef.child('players').off('value', cb);
  }
  function syncMP() {
    if (!myRef || Date.now() - lastSync < 400) return;
    lastSync = Date.now();
    myRef.update({ name: MPCore.me.name, x: Math.round(me_.x), y: Math.round(me_.y), dist: Math.round(me_.dist), travelled: Math.round(me_.travelled), state: me_.state, goats: me_.goats, ts: Date.now() }).catch(() => {});
  }
  function renderStandings() {
    const box = $('#boat-standings');
    if (!box) return;
    const list = [...players.entries()].map(([uid, p]) => ({ uid, p }));
    list.push({ uid: 'me', p: { name: MPCore.me.name, travelled: me_.travelled, state: me_.state } });
    list.sort((a, b) => (b.p.travelled || 0) - (a.p.travelled || 0));
    box.innerHTML = '<h3>⛵ RACE</h3>' + list.map((r, i) =>
      `<div class="boat-row${r.uid === 'me' ? ' self' : ''}"><b>${i + 1}</b> ${esc(r.p.name || '?')}${r.p.goats ? ` <span title="goats aboard">🐐${r.p.goats}</span>` : ''}<span>${fmt(r.p.travelled || 0)} m</span></div>`).join('');
  }

  // ---------- drawing ----------
  function waterTile() {
    ctx.fillStyle = '#1b4c6b';
    ctx.fillRect(0, 0, W, H);
    const tile = 48;
    const ox = -((cam.x * 0.7) % tile), oy = -((cam.y * 0.4) % tile);
    ctx.fillStyle = '#215a7c';
    for (let y = oy - tile; y < H + tile; y += tile) {
      for (let x = ox - tile; x < W + tile; x += tile) {
        if (hash(Math.floor((x + cam.x * 0.7) / tile), Math.floor((y + cam.y * 0.4) / tile), 5) > 0.6) ctx.fillRect(x, y, tile, tile);
      }
    }
    // wave stripes
    const wq = Math.floor(performance.now() / 500);
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    for (let i = 0; i < 12; i++) {
      const wx = ((i * 240 - cam.x * 0.5) % (W + 240) + W + 240) % (W + 240) - 120;
      const wy = (hash(i, wq % 7, 8) * H) | 0;
      ctx.fillRect(wx, wy, 90 + hash(i, 1, 9) * 80, 3);
    }
  }
  function drawEntity(e) {
    const sx = e.x - cam.x, sy = e.y - cam.y;
    if (sx < -80 || sx > W + 80 || sy < -80 || sy > H + 80) return;
    ctx.imageSmoothingEnabled = false;
    if (e.kind === 'octo') { drawSpriteSafe('octo', sx, sy, 44, 44); }
    else if (e.kind === 'shark') {
      drawShark(sx, sy + Math.sin(performance.now() / 300 + e.ph) * 4);
    }
    else if (e.kind === 'dolphin') {
      drawDolphin(sx, sy - Math.abs(Math.sin(performance.now() / 260 + e.ph)) * 26);
    }
    else if (e.kind === 'treasure') {
      const bob = Math.sin(performance.now() / 400 + (e.ph || (e.ph = Math.random() * 9))) * 3;
      ctx.fillStyle = '#8a5a1e'; ctx.fillRect(sx - 14, sy - 10 + bob, 28, 18);
      ctx.fillStyle = '#f3cd66'; ctx.fillRect(sx - 14, sy - 12 + bob, 28, 5); ctx.fillRect(sx - 4, sy - 4 + bob, 8, 8);
      ctx.fillStyle = 'rgba(243,205,102,.14)'; ctx.fillRect(sx - 20, sy - 16 + bob, 40, 30);
    } else if (e.kind === 'krill') { // a drifting cloud of krill
      ctx.fillStyle = '#ffb7d5';
      for (let i = 0; i < e.n; i++) {
        const a = (performance.now() / 700 + e.ph + i * 1.3);
        const kx = sx + Math.cos(a) * (10 + i * 2.5), ky = sy + Math.sin(a * 1.3) * 7;
        ctx.fillRect(kx - 1, ky - 1, 3, 2);
        ctx.fillRect(kx + 2, ky - 2, 1, 1);
      }
    } else { // rock
      ctx.fillStyle = '#3c4450'; ctx.fillRect(sx - e.r, sy - e.r * 0.7, e.r * 2, e.r * 1.4);
      ctx.fillStyle = '#556070'; ctx.fillRect(sx - e.r * 0.6, sy - e.r, e.r * 1.2, e.r * 0.8);
    }
    ctx.imageSmoothingEnabled = true;
  }
  function drawSpriteSafe(name, x, y, w, h, flip) {
    if (window.Ocean && Ocean.sprite) {
      const s = Ocean.sprite(name);
      ctx.drawImage(flip ? s.f : s.c, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
      return;
    }
    ctx.fillStyle = '#e6554e'; ctx.fillRect(x - w / 2, y - h / 2, w, h);
  }
  function drawShark(x, y) {
    ctx.fillStyle = '#5f7590'; ctx.fillRect(x - 26, y - 6, 52, 12);
    ctx.fillRect(x - 8, y - 14, 16, 8);
    ctx.fillStyle = '#c9d6e4'; ctx.fillRect(x - 26, y + 2, 52, 4);
    ctx.fillStyle = '#0b1d36'; ctx.fillRect(x + 18, y - 4, 3, 3);
    ctx.fillStyle = '#7d93ab'; ctx.fillRect(x - 34, y + Math.sin(performance.now() / 150) * 3 - 8, 8, 16);
  }
  function drawDolphin(x, y) {
    ctx.fillStyle = '#7fa8c9'; ctx.fillRect(x - 22, y - 6, 44, 12);
    ctx.fillRect(x - 2, y - 12, 12, 7);
    ctx.fillRect(x - 6, y + 5, 10, 7);
    ctx.fillStyle = '#cfe4f5'; ctx.fillRect(x - 22, y + 1, 44, 4);
    ctx.fillStyle = '#0b1d36'; ctx.fillRect(x + 14, y - 3, 3, 3);
  }
  function drawGoat(x, y, s, bob) {
    // tiny pixel goat standing on deck (s = scale)
    const px = (dx, dy, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x + dx * s, y + dy * s + bob, w * s, h * s); };
    px(-3, -7, 6, 5, '#e8e3da');   // head
    px(-4, -6, 2, 2, '#e8e3da');   // ear
    px(1, -8, 2, 3, '#cfc9be');    // horn
    px(-2, -5, 1, 1, '#0b1d36');   // eye
    px(-2, -2, 4, 4, '#e8e3da');   // body
    px(-2, 2, 1, 3, '#cfc9be');    // legs
    px(1, 2, 1, 3, '#cfc9be');
  }
  function drawMe() {
    const sx = W / 2, sy = me_.y - cam.y;
    ctx.imageSmoothingEnabled = false;
    if (me_.hurtT > 0 && Math.floor(performance.now() / 90) % 2 === 0) { ctx.globalAlpha = 0.4; }
    if (me_.state === 'boat') { drawSpriteSafe('boat', sx, sy, 76, 42); }
    else if (me_.state === 'raft') {
      ctx.fillStyle = '#8a5a1e'; ctx.fillRect(sx - 26, sy - 8, 52, 14);
      ctx.fillStyle = '#6a4416'; ctx.fillRect(sx - 26, sy + 2, 52, 4);
      ctx.fillStyle = '#f0607a'; ctx.fillRect(sx - 6, sy - 22, 12, 14); // you, clinging on
    } else { // fish — your own two fins
      drawSpriteSafe('fish2', sx, sy + Math.sin(performance.now() / 300) * 2, 40, 28);
    }
    ctx.globalAlpha = 1;
    // the goat crew rides along (each one nudges the boat a little faster)
    if (me_.goats > 0 && me_.state === 'boat') {
      for (let i = 0; i < me_.goats; i++) {
        const gx = sx - 18 + (i % 4) * 11, gy = sy - 24 - Math.floor(i / 4) * 7;
        drawGoat(gx, gy, 1, Math.sin(performance.now() / 260 + i) * 1.5);
      }
    }
    // wake
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    for (let i = 0; i < 5; i++) ctx.fillRect(sx - 44 - i * 10, sy + 8 + Math.sin(performance.now() / 200 + i) * 3, 6, 2);
    ctx.imageSmoothingEnabled = true;
  }
  function drawOthers() {
    ctx.imageSmoothingEnabled = false;
    for (const [uid, p] of players) {
      const sx = (p.x || 0) - cam.x, sy = (p.y || 0) - cam.y;
      if (sx < -60 || sx > W + 60) continue;
      if (p.state === 'boat') drawSpriteSafe('boat', sx, sy, 76, 42);
      else if (p.state === 'raft') { ctx.fillStyle = '#8a5a1e'; ctx.fillRect(sx - 26, sy - 8, 52, 14); }
      else drawSpriteSafe('fish2', sx, sy, 40, 28);
      // nametag
      const tag = p.tag || {};
      const c1 = /^#[0-9a-fA-F]{6}$/.test(tag.c1 || '') ? tag.c1 : '#9ff3f7';
      ctx.imageSmoothingEnabled = true;
      ctx.font = '700 12px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      const nm = p.name || '?';
      const tw = ctx.measureText(nm).width + 10;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(sx - tw / 2, sy - 40, tw, 15);
      ctx.fillStyle = c1; ctx.fillText(nm, sx, sy - 29);
      ctx.textAlign = 'start';
      ctx.imageSmoothingEnabled = false;
    }
    ctx.imageSmoothingEnabled = true;
  }
  function drawWeather() {
    if (weather.kind === 'storm') {
      ctx.fillStyle = 'rgba(10,16,34,.45)'; ctx.fillRect(0, 0, W, H);
      if (Math.random() < 0.008) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(Math.random() * W, 0, 3, H); if (window.SFX) SFX.play('thunder', 0.4); }
    } else if (weather.kind === 'cloudy') { ctx.fillStyle = 'rgba(20,30,50,.22)'; ctx.fillRect(0, 0, W, H); }
    ctx.strokeStyle = 'rgba(180,220,255,.7)';
    ctx.beginPath();
    for (const d of rainDrops) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - 6, d.y + 14); }
    ctx.stroke();
    // particles: sparks / splashes (world space)
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.col || '#f3cd66';
      ctx.fillRect(p.x - cam.x - 1, p.y - cam.y - 1, 3, 3);
    }
    ctx.globalAlpha = 1;
  }
  function drawHud() {
    // distance meter
    const pct = clamp(me_.dist / 1500, 0, 1);
    $('#boat-dist-fill').style.width = (pct * 100) + '%';
    $('#boat-dist-num').textContent = fmt(me_.dist) + ' m';
    $('#boat-travel-num').textContent = fmt(me_.travelled) + ' m';
    const st = { boat: '⛵ BOAT', raft: '🪵 RAFT', fish: '🐟 JUST A FISH' };
    $('#boat-state').textContent = (st[me_.state] || st.boat) + (me_.goats ? ` · 🐐${me_.goats}` : '');
    $('#boat-state').className = 'boat-state ' + me_.state;
  }

  // ---------- update ----------
  function update(dt) {
    if (me_.dead) return;
    // storm minigame timing
    if (me_.storm && performance.now() > me_.storm.expires) resolveStorm(false);
    // input
    const up = keys.ArrowUp || keys.KeyW, down = keys.ArrowDown || keys.KeyS;
    const left = keys.ArrowLeft || keys.KeyA, right = keys.ArrowRight || keys.KeyD;
    const canMove = !me_.qOpen && !me_.storm;
    const goatBoost = 1 + Math.min(me_.goats, 8) * 0.06; // every goat = +6% speed
    const acc = (me_.state === 'fish' ? 300 : me_.state === 'raft' ? 220 : 300) * goatBoost;
    const maxV = (me_.state === 'fish' ? 240 : me_.state === 'raft' ? 190 : 280) * goatBoost;
    if (canMove) {
      if (up) me_.vy -= acc * dt;
      if (down) me_.vy += acc * dt;
      if (left) { me_.vx -= acc * dt; me_.face = -1; }
      if (right) { me_.vx += acc * dt; me_.face = 1; }
      if (!up && !down) me_.vy *= Math.pow(0.2, dt);
      if (!left && !right) me_.vx *= Math.pow(0.2, dt);
    } else { me_.vx *= Math.pow(0.2, dt); me_.vy *= Math.pow(0.2, dt); }
    // current pushes you forward slowly even idle
    me_.vx += 26 * dt;
    me_.vx = clamp(me_.vx, -maxV, maxV); me_.vy = clamp(me_.vy, -maxV, maxV);
    const moving = Math.abs(me_.vx) + Math.abs(me_.vy);
    // burning distance: moving costs the meter; storms cost extra
    const burn = (moving * 0.16 + (weather.kind === 'storm' ? 10 : 2)) * dt;
    const progress = Math.max(0, me_.vx) * dt * 0.5;
    me_.travelled += Math.max(progress, 0);
    if (me_.dist > 0) me_.dist = Math.max(0, me_.dist - burn * (me_.state === 'fish' ? 0.5 : 1) - progress * 0.2);
    if (me_.dist <= 0 && !me_.qOpen && !me_.storm) openQuestion(false); // out of distance: answer!
    if (me_.dist > 0 && moving > 40 && window.SFX && Math.random() < dt * 1.2) SFX.event('boatMove');
    // move
    me_.x += me_.vx * dt; me_.y += me_.vy * dt;
    me_.y = clamp(me_.y, 50, H - 50);
    cam.x = me_.x - W / 2; cam.y = me_.y - H / 2; cam.y = clamp(cam.y, -120, 120);
    // entities
    spawnEntities();
    for (const e of entities) {
      e.x += (e.vx || 0) * dt * (weather.kind === 'storm' ? 2 : 1);
      if (e.kind === 'octo') { // the octopus lazily homes in on you
        e.vx = lerp(e.vx || 0, (me_.x - e.x) * 0.5, dt * 0.7); e.vy = lerp(e.vy || 0, (me_.y - e.y) * 0.5, dt * 0.7);
        e.x += 0; e.y += (e.vy || 0) * dt;
      }
      if (e.kind === 'shark') e.y += Math.sin(performance.now() / 400 + (e.ph || 0)) * 18 * dt;
      if (e.kind === 'treasure' && !e.ph) e.ph = Math.random() * 9;
      // collisions
      const dx = e.x - me_.x, dy = e.y - me_.y;
      const rr = (e.r || 20) + 26;
      if (dx * dx + dy * dy < rr * rr && me_.hurtT <= 0) {
        if (e.kind === 'octo' || e.kind === 'shark') { damage(e.kind === 'octo' ? 'An octopus got you' : 'A shark rammed you'); e.dead = true; }
        else if (e.kind === 'rock') { damage('You crashed into a rock'); e.dead = true; }
        else if (e.kind === 'treasure') {
          e.dead = true; me_.dist += 200; me_.chests++;
          for (let k = 0; k < 10; k++) particles.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 120, vy: -50 - Math.random() * 80, life: 0.8, col: '#f3cd66' });
          if (me_.state === 'boat' && me_.goats < 8) { me_.goats++; toast(`TREASURE! +200 m · a goat climbs aboard (${me_.goats} now)`); }
          else toast(' TREASURE! +200 m');
          if (window.SFX) SFX.event('treasure');
        }
        else if (e.kind === 'dolphin') { me_.dist += 40; toast('A dolphin shows the way! +40 m'); }
        else if (e.kind === 'krill') {
          e.dead = true; me_.dist += 15; me_.krillEaten += e.n || 1;
          for (let k = 0; k < 5; k++) particles.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 60, vy: -30 - Math.random() * 40, life: 0.5, col: '#ffb7d5' });
          if (window.SFX) SFX.event('blip');
        }
      }
    }
    me_.hurtT = Math.max(0, me_.hurtT - dt);
    me_.shake = Math.max(0, me_.shake - dt * 2.2);
    // particles live in world space
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    updateWeather(dt);
    syncMP();
    // standalone drawings
    drawHud();
  }

  // ---------- loop ----------
  let lastT = performance.now();
  function frame() {
    if (!running) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    update(dt);
    ctx.save();
    // screen shake on damage
    if (me_.shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * me_.shake * 10), Math.round((Math.random() - 0.5) * me_.shake * 8));
    ctx.imageSmoothingEnabled = false;
    waterTile();
    for (const e of entities) drawEntity(e);
    drawOthers();
    drawMe();
    drawWeather();
    ctx.restore();
    requestAnimationFrame(frame);
  }

  // ---------- boot ----------
  function toast(msg) { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function boot(canvas) {
    cv = canvas; ctx = cv.getContext('2d'); resize();
    window.addEventListener('resize', resize);
    me_.y = window.innerHeight / 2;
    // controls
    window.addEventListener('keydown', e => {
      const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
      if (typing) { if (me_.storm && stormKey(e)) return; if (e.key === 'Enter') tryAnswer(); return; } // never steal keys from the question box
      keys[e.code] = true;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (me_.storm && stormKey(e)) return;
      if (me_.qOpen && e.code === 'Enter') tryAnswer();
    });
    window.addEventListener('keyup', e => { keys[e.code] = false; });
    $('#boat-q-go').onclick = tryAnswer;
    $('#boat-q-input').addEventListener('keydown', e => { if (e.key === 'Enter') tryAnswer(); if (window.SFX) SFX.event('key'); });
    $('#boat-again').onclick = restart;
    $('#boat-quit').onclick = () => { running = false; if (myRef) myRef.remove(); location.href = '../index.html'; };
    $('#boat-help-btn').onclick = () => $('#boat-help').classList.toggle('open');
    // test hooks (same spirit as the main game's __krillion)
    window.__boat = { get me() { return me_; }, startStorm, openQuestion, tryAnswer, damage, weather: () => weather };
    // multiplayer + identity
    if (window.MPCore && window.firebase) {
      MPCore.init(() => { if (MPCore.me) joinMP(); });
      if (!MPCore.me) { /* guests still single-player */ }
    }
    requestAnimationFrame(frame);
    setInterval(renderStandings, 2000);
  }
  return { boot };
})();
