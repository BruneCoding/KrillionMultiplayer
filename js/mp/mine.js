// Krillion Multiplayer — MINEILLION theme (v3).
// A real Minecraft world, rendered entirely from the bundled texture packs
// (assets/mc = BLOCKS 8X8, assets/bloxd = bloxd.io, host's choice).
// Procedural generation: mountains, lakes, trees, caves, ores, aquifers,
// wandering cows / pigs / sheep, skeletons lurking in the deep, a full
// day-night cycle with ambient light and torch glow.
// Digging carves real holes; a One-in-a-Krillion drops TNT down your shaft
// and detonates it with the pack's explosion animation.
window.MPMine = (function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + (s || 0) * 69069) | 0; h = (h ^ (h >>> 13)) | 0; h = Math.imul(h, 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  // smooth value noise (hash-interpolated)
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const sm = t => t * t * (3 - 2 * t);
    const u = sm(xf), v = sm(yf);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  const ZONES = [
    { from: 0, name: 'Grass Level', color: '#7dc95e' },
    { from: 5, name: 'Dirt', color: '#9b6b47' },
    { from: 30, name: 'Stone', color: '#8f8f8f' },
    { from: 300, name: 'Coal Depth', color: '#6f6f6f' },
    { from: 600, name: 'Iron Range', color: '#d8a877' },
    { from: 900, name: 'Deepslate', color: '#4c4c52' },
    { from: 1600, name: 'Gold Ravines', color: '#f3cd66' },
    { from: 2200, name: 'Deep Dark', color: '#1d3a3a' },
    { from: 3000, name: 'Redstone Caves', color: '#c33b32' },
    { from: 4200, name: 'Diamond Level', color: '#5cdcd8' },
    { from: 5600, name: 'Bedrock Brink', color: '#3a3a3a' },
    { from: 6950, name: 'Bedrock', color: '#222222' },
  ];
  const zoneIndex = m => { let i = 0; ZONES.forEach((z, k) => { if (m >= z.from) i = k; }); return i; };

  const BM = 14; // metres per block row

  // ---- ores: which texture at which depth ----
  const ORES = [
    { id: 'coal_ore', d: 'deepslate_coal_ore', min: 40, max: 5000, w: 1.4 },
    { id: 'copper_ore', d: 'deepslate_copper_ore', min: 30, max: 800, w: 0.7 },
    { id: 'iron_ore', d: 'deepslate_iron_ore', min: 60, max: 3000, w: 0.65 },
    { id: 'gold_ore', d: 'deepslate_gold_ore', min: 900, max: 5000, w: 0.5 },
    { id: 'redstone_ore', d: 'deepslate_redstone_ore', min: 1200, max: 6000, w: 0.5 },
    { id: 'lapis_ore', d: 'deepslate_lapis_ore', min: 800, max: 4000, w: 0.35 },
    { id: 'diamond_ore', d: 'deepslate_diamond_ore', min: 1800, max: 6500, w: 0.3 },
    { id: 'emerald_ore', d: 'deepslate_emerald_ore', min: 2000, max: 5500, w: 0.12 },
    { id: 'nether_gold_ore', d: 'nether_gold_ore', min: 4800, max: 6900, w: 0.2 },
  ];

  // ---- state ----
  const O = { canvas: null, ctx: null, view: 'title', topM: -9999, camM: 0, depthM: 0, anim: null, reduced: false, W: 0, H: 0, ppm: 2, t0: performance.now(), shake: 0 };
  let onDepthCb = null;
  const dug = new Set();            // "col:row" carved cells
  const members = new Map();        // uid -> {lane01, depth, head, name, c1}
  const tnts = [];                  // falling TNT + explosions
  const digFx = [];                 // rubble particles
  let lastDigRow = -1, digSndAt = 0, pickSwing = 0;

  function resize() {
    if (!O.canvas) return;
    O.W = window.innerWidth; O.H = window.innerHeight;
    O.canvas.width = O.W; O.canvas.height = O.H;
    O.ppm = O.H / 420;
  }
  function viewTop() {
    if (O.view === 'game') return -(O.H * (window.innerWidth < 700 ? 0.24 : 0.30)) / O.ppm;
    if (O.view === 'menu') return -(O.H * 0.12) / O.ppm;
    return -(O.H * 0.5) / O.ppm;
  }
  const colsVisible = () => Math.max(6, Math.ceil(O.W / (BM * O.ppm)) + 1);
  const laneCol = uid => uid === '@me' ? Math.floor(colsVisible() * 0.5) : Math.floor(colsVisible() * (0.15 + 0.7 * hash01(uid)));
  function hash01(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; }

  // ================= world generation =================
  function elevation(col) { // blocks above ( + ) / below ( - ) the grass line
    const big = vnoise(col * 0.045, 7, 11) - 0.5;      // rolling hills
    const small = vnoise(col * 0.16, 3, 12) - 0.5;      // bumps
    const ridge = Math.abs(vnoise(col * 0.03, 17, 13) - 0.5) * 2; // mountains
    let e = big * 9 + small * 2.2;
    if (ridge > 0.62) e += (ridge - 0.62) * 46; // occasional peaks
    return e;
  }
  const surfaceRow = col => -Math.round(elevation(col));
  function treeAt(col) { // returns trunk height or 0
    const e = elevation(col);
    if (e < 0.4 || e > 14) return 0;
    if (hash(col, 1, 21) > 0.085) return 0;
    return 3 + Math.floor(hash(col, 2, 22) * 3); // 3..5
  }
  function caveAt(col, row) {
    if (row < 3) return false;
    const n = vnoise(col * 0.10, row * 0.13, 31) * 0.7 + vnoise(col * 0.23, row * 0.27, 32) * 0.3;
    const openness = clamp((row - 3) / 14, 0, 1) * 0.09;
    return n > 0.74 - openness;
  }
  function aquifer(col, row) { // water pocket inside caves
    if (!caveAt(col, row)) return false;
    return hash(col, row, 41) < 0.07 && vnoise(col * 0.2, row * 0.2, 42) > 0.5;
  }
  function blockName(col, row) {
    const sr = surfaceRow(col);
    if (row < sr) {
      // above ground: tree, water or air
      const th = treeAt(col);
      if (th > 0) {
        const trunkTop = sr - th;
        if (row >= trunkTop) return 'oak_log';
        const leafTop = trunkTop - 2;
        if (row >= leafTop - 1 && row <= trunkTop + 1) {
          // leaf blob around the trunk top
          for (let dx = -2; dx <= 2; dx++) {
            if (col + dx < 0) continue;
            const l = treeAt(col + dx); if (!l) continue;
            const tt = surfaceRow(col + dx) - l;
            if (row >= tt - 3 && row <= tt + 1 && Math.abs(dx) <= (row <= tt - 2 ? 2 : 1)) return hash(col + dx, row, 51) < 0.12 ? 'oak_log' : 'oak_leaves';
          }
        }
      }
      return null; // air above the ground (tree handled above)
    }
    // lake: dip below the grass line fills with water down to the surface
    if (elevation(col) < -0.6 && row >= sr && row < 0) return 'water_still';
    if (row === sr) {
      const e = elevation(col);
      if (e < -0.6) return hash(col, 0, 55) < 0.5 ? 'sand' : 'gravel';   // lake bed
      if (e > 9) return 'grass_block_snow';                              // snowy peak
      if (e > 6) return 'stone';                                          // rocky high ground
      return 'grass_block_top';
    }
    if (row === sr + 1 || row === sr + 2 || row === sr + 3) return elevation(col) > 6 ? 'stone' : 'dirt';
    if (caveAt(col, row)) return null;                                    // cave air
    if (row > 480) return hash(col, row, 61) < 0.9 - clamp((row - 480) / 130, 0, 0.85) ? 'bedrock' : 'deepslate';
    if (row > 62) { // deepslate layer + deep ores
      for (const o of ORES) {
        if (row * BM < o.min || row * BM > o.max) continue;
        if (hash(col * 3 + 1, row, o.id.length * 7) < o.w / 10) return o.d;
      }
      if (row * BM > 2200 && hash(col, row, 71) < 0.02) return 'sculk';
      return 'deepslate';
    }
    for (const o of ORES) {
      if (row * BM < o.min || row * BM > o.max) continue;
      if (hash(col * 3 + 1, row, o.id.length * 7) < o.w / 10) return o.id;
    }
    if (hash(col, row, 81) < 0.015) return 'gravel';
    if (hash(col, row, 82) < 0.02) return 'andesite';
    return 'stone';
  }
  const isSolid = (col, row) => !!blockName(col, row) && !dug.has(col + ':' + row) && !caveAt(col, row);

  function torchAt(col, row) { // torches pinned to the shaft walls
    if (row < 2 || caveAt(col, row)) return false;
    return (col % 5 === 0) && (row % 4 === 0);
  }

  // ================= sky, sun, clouds, day/night =================
  // full cycle ≈ 4 minutes of wall clock (paused nothing — it's ambience)
  let DAY_MS = 240000, DAY_FROZEN = false;
  function setDaySpeed(mode) {
    DAY_FROZEN = mode === 'frozen';
    DAY_MS = mode === 'slow' ? 480000 : mode === 'fast' ? 90000 : 240000;
  }
  function dayT() { return DAY_FROZEN ? 0.3 : (((performance.now() - O.t0) % DAY_MS) / DAY_MS); } // 0..1, 0 = dawn
  function skyColors(t) {
    // key points: dawn, noon, dusk, midnight
    const keys = [
      [0.00, ['#2a2140', '#7a4a6a', '#e8a06a']], // dawn
      [0.20, ['#69a8ff', '#a8ccff', '#d8ecff']], // morning
      [0.35, ['#5c9cf5', '#9cc4ff', '#cfe4ff']], // noon
      [0.52, ['#69a8ff', '#a8ccff', '#ffd9a8']], // late day
      [0.62, ['#3a2c52', '#c85a5a', '#ffb15c']], // setting sun
      [0.72, ['#101530', '#1a2348', '#3a3160']], // dusk
      [0.85, ['#070b1e', '#0d1330', '#1b2547']], // night
      [1.00, ['#2a2140', '#7a4a6a', '#e8a06a']],
    ];
    let a = keys[0], b = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) if (t >= keys[i][0] && t <= keys[i + 1][0]) { a = keys[i]; b = keys[i + 1]; break; }
    const f = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
    const mix = (c1, c2) => {
      const p = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
      const [r1, g1, b1] = p(c1), [r2, g2, b2] = p(c2);
      return `rgb(${Math.round(r1 + (r2 - r1) * f)},${Math.round(g1 + (g2 - g1) * f)},${Math.round(b1 + (b2 - b1) * f)})`;
    };
    return [mix(a[1][0], b[1][0]), mix(a[1][1], b[1][1]), mix(a[1][2], b[1][2])];
  }
  const daylight = t => 0.5 + 0.5 * Math.sin(Math.PI * clamp((t - 0.04) / 0.66, 0, 1)); // 0 night .. 1 day

  function drawSky(ctx, y0, y1) {
    const t = dayT();
    const [c1, c2, c3] = skyColors(t);
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, c1); g.addColorStop(0.55, c2); g.addColorStop(1, c3);
    ctx.fillStyle = g; ctx.fillRect(0, y0, O.W, y1 - y0);
    // stars at night
    const dl = daylight(t);
    if (dl < 0.45) {
      ctx.fillStyle = `rgba(255,255,255,${(0.45 - dl) * 1.6})`;
      for (let i = 0; i < 90; i++) {
        const sx = hash(i, 1, 91) * O.W, sy = y0 + hash(i, 2, 92) * (y1 - y0) * 0.7;
        const tw = 0.5 + 0.5 * Math.sin(performance.now() / 700 + i);
        ctx.globalAlpha = tw; ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // sun / moon arc across the sky
    const arcT = t < 0.7 ? t / 0.66 : (t - 0.7) / 0.3;   // day arc then night arc
    const sx = O.W * (0.06 + arcT * 0.88), sy = y1 - Math.sin(Math.PI * arcT) * (y1 - y0) * 0.8 - (y1 - y0) * 0.05;
    const S = Math.max(30, O.H * 0.05);
    const isDay = t < 0.7;
    const tex = isDay ? MPTex.file('environment/sun.png') : MPTex.file('environment/full_moon.png');
    if (tex._ok) ctx.drawImage(tex, sx - S / 2, sy - S / 2, S, S);
    else { ctx.fillStyle = isDay ? '#ffe98a' : '#d8dce8'; ctx.fillRect(sx - S / 2, sy - S / 2, S, S); }
    // drifting clouds (from the pack)
    const cloud = MPTex.file('environment/clouds.png');
    const cy = y0 + (y1 - y0) * 0.16, ch = Math.max(20, (y1 - y0) * 0.12);
    ctx.globalAlpha = 0.75 * (0.35 + 0.65 * dl);
    const cw = ch * 4;
    const off = (performance.now() / 260) % cw;
    if (cloud._ok) {
      for (let x = -off; x < O.W; x += cw) ctx.drawImage(cloud, x, cy, cw, ch);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      for (let i = 0; i < 4; i++) { const cx2 = (O.W * (0.08 + i * 0.27) - off) % (O.W + 200); ctx.fillRect(cx2, cy, 96, 18); }
    }
    ctx.globalAlpha = 1;
  }

  // ================= mobs (background, real pack textures) =================
  const MOBS = [
    { id: 'cow', body: '#5b4433', face: 'cow.png' },
    { id: 'pig', body: '#e89a9a', face: 'pig.png' },
    { id: 'sheep', body: '#e8e8e8', face: 'sheep.png' },
  ];
  function drawMob(ctx, mob, x, y, size, flip) {
    const face = MPTex.file('entity/' + mob.face);
    if (!face._ok) return;
    // head: 8x8 head-front crop of the skin, pixelated
    ctx.imageSmoothingEnabled = false;
    const hs = size * 0.55;
    ctx.drawImage(face, 8, 8, 8, 8, x + (flip ? 0 : size - hs), y - hs * 0.9, hs, hs);
    // chunky body + legs silhouette in the mob's coat colour
    ctx.fillStyle = mob.body;
    ctx.fillRect(x, y - hs * 0.2, size, size * 0.62);
    ctx.fillRect(x + size * 0.12, y + size * 0.42, size * 0.16, size * 0.26);
    ctx.fillRect(x + size * 0.72, y + size * 0.42, size * 0.16, size * 0.26);
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.fillRect(x, y + size * 0.34, size, size * 0.08);
    ctx.imageSmoothingEnabled = true;
  }
  let mobsOn = true;
  function drawMobs(ctx, groundY) { // wandering surface herds
    if (!mobsOn) return;
    const now = performance.now();
    const nCols = colsVisible();
    for (let chunk = -1; chunk < nCols / 8; chunk++) {
      if (hash(chunk, 3, 101) > 0.5) continue;             // some chunks empty
      const type = MOBS[Math.floor(hash(chunk, 4, 102) * MOBS.length)];
      const count = 1 + Math.floor(hash(chunk, 5, 103) * 3);
      for (let m = 0; m < count; m++) {
        const wander = Math.sin(now / 3000 + chunk * 2.3 + m * 1.7) * 0.8 + hash(chunk, m, 104);
        const col = Math.round(chunk * 8 + 4 + wander);
        if (col < 0 || col > nCols) continue;
        const sr = surfaceRow(col);
        const y = (sr * BM - O.topM) * O.ppm;
        if (y < -60 || y > O.H + 60) continue;
        if (elevation(col) < -0.5) continue;               // not in lakes
        const size = Math.max(22, BM * O.ppm * 0.9);
        drawMob(ctx, type, col * BM * O.ppm - size / 2, y - 2, size, Math.cos(now / 3000 + m) > 0);
      }
    }
  }
  function drawSkellys(ctx, topM, botM) { // faces in the dark
    if (!mobsOn) return;
    const nCols = colsVisible();
    for (let row = Math.max(3, Math.floor(topM / BM)); row * BM < botM; row++) {
      for (let col = 0; col < nCols; col++) {
        if (!caveAt(col, row) || !isSolid(col, row + 1) || dug.has(col + ':' + row)) continue;
        const r = hash(col, row, 111);
        if (r > 0.05) continue;
        const deep = row * BM > 2200;
        const face = MPTex.file('entity/' + (deep && r < 0.012 ? 'zombie.png' : 'skeleton.png'));
        if (!face._ok) continue;
        const B = BM * O.ppm;
        const y = (row * BM - O.topM) * O.ppm;
        const bob = Math.sin(performance.now() / 900 + col) * 3;
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = 0.85;
        ctx.drawImage(face, 8, 8, 8, 8, col * B + B * 0.15, y - B * 0.35 + bob, B * 0.7, B * 0.7);
        ctx.globalAlpha = 1;
        ctx.imageSmoothingEnabled = true;
        if (deep && r < 0.012) { // glow eyes
          ctx.fillStyle = 'rgba(120,255,140,.25)';
          ctx.fillRect(col * B, y - B * 0.4, B, B * 0.9);
        }
      }
    }
  }

  // ================= digging =================
  function carve(col, row) { if (row >= surfaceRow(col)) dug.add(col + ':' + row); }
  function carveShaft(col, fromM, toM) {
    const r0 = Math.max(0, Math.floor(fromM / BM)), r1 = Math.floor(toM / BM);
    for (let r = r0; r <= r1; r++) {
      carve(col, r);
      if (r > 0) {
        if (hash(col, r, 201) < 0.3) carve(col + 1, r);   // widen now and then
        if (hash(col, r, 202) < 0.18) carve(col - 1, r);
      }
      if (r % 6 === 5) carve(col + (hash(col, r, 203) < 0.5 ? 1 : -1), r - 3); // side pockets
    }
  }
  function rubble(col, row) {
    const B = BM * O.ppm;
    for (let i = 0; i < 5; i++) {
      digFx.push({
        x: col * B + Math.random() * B, y: (row * BM - O.topM) * O.ppm,
        vx: (Math.random() - 0.5) * 2.2, vy: -Math.random() * 2.6,
        life: 1, size: 2 + Math.random() * (B / 10),
        tex: hash(col, row, i) < 0.5 ? 'smoke_3' : (hash(col, row, i + 9) < 0.5 ? 'smoke_5' : null),
      });
    }
  }
  function updateDig() { // carve + fx + sounds for the local player as the camera sinks
    const row = Math.floor(O.depthM / BM);
    if (row > lastDigRow) {
      for (let r = lastDigRow < 0 ? 0 : lastDigRow; r < row; r++) {
        carveShaft(laneCol('@me'), r * BM, row * BM);
        rubble(laneCol('@me'), r + 1);
      }
      lastDigRow = row;
    }
    pickSwing = O.anim ? (performance.now() % 420) / 420 : 0;
    if (O.anim && performance.now() - digSndAt > 190) {
      digSndAt = performance.now();
      if (window.SFX) SFX.play('dig');
      else if (window.Sound) Sound.key();
    }
  }

  // ================= TNT + explosion =================
  function tnt(uid) {
    const col = uid === '@me' ? laneCol('@me') : laneCol(uid);
    tnts.push({ col, yM: -2, targetM: O.depthM + 2, phase: 'fall', t0: performance.now() });
  }
  function updateTnts() {
    const now = performance.now();
    for (const t of tnts) {
      if (t.phase === 'fall') {
        t.yM += (now - (t.last || now)) / 1000 * 110; t.last = now; // blocks per second — slow enough to watch it drop
        if (t.yM >= t.targetM) { t.phase = 'boom'; t.t0 = now; O.shake = 26; if (window.SFX) SFX.play('explode'); else if (window.Sound) Sound.wrong(); }
      } else if (t.phase === 'boom' && now - t.t0 > 1100) t.dead = true;
    }
    for (let i = tnts.length - 1; i >= 0; i--) if (tnts[i].dead) tnts.splice(i, 1);
  }
  function drawTnts(ctx) {
    const B = BM * O.ppm;
    for (const t of tnts) {
      const x = t.col * B, y = (t.yM * BM - O.topM) * O.ppm;
      if (y < -B || y > O.H + B) { if (t.phase === 'fall' && y > O.H + B) t.yM = O.topM / BM - 1; continue; }
      if (t.phase === 'fall') {
        MPTex.block(ctx, 'tnt_side', x, y, B, B);
        ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x, y + B * 0.7, B, B * 0.3);
        if (Math.floor(performance.now() / 140) % 2) { MPTex.particle(ctx, 'glitter', x + B * 0.3, y - B * 0.2, B * 0.4, B * 0.4, 0.9); }
      } else {
        const dt = performance.now() - t.t0;
        const f = Math.min(15, Math.floor(dt / 55));
        const s = B * (1 + dt / 300);
        MPTex.particle(ctx, 'explosion_' + f, x + B / 2 - s / 2, y + B / 2 - s / 2, s, s, 1 - dt / 1100);
        for (let i = 0; i < 3; i++) MPTex.particle(ctx, 'big_smoke_' + (f + i) % 12, x + (hash(i, 1, 5) - 0.5) * s, y - dt / 12 + (hash(i, 2, 5)) * B, s * 0.4, s * 0.4, (1 - dt / 1100) * 0.8);
      }
    }
  }

  // ================= pickaxe + local player =================
  function drawPlayer(ctx) {
    if (O.view !== 'game') return;
    const B = BM * O.ppm;
    const col = laneCol('@me');
    const x = col * B, y = (O.depthM - O.topM) * O.ppm + B * 0.1;
    const head = headCanvasObj(mySkin);
    const hs = Math.max(20, B * 0.72);
    ctx.imageSmoothingEnabled = false;
    if (head && head._ok !== false) ctx.drawImage(head, x + B * 0.12, y - hs * 0.2, hs, hs);
    ctx.imageSmoothingEnabled = true;
    // swinging pickaxe while descending
    if (O.anim) {
      const ang = Math.sin(pickSwing * Math.PI * 2) * 0.9 - 0.4;
      MPTex.item(ctx, 'iron_pickaxe', x + B * 0.75, y + B * 0.15, Math.max(18, B * 0.62), Math.max(18, B * 0.62), ang);
      // destroy-stage overlay on the block being mined
      const row = Math.floor(O.depthM / BM) + 1;
      const by = (row * BM - O.topM) * O.ppm;
      const stage = Math.min(9, Math.floor(((performance.now() - (O.anim.t0 || performance.now())) % 420) / 42));
      if (by > -B && by < O.H && !dug.has(col + ':' + row)) MPTex.particle(ctx, 'destroy_stage_' + stage, x, by, B, B, 0.85);
    }
  }
  function drawMembers(ctx) {
    const B = BM * O.ppm;
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (const [uid, m] of members) {
      const col = laneCol(uid);
      const y = (m.depth - O.topM) * O.ppm;
      if (y < -80 || y > O.H + 80) continue;
      const head = headCanvasObj(m.skin);
      const hs = Math.max(18, B * 0.6);
      if (head && head._ok !== false) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(head, col * B + B * 0.2, y - hs * 0.2, hs, hs);
        ctx.imageSmoothingEnabled = true;
      }
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      const tw = ctx.measureText(m.name || '?').width + 8;
      ctx.fillRect(col * B + B * 0.2 + hs / 2 - tw / 2, y - hs * 0.2 - 16, tw, 13);
      ctx.fillStyle = m.c1 || '#9ff3f7';
      ctx.fillText(m.name || '?', col * B + B * 0.2 + hs / 2, y - hs * 0.2 - 6);
    }
    ctx.textAlign = 'start';
  }

  // ================= main draw =================
  function drawWorld(ctx) {
    const { W, H, ppm, topM: top } = O;
    const B = BM * ppm;
    const botM = top + H / ppm;
    const grassY = (0 - top) * ppm;
    ctx.save();
    if (O.shake > 0) { ctx.translate((Math.random() - 0.5) * O.shake, (Math.random() - 0.5) * O.shake); O.shake *= 0.86; if (O.shake < 0.5) O.shake = 0; }
    // sky + terrain
    if (grassY > 0) drawSky(ctx, 0, Math.min(H, grassY));
    const nBX = colsVisible();
    ctx.imageSmoothingEnabled = false;
    for (let row = Math.floor(Math.max(-30, Math.floor(top / BM))); row * BM < botM; row++) {
      const y = (row * BM - top) * ppm;
      if (y + B < -B || y > H) continue;
      for (let col = 0; col < nBX; col++) {
        if (dug.has(col + ':' + row)) {
          // carved hole: dark air, cave glow if a cave is behind it
          ctx.fillStyle = caveAt(col, row) ? '#0a0d12' : '#05060a';
          ctx.fillRect(col * B, y, B + 0.5, B + 0.5);
          continue;
        }
        const n = blockName(col, row);
        if (!n) {
          // air (or cave) — faint cave background
          if (row >= 0 && caveAt(col, row)) {
            ctx.fillStyle = row * BM > 2200 ? 'rgba(8,20,20,.9)' : 'rgba(10,10,14,.88)';
            ctx.fillRect(col * B, y, B + 0.5, B + 0.5);
          }
          continue;
        }
        if (n === 'water_still') {
          ctx.globalAlpha = 0.72;
          MPTex.block(ctx, n, col * B, y, B, B);
          ctx.globalAlpha = 1;
          // shimmer
          if (hash(col, row, 301) < 0.3 && Math.floor(performance.now() / 400 + col) % 3 === 0) { ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.fillRect(col * B + 2, y + 2, B * 0.4, 2); }
          continue;
        }
        MPTex.block(ctx, n, col * B, y, B, B);
        if (row === surfaceRow(col) && n === 'grass_block_top') MPTex.block(ctx, 'grass_block_side', col * B, y, B, B); // side skirt for the 3D look
      }
    }
    // surface mobs + skellys + torches
    if (grassY > -B * 4) drawMobs(ctx);
    drawSkellys(ctx, top, botM);
    for (let row = Math.max(1, Math.floor(top / BM)); row * BM < botM; row++) {
      for (let col = 0; col < nBX; col++) {
        if (!torchAt(col, row)) continue;
        const x = col * B + B * 0.3, y = (row * BM - top) * ppm;
        MPTex.block(ctx, 'torch', x, y - B * 0.35, B * 0.5, B * 0.9);
        const g = ctx.createRadialGradient(x + B * 0.25, y, 2, x + B * 0.25, y, B * 2.4);
        g.addColorStop(0, 'rgba(255,190,80,.28)'); g.addColorStop(1, 'rgba(255,190,80,0)');
        ctx.fillStyle = g; ctx.fillRect(x - B * 2.2, y - B * 2.2, B * 4.6, B * 4.6);
      }
    }
    ctx.imageSmoothingEnabled = true;
    // players
    drawMembers(ctx);
    drawPlayer(ctx);
    drawTnts(ctx);
    // rubble
    for (const p of digFx) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= 0.016;
      if (p.tex) MPTex.particle(ctx, p.tex, p.x, p.y, p.size, p.size, Math.max(0, p.life));
      else { ctx.fillStyle = `rgba(120,100,80,${Math.max(0, p.life)})`; ctx.fillRect(p.x, p.y, p.size, p.size); }
    }
    for (let i = digFx.length - 1; i >= 0; i--) if (digFx[i].life <= 0) digFx.splice(i, 1);
    // ambient light: darker as you sink, gentle night dimming near the surface
    const dl = daylight(dayT());
    const shadeTop = clamp(0.32 - dl * 0.2, 0, 0.32);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgba(0,0,8,${shadeTop})`);
    g.addColorStop(0.45, `rgba(0,0,10,${clamp(0.38 - dl * 0.08, 0, 0.38)})`);
    g.addColorStop(1, `rgba(0,0,12,${clamp(0.45 - dl * 0.05, 0, 0.45)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // vignette
    const v = ctx.createRadialGradient(W / 2, H * 0.72, Math.min(W, H) * 0.25, W / 2, H * 0.72, Math.max(W, H) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function frame() {
    if (!O.ctx) return;
    if (O.anim) {
      const t = clamp((performance.now() - O.anim.t0) / O.anim.dur, 0, 1);
      const e = 1 - Math.pow(1 - t, 3);
      O.topM = O.anim.from + (O.anim.to - O.anim.from) * e;
      // tick the HUD while the camera sinks (same as the ocean dive)
      if (onDepthCb) onDepthCb(O.topM + (O.H * 0.62) / O.ppm, t >= 1);
      if (t >= 1) { O.anim = null; if (onDepthCb) onDepthCb(O.depthM, true); }
    }
    if (O.view === 'game') { updateDig(); updateTnts(); }
    drawWorld(O.ctx);
    requestAnimationFrame(frame);
  }

  // ---- public API (Ocean-compatible subset) ----
  const Mine = {
    ZONES, zoneIndex, zoneName: m => ZONES[zoneIndex(m)].name,
    init(canvas) {
      O.canvas = canvas; O.ctx = canvas.getContext('2d'); resize();
      window.addEventListener('resize', resize);
      O.topM = viewTop(); requestAnimationFrame(frame);
      // warm the texture cache so the first frame has real blocks
      ['grass_block_top', 'grass_block_side', 'dirt', 'stone', 'deepslate', 'tnt_side', 'torch'].forEach(n => MPTex.file('block/' + n + '.png'));
    },
    setView(v, instant) { O.view = v; if (instant) O.topM = viewTop(); else if (!O.anim) O.topM = viewTop(); },
    setReduced(r) { O.reduced = !!r; },
    setDepth(m, opts = {}) {
      const prev = O.depthM || 0; O.depthM = m;
      if (m < prev) lastDigRow = Math.floor(m / BM) - 1; // new game / reset: dig FX start fresh
      const target = m - (O.H * 0.62) / O.ppm;
      if (opts.instant || O.reduced) {
        if (opts.instant) carveShaft(laneCol('@me'), prev, m); // teleport digs too
        O.anim = null; O.topM = target; if (onDepthCb) onDepthCb(m, true); return 0;
      }
      const dur = opts.duration || clamp(900 + Math.abs(m - prev) * 1.6, 900, 2800);
      O.anim = { from: O.topM, to: target, t0: performance.now(), dur };
      return dur;
    },
    get depth() { return O.depthM || 0; },
    set onDepth(fn) { onDepthCb = fn; },
    depthToScreenY(d) { return (d - O.topM) * O.ppm; },
    screenYToDepth(y) { return y / O.ppm + O.topM; },
    setPack(key) { MPTex.setPack(key); },
    setMobs(on) { mobsOn = on !== false; },
    setDaySpeed(mode) { setDaySpeed(mode); },
    // party members: carve their shafts + draw heads as they sink
    updateMember(uid, info) {
      if (!info) return members.delete(uid);
      const prev = members.get(uid);
      const depth = Math.max(0, info.depth || 0);
      if (prev && depth > prev.depth) carveShaft(laneCol(uid), prev.depth, depth);
      members.set(uid, { lane01: hash01(uid), depth, skin: info.skin, name: info.name, c1: info.tag && info.tag.c1 });
    },
    clearMembers() { members.clear(); },
    tnt, // a One-in-a-Krillion celebration for that player's shaft
  };

  // ============ Minecraft skin heads ============
  const HEADS = {
    steve: { p: { H: '#4a2f1b', S: '#c68e63', W: '#ffffff', B: '#3b5dc9', N: '#8a5a3c', M: '#6b4630' }, r: [
      'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SSWBSBWS', 'SSSNNSSS', 'SSNNNNSS', 'SSSNMNSS'] },
    alex: { p: { H: '#c87d33', S: '#f1c7a1', W: '#ffffff', B: '#3d8f3d', N: '#d8a884', M: '#b0566b' }, r: [
      'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SSWBSBWS', 'SSSNNSSS', 'SSNNNNSS', 'SSSSNSSS'] },
    creeper: { p: { G: '#4fae4f', D: '#3c8a3c', K: '#0d0d0d' }, r: [
      'GDGGDGGD', 'GKKGGKKG', 'GKKGGKKG', 'GGGKKGGG', 'GGKKKKGG', 'GGKKKKGG', 'GGKGGKGG', 'GGGKKGGG'] },
    zombie: { p: { H: '#3a5c3a', S: '#6b9e6b', W: '#ffffff', B: '#1e2e1e', N: '#4f7a4f', M: '#324a32' }, r: [
      'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SSWBSBWS', 'SSSNNSSS', 'SSNNNNSS', 'SSSMMSSS'] },
    skeleton: { p: { H: '#d8d8d8', S: '#c4c4c4', W: '#ffffff', B: '#3a3a3a', M: '#5a5a5a' }, r: [
      'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SSWBSBWS', 'SSSSSSSS', 'SSBMSSBS', 'SSMMMMSS'] },
    enderman: { p: { H: '#101014', S: '#0d0d12', W: '#c77dff', B: '#8a3ff0' }, r: [
      'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SSWBBWSS', 'SSSSSSSS', 'SSSSSSSS', 'SSSSSSSS'] },
    pig: { p: { H: '#f0a0a0', S: '#f4b8b8', N: '#d87f7f', M: '#a04f4f', K: '#0d0d0d' }, r: [
      'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SSSSSSSS', 'SSNNNNSS', 'SSNMNMSS', 'SSSSSSSS'] },
    herobrine: { p: { H: '#4a2f1b', S: '#c68e63', W: '#ffffff', B: '#ffffff', N: '#8a5a3c', M: '#6b4630' }, r: [
      'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SSWBSBWS', 'SSSNNSSS', 'SSNNNNSS', 'SSSNMNSS'] },
  };
  const headCache = {};
  let mySkin = { mode: 'random', name: 'steve' };
  function headDataURL(id, px) {
    const key = id + '|' + px;
    if (headCache[key]) return headCache[key];
    const h = HEADS[id] || HEADS.steve; const s = px || 1;
    const c = document.createElement('canvas'); c.width = 8 * s; c.height = 8 * s;
    const ctx = c.getContext('2d');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const ch = h.r[y][x]; if (!h.p[ch]) continue;
      ctx.fillStyle = h.p[ch]; ctx.fillRect(x * s, y * s, s, s);
    }
    headCache[key] = c.toDataURL();
    return headCache[key];
  }
  // canvas-drawable head for the world renderer
  const headImgCache = new Map();
  function headCanvasObj(skin) {
    skin = skin || mySkin;
    if (skin && skin.mode === 'user' && skin.name) {
      const key = 'u:' + skin.name;
      if (!headImgCache.has(key)) {
        const img = new Image(); img.src = 'https://mc-heads.net/avatar/' + encodeURIComponent(String(skin.name).slice(0, 24)) + '/64';
        headImgCache.set(key, img);
      }
      return headImgCache.get(key);
    }
    const id = skin && skin.mode === 'random' && skin.name && HEADS[skin.name] ? skin.name : 'steve';
    const key = 'r:' + id;
    if (!headImgCache.has(key)) {
      const img = new Image(); img.src = headDataURL(id, 8); img._ok = true;
      headImgCache.set(key, img);
    }
    return headImgCache.get(key);
  }
  const RANDOM_HEADS = ['steve', 'alex', 'creeper', 'zombie', 'skeleton', 'enderman', 'pig', 'herobrine'];
  function headImg(skin, size) {
    const px = size || 48;
    if (skin && skin.mode === 'user' && skin.name) {
      const url = 'https://mc-heads.net/avatar/' + encodeURIComponent(String(skin.name).slice(0, 24)) + '/64';
      return `<img class="mp-head" src="${url}" width="${px}" height="${px}" style="width:${px}px;height:${px}px;image-rendering:pixelated" onerror="this.onerror=null;this.src='${headDataURL('steve', 8)}'" alt="skin">`;
    }
    const id = skin && skin.mode === 'random' && skin.name && HEADS[skin.name] ? skin.name : RANDOM_HEADS[Math.floor(Math.random() * RANDOM_HEADS.length)];
    return `<img class="mp-head" src="${headDataURL(id, 8)}" width="${px}" height="${px}" style="width:${px}px;height:${px}px;image-rendering:pixelated" alt="${id}">`;
  }
  function pickRandomSkin() { return { mode: 'random', name: RANDOM_HEADS[Math.floor(Math.random() * RANDOM_HEADS.length)] }; }
  function setMySkin(s) { if (s) mySkin = s; }

  return { Mine, ZONES, zoneIndex, zoneName: Mine.zoneName, headImg, headDataURL, pickRandomSkin, RANDOM_HEADS, setMySkin };
})();
