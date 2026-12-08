// Krillion Multiplayer — nametag styles (20+ options).
// A nametag = { style, c1, c2 }. Rendering lives in css/mp.css (.mp-tag.t-<style>).
window.MPTag = (function () {
  'use strict';

  const STYLES = [
    { id: 'solid', name: 'Solid Colour', colors: 1 },
    { id: 'gradient', name: 'Gradient', colors: 2 },
    { id: 'rainbow', name: 'Rainbow Flow', colors: 0 },
    { id: 'rainbowSlide', name: 'Rainbow Slide', colors: 0 },
    { id: 'pulse', name: 'Pulse', colors: 1 },
    { id: 'glow', name: 'Neon Glow', colors: 1 },
    { id: 'outline', name: 'Pixel Outline', colors: 1 },
    { id: 'shadow', name: 'Hard Shadow', colors: 1 },
    { id: 'caps', name: 'ALL CAPS', colors: 1 },
    { id: 'spaced', name: 'Spaced Letters', colors: 1 },
    { id: 'wave', name: 'Wavy Letters', colors: 1 },
    { id: 'blink', name: 'Blink', colors: 1 },
    { id: 'flicker', name: 'Neon Flicker', colors: 1 },
    { id: 'cursor', name: 'Typewriter', colors: 1 },
    { id: 'sparkle', name: 'Sparkle', colors: 1 },
    { id: 'pill', name: 'Pill Badge', colors: 2 },
    { id: 'box', name: 'Boxed', colors: 2 },
    { id: 'italic', name: 'Italic Slant', colors: 1 },
    { id: 'shake', name: 'Shake', colors: 1 },
    { id: 'bounce', name: 'Bounce', colors: 1 },
    { id: 'underline', name: 'Slide Underline', colors: 1 },
    { id: 'gradglow', name: 'Gradient Glow', colors: 2 },
  ];
  const BY_ID = Object.fromEntries(STYLES.map(s => [s.id, s]));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // letters styles: each letter wrapped in a span with a staggered delay
  function letters(name, cls) {
    return `<span class="${cls}">` + [...esc(name)].map((ch, i) =>
      `<span style="animation-delay:${(i * 0.08).toFixed(2)}s">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('') + '</span>';
  }

  // Render a nametag. user = {name, tag:{style,c1,c2}}; opts = {small}
  function render(user, opts) {
    const t = (user && user.tag) || {};
    const id = BY_ID[t.style] ? t.style : 'solid';
    const name = esc((user && user.name) || '???');
    const c1 = /^#[0-9a-fA-F]{6}$/.test(t.c1 || '') ? t.c1 : '#9ff3f7';
    const c2 = /^#[0-9a-fA-F]{6}$/.test(t.c2 || '') ? t.c2 : '#ff5c8a';
    const sm = opts && opts.small ? ' sm' : '';
    if (id === 'wave') return `<span class="mp-tag t-wave${sm}" style="--t1:${c1};--t2:${c2}">${letters(user.name, 'tag-letters')}</span>`;
    if (id === 'spaced') return `<span class="mp-tag t-spaced${sm}" style="--t1:${c1};--t2:${c2}">${letters(user.name, 'tag-letters space')}</span>`;
    if (id === 'caps') return `<span class="mp-tag t-caps${sm}" style="--t1:${c1};--t2:${c2}">${name.toUpperCase()}</span>`;
    if (id === 'cursor') return `<span class="mp-tag t-cursor${sm}" style="--t1:${c1};--t2:${c2}">${name}<i class="tag-caret">_</i></span>`;
    return `<span class="mp-tag t-${id}${sm}" style="--t1:${c1};--t2:${c2}">${name}</span>`;
  }

  const DEFAULT = () => ({ style: 'solid', c1: '#9ff3f7', c2: '#ff5c8a' });
  function valid(tag) {
    if (!tag || typeof tag !== 'object') return DEFAULT();
    return { style: BY_ID[tag.style] ? tag.style : 'solid', c1: validColor(tag.c1, '#9ff3f7'), c2: validColor(tag.c2, '#ff5c8a') };
  }
  function validColor(c, fb) { return /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : fb; }
  return { STYLES, BY_ID, render, valid, DEFAULT };
})();
