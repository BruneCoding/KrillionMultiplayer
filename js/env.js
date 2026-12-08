// Krillion — environment loader (.env style, no build step needed).
//
// Where config comes from, in priority order:
//   1. `krillion.env.local` in localStorage — what the Settings / Customise
//      "GROQ API KEY" box writes. Stays in the player's own browser.
//   2. An inline `window.KRILLION_ENV = { KEY: "value", ... }` object, if a page
//      embeds one before this script.
//   3. A plain `.env` file next to index.html (or at the site root), fetched at
//      boot. Works with `python3 -m http.server 8000` AND on GitHub Pages if you
//      upload a .env — but .env is gitignored by default so it never leaks.
//   4. Whatever default the caller passes to get(key, fallback).
//
// SECURITY NOTE: a key shipped to a static site is visible to anyone who opens
// DevTools. Keep the real .env OUT of git (see .gitignore) and let players paste
// their own key in Settings — that lives only in their localStorage.
const ENV_ROOT = typeof window !== 'undefined' ? window : globalThis;
ENV_ROOT.KrillionEnv = (function () {
  'use strict';
  const BROWSER = typeof window !== 'undefined';
  const LOCAL_KEY = 'krillion.env.local';   // overrides typed into the Settings UI
  const FILE_KEY = 'krillion.env.file';     // cached parse of the last .env fetch

  const state = { local: {}, inline: {}, file: {}, loaded: false };
  const noop = () => {};
  let readyPromise = null;

  // ---------- .env parsing (shared with the Node tests) ----------
  function parse(text) {
    const out = {};
    if (typeof text !== 'string') return out;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      // strip matching quotes and trailing inline comments outside quotes
      if ((val.startsWith('"') && val.endsWith('"') && val.length > 1) ||
          (val.startsWith("'") && val.endsWith("'") && val.length > 1)) {
        val = val.slice(1, -1);
      } else {
        const hash = val.search(/(^|\s)#/);
        if (hash === 0) val = '';
        else if (hash > 0) val = val.slice(0, hash).trim();
      }
      if (key) out[key] = val;
    }
    return out;
  }

  function readLS(key) {
    if (!BROWSER) return {};
    try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeLS(key, obj) {
    if (!BROWSER) return;
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) { /* private mode */ }
  }

  function sources() {
    // Node (tools/tests): process.env wins, then local overrides
    const sources = [];
    if (typeof process !== 'undefined' && process.env) sources.push(process.env);
    sources.push(state.local, state.inline, state.file);
    return sources;
  }

  function get(key, fallback) {
    for (const s of sources()) {
      if (s && s[key] != null && String(s[key]).trim() !== '') return String(s[key]).trim();
    }
    return fallback;
  }
  function has(key) { return get(key, null) != null; }
  function sourceOf(key) {
    if (typeof process !== 'undefined' && process.env && process.env[key]) return 'process';
    if (state.local[key]) return 'browser';
    if (state.inline[key]) return 'inline';
    if (state.file[key]) return 'env';
    return 'none';
  }
  function getAll() {
    const out = {};
    for (const s of [...sources()].reverse()) Object.assign(out, s);
    return out;
  }

  // ---------- Settings-UI overrides (this browser only) ----------
  function setLocal(key, value) {
    const l = readLS(LOCAL_KEY);
    if (value == null || String(value).trim() === '') delete l[key];
    else l[key] = String(value).trim();
    writeLS(LOCAL_KEY, l);
    state.local = l;
  }
  function clearLocal() { writeLS(LOCAL_KEY, {}); state.local = {}; }

  // ---------- fetching a .env from the static site ----------
  function candidateUrls() {
    if (!BROWSER || !location) return [];
    const urls = [new URL('.env', location.href).href];
    try {
      const root = new URL('/.env', location.href);
      if (!urls.includes(root.href)) urls.push(root.href);
    } catch (e) { /* about:blank-ish */ }
    return urls;
  }

  function load() {
    if (readyPromise) return readyPromise;
    state.local = readLS(LOCAL_KEY);
    if (BROWSER && window.KRILLION_ENV && typeof window.KRILLION_ENV === 'object') state.inline = window.KRILLION_ENV;
    if (!BROWSER || typeof fetch !== 'function') { // Node or ancient browser
      state.loaded = true;
      readyPromise = Promise.resolve();
      return readyPromise;
    }
    // instant: whatever the last successful fetch cached (survives reloads)
    state.file = readLS(FILE_KEY);
    readyPromise = (async () => {
      for (const url of candidateUrls()) {
        try {
          const res = await fetch(url, { cache: 'no-cache' });
          if (!res.ok) continue; // 404 = no .env here — fine, GitHub Pages default
          const text = await res.text();
          const parsed = parse(text);
          if (Object.keys(parsed).length) { state.file = parsed; writeLS(FILE_KEY, parsed); }
          break;
        } catch (e) { /* unreachable — try the next candidate */ }
      }
      state.loaded = true;
    })();
    return readyPromise;
  }

  // kick off immediately; pages that need a value await KrillionEnv.ready
  load();

  return { get, has, sourceOf, getAll, setLocal, clearLocal, parse, load, get ready() { return readyPromise || load(); }, get loaded() { return state.loaded; } };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ENV_ROOT.KrillionEnv;
