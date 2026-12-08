// Krillion Multiplayer — 30 pixel fish avatars.
// Fish are composed from body / tail / fin templates + patterns + palettes,
// pre-rendered onto small canvases in the game's sprite style (facing right).
window.MPFish = (function () {
  'use strict';

  // ---- templates: letters are palette slots ----
  // B body · D dark shade · W belly · A accent (pattern/fins) · E eye white · K eye
  const BODY = {
    oval: [
      '.....BBBBBB.....',
      '...BBBBBBBBBB...',
      '..BBBBBBBBBBBB..',
      '.BBBBBBBBEBKBBB.',
      '..BBBBBBBBBBBB..',
      '..WWWWWWWWWWWW..',
      '...DWWWWWWD.....',
    ],
    long: [
      '....BBBBBB......',
      '..BBBBBBBBBBB...',
      '.BBBBBBBBBEBKB..',
      '.BBBBBBBBBBBBB..',
      '.BBBBBBBBBBBBB..',
      '..WWWWWWWWWWW...',
      '....DWWWWW......',
    ],
    round: [
      '.....BBBBB......',
      '...BBBBBBBBB....',
      '..BBBBBBBBBBB...',
      '.BBBBBBBEBKBBB..',
      '.BBBBBBBBBBBB...',
      '..WWWWWWWWWW....',
      '...DWWWWWW......',
    ],
    flat: [
      '................',
      '..BBBBBBBBBBBB..',
      '.BBBBBBBBBEBKBB.',
      'BBBBBBBBBBBBBBBB',
      '.WWWWWWWWWWWWWW.',
      '..DDDDDDDDDDDD..',
      '................',
    ],
    arrow: [
      '......BBBB......',
      '....BBBBBBBB....',
      '...BBBBBEBKBB...',
      '..BBBBBBBBBBB...',
      '...WWWWWWWWW....',
      '....WWWWWW......',
      '.....DWW........',
    ],
    tall: [
      '...AABAABAA.....',
      '..AAABBBBAAA....',
      '..ABBBBBBBBA.B..',
      '.BBBBBBBEBKBBA..',
      '..ABBBBBBBBA.B..',
      '..AAAWWWWAAA....',
      '...AABAABAA.....',
    ],
    eel: [
      '................',
      '................',
      '..BBBBBBBBBBB...',
      '.BBBBBBBBBBBBB..',
      '.BBBBBBBBBEBKBB.',
      '.WWWWWWWWWWWWW..',
      '................',
    ],
    horse: [
      '..........BB....',
      '.......BBBBBBB..',
      '..B..BBBBBBBBBB.',
      '.BBBBBBBBBEBKBB.',
      '..B..BBBWWBBBB..',
      '......BB.BB.....',
      '.......B..B.....',
    ],
  };
  const TAIL = {
    fan: ['FF.....', 'FFF....', 'FFFF...', 'FFF....', 'FF.....'],
    fork: ['FF.....', 'FFF....', '.FF....', 'FFF....', 'FF.....'],
    sword: ['F......', 'FF.....', 'FFF....', 'FF.....', 'F......'],
    lyre: ['FF.....', 'FFF....', '.F.....', 'FFF....', 'FF.....'],
    longT: ['FFF....', 'FFFF...', 'FFFF...', 'FFFF...', 'FFF....'],
  };
  // dorsal + pectoral accents, keyed by fin style (drawn over body area)
  const FINS = {
    normal: { top: [5, 8], pec: [8, 5] },
    big: { top: [4, 10], pec: [7, 6] },
    spiky: { top: [3, 11], pec: [6, 6] },
  };
  const PATTERN = {
    none: null,
    vstripes: { x: [4, 7, 10] },          // vertical accent bands
    hstripe: { rows: [1, 2] },            // horizontal accent rows
    spots: { at: [[5, 2], [9, 3], [7, 5], [11, 1]] },
    gradient: { top: 'D', bottom: 'W' },
    glowspot: { at: [[9, 2]], halo: true },
  };

  const F = [
    { id: 'tetra', name: 'Neon Tetra', body: 'oval', tail: 'fork', fins: 'normal', pattern: 'hstripe', pal: { B: '#3fb6d8', D: '#1d6f96', W: '#bfeaf5', A: '#ff4f6e' } },
    { id: 'clown', name: 'Coral Clown', body: 'oval', tail: 'fan', fins: 'normal', pattern: 'vstripes', pal: { B: '#ff8a3d', D: '#c85a1a', W: '#ffd9b0', A: '#ffffff' } },
    { id: 'gramma', name: 'Royal Gramma', body: 'long', tail: 'fan', fins: 'normal', pattern: 'gradient', pal: { B: '#9b6cf0', D: '#6a3fc0', W: '#ffd23f', A: '#ffd23f' } },
    { id: 'angel', name: 'Angelfish', body: 'tall', tail: 'lyre', fins: 'big', pattern: 'vstripes', pal: { B: '#dfe7ef', D: '#8fa2b8', W: '#ffffff', A: '#2b2f38' } },
    { id: 'lion', name: 'Lionfish', body: 'oval', tail: 'fan', fins: 'spiky', pattern: 'hstripe', pal: { B: '#e05a4a', D: '#a13327', W: '#ffc9b8', A: '#ffe9d6' } },
    { id: 'puffer', name: 'Pufferfish', body: 'round', tail: 'fan', fins: 'normal', pattern: 'spots', pal: { B: '#e8c84f', D: '#b08f2a', W: '#fff3c4', A: '#5f4a12' } },
    { id: 'sun', name: 'Mola Sunfish', body: 'flat', tail: 'longT', fins: 'big', pattern: 'none', pal: { B: '#9aa8b5', D: '#5f6d7d', W: '#dfe7ef', A: '#ffffff' } },
    { id: 'sword', name: 'Swordtail', body: 'oval', tail: 'sword', fins: 'normal', pattern: 'none', pal: { B: '#ff5c5c', D: '#c03434', W: '#ffd0d0', A: '#ff9f43' } },
    { id: 'betta', name: 'Betta', body: 'tall', tail: 'longT', fins: 'big', pattern: 'gradient', pal: { B: '#8a4ff0', D: '#5a2fb0', W: '#d9c4ff', A: '#ff5cd0' } },
    { id: 'koi', name: 'Koi', body: 'oval', tail: 'fan', fins: 'normal', pattern: 'spots', pal: { B: '#f5f0e6', D: '#c9bfa8', W: '#ffffff', A: '#ff7b3d' } },
    { id: 'discus', name: 'Discus', body: 'round', tail: 'fan', fins: 'normal', pattern: 'vstripes', pal: { B: '#4fc9d8', D: '#2f93a5', W: '#c8f2f7', A: '#3d5bf0' } },
    { id: 'guppy', name: 'Guppy', body: 'arrow', tail: 'lyre', fins: 'normal', pattern: 'gradient', pal: { B: '#ffd23f', D: '#e0940f', W: '#fff1bd', A: '#ff5c8a' } },
    { id: 'barracuda', name: 'Barracuda', body: 'long', tail: 'fork', fins: 'normal', pattern: 'none', pal: { B: '#b9c7d1', D: '#7d8fa0', W: '#e8f0f6', A: '#4a5b6c' } },
    { id: 'flounder', name: 'Flounder', body: 'flat', tail: 'fan', fins: 'normal', pattern: 'spots', pal: { B: '#a5814f', D: '#7a5c33', W: '#d9c39a', A: '#4f3a1d' } },
    { id: 'seahorse', name: 'Seahorse', body: 'horse', tail: 'none', fins: 'normal', pattern: 'none', pal: { B: '#f0a84f', D: '#b87a2a', W: '#ffd9a1', A: '#ff8fae' } },
    { id: 'lantern', name: 'Lanternfish', body: 'oval', tail: 'fork', fins: 'normal', pattern: 'glowspot', pal: { B: '#2f3f5f', D: '#1b2740', W: '#8fa4c4', A: '#7dfcd0' } },
    { id: 'hatchet', name: 'Hatchetfish', body: 'flat', tail: 'fan', fins: 'normal', pattern: 'glowspot', pal: { B: '#b8c6d4', D: '#77879a', W: '#eaf2f8', A: '#7dfc9a' } },
    { id: 'gulper', name: 'Gulper Eel', body: 'eel', tail: 'none', fins: 'normal', pattern: 'none', pal: { B: '#2b2b3d', D: '#171722', W: '#4f4f6b', A: '#ff8fae' } },
    { id: 'oar', name: 'Oarfish', body: 'eel', tail: 'none', fins: 'spiky', pattern: 'vstripes', pal: { B: '#c7d3de', D: '#8798a8', W: '#eef4f8', A: '#ff4f6e' } },
    { id: 'mackerel', name: 'Mackerel', body: 'long', tail: 'fork', fins: 'normal', pattern: 'hstripe', pal: { B: '#5fb0d8', D: '#2f729b', W: '#d7ecf5', A: '#3d5b6b' } },
    { id: 'tigerfish', name: 'Tigerfish', body: 'oval', tail: 'fork', fins: 'spiky', pattern: 'vstripes', pal: { B: '#e8934f', D: '#b0632a', W: '#ffe0b8', A: '#3a3f47' } },
    { id: 'parrot', name: 'Parrotfish', body: 'oval', tail: 'fan', fins: 'normal', pattern: 'gradient', pal: { B: '#3fd8c4', D: '#25a594', W: '#ffd23f', A: '#ff7bb0' } },
    { id: 'catfish', name: 'Catfish', body: 'eel', tail: 'fan', fins: 'normal', pattern: 'none', pal: { B: '#8f7a5f', D: '#5f4f3a', W: '#c9b892', A: '#e0d3b0' } },
    { id: 'piranha', name: 'Piranha', body: 'round', tail: 'fork', fins: 'spiky', pattern: 'none', pal: { B: '#7f8fa0', D: '#4f5f70', W: '#ff6b4f', A: '#ff4f4f' } },
    { id: 'goldfish', name: 'Goldfish', body: 'round', tail: 'fan', fins: 'normal', pattern: 'none', pal: { B: '#ffa53d', D: '#d0721a', W: '#ffd9a1', A: '#ffffff' } },
    { id: 'salmon', name: 'Salmon', body: 'long', tail: 'fan', fins: 'normal', pattern: 'none', pal: { B: '#e8a0b0', D: '#b06f80', W: '#fbd7de', A: '#ff5c8a' } },
    { id: 'tuna', name: 'Bluefin Tuna', body: 'long', tail: 'fork', fins: 'normal', pattern: 'gradient', pal: { B: '#3f5f9b', D: '#253d6b', W: '#d7e4f5', A: '#ffe9d6' } },
    { id: 'blow', name: 'Blowfish', body: 'round', tail: 'fan', fins: 'spiky', pattern: 'spots', pal: { B: '#7fc96b', D: '#4f9b3d', W: '#d1f0c4', A: '#2f5f1d' } },
    { id: 'angler', name: 'Anglerfish', body: 'round', tail: 'fan', fins: 'normal', pattern: 'none', pal: { B: '#3a3f52', D: '#22252f', W: '#5f6b85', A: '#7dfc9a' } },
    { id: 'shrimp', name: 'Golden Shrimp', body: 'arrow', tail: 'fan', fins: 'normal', pattern: 'glowspot', pal: { B: '#f3cd66', D: '#c99b3a', W: '#ffe9b0', A: '#fff3c4' } },
  ];
  const BY_ID = Object.fromEntries(F.map(f => [f.id, f]));

  // ---- rendering ----
  const cache = {};
  function grid(f) {
    const rows = BODY[f.body].map(r => r.split(''));
    const W = 16, H = 7;
    const at = (x, y, ch) => { const r = rows[y]; if (r && x >= 0 && x < W && r[x] && r[x] === 'B') r[x] = ch; };
    const atAny = (x, y, ch) => { const r = rows[y]; if (r && x >= 0 && x < W && r[x] && r[x] !== '.') r[x] = ch; };
    const fin = FINS[f.fins];
    for (let x = fin.top[0]; x < fin.top[0] + fin.top[1]; x++) atAny(x, 0, 'A');
    atAny(fin.pec[0], fin.pec[1], 'A'); atAny(fin.pec[0], fin.pec[1] + 1, 'A');
    const pat = PATTERN[f.pattern];
    if (pat) {
      if (pat.x) pat.x.forEach(x => { for (let y = 1; y < 6; y++) at(x, y, 'A'); });
      if (pat.rows) pat.rows.forEach(y => { for (let x = 1; x < W - 3; x++) at(x, y, 'A'); });
      if (pat.at) pat.at.forEach(([x, y]) => at(x, y, 'A'));
      if (pat.top) { for (let x = 1; x < W - 3; x++) at(x, 1, pat.top); for (let x = 1; x < W - 3; x++) at(x, 5, pat.bottom); }
    }
    return rows;
  }

  function canvas(id, scale) {
    const key = id + '|' + (scale || 1);
    if (cache[key]) return cache[key];
    const f = BY_ID[id] || F[0];
    const rows = grid(f);
    const H = rows.length, W = rows[0].length;
    const tail = f.tail !== 'none' ? TAIL[f.tail] : null;
    const TW = tail ? 7 : 0;
    const s = scale || 1;
    const c = document.createElement('canvas');
    c.width = (W + TW) * s; c.height = H * s;
    const ctx = c.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const ch = rows[y][x]; if (ch === '.') continue;
      ctx.fillStyle = f.pal[ch] || '#fff';
      ctx.fillRect(x * s, y * s, s, s);
    }
    if (tail) for (let y = 0; y < tail.length; y++) for (let x = 0; x < tail[y].length; x++) {
      const ch = tail[y][x]; if (ch === '.') continue;
      ctx.fillStyle = f.pal[ch] || f.pal.B;
      ctx.fillRect(x * s, (y + 1) * s, s, s);
    }
    c.dataset.fish = id;
    cache[key] = c;
    return c;
  }
  function html(id, size, cls) {
    return `<img class="${cls || 'mp-fish'}" src="${canvas(id, 1).toDataURL()}" alt="${(BY_ID[id] || F[0]).name}" style="width:${size || 48}px;image-rendering:pixelated" draggable="false">`;
  }
  return { FISH: F, byId: id => BY_ID[id] || F[0], canvas, html, DEFAULT: F[0].id };
})();
