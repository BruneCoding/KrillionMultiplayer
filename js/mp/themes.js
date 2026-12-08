// Krillion Multiplayer — MPS themes.
// Visual themes (classic, setting sun, midnight, blood moon, aurora…) the user
// can pick for themselves, hosts can force on a whole party, and players can
// even upload their own background image for a fully client-side custom theme.
window.MPThemes = (function () {
  'use strict';

  const THEMES = [
    { key: 'classic', name: 'Krillion Classic', desc: 'the deep blue you know',
      water: [[0, '#2a6f96'], [120, '#215a80'], [200, '#1b4568'], [500, '#152f4c'], [1000, '#101f36'], [2500, '#0c182b'], [4000, '#091322'], [5000, '#071427'], [6000, '#040b18'], [7200, '#020610']] },
    { key: 'sunset', name: 'Setting Sun', desc: 'orange sky, violet sea',
      bands: ['#ffd9a8', '#ffb98a', '#f89a80', '#e07a8a', '#b05f8f', '#7a4a80'],
      water: [[0, '#c96a5a'], [120, '#a85660'], [200, '#8a4a68'], [500, '#5f3a63'], [1000, '#432d55'], [2500, '#301f42'], [4000, '#201536'], [5000, '#151028'], [6000, '#0a0818'], [7200, '#05040e']],
      sun: '#ff8f4d', sunGlow: '255,143,77', surfTop: '#ffd9a8', rays: '255,190,140' },
    { key: 'midnight', name: 'Midnight', desc: 'moonlit and quiet',
      bands: ['#0e1630', '#121c3c', '#16234a', '#1b2a58', '#203163', '#263a6e'],
      water: [[0, '#101f3c'], [120, '#0d1a33'], [200, '#0a162c'], [500, '#081224'], [1000, '#060d1b'], [2500, '#040913'], [4000, '#030610'], [5000, '#02040c'], [6000, '#010307'], [7200, '#000104']],
      sun: '#dfe6f5', sunGlow: '190,205,235', surfTop: '#263a6e', rays: '150,175,235' },
    { key: 'bloodmoon', name: 'Blood Moon', desc: 'crimson water',
      bands: ['#3a0e14', '#451217', '#52171d', '#601c23', '#6e2128', '#7d262d'],
      water: [[0, '#7a1f26'], [120, '#661a21'], [200, '#56161c'], [500, '#451217'], [1000, '#350d12'], [2500, '#26090d'], [4000, '#1a060a'], [5000, '#120407'], [6000, '#0a0204'], [7200, '#050102']],
      sun: '#ff5a4d', sunGlow: '255,90,77', surfTop: '#7d262d', rays: '255,120,100' },
    { key: 'aurora', name: 'Aurora', desc: 'polar greens',
      bands: ['#0b2830', '#0d3238', '#0f3d40', '#12484a', '#15544f', '#1a6154'],
      water: [[0, '#12554f'], [120, '#0f4a46'], [200, '#0c403d'], [500, '#09332f'], [1000, '#072725'], [2500, '#051c1b'], [4000, '#041414'], [5000, '#030d0e'], [6000, '#020808'], [7200, '#010404']],
      sun: '#8effc9', sunGlow: '142,255,201', surfTop: '#1a6154', rays: '142,255,201' },
    { key: 'toxic', name: 'Toxic Tide', desc: 'radioactive lime',
      bands: ['#2c3a0e', '#333d12', '#3a4216', '#42481b', '#4a4f1f', '#525624'],
      water: [[0, '#4f5620'], [120, '#454b1d'], [200, '#3c411a'], [500, '#303515'], [1000, '#252911'], [2500, '#1b1e0d'], [4000, '#131509'], [5000, '#0c0d06'], [6000, '#060703'], [7200, '#030302']],
      sun: '#d4ff4d', sunGlow: '212,255,77', surfTop: '#525624', rays: '190,255,77' },
    { key: 'dawn', name: 'Dawn', desc: 'pale gold morning',
      bands: ['#ffeccf', '#ffe2b8', '#ffd7a6', '#f7caa0', '#e8bda0', '#d4b1a2'],
      water: [[0, '#9a8fa8'], [120, '#877b9c'], [200, '#756a8d'], [500, '#615878'], [1000, '#4e4663'], [2500, '#3c3550'], [4000, '#2c273e'], [5000, '#1e1a2d'], [6000, '#120f1d'], [7200, '#080611']],
      sun: '#fff3b8', sunGlow: '255,236,170', surfTop: '#ffeccf', rays: '255,224,180' },
    { key: 'abyss', name: 'Void', desc: 'almost nothing at all',
      bands: ['#0a0a12', '#0c0c16', '#0e0e1a', '#10101e', '#121222', '#141426'],
      water: [[0, '#0d0d17'], [120, '#0b0b14'], [200, '#090911'], [500, '#07070d'], [1000, '#050509'], [2500, '#040406'], [4000, '#030304'], [5000, '#020203'], [6000, '#010101'], [7200, '#000000']],
      sun: '#8a8fa8', sunGlow: '120,126,150', surfTop: '#141426', rays: '120,126,150' },
  ];
  const byKey = k => THEMES.find(t => t.key === k) || null;

  const LS_KEY = 'krillion.mp.theme';
  let mine = { key: 'classic', bg: null };

  function load() { try { const v = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); if (v && v.key) mine = v; } catch (e) {} }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(mine)); } catch (e) {} }
  load();

  // apply a theme key (or null = classic) to the current renderer
  function apply(key) {
    const t = byKey(key || 'classic');
    if (window.Ocean) Ocean.setTheme(t && t !== THEMES[0] ? t : null);
    // css accent hints
    const root = document.documentElement;
    if (t) { root.style.setProperty('--th-sky', (t.bands && t.bands[0]) || '#0b1d36'); root.style.setProperty('--th-deep', t.water[t.water.length - 1][1]); }
    else { root.style.removeProperty('--th-sky'); root.style.removeProperty('--th-deep'); }
    document.body.dataset.theme = t ? t.key : 'classic';
  }
  function setMine(key) { mine.key = key || 'classic'; save(); apply(mine.key); applyBg(); }
  function getMine() { return mine.key; }

  // client-side uploaded background: stored as a dataURL, drawn behind everything
  const BG_KEY = 'krillion.mp.themeBG';
  function applyBg() {
    let el = document.getElementById('mp-user-bg');
    if (!mine.bg) { if (el) el.remove(); document.body.classList.remove('has-user-bg'); return; }
    if (!el) { el = document.createElement('div'); el.id = 'mp-user-bg'; (document.body.firstElementChild || document.body).parentNode.insertBefore(el, document.body.firstElementChild); }
    el.style.backgroundImage = `url(${mine.bg})`;
    document.body.classList.add('has-user-bg');
  }
  function uploadBg(file) {
    return new Promise((res, rej) => {
      if (!file || !/^image\//.test(file.type)) return rej(new Error('Pick an image file'));
      if (file.size > 6 * 1024 * 1024) return rej(new Error('Max 6 MB image'));
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          // downscale to keep localStorage sane
          const c = document.createElement('canvas');
          c.width = Math.min(1920, img.width); c.height = Math.round(img.height * (c.width / img.width));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          let url = c.toDataURL('image/jpeg', 0.72);
          try { localStorage.setItem(BG_KEY, url); } catch (e) { url = c.toDataURL('image/jpeg', 0.5); try { localStorage.setItem(BG_KEY, url); } catch (e2) { return rej(new Error('Image too large for this browser')); } }
          mine.bg = localStorage.getItem(BG_KEY); save(); applyBg(); res(true);
        };
        img.onerror = () => rej(new Error('Could not read that image'));
        img.src = fr.result;
      };
      fr.onerror = () => rej(new Error('Could not read that file'));
      fr.readAsDataURL(file);
    });
  }
  function clearBg() { try { localStorage.removeItem(BG_KEY); } catch (e) {} mine.bg = null; save(); applyBg(); }
  function initBg() {
    try { const v = localStorage.getItem(BG_KEY); if (v) mine.bg = v; } catch (e) {}
    apply(mine.key); applyBg();
  }

  return { THEMES, byKey, apply, setMine, getMine, uploadBg, clearBg, initBg, get hasBg() { return !!mine.bg; } };
})();
