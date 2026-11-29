/*! snicker02 Gradients v1.0.0 — shared gradient library for every app on snicker02.github.io
 *
 *  All snicker02 apps share one browser origin, so they share one gradient library. Iris
 *  (/Iris/) is the editor; any other app adds this one classic script (no dependencies) and gets
 *  window.SnickerGradients:
 *
 *    SnickerGradients.list()                 -> records, favourites first, newest first
 *    SnickerGradients.get(id)                -> record | null
 *    SnickerGradients.pick({ title, current }) -> Promise<record|null>   (modal picker, shadow DOM)
 *    SnickerGradients.lut(rec, n = 256)      -> Uint8ClampedArray RGBA (n*4), sRGB
 *    SnickerGradients.sample(rec, t)         -> [r, g, b, a] in 0..1
 *    SnickerGradients.texture(gl, rec, tex?) -> WebGLTexture, 256×1 RGBA, LINEAR, CLAMP (WebGL1 + 2)
 *    SnickerGradients.css(rec, angle = 90)   -> 'linear-gradient(…)'
 *    SnickerGradients.canvas(rec, w, h)      -> HTMLCanvasElement strip
 *    SnickerGradients.save(rec) / remove(id) -> write back (rec needs name + stops; lut is optional)
 *    SnickerGradients.onChange(fn)           -> fires on any change, in any open tab; returns unsubscribe
 *    SnickerGradients.editUrl(id)            -> URL that opens the gradient in Iris
 *    SnickerGradients.GLSL                   -> GLSL ES 1.00 helper: vec4 iris_lut(sampler2D, float t)
 *
 *  Record: { id, name, tags[], stops:[{p, c:'#rrggbb', a, m}], space, hue, interp, bands, lut:<base64 RGBA×256>, fav, updated }
 *  The lut is baked by Iris with its full interpolation (OKLab / OKLCH / spline / midpoints), so consumers
 *  never need to re-implement colour science — just read the lut.
 */
(function () {
  'use strict';
  if (window.SnickerGradients) return;

  const VERSION = '1.0.0';
  const KEY = 'snicker02.gradients.v1';
  const HOME = 'https://snicker02.github.io';
  const ON_SITE = location.hostname === 'snicker02.github.io';
  const IRIS = (ON_SITE ? location.origin : HOME) + '/Iris/';
  const N = 256;

  // ───────────── storage + change events ─────────────
  const listeners = new Set();
  const bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel('snicker02-gradients') : null;
  let cache = null;
  function emit(ev) { cache = null; listeners.forEach(fn => { try { fn(ev); } catch (e) { console.error(e); } }); }
  if (bc) bc.onmessage = e => emit(e.data || { kind: 'change' });
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) emit({ kind: 'change' }); });
  function notify(kind, id) { const ev = { kind, id: id || null }; emit(ev); if (bc) bc.postMessage(ev); }
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  function readAll() {
    if (cache) return cache;
    try { cache = JSON.parse(localStorage.getItem(KEY) || '[]'); if (!Array.isArray(cache)) cache = []; }
    catch (e) { cache = []; }
    return cache;
  }
  function writeAll(arr) {
    try { localStorage.setItem(KEY, JSON.stringify(arr)); }
    catch (e) { throw new Error('gradient library is full (browser storage quota)'); }
    cache = arr;
  }
  const order = (a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.updated || 0) - (a.updated || 0);
  function list() { return readAll().slice().sort(order); }
  function get(id) { return readAll().find(r => r.id === id) || null; }
  function save(rec) {
    if (!rec || !Array.isArray(rec.stops) || rec.stops.length < 1) throw new Error('gradient needs stops');
    const now = Date.now();
    const r = Object.assign({}, rec);
    r.id = r.id || ('g' + now.toString(36) + Math.random().toString(36).slice(2, 7));
    r.name = String(r.name || 'Untitled').slice(0, 120);
    r.tags = Array.isArray(r.tags) ? r.tags : [];
    r.stops = r.stops.map(s => ({ p: +s.p || 0, c: toHex(s.c), a: s.a === undefined ? 1 : +s.a, m: s.m === undefined ? 0.5 : +s.m }));
    if (!r.lut) r.lut = encode(fallbackLut(r));
    r.updated = now; r.created = r.created || now;
    const all = readAll().filter(x => x.id !== r.id);
    all.push(r);
    writeAll(all);
    notify('save', r.id);
    return r;
  }
  function remove(id) { writeAll(readAll().filter(x => x.id !== id)); notify('remove', id); }
  function setFav(id, fav) {
    const all = readAll().map(x => (x.id === id ? Object.assign({}, x, { fav: !!fav, updated: Date.now() }) : x));
    writeAll(all); notify('save', id);
  }

  // ───────────── LUT helpers ─────────────
  function toHex(c) {
    if (typeof c === 'string') return c[0] === '#' ? c.slice(0, 7).toLowerCase() : '#' + c.slice(0, 6).toLowerCase();
    return '#' + [0, 1, 2].map(k => Math.round(Math.max(0, Math.min(1, c[k] > 1 ? c[k] / 255 : c[k])) * 255).toString(16).padStart(2, '0')).join('');
  }
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
  function encode(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const decoded = new WeakMap();
  function decode(rec) {
    if (decoded.has(rec)) return decoded.get(rec);
    let out;
    try {
      const s = atob(rec.lut || '');
      out = new Uint8ClampedArray(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      if (out.length !== N * 4) out = fallbackLut(rec);
    } catch (e) { out = fallbackLut(rec); }
    decoded.set(rec, out);
    return out;
  }
  // plain sRGB interpolation with midpoints — only used when a record has no baked lut (written by another app)
  function fallbackLut(rec) {
    const st = rec.stops.map(s => ({ p: +s.p, c: hexRgb(toHex(s.c)), a: s.a === undefined ? 1 : +s.a, m: s.m || 0.5 })).sort((a, b) => a.p - b.p);
    const out = new Uint8ClampedArray(N * 4);
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      let j = 0;
      while (j < st.length - 2 && t >= st[j + 1].p) j++;
      const a = st[j], b = st[Math.min(st.length - 1, j + 1)];
      let u = b.p - a.p > 1e-9 ? Math.max(0, Math.min(1, (t - a.p) / (b.p - a.p))) : (t < a.p ? 0 : 1);
      if (t <= st[0].p) u = 0;
      if (Math.abs(a.m - 0.5) > 1e-4) u = Math.pow(u, Math.log(0.5) / Math.log(a.m));
      for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round((a.c[k] + (b.c[k] - a.c[k]) * u) * 255);
      out[i * 4 + 3] = Math.round((a.a + (b.a - a.a) * u) * 255);
    }
    return out;
  }
  function lut(rec, n) {
    const src = decode(rec);
    n = n | 0 || N;
    if (n === N) return new Uint8ClampedArray(src);
    const out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const s = sample(rec, n === 1 ? 0 : i / (n - 1));
      for (let k = 0; k < 4; k++) out[i * 4 + k] = Math.round(s[k] * 255);
    }
    return out;
  }
  function sample(rec, t) {
    const src = decode(rec);
    const x = Math.max(0, Math.min(1, +t || 0)) * (N - 1), i = Math.min(N - 2, Math.floor(x)), f = x - i;
    return [0, 1, 2, 3].map(k => (src[i * 4 + k] + (src[i * 4 + 4 + k] - src[i * 4 + k]) * f) / 255);
  }
  function css(rec, angle) {
    const src = decode(rec), parts = [];
    for (let i = 0; i <= 16; i++) {
      const k = Math.round(i / 16 * (N - 1)) * 4;
      parts.push(`rgba(${src[k]},${src[k + 1]},${src[k + 2]},${(src[k + 3] / 255).toFixed(3)}) ${(i / 16 * 100).toFixed(2)}%`);
    }
    return `linear-gradient(${angle === undefined ? 90 : angle}deg, ${parts.join(', ')})`;
  }
  function canvas(rec, w, h) {
    w = w || N; h = h || 1;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d'), img = x.createImageData(w, h), row = lut(rec, w);
    for (let y = 0; y < h; y++) img.data.set(row, y * w * 4);
    x.putImageData(img, 0, 0);
    return c;
  }
  function texture(gl, rec, tex) {
    tex = tex || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(decode(rec).buffer.slice(0)));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  // samples texel centres so t = 0 and t = 1 hit the first and last colour exactly
  const GLSL = 'vec4 iris_lut(sampler2D lut, float t) {\n  return texture2D(lut, vec2((clamp(t, 0.0, 1.0) * 255.0 + 0.5) / 256.0, 0.5));\n}\n';
  function editUrl(id) { const u = new URL(IRIS); if (id) u.searchParams.set('g', id); return u.href; }

  // ───────────── picker UI ─────────────
  const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.bk{position:absolute;inset:0;background:rgba(0,0,0,.55)}
.panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,94vw);max-height:84dvh;display:flex;flex-direction:column;
  background:#11141d;color:#eef2f8;border:1px solid rgba(255,255,255,.14);border-radius:14px;font-size:13px;box-shadow:0 18px 60px rgba(0,0,0,.55)}
@media (max-width:760px) and (orientation:portrait){
  .panel{left:0;right:0;top:auto;bottom:0;transform:none;width:100%;max-height:78dvh;border-radius:14px 14px 0 0;padding-bottom:env(safe-area-inset-bottom)}
}
header{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}
header b{font-size:15px}
.sp{flex:1}
input{flex:1;min-width:0;background:#0a0c12;color:#eef2f8;border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:8px 10px;font:inherit}
button,a.btn{background:#161a26;color:#eef2f8;border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:7px 11px;font:inherit;font-size:12.5px;cursor:pointer;text-decoration:none;white-space:nowrap}
button:hover,a.btn:hover{border-color:rgba(255,255,255,.3)}
.x{width:34px;height:34px;padding:0}
.bar{display:flex;gap:8px;padding:10px 14px}
.list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 14px 14px;display:grid;gap:6px;touch-action:pan-y}
.row{display:grid;grid-template-columns:1fr;gap:4px;padding:6px;border-radius:9px;border:1px solid transparent;background:none;text-align:left;color:inherit}
.row:hover,.row.cur{border-color:rgba(56,226,199,.55);background:rgba(56,226,199,.06)}
.sw{height:26px;border-radius:6px;background-color:#fff;background-image:linear-gradient(45deg,#ccc 25%,transparent 25%,transparent 75%,#ccc 75%),linear-gradient(45deg,#ccc 25%,transparent 25%,transparent 75%,#ccc 75%);background-size:12px 12px;background-position:0 0,6px 6px;position:relative;overflow:hidden}
.sw i{position:absolute;inset:0}
.nm{font-size:12px;color:#cfd6e4;display:flex;gap:6px;align-items:center}
.nm em{font-style:normal;color:#ffd166}
.empty{color:#9aa3b8;text-align:center;padding:28px 10px;line-height:1.6}
footer{display:flex;justify-content:space-between;gap:8px;padding:9px 14px;border-top:1px solid rgba(255,255,255,.08);font-size:12px;color:#717a90}
@media (pointer:coarse){button,a.btn{min-height:40px}.x{width:40px;height:40px}.sw{height:32px}}
`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function pick(opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const host = document.createElement('div');
      host.setAttribute('data-snicker-gradients', VERSION);
      host.style.cssText = 'position:fixed;inset:0;z-index:2147483001';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="bk"></div>
<section class="panel" role="dialog" aria-modal="true" aria-label="Pick a gradient">
  <header><b>${esc(opts.title || 'Gradients')}</b><span class="sp"></span><a class="btn" href="${esc(editUrl())}" target="_blank" rel="noopener">Open Iris ↗</a><button class="x" data-a="close" aria-label="Close">✕</button></header>
  <div class="bar"><input type="search" placeholder="Search name or tag…" aria-label="Search gradients"></div>
  <div class="list"></div>
  <footer><span class="count"></span><span>gradients v${VERSION}</span></footer>
</section>`;
      document.body.appendChild(host);
      const $ = s => root.querySelector(s);
      const input = $('input'), box = $('.list');
      let done = false;
      function finish(v) {
        if (done) return; done = true;
        off(); host.remove(); document.removeEventListener('keydown', key, true);
        resolve(v);
      }
      function render() {
        const q = input.value.trim().toLowerCase();
        const all = list();
        const items = all.filter(r => !q || r.name.toLowerCase().includes(q) || (r.tags || []).some(t => String(t).toLowerCase().includes(q)));
        $('.count').textContent = `${items.length} of ${all.length}`;
        if (!all.length) { box.innerHTML = `<div class="empty">Your gradient library is empty.<br>Open <b>Iris</b> to create, generate or import gradients —<br>they appear here in every snicker02 app.</div>`; return; }
        if (!items.length) { box.innerHTML = '<div class="empty">No match.</div>'; return; }
        box.innerHTML = items.map(r => `<button class="row${r.id === opts.current ? ' cur' : ''}" data-id="${esc(r.id)}"><span class="sw"><i style="background:${css(r)}"></i></span><span class="nm">${r.fav ? '<em>★</em>' : ''}${esc(r.name)}</span></button>`).join('');
      }
      const off = onChange(render);
      root.addEventListener('click', e => {
        const t = e.target.closest('[data-id],[data-a]');
        if (!t) { if (e.target.classList.contains('bk')) finish(null); return; }
        if (t.dataset.a === 'close') finish(null);
        else if (t.dataset.id) finish(get(t.dataset.id));
      });
      input.addEventListener('input', render);
      ['keydown', 'keyup', 'touchstart', 'touchmove', 'wheel'].forEach(ev => host.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); finish(null); } };
      document.addEventListener('keydown', key, true);
      render();
      if (!matchMedia('(pointer: coarse)').matches) input.focus();
    });
  }

  window.SnickerGradients = {
    VERSION, KEY, GLSL,
    list, get, save, remove, setFav, onChange,
    lut, sample, css, canvas, texture, pick, editUrl,
    _encode: encode,
  };
})();
