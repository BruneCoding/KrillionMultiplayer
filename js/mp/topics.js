// Krillion Multiplayer — topic registry, question selection (difficulty + age sliders)
// and the infinite maths generator (from primary-school sums to extreme Oxford problems).
window.MPTopics = (function () {
  'use strict';

  // ---- question pool (same registry as the single-player game) ----
  const QS = (window.KRILLION.questions || []).slice().sort((a, b) => a.id < b.id ? -1 : 1);
  const DIFF_OVERRIDE = window.KRILLION.difficulty || {};
  const WORDING = window.KRILLION.wording || {};
  QS.forEach(q => {
    if (DIFF_OVERRIDE[q.id]) q.diff = DIFF_OVERRIDE[q.id];
    if (WORDING[q.id]) q.q = WORDING[q.id];
  });
  const BY_ID = new Map(QS.map(q => [q.id, q]));

  // ---- 15 default topics + Custom + Mixed ----
  const TOPICS = [
    { key: 'minecraft', name: 'Minecraft', packs: ['minecraft'], minAge: 0, mineDefault: true },
    { key: 'gta', name: 'GTA 6 & the GTA series', packs: ['gta'], minAge: 13 },
    { key: 'gcse', name: 'GCSE Mixed', packs: ['gcse'] },
    { key: 'mathg', name: 'Maths — GCSE', gen: 'gcse' },
    { key: 'mathx', name: 'Maths — Extreme Oxford', gen: 'extreme' },
    { key: 'geography', name: 'Geography', packs: ['geography'] },
    { key: 'movies', name: 'Movies & TV', packs: ['movies'] },
    { key: 'gaming', name: 'Gaming', packs: ['gaming'] },
    { key: 'sports', name: 'Sports', packs: ['sports'] },
    { key: 'music', name: 'Music', packs: ['music'] },
    { key: 'science', name: 'Science & Nature', packs: ['science'] },
    { key: 'pop', name: 'Pop Culture', packs: ['pop'] },
    { key: 'history', name: 'History', packs: ['history'] },
    { key: 'food', name: 'Food & Drink', packs: ['food'] },
    { key: 'memes', name: 'Internet & Memes', packs: ['memes'] },
  ];
  const byKey = k => TOPICS.find(t => t.key === k) || null;

  const DIFF_NAMES = ['EZ', 'NORMAL', 'HARD', 'INSANE', 'EXTREME'];
  const ageBand = age => age <= 8 ? 1 : age <= 11 ? 2 : age <= 14 ? 3 : age <= 16 ? 4 : age <= 19 ? 5 : 6;

  // Which question difficulty does the host's sliders point at?
  function targetDiff(slider, age) {
    const band = ageBand(age);
    const v = (slider - 2) + (band >= 5 ? 1 : band <= 2 ? -1 : 0);
    if (v <= -1) return 'easy';
    if (v <= 1) return 'medium';
    return 'hard';
  }
  // Maths level 1..7 from the age + difficulty sliders
  function mathLevel(slider, age, mode) {
    const band = ageBand(age);
    if (mode === 'extreme') return slider >= 3 ? 7 : 6;
    return Math.min(5, Math.max(1, band + (slider - 2)));
  }

  const shuffle = a => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

  // ---- pick a list of question refs for a party ----
  // A ref is {id} (question in the shared bundle) or {q, a, cat, diff} (inline).
  function pickQuestions(settings, count) {
    const t = byKey(settings.topic) || TOPICS[0];
    if (settings.topic === 'custom' && settings.customQs && settings.customQs.length) {
      return shuffle(settings.customQs.map(sanitizeCustom)).filter(Boolean).slice(0, count > 0 ? count : undefined);
    }
    if (t.gen) {
      const n = count > 0 ? count : 1;
      const out = []; for (let i = 0; i < n; i++) out.push(genMath(settings, i)); return out;
    }
    const packs = settings.topic === 'mixed' ? null : t.packs;
    const want = targetDiff(settings.difficulty || 0, settings.age == null ? 15 : settings.age);
    let pool = QS.filter(q => (!packs || packs.includes(q.pack)));
    if (settings.age != null && settings.age < 13) pool = pool.filter(q => q.pack !== 'gta');
    const main = pool.filter(q => q.diff === want);
    const fallback = want === 'easy' ? ['easy', 'medium', 'hard'] : want === 'medium' ? ['medium', 'easy', 'hard'] : ['hard', 'medium', 'easy'];
    let list = main.length >= count ? shuffle(main) : [];
    for (const d of fallback) {
      if (list.length >= (count > 0 ? count : 7)) break;
      const add = shuffle(pool.filter(q => q.diff === d));
      for (const q of add) { if (!list.includes(q)) list.push(q); if (count > 0 && list.length >= count) break; }
    }
    const refs = list.map(q => ({ id: q.id }));
    return count > 0 ? refs.slice(0, count) : refs;
  }
  // One round at a time (infinite games / universal)
  function pickRound(settings, qIndex) {
    const list = pickQuestions(settings, 0);
    if (!list.length) return genMath(settings, qIndex);
    return list[qIndex % list.length];
  }

  // Turn a ref into a live question object (with .q/.a/.cat/.diff).
  function resolve(ref) {
    if (!ref) return null;
    if (ref.id) { const q = BY_ID.get(ref.id); return q || null; }
    return { id: 'inline', q: String(ref.q || ''), a: (ref.a || []).map(String), cat: ref.cat || 'Custom', diff: ref.diff || 'medium' };
  }

  // ---- host-written custom questions ----
  function sanitizeCustom(c) {
    if (!c || !c.q || !Array.isArray(c.a) || c.a.length < 6) return null;
    // answers may arrive as {n, s} objects or saved "name|score" strings
    const norm = c.a.map(x => {
      if (typeof x === 'string') { const i = x.indexOf('|'); return i < 0 ? { n: x, s: 30 } : { n: x.slice(0, i), s: +x.slice(i + 1) || 30 }; }
      return x;
    });
    const a = norm.filter(x => x && x.n).map(x => ({ n: String(x.n).slice(0, 60), s: [10, 30, 60, 85, 100].includes(+x.s) ? +x.s : 30 }));
    if (a.length < 6) return null;
    if (!a.some(x => x.s === 100)) { // exactly one 100: promote the rarest
      const top = a.reduce((m, x) => x.s > m.s ? x : m, a[0]); top.s = 100;
    }
    const seen = new Set(); const cleaned = [];
    for (const x of a) { const k = (window.Match ? window.Match.norm(x.n) : x.n.toLowerCase()); if (seen.has(k)) continue; seen.add(k); cleaned.push(x); }
    // make sure every rarity tier is present (the game runs on tier coverage)
    for (const t of [10, 30, 60, 85]) {
      if (cleaned.some(x => x.s === t)) continue;
      const cand = cleaned.find(x => x.s !== 100 && cleaned.filter(y => y.s === x.s).length > 1) || cleaned.find(x => x.s !== 100);
      if (cand) cand.s = t;
    }
    return { q: String(c.q).slice(0, 140), a: cleaned.map(x => `${x.n}|${x.s}`), cat: 'Custom', diff: 'medium' };
  }

  // ---- the maths generator ----
  const ri = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
  const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

  function genMath(settings, i) {
    const t = byKey(settings.topic);
    const level = mathLevel(settings.difficulty || 0, settings.age == null ? 15 : settings.age, t ? t.gen : null);
    // seeded rng so re-picks of the same index differ but stay shareable via Firebase
    let seed = (Date.now() ^ (i * 2654435761)) >>> 0;
    const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const nameQ = rng() < (level <= 2 ? 0.5 : 0.35); // "Name a number…" keeps the rarity tiers alive
    const q = nameQ ? genNameNumber(rng, level) : genCompute(rng, level);
    q.cat = 'Maths'; q.diff = level <= 2 ? 'easy' : level <= 4 ? 'medium' : 'hard';
    return q;
  }

  function genNameNumber(rng, level) {
    const t = pick(rng, NAME_TEMPLATES.filter(x => x.min <= level && x.max >= level));
    return { q: t.q(), a: t.a() };
  }
  const NAME_TEMPLATES = [
    { min: 1, max: 7, q: () => 'Name a prime number between 10 and 50.',
      a: () => ['11|30', '13|30', '17|30', '19|30', '23|30', '29|30', '31|30', '37|60', '41|85', '43|85', '47|100'] },
    { min: 1, max: 4, q: () => 'Name a square number below 200.',
      a: () => ['1|10', '4|10', '9|10', '16|10', '25|30', '36|30', '49|30', '64|60', '81|60', '100|60', '121|85', '144|85', '169|100'] },
    { min: 1, max: 7, q: () => 'Name a number in the Fibonacci sequence.',
      a: () => ['1|10', '2|10', '3|10', '5|10', '8|30', '13|30', '21|30', '34|60', '55|60', '89|85', '144|85', '233|100'] },
    { min: 1, max: 4, q: () => 'Name a multiple of 7 below 100.',
      a: () => ['7|10', '14|10', '21|10', '28|30', '35|30', '42|30', '49|60', '56|60', '63|85', '84|85', '91|100'] },
    { min: 2, max: 7, q: () => 'Name an even prime or a power of 2 below 300.',
      a: () => ['2|10', '4|10', '8|10', '16|30', '32|30', '64|30', '128|60', '256|60', '512|85', '1024|100'] },
    { min: 3, max: 7, q: () => 'Name a number that is divisible by 9.',
      a: () => ['9|10', '18|10', '27|10', '36|30', '45|30', '54|30', '63|60', '81|60', '99|85', '117|85', '111|100'] },
  ];

  function genCompute(rng, level) {
    const one = (q, ans, aliases) => ({ q, a: [`${ans}|100`].concat((aliases || []).map(a => `${a}|100`)) });
    if (level === 1) {
      const a = ri(rng, 2, 10), b = ri(rng, 2, 10);
      if (rng() < 0.5) return one(`What is ${a} + ${b}?`, a + b);
      return one(`What is ${Math.max(a, b)} − ${Math.min(a, b)}?`, Math.max(a, b) - Math.min(a, b));
    }
    if (level === 2) {
      const a = ri(rng, 2, 12), b = ri(rng, 2, 12);
      if (rng() < 0.5) return one(`What is ${a} × ${b}?`, a * b);
      return one(`What is ${a * b} ÷ ${a}?`, b);
    }
    if (level === 3) {
      const pct = pick(rng, [10, 20, 25, 50]), base = pick(rng, [40, 60, 80, 120, 200, 240]);
      if (rng() < 0.4) return one(`What is ${pct}% of ${base}?`, base * pct / 100);
      const n = pick(rng, [3, 4, 5]), w = [ri(rng, 2, 9), ri(rng, 2, 9), ri(rng, 2, 9)].slice(0, n);
      const sum = w.reduce((s, x) => s + x, 0);
      if (rng() < 0.5) return one(`What is the mean of ${w.join(', ')}?`, +(sum / w.length).toFixed(2), [String(+(sum / w.length).toFixed(1))]);
      const neg = -ri(rng, 3, 20), pos = ri(rng, 4, 25);
      return one(`What is ${neg} + ${pos}? Watch the sign.`, neg + pos);
    }
    if (level === 4) { // GCSE
      const t = ri(rng, 0, 5);
      if (t === 0) { const x = ri(rng, 1, 12); return one(`Solve for x:  3x = ${3 * x}`, x); }
      if (t === 1) { const a = ri(rng, 2, 9), x = ri(rng, 2, 12), b = ri(rng, 1, 9); return one(`Solve for x:  ${a}x + ${b} = ${a * x + b}`, x); }
      if (t === 2) { const k = pick(rng, [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]]); return one(`A right-angled triangle has shorter sides ${k[0]} and ${k[1]}. How long is the hypotenuse?`, k[2]); }
      if (t === 3) { const n = ri(rng, 2, 12); return one(`What is the value of √${n * n}?`, n); }
      if (t === 4) { const a = ri(rng, 2, 5), b = ri(rng, 1, 9), n = ri(rng, 2, 4); return one(`An arithmetic sequence starts ${a}, ${a + b}, ${a + 2 * b}… What is term number ${n + 2}?`, a + (n + 1) * b); }
      const p = pick(rng, [100, 200, 500]);
      return one(`An item costing £${p} rises by 50%. What is the new price in pounds?`, p * 1.5, [String(p * 1.5)]);
    }
    if (level === 5) { // A-level
      const t = ri(rng, 0, 5);
      if (t === 0) { const a = ri(rng, 2, 6), n = ri(rng, 2, 4), x = ri(rng, 1, 5); return one(`If f(x) = ${a}x^${n}, what is f'(${x})?`, a * n * Math.pow(x, n - 1)); }
      if (t === 1) { const a = ri(rng, 2, 5), n = ri(rng, 2, 3), u = ri(rng, 1, 4), v = u + ri(rng, 1, 4); return one(`What is the value of ∫ from ${u} to ${v} of ${a}x^${n} dx?`, Math.round(a * (Math.pow(v, n + 1) - Math.pow(u, n + 1)) / (n + 1))); }
      if (t === 2) { const b = pick(rng, [2, 3, 5]), e = ri(rng, 2, 6); return one(`What is log base ${b} of ${Math.pow(b, e)}?`, e); }
      if (t === 3) { const s = pick(rng, [['sin 30°', 0.5], ['cos 60°', 0.5], ['tan 45°', 1], ['sin 90°', 1]]); return one(`What is ${s[0]}? Give the exact value as a decimal.`, s[1]); }
      if (t === 4) { const n = ri(rng, 4, 9), r = ri(rng, 2, 5); return one(`What is ${n} choose ${r}?`, nCr(n, r)); }
      const a2 = ri(rng, 2, 5), c2 = a2 + ri(rng, 2, 5);
      return one(`A sequence doubles each time: 1, 2, 4, 8… What is term number ${c2}?`, Math.pow(2, c2 - 1));
    }
    // levels 6-7: extreme Oxford
    const t = ri(rng, 0, 8);
    if (t === 0) { const n = ri(rng, 10, 200); return one(`What is 1 + 2 + … + ${n}?`, n * (n + 1) / 2); }
    if (t === 1) { const n = ri(rng, 4, 12); return one(`What is 1² + 2² + … + ${n}²?`, n * (n + 1) * (2 * n + 1) / 6); }
    if (t === 2) { const a = ri(rng, 12, 99), b = pick(rng, [3, 4, 5, 6, 7, 8, 9]); return one(`What is ${a} mod ${b}?`, a % b); }
    if (t === 3) { const n = ri(rng, 13, 99); return one(`What is the last digit of ${n}^4?`, Math.pow(n % 10, 4) % 10); }
    if (t === 4) { const p = pick(rng, [7, 11, 13, 17, 19]); return one(`How many zeros does ${p}! end in?`, Math.floor(p / 5) + Math.floor(p / 25)); }
    if (t === 5) { const n = ri(rng, 17, 199); return one(`If i = √−1, what is i^${n}? Answer with 1, i, −1 or −i.`, ['1', 'i', '-1', '-i'][n % 4]); }
    if (t === 6) { const n = ri(rng, 5, 9); return one(`Two fair dice are rolled. In how many ways can the sum be ${n}?`, 6 - Math.abs(7 - n)); }
    if (t === 7) { const a = ri(rng, 2, 6); return one(`What is the determinant of the matrix [[${a}, 3], [${a + 1}, ${a + 3}]]?`, a * (a + 3) - 3 * (a + 1)); }
    const n = ri(rng, 3, 7);
    return one(`What is ${n}! ÷ ${n - 1}!?`, n);
  }
  function nCr(n, r) { let x = 1; for (let i = 0; i < r; i++) x = x * (n - i) / (i + 1); return Math.round(x); }

  return { TOPICS, byKey, DIFF_NAMES, pickQuestions, pickRound, resolve, sanitizeCustom, targetDiff, mathLevel, ageBand, QS, BY_ID };
})();
