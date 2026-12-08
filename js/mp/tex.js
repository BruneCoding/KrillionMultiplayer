// Krillion Multiplayer — MPTex: Minecraft texture manager for Mineillion.
// Loads the real block / particle / entity / item / environment textures from
// the bundled packs (assets/mc = BLOCKS 8X8 default, assets/bloxd = bloxd.io).
// Packs are hot-swappable by the host; missing bloxd textures fall back to default.
window.MPTex = (function () {
  'use strict';

  // resolve the site root from this script's own URL (<root>/js/mp/tex.js),
  // so textures load from any depth (/, /multiplayer/, /boatinggoating/)
  const BASE = (document.currentScript && document.currentScript.src)
    ? new URL('../../', document.currentScript.src).pathname
    : '/';

  const PACKS = {
    default: { dir: BASE + 'assets/mc/', name: 'BLOCKS 8X8 (default)' },
    bloxd: { dir: BASE + 'assets/bloxd/', name: 'bloxd.io' },
  };

  let packKey = 'default';
  const cache = new Map();     // key: pack:file -> Image|null
  const loading = new Map();

  function file(rel) {
    const key = packKey + ':' + rel;
    if (cache.has(key)) return cache.get(key);
    const img = new Image();
    img.decoding = 'async';
    const url = PACKS[packKey].dir + rel;
    loading.set(key, img);
    cache.set(key, img);
    img.onload = () => { img._ok = true; };
    img.onerror = () => { img._ok = false; tryFallback(); };
    img.src = url;
    function tryFallback() {
      if (packKey === 'default') return;
      const fkey = 'default:' + rel;
      if (!cache.has(fkey)) { cache.delete(key); return; }
      // point this key at the default image once it exists
      const fb = cache.get(fkey);
      const swap = () => cache.set(key, fb);
      if (fb._ok) swap(); else fb.addEventListener('load', swap, { once: true });
    }
    return img;
  }

  // Draw a block texture stretched into (x, y, w, h). Missing texture = dark checker.
  function block(ctx, name, x, y, w, h) {
    const img = file('block/' + name + '.png');
    if (img._ok) { ctx.drawImage(img, x, y, w, h); return true; }
    ctx.fillStyle = '#1c1c22'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#2c2c34'; ctx.fillRect(x, y, w / 2, h / 2); ctx.fillRect(x + w / 2, y + h / 2, w / 2, h / 2);
    return false;
  }
  function particle(ctx, name, x, y, w, h, alpha) {
    const img = file('particle/' + name + '.png');
    if (!img._ok) return false;
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.drawImage(img, x, y, w, h);
    if (alpha != null) ctx.globalAlpha = 1;
    return true;
  }
  function entity(ctx, name, x, y, w, h, flip) {
    const img = file('entity/' + name + '.png');
    if (!img._ok) return false;
    if (flip) { ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, w, h); ctx.restore(); }
    else ctx.drawImage(img, x, y, w, h);
    return true;
  }
  function item(ctx, name, x, y, w, h, rot) {
    const img = file('item/' + name + '.png');
    if (!img._ok) return false;
    if (rot) { ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot); ctx.drawImage(img, -w / 2, -h / 2, w, h); ctx.restore(); }
    else ctx.drawImage(img, x, y, w, h);
    return true;
  }
  function env(ctx, name, x, y, w, h) {
    const img = file('environment/' + name + '.png');
    if (!img._ok) return false;
    ctx.drawImage(img, x, y, w, h);
    return true;
  }

  function setPack(key) {
    if (!PACKS[key]) key = 'default';
    if (key === packKey) return;
    packKey = key;
  }
  function getPack() { return packKey; }
  function packName(key) { return (PACKS[key] || PACKS.default).name; }
  const PACK_LIST = () => Object.keys(PACKS).map(k => [k, PACKS[k].name]);

  // handy palette lookups (used for matching UI colors to the world)
  const AVG = { grass: '#6aa84f', dirt: '#8a6440', stone: '#7f7f7f' };

  return { file, block, particle, entity, item, env, setPack, getPack, packName, PACK_LIST, AVG, PACKS };
})();
