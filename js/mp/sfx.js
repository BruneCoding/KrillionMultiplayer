// Krillion Multiplayer — SFX: 50 synthesized sound effects (WebAudio, zero files)
// the player can assign to game events, with volume + pitch controls per event.
// Used for typing, chat, joins, digs, TNT, storms, boat game — everywhere.
window.SFX = (function () {
  'use strict';
  let ac = null, master = null;
  const S = load();
  function load() {
    const def = { enabled: true, volume: 0.5 };
    try { return Object.assign(def, JSON.parse(localStorage.getItem('krillion.sfx') || '{}')); } catch (e) { return def; }
  }
  function save() { try { localStorage.setItem('krillion.sfx', JSON.stringify(S)); } catch (e) {} }
  function ctx() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ac = new AC(); master = ac.createGain(); master.gain.value = S.volume; master.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function tone(freq, dur, o) {
    o = o || {}; const a = ctx(); if (!a || !S.enabled) return;
    const t = a.currentTime + (o.at || 0);
    const osc = a.createOscillator(), g = a.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + o.slide), t + dur);
    if (o.vib) { const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = o.vib; lg.gain.value = o.vibAmt || 6; lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); lfo.stop(t + dur); }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + 0.03);
  }
  function noise(dur, o) {
    o = o || {}; const a = ctx(); if (!a || !S.enabled) return;
    const t = a.currentTime + (o.at || 0);
    const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(); src.buffer = buf;
    if (o.rate) src.playbackRate.value = o.rate;
    const f = a.createBiquadFilter(); f.type = o.ftype || 'bandpass'; f.frequency.setValueAtTime(o.freq || 800, t); f.Q.value = o.q || 1;
    if (o.sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, (o.freq || 800) + o.sweep), t + dur);
    const g = a.createGain(); g.gain.setValueAtTime(o.vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + dur + 0.02);
  }

  // ---- the 50 effects ----
  const LIB = {
    blip: () => tone(880, 0.06, { vol: 0.14 }),
    click: () => { tone(1200, 0.03, { vol: 0.1 }); tone(660, 0.05, { at: 0.02, vol: 0.09 }); },
    clack: () => { noise(0.03, { freq: 2400, q: 2, vol: 0.16 }); tone(190, 0.04, { vol: 0.1, type: 'triangle' }); },
    tap: () => tone(520, 0.03, { vol: 0.1, type: 'triangle' }),
    typewriter: () => { noise(0.02, { freq: 3000, q: 3, vol: 0.12 }); tone(1500, 0.02, { at: 0.015, vol: 0.07 }); },
    key1: () => tone(920 + Math.random() * 160, 0.03, { vol: 0.07 }),
    key2: () => { tone(620 + Math.random() * 120, 0.025, { vol: 0.07, type: 'square' }); },
    key3: () => noise(0.022, { freq: 1800 + Math.random() * 800, q: 4, vol: 0.08 }),
    mech: () => { noise(0.04, { freq: 1400, q: 2, vol: 0.12 }); noise(0.05, { at: 0.05, freq: 900, q: 2, vol: 0.1 }); },
    pop: () => tone(320, 0.09, { vol: 0.2, slide: 260, type: 'sine' }),
    ding: () => { tone(1319, 0.4, { vol: 0.16, type: 'triangle' }); tone(1976, 0.5, { at: 0.02, vol: 0.1, type: 'sine' }); },
    chime: () => [523, 659, 784].forEach((f, i) => tone(f, 0.5, { at: i * 0.1, vol: 0.12, type: 'sine' })),
    bell: () => { tone(880, 0.8, { vol: 0.16, type: 'sine', vib: 5, vibAmt: 8 }); },
    gong: () => { tone(98, 1.6, { vol: 0.2, type: 'triangle', vib: 4, vibAmt: 5 }); noise(1.2, { vol: 0.06, freq: 300, q: 0.5 }); },
    coin: () => { tone(988, 0.08, { vol: 0.16 }); tone(1319, 0.3, { at: 0.08, vol: 0.16 }); },
    pickup: () => { tone(392, 0.06, { vol: 0.14 }); tone(523, 0.06, { at: 0.05, vol: 0.14 }); tone(659, 0.1, { at: 0.1, vol: 0.14 }); },
    powerup: () => [262, 330, 392, 523, 659, 784].forEach((f, i) => tone(f, 0.09, { at: i * 0.055, vol: 0.13 })),
    levelup: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { at: i * 0.09, vol: 0.15, type: i % 2 ? 'square' : 'triangle' })),
    arp: () => [440, 554, 659, 880].forEach((f, i) => tone(f, 0.1, { at: i * 0.06, vol: 0.1, type: 'sawtooth' })),
    whoosh: () => noise(0.35, { vol: 0.14, freq: 500, sweep: 1600, q: 0.8 }),
    swoosh: () => noise(0.28, { vol: 0.12, freq: 1800, sweep: -1500, q: 0.8 }),
    zoom: () => tone(220, 0.4, { vol: 0.14, slide: 1400, type: 'sawtooth' }),
    hum: () => { tone(110, 0.5, { vol: 0.1, type: 'sawtooth', vib: 6 }); },
    bubble: () => tone(240, 0.12, { vol: 0.14, slide: 420, type: 'sine' }),
    splash: () => { noise(0.3, { vol: 0.16, freq: 900, sweep: -700, q: 0.7 }); tone(220, 0.15, { vol: 0.08, slide: 160, type: 'sine' }); },
    wave: () => noise(0.8, { vol: 0.1, freq: 500, sweep: -380, q: 0.5 }),
    thunder: () => { noise(1.6, { vol: 0.28, freq: 140, q: 0.4, ftype: 'lowpass' }); noise(0.4, { at: 0.08, vol: 0.2, freq: 700, q: 0.5 }); },
    rain: () => { for (let i = 0; i < 10; i++) noise(0.05, { at: Math.random() * 0.5, vol: 0.05, freq: 2600 + Math.random() * 1500, q: 2 }); },
    wind: () => noise(1.4, { vol: 0.1, freq: 350, sweep: 300, q: 0.4 }),
    dig: () => { noise(0.09, { vol: 0.16, freq: 420, q: 1.2 }); tone(96, 0.06, { vol: 0.12, type: 'triangle' }); },
    crunch: () => { noise(0.12, { vol: 0.16, freq: 250, q: 0.8 }); noise(0.08, { at: 0.06, vol: 0.1, freq: 600, q: 1 }); },
    chop: () => { noise(0.06, { vol: 0.18, freq: 900, q: 1.5 }); tone(140, 0.05, { vol: 0.14, type: 'triangle' }); },
    place: () => tone(180, 0.07, { vol: 0.16, type: 'triangle', slide: -60 }),
    break1: () => { noise(0.16, { vol: 0.18, freq: 700, sweep: -500, q: 0.8 }); tone(120, 0.08, { vol: 0.1, type: 'triangle' }); },
    thud: () => tone(70, 0.18, { vol: 0.22, type: 'sine', slide: -30 }),
    bonk: () => { tone(160, 0.1, { vol: 0.18, type: 'triangle', slide: -80 }); },
    explode: () => { noise(1.3, { vol: 0.32, freq: 260, sweep: -200, q: 0.35, ftype: 'lowpass' }); tone(60, 0.9, { vol: 0.24, type: 'sine', slide: -35 }); noise(0.5, { at: 0.1, vol: 0.16, freq: 1200, sweep: -1000 }); },
    fuse: () => forN(8, i => noise(0.04, { at: i * 0.09, vol: 0.07, freq: 3200, q: 3 })),
    alarm: () => { tone(880, 0.14, { vol: 0.14 }); tone(660, 0.14, { at: 0.16, vol: 0.14 }); tone(880, 0.14, { at: 0.32, vol: 0.14 }); },
    siren: () => { tone(600, 0.5, { vol: 0.1, slide: 500, type: 'sine' }); tone(1100, 0.5, { at: 0.5, vol: 0.1, slide: -500, type: 'sine' }); },
    error: () => { tone(196, 0.16, { vol: 0.16, type: 'sawtooth', slide: -60 }); tone(147, 0.18, { at: 0.1, vol: 0.14, type: 'sawtooth', slide: -40 }); },
    buzz: () => tone(90, 0.3, { vol: 0.16, type: 'sawtooth', vib: 20, vibAmt: 10 }),
    deny: () => { tone(330, 0.09, { vol: 0.13 }); tone(311, 0.14, { at: 0.1, vol: 0.13 }); },
    wrong2: () => tone(233, 0.2, { vol: 0.15, type: 'sawtooth', slide: -100 }),
    fail: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.18, { at: i * 0.12, vol: 0.13, type: 'triangle' })),
    ghost: () => { tone(520, 0.7, { vol: 0.09, type: 'sine', vib: 5, vibAmt: 14, slide: -80 }); },
    spooky: () => { tone(140, 0.9, { vol: 0.1, type: 'sawtooth', vib: 3 }); tone(137, 0.9, { vol: 0.08, type: 'sawtooth', vib: 5 }); },
    magic: () => [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.12, { at: i * 0.05, vol: 0.1, type: 'sine' })),
    sparkle: () => forN(6, i => tone(1500 + Math.random() * 1400, 0.07, { at: i * 0.04, vol: 0.07, type: 'sine' })),
    creak: () => { tone(180, 0.5, { vol: 0.09, type: 'sawtooth', slide: 40, vib: 7, vibAmt: 20 }); },
  };
  function forN(n, f) { for (let i = 0; i < n; i++) f(i); }
  const NAMES = Object.keys(LIB); // exactly 50

  // ---- events -> default sound ----
  const EVENTS = {
    key: 'key1', enter: 'mech', submit: 'blip', correct: 'chime', tier85: 'arp', tier100: 'levelup',
    wrong: 'error', dup: 'deny', tick: 'tap', urgent: 'alarm', zone: 'chime', descend: 'whoosh',
    finish: 'gong', dig: 'dig', explode: 'explode', fuse: 'fuse', place: 'place',
    join: 'pickup', leave: 'wave', chatMsg: 'bubble', chatSend: 'pop', invite: 'bell',
    request: 'siren', accept: 'coin', deny: 'deny', kick: 'bonk', start: 'powerup',
    boatMove: 'hum', boatHit: 'thud', boatUp: 'zoom', storm: 'thunder', treasure: 'sparkle', question: 'magic',
  };

  function play(name, volScale) {
    if (!S.enabled) return;
    const f = LIB[name]; if (!f) return;
    const v = S.volume;
    if (volScale != null) { S.volume = clamp(v * volScale, 0, 1); try { f(); } finally { S.volume = v; } return; }
    try { f(); } catch (e) {}
  }
  function event(evt, volScale) {
    const map = S.events || {};
    const name = map[evt] || EVENTS[evt] || 'blip';
    play(name, volScale);
  }
  // assign a sound to an event (saved)
  function assign(evt, sound) { if (!LIB[sound]) return; S.events = S.events || {}; S.events[evt] = sound; save(); }
  function resetEvent(evt) { if (!S.events) return; delete S.events[evt]; save(); }
  function setVolume(v) { S.volume = clamp(v, 0, 1); if (master) master.gain.value = S.volume; save(); }
  function setEnabled(v) { S.enabled = !!v; save(); }
  function list() { return NAMES; }
  function events() { return Object.keys(EVENTS); }
  function eventDefault(evt) { return EVENTS[evt]; }

  return { play, event, assign, resetEvent, setVolume, setEnabled, list, events, eventDefault,
    get settings() { return S; }, LIB, unlock: () => ctx() };
})();
