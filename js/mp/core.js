// Krillion Multiplayer — core: Firebase, identity (login / guest), presence,
// invite inbox and the chat popup shared by every MP screen.
window.MPCore = (function () {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');

  const CFG = {
    apiKey: 'AIzaSyD8y688pS9DuPGqjWHZRpp21Fp98vfOEaY',
    authDomain: 'testing-3c4e4.firebaseapp.com',
    databaseURL: 'https://testing-3c4e4-default-rtdb.europe-west1.firebasedatabase.app',
    projectId: 'testing-3c4e4',
    storageBucket: 'testing-3c4e4.firebasestorage.app',
    messagingSenderId: '35583575367',
    appId: '1:35583575367:web:db7ed11b5417955065f862',
    measurementId: 'G-0KWS0ZVY0C',
  };
  // .env / Settings overrides (js/env.js) win over the baked-in defaults —
  // see .env.example. The web config above is public by design (Firebase
  // restricts what it can do via database.rules.json), so this is convenience,
  // not secrecy.
  function applyEnv() {
    const E = window.KrillionEnv;
    if (!E) return;
    const map = { FIREBASE_API_KEY: 'apiKey', FIREBASE_AUTH_DOMAIN: 'authDomain', FIREBASE_DATABASE_URL: 'databaseURL', FIREBASE_PROJECT_ID: 'projectId', FIREBASE_STORAGE_BUCKET: 'storageBucket', FIREBASE_APP_ID: 'appId' };
    for (const [envKey, cfgKey] of Object.entries(map)) {
      const v = E.get(envKey, '');
      if (v) CFG[cfgKey] = v;
    }
  }

  // ---------- state ----------
  let db = null, connected = false, serverOffset = 0;
  const me = { uid: null, name: null, fish: MPFish.DEFAULT, tag: MPTag.DEFAULT(), skin: { mode: 'random', name: 'steve' }, account: null, ready: false };
  let presenceRef = null, onUsersCb = null, onInboxCb = null, statusStr = 'Browsing';
  let partyId = null;

  const PKEY = 'krillion.mp.profile', UKEY = 'krillion.mp.uid', AKEY = 'krillion.mp.account';

  // ---------- helpers ----------
  async function sha(s) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const nameKey = n => String(n).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
  const validName = n => typeof n === 'string' && /^[A-Za-z0-9 _.'\-!?#@$]{2,16}$/.test(n.trim());
  const serverNow = () => Date.now() + serverOffset;
  const root = () => db.ref('mp');
  function toast(msg) { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); }

  function loadLocal() {
    try {
      const p = JSON.parse(localStorage.getItem(PKEY) || 'null');
      if (p && p.name && validName(p.name)) {
        me.name = p.name;
        if (p.fish && MPFish.byId(p.fish)) me.fish = p.fish;
        me.tag = MPTag.valid(p.tag);
        if (p.skin && p.skin.mode) me.skin = p.skin;
      }
      me.account = localStorage.getItem(AKEY) || null;
    } catch (e) { /* fresh browser */ }
    let uid = localStorage.getItem(UKEY);
    if (!uid) { uid = 'g' + Math.random().toString(36).slice(2, 10); localStorage.setItem(UKEY, uid); }
    me.uid = uid;
  }
  function saveLocal() {
    try { localStorage.setItem(PKEY, JSON.stringify({ name: me.name, fish: me.fish, tag: me.tag, skin: me.skin })); } catch (e) {}
  }

  // ---------- presence ----------
  function writePresence() {
    if (!db || !me.uid || !me.name) return;
    if (!presenceRef) presenceRef = db.ref('mp/presence/' + me.uid);
    presenceRef.onDisconnect().remove();
    presenceRef.set({ name: me.name, fish: me.fish, tag: me.tag, skin: me.skin, status: statusStr, partyId: partyId || null, guest: !me.account, upd: serverNow() });
  }
  function setStatus(s) { statusStr = s || 'Browsing'; writePresence(); }
  function setPartyId(pid) { partyId = pid || null; writePresence(); }
  function updateProfileFields() { saveLocal(); writePresence(); }

  function watchUsers(cb) {
    onUsersCb = cb;
    root().child('presence').on('value', snap => {
      const users = [];
      snap.forEach(ch => { const u = ch.val(); u.uid = ch.key; if (u.uid !== me.uid || u.name === me.name) users.push(u); });
      if (onUsersCb) onUsersCb(users);
    });
  }

  // ---------- accounts (lightweight, stored in the RTDB) ----------
  async function register(name, pass) {
    if (!validName(name)) throw new Error('Names are 2–16 letters, numbers or - _ . \' ! ?');
    if (!pass || pass.length < 3) throw new Error('Password needs at least 3 characters');
    const nk = nameKey(name); if (!nk) throw new Error('Pick a name with letters or numbers');
    const ref = root().child('accounts/' + nk);
    const snap = await ref.get();
    if (snap.exists()) throw new Error('That name is taken');
    const salt = Math.random().toString(36).slice(2, 12);
    const h = await sha(pass + '|' + salt);
    await ref.set({ name: name.trim(), hash: h, salt, fish: me.fish, tag: me.tag, skin: me.skin, created: serverNow() });
    await login(name, pass, true);
  }
  async function login(name, pass, silent) {
    const nk = nameKey(name);
    const snap = await root().child('accounts/' + nk).get();
    if (!snap.exists()) throw new Error('No account with that name');
    const acc = snap.val();
    const h = await sha(pass + '|' + acc.salt);
    if (h !== acc.hash) throw new Error('Wrong password');
    me.account = nk; localStorage.setItem(AKEY, nk);
    if (acc.fish && MPFish.byId(acc.fish)) me.fish = acc.fish;
    if (acc.tag) me.tag = MPTag.valid(acc.tag);
    if (acc.skin) me.skin = acc.skin;
    me.name = acc.name || name;
    // account uid keeps presence stable across devices
    localStorage.setItem(UKEY, 'a' + nk); me.uid = 'a' + nk;
    if (presenceRef) { presenceRef.remove(); presenceRef = null; }
    saveLocal(); writePresence();
    if (!silent) toast('Logged in as ' + me.name);
    return true;
  }
  function logout() {
    me.account = null; localStorage.removeItem(AKEY);
    const uid = 'g' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(UKEY, uid); me.uid = uid;
    if (presenceRef) { presenceRef.remove(); presenceRef = null; }
    writePresence();
    toast('Logged out — playing as guest');
  }
  // persist the customisation to the account node too, if logged in
  function pushAccountProfile() {
    if (!me.account || !db) return;
    root().child('accounts/' + me.account).update({ fish: me.fish, tag: me.tag, skin: me.skin, name: me.name });
  }

  // ---------- invite inbox ----------
  function watchInbox(cb) {
    onInboxCb = cb;
    root().child('inbox/' + me.uid).on('value', snap => {
      const v = snap.val();
      if (onInboxCb) onInboxCb(v);
    });
  }
  async function sendInvite(uid, payload) {
    await root().child('inbox/' + uid).set(Object.assign({ t: 'invite', ts: serverNow() }, payload));
  }
  function clearInbox() { root().child('inbox/' + me.uid).remove(); }

  // ---------- chat popup (v3: child_added stream — no flicker, no focus stealing) ----------
  const Chat = (function () {
    let ref = null, title = 'CHAT', open = false, unread = 0, lastSend = 0, listener = null, boundPath = null, seen = 0, slowMs = 0;
    function bind(opts) {
      const newRef = opts.ref;
      if (!newRef || opts.enabled === false) return unbind();
      const path = newRef.toString ? newRef.toString() : String(newRef);
      ref = newRef; title = opts.title || 'CHAT'; slowMs = opts.slowMs || 0;
      $('#mp-chat-title').textContent = title;
      if (boundPath === path && listener) { $('#mp-chat-toggle').style.display = ''; return; } // already listening here
      unbind(true);
      boundPath = path;
      seen = 0;
      $('#mp-chat-msgs').innerHTML = '';
      // stream only the last 150 messages; new arrivals append instead of re-rendering everything
      listener = newRef.limitToLast(150).on('child_added', snap => {
        const m = snap.val(); if (!m) return;
        seen++;
        if (seen > 1) { if (window.SFX) SFX.event('chatMsg'); } // not for the initial bulk load
        appendMsg(m);
      }, err => toast('Chat unavailable on this party'));
      $('#mp-chat-toggle').style.display = '';
    }
    function unbind(keepHidden) {
      if (ref && listener) { try { ref.limitToLast(150).off('child_added', listener); } catch (e) { try { ref.off(); } catch (e2) {} } }
      ref = null; listener = null; boundPath = null; seen = 0;
      if (!keepHidden) { $('#mp-chat-toggle').style.display = 'none'; hide(); }
    }
    function appendMsg(m) {
      const box = $('#mp-chat-msgs'); if (!box) return;
      const p = document.createElement('p');
      if (m.sys) { p.className = 'mp-chat-sys'; p.textContent = m.text; }
      else {
        p.className = 'mp-chat-line' + (m.uid === me.uid ? ' mine' : '');
        const u = { name: m.name || '?', tag: m.tag || MPTag.DEFAULT() };
        const fish = m.fish && MPFish.byId(m.fish) ? m.fish : MPFish.DEFAULT;
        p.innerHTML = `${MPFish.html(fish, 22)} ${MPTag.render(u, { small: true })}<span class="mp-chat-text">${esc(m.text)}</span>`;
      }
      const stick = box.scrollTop + box.clientHeight > box.scrollHeight - 80;
      box.appendChild(p);
      while (box.children.length > 150) box.removeChild(box.firstChild);
      if (stick || m.uid === me.uid) box.scrollTop = box.scrollHeight;
      if (!open) { unread++; const b = $('#mp-chat-badge'); b.textContent = unread > 9 ? '9+' : String(unread); b.style.display = unread ? '' : 'none'; }
    }
    function send() {
      const inp = $('#mp-chat-input'); const text = inp.value.trim().slice(0, 200);
      if (!text || !ref) return;
      if (Date.now() - lastSend < Math.max(700, slowMs)) { if (slowMs > 700) toast('Slow mode — wait a moment'); return; } // rate limit / host slow mode
      lastSend = Date.now();
      ref.push().set({ uid: me.uid, name: me.name, fish: me.fish, tag: me.tag, text, ts: serverNow() })
        .then(() => { if (window.SFX) SFX.event('chatSend'); })
        .catch(() => toast('Message failed to send'));
      inp.value = '';
    }
    function toggle() { open ? hide() : show(); }
    function show() {
      open = true; unread = 0; $('#mp-chat-badge').style.display = 'none';
      $('#mp-chat').classList.add('open');
      const box = $('#mp-chat-msgs'); box.scrollTop = box.scrollHeight;
      // never steal focus from the game answer input — the old popup did and broke typing
      const answer = document.getElementById('mp-answer');
      if (!answer || document.activeElement !== answer) setTimeout(() => { const c = $('#mp-chat-input'); if (open && c && document.activeElement === document.body) c.focus(); }, 60);
    }
    function hide() { open = false; $('#mp-chat').classList.remove('open'); const c = $('#mp-chat-input'); if (c && document.activeElement === c) c.blur(); }
    function isOpen() { return open; }
    // host/driver keeps the chat node tidy
    setInterval(() => { if (ref) ref.limitToLast(400).once('value', snap => { if (snap.numChildren() > 300) { const del = []; snap.forEach(ch => { if (snap.numChildren() - del.length <= 200) return true; del.push(ch.key); }); if (del.length) { const upd = {}; del.forEach(k => upd[k] = null); ref.update(upd).catch(() => {}); } } }).catch(() => {}); }, 120000);
    return { bind, unbind, toggle, show, hide, send, isOpen, get ref() { return ref; } };
  })();

  // ---------- boot ----------
  let rulesErr = false;
  function init(onReady) {
    loadLocal();
    // .env overrides must land BEFORE initializeApp — wait for the fetch to settle
    (window.KrillionEnv && window.KrillionEnv.ready ? window.KrillionEnv.ready : Promise.resolve()).then(() => {
      applyEnv();
      try {
        firebase.initializeApp(CFG);
        db = firebase.database();
        // local dev: append ?emu=1 to use the Firebase RTDB emulator on this host
        if (/[?&]emu=1/.test(location.search)) db.useEmulator(location.hostname || '127.0.0.1', 9000);
      } catch (e) {
        toast('Firebase failed to load — check your connection');
        if (onReady) onReady(new Error('firebase'));
        return;
      }
      db.ref('.info/serverTimeOffset').on('value', s => { serverOffset = s.val() || 0; });
      db.ref('.info/connected').on('value', s => {
        connected = !!s.val();
        if (connected) writePresence();
        const dot = $('#mp-net-dot'); if (dot) dot.classList.toggle('off', !connected);
      });
      // detect locked-down database rules and explain the fix
      db.ref('mp').limitToLast(1).once('value', () => {}, err => {
        rulesErr = true;
        const msg = 'FIREBASE RULES: this database blocks the game ("' + (err && err.code || 'permission denied') + '"). In the Firebase console → Realtime Database → Rules, allow read/write on mp/ and redeploy.';
        console.warn(msg);
        const show = () => {
          const box = document.querySelector('#mp-home');
          if (!box) return setTimeout(show, 1500);
          let b = document.querySelector('#mp-rules-warn');
          if (!b) { b = document.createElement('div'); b.id = 'mp-rules-warn'; b.className = 'mp-rules-warn'; box.prepend(b); }
          b.innerHTML = msg;
        };
        show();
      });
      me.ready = true;
      if (onReady) onReady(null);
    });
  }

  return {
    init, me, get db() { return db; }, root, serverNow, esc, fmt, toast, validName, nameKey,
    setStatus, setPartyId, watchUsers, writePresence, updateProfileFields, pushAccountProfile,
    register, login, logout, watchInbox, sendInvite, clearInbox, Chat,
    get connected() { return connected; }, get rulesErr() { return rulesErr; },
  };
})();
