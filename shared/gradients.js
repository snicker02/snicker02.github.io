/*! snicker02 Gradients v1.2.0 — shared gradient library for every app on snicker02.github.io
 *
 *  All snicker02 apps share one browser origin, so they share one gradient library. Iris
 *  (/Iris/) is the editor; any other app adds this one classic script (no dependencies) and gets
 *  window.SnickerGradients:
 *
 *    SnickerGradients.list()                 -> your saved records, favourites first, newest first
 *    SnickerGradients.get(id)                -> saved record | null
 *    SnickerGradients.pick({ title, current }) -> Promise<record|null>   (modal picker: your library + Iris collections)
 *    SnickerGradients.collections()          -> Promise<[{ slug, name, author, count }]>   (built-ins + gradient packs)
 *    SnickerGradients.collection(slug)       -> Promise<records>   (read-only records, ids 'pack:<slug>:<i>')
 *    SnickerGradients.resolve(id)            -> Promise<record|null>   (saved or pack id)
 *    SnickerGradients.random()               -> Promise<record>   (uniform over your library + every collection)
 *    SnickerGradients.rgb(rec, n = 256)      -> [[r, g, b], …] 0..255   (the shape most palette code wants)
 *    SnickerGradients.stops(rec, max = 24)   -> [{ t, c: '#rrggbb' }, …]   fewest editable stops (linear sRGB) that
 *        reproduce the gradient; the tolerance relaxes until it fits in max stops (for apps with stop editors)
 *    SnickerGradients.buttons({ onPick, title, current, className, labels }) -> [pickButton, randomButton]
 *        ready-made "Iris…" + "🎲" buttons; onPick(rec, how) gets 'pick' or 'random'. Style them with className.
 *    SnickerGradients.saveLut(name, colours, tags) -> record   (save an app's own 256-colour palette to the library;
 *        colours: RGBA bytes or [[r,g,b],…] 0..255)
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

  const VERSION = '1.2.1';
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
    if (!r.id || String(r.id).indexOf('pack:') === 0) r.id = 'g' + now.toString(36) + Math.random().toString(36).slice(2, 7);
    delete r.readonly;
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

  // ───────────── collections (built-ins + gradient packs shipped with Iris) ─────────────
  const api = {};
  const packBase = () => api.packBase || (IRIS + 'packs/');
  let indexP = null;
  const packP = new Map();
  function collections() {
    if (!indexP) {
      // the index is small and changes whenever a collection is added: always revalidate it
      indexP = fetch(packBase() + 'index.json', { cache: 'no-cache' })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then(j => j.packs || [])
        .catch(e => { indexP = null; console.warn('[gradients] collections unavailable:', e.message); return []; });
    }
    return indexP;
  }
  function rgbToRgbaB64(b64) {
    const s = atob(b64), out = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) { out[i * 4] = s.charCodeAt(i * 3); out[i * 4 + 1] = s.charCodeAt(i * 3 + 1); out[i * 4 + 2] = s.charCodeAt(i * 3 + 2); out[i * 4 + 3] = 255; }
    return { b64: encode(out), bytes: out };
  }
  function collection(slug) {
    if (!packP.has(slug)) {
      // a collection file is cached for good, keyed by its size and count from the index, so a rebuilt
      // collection is fetched again while unchanged ones never are
      packP.set(slug, collections()
        .then(list => { const e = list.find(p => p.slug === slug); return e ? `?b=${e.bytes}-${e.count}` : ''; })
        .then(q => fetch(packBase() + encodeURIComponent(slug) + '.json' + q, { cache: 'force-cache' }))
        .then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then(p => p.items.map(([name, b64, sub], i) => {
          const L = rgbToRgbaB64(b64);
          const stops = [];
          for (let k = 0; k <= 16; k++) { const j = Math.min(255, k * 16) * 4; stops.push({ p: k / 16, c: '#' + [0, 1, 2].map(c => L.bytes[j + c].toString(16).padStart(2, '0')).join(''), a: 1, m: 0.5 }); }
          return { id: `pack:${slug}:${i}`, name, tags: [p.name, p.author].concat(sub ? [sub] : []), collection: p.name, author: p.author, stops, space: 'srgb', interp: 'linear', lut: L.b64, readonly: true, source: 'Iris pack' };
        }))
        .catch(e => { packP.delete(slug); throw e; }));
    }
    return packP.get(slug);
  }
  async function resolve(id) {
    if (!id) return null;
    const m = /^pack:([^:]+):(\d+)$/.exec(id);
    if (!m) return get(id);
    try { return (await collection(m[1]))[+m[2]] || null; } catch (e) { return null; }
  }

  // every gradient in the library equally likely: pick a pool weighted by its size, then an item in it
  async function random() {
    const pools = [{ n: list().length, get: async () => list() }]
      .concat((await collections()).map(c => ({ n: c.count, get: () => collection(c.slug) })));
    const total = pools.reduce((a, p) => a + p.n, 0);
    if (!total) throw new Error('gradient library is empty (offline?)');
    let r = Math.random() * total, pool = pools.find(p => p.n > 0);
    for (const p of pools) { if (p.n && (r -= p.n) < 0) { pool = p; break; } }
    const items = await pool.get();
    if (!items.length) throw new Error('gradient collection unavailable (offline?)');
    return items[Math.floor(Math.random() * items.length)];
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
    for (let i = 0; i <= 32; i++) {
      const k = Math.round(i / 32 * (N - 1)) * 4;
      parts.push(`rgba(${src[k]},${src[k + 1]},${src[k + 2]},${(src[k + 3] / 255).toFixed(3)}) ${(i / 32 * 100).toFixed(2)}%`);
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
  function rgb(rec, n) {
    const L = lut(rec, n || N), out = new Array(L.length / 4);
    for (let i = 0; i < out.length; i++) out[i] = [L[i * 4], L[i * 4 + 1], L[i * 4 + 2]];
    return out;
  }
  // Ramer–Douglas–Peucker over the 256 colours in sRGB (what canvas gradients and most stop editors interpolate in)
  function stops(rec, max) {
    max = Math.max(2, max | 0 || 24);
    const C = rgb(rec), n = C.length;
    const run = tol => {
      const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
      const st = [[0, n - 1]];
      while (st.length) {
        const [i, j] = st.pop(), A = C[i], B = C[j];
        let worst = -1, wi = -1;
        for (let k = i + 1; k < j; k++) {
          const u = (k - i) / (j - i), P = C[k];
          const e = Math.max(Math.abs(A[0] + (B[0] - A[0]) * u - P[0]), Math.abs(A[1] + (B[1] - A[1]) * u - P[1]), Math.abs(A[2] + (B[2] - A[2]) * u - P[2]));
          if (e > worst) { worst = e; wi = k; }
        }
        if (worst > tol && wi > 0) { keep[wi] = 1; st.push([i, wi], [wi, j]); }
      }
      const out = [];
      for (let k = 0; k < n; k++) if (keep[k]) out.push({ t: k / (n - 1), c: '#' + C[k].map(x => x.toString(16).padStart(2, '0')).join('') });
      return out;
    };
    let lo = 0.75, hi = 256, best = run(lo);
    if (best.length <= max) return best;
    best = run(hi);
    for (let i = 0; i < 16; i++) { const mid = Math.sqrt(lo * hi), r = run(mid); if (r.length <= max) { best = r; hi = mid; } else lo = mid; }
    return best;
  }
  // save an app's own palette (256 colours, RGBA bytes or [[r,g,b],…]) into the shared library, exactly
  function saveLut(name, colours, tags) {
    const isArr = Array.isArray(colours) && Array.isArray(colours[0]);
    const n = isArr ? colours.length : colours.length / 4;
    if (n < 2) throw new Error('need at least two colours');
    const at = i => (isArr ? colours[i] : [colours[i * 4], colours[i * 4 + 1], colours[i * 4 + 2]]);
    const out = new Uint8ClampedArray(N * 4);
    for (let i = 0; i < N; i++) {
      const x = n === N ? i : (i * (n - 1)) / (N - 1), a = Math.floor(x), f = x - a, b = Math.min(n - 1, a + 1), A = at(a), B = at(b);
      for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(A[k] + (B[k] - A[k]) * f);
      out[i * 4 + 3] = 255;
    }
    const stops = [];
    for (let k = 0; k <= 16; k++) { const j = Math.min(255, k * 16) * 4; stops.push({ p: Math.min(1, k * 16 / 255), c: '#' + [0, 1, 2].map(c => out[j + c].toString(16).padStart(2, '0')).join(''), a: 1, m: 0.5 }); }
    return save({ name: name || 'Untitled', tags: tags || [], stops, space: 'srgb', interp: 'linear', lut: encode(out) });
  }
  // "Iris…" and "🎲" buttons for an app's palette panel
  function buttons(opts) {
    opts = opts || {};
    const lab = Object.assign({ pick: 'Iris…', random: '🎲 Iris' }, opts.labels || {});
    const mk = (text, title) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text; b.title = title;
      if (opts.className) b.className = opts.className;
      return b;
    };
    const pickB = mk(lab.pick, 'Pick a gradient from the shared Iris library: your saved gradients plus thousands of community gradients');
    const randB = mk(lab.random, 'A random gradient from the whole Iris library');
    const fail = e => { if (opts.onError) opts.onError(e); else console.warn('[gradients]', e.message); };
    let busy = false;
    pickB.addEventListener('click', async () => {
      if (busy) return; busy = true;
      try {
        const cur = typeof opts.current === 'function' ? opts.current() : opts.current;
        const rec = await pick({ title: opts.title, current: cur });
        if (rec) await opts.onPick(rec, 'pick');
      } catch (e) { fail(e); } finally { busy = false; }
    });
    randB.addEventListener('click', async () => {
      if (busy) return; busy = true; randB.disabled = true;
      try { await opts.onPick(await random(), 'random'); } catch (e) { fail(e); } finally { busy = false; randB.disabled = false; }
    });
    return [pickB, randB];
  }
  // samples texel centres so t = 0 and t = 1 hit the first and last colour exactly
  const GLSL = 'vec4 iris_lut(sampler2D lut, float t) {\n  return texture2D(lut, vec2((clamp(t, 0.0, 1.0) * 255.0 + 0.5) / 256.0, 0.5));\n}\n';
  function editUrl(id) { const u = new URL(IRIS); if (id) u.searchParams.set('g', id); return u.href; }

  // ───────────── picker UI ─────────────
  const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.bk{position:absolute;inset:0;background:rgba(0,0,0,.55)}
.panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,94vw);height:min(640px,84dvh);display:flex;flex-direction:column;
  background:#11141d;color:#eef2f8;border:1px solid rgba(255,255,255,.14);border-radius:14px;font-size:13px;box-shadow:0 18px 60px rgba(0,0,0,.55)}
@media (max-width:760px) and (orientation:portrait){
  .panel{left:0;right:0;top:auto;bottom:0;transform:none;width:100%;height:80dvh;border-radius:14px 14px 0 0;padding-bottom:env(safe-area-inset-bottom)}
}
header{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}
header b{font-size:15px}
.sp{flex:1}
input,select{min-width:0;background:#0a0c12;color:#eef2f8;border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:8px 10px;font:inherit}
input{flex:1}
select{flex:0 1 220px}
button,a.btn{background:#161a26;color:#eef2f8;border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:7px 11px;font:inherit;font-size:12.5px;cursor:pointer;text-decoration:none;white-space:nowrap}
button:hover,a.btn:hover{border-color:rgba(255,255,255,.3)}
.x{width:34px;height:34px;padding:0}
.bar{display:flex;gap:8px;padding:10px 14px;flex-wrap:wrap}
.list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 14px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;align-content:start;touch-action:pan-y}
.row{display:grid;grid-template-columns:1fr;gap:4px;padding:6px;border-radius:9px;border:1px solid transparent;background:none;text-align:left;color:inherit;min-width:0}
.row:hover,.row.cur{border-color:rgba(56,226,199,.55);background:rgba(56,226,199,.06)}
.sw{height:26px;border-radius:6px;overflow:hidden;background:#fff;display:block}
.sw canvas{display:block;width:100%;height:100%}
.nm{font-size:12px;color:#cfd6e4;display:flex;gap:6px;align-items:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.nm em{font-style:normal;color:#ffd166}
.empty{grid-column:1/-1;color:#9aa3b8;text-align:center;padding:28px 10px;line-height:1.6}
.more{grid-column:1/-1;height:1px}
footer{display:flex;justify-content:space-between;gap:8px;padding:9px 14px;border-top:1px solid rgba(255,255,255,.08);font-size:12px;color:#717a90}
@media (pointer:coarse){button,a.btn,select,input{min-height:40px}.x{width:40px;height:40px}.sw{height:32px}}
`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function swatch(rec) {
    const c = document.createElement('canvas');
    c.width = N; c.height = 1;
    const x = c.getContext('2d'), img = x.createImageData(N, 1);
    img.data.set(decode(rec)); x.putImageData(img, 0, 0);
    return c;
  }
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
  <div class="bar"><select aria-label="Collection"><option value="mine">My library</option></select><input type="search" placeholder="Search name or tag…" aria-label="Search gradients"></div>
  <div class="list"></div>
  <footer><span class="count"></span><span>gradients v${VERSION}</span></footer>
</section>`;
      document.body.appendChild(host);
      const $ = s => root.querySelector(s);
      const input = $('input'), box = $('.list'), sel = $('select');
      let done = false, items = [], shown = 0, io = null, token = 0;
      const byId = new Map();
      function finish(v) {
        if (done) return; done = true;
        off(); if (io) io.disconnect(); host.remove(); document.removeEventListener('keydown', key, true);
        resolve(v);
      }
      collections().then(cs => {
        if (!cs.length) return;
        const groups = {};
        cs.forEach(c => { (groups[c.author] = groups[c.author] || []).push(c); });
        sel.insertAdjacentHTML('beforeend', '<option value="*">Everything</option>' + Object.keys(groups).map(a => `<optgroup label="${esc(a)}">${groups[a].map(c => `<option value="${esc(c.slug)}">${esc(c.name)} (${c.count})</option>`).join('')}</optgroup>`).join(''));
        if (!list().length) { sel.value = cs[0].slug; render(); }
      });
      async function source() {
        const v = sel.value;
        if (v === 'mine') return list();
        if (v === '*') { const cs = await collections(); const all = await Promise.all(cs.map(c => collection(c.slug).catch(() => []))); return list().concat(...all); }
        return collection(v).catch(() => []);
      }
      function more() {
        const end = Math.min(items.length, shown + 80);
        const frag = document.createDocumentFragment();
        for (let i = shown; i < end; i++) {
          const r = items[i];
          byId.set(r.id, r);
          const b = document.createElement('button');
          b.className = 'row' + (r.id === opts.current ? ' cur' : '');
          b.dataset.id = r.id;
          b.title = r.name + (r.collection ? ` — ${r.collection} · ${r.author}` : '');
          b.innerHTML = `<span class="sw"></span><span class="nm">${r.fav ? '<em>★</em>' : ''}${esc(r.name)}</span>`;
          b.firstChild.appendChild(swatch(r));
          frag.appendChild(b);
        }
        shown = end;
        const s = box.querySelector('.more'); if (s) s.remove();
        box.appendChild(frag);
        if (shown < items.length) { const m = document.createElement('div'); m.className = 'more'; box.appendChild(m); io.observe(m); }
      }
      async function render() {
        const my = ++token;
        const q = input.value.trim().toLowerCase();
        const all = await source();
        if (my !== token || done) return;
        items = all.filter(r => !q || r.name.toLowerCase().includes(q) || (r.tags || []).some(t => String(t).toLowerCase().includes(q)));
        $('.count').textContent = `${items.length} of ${all.length}`;
        box.innerHTML = ''; box.scrollTop = 0; shown = 0; byId.clear();
        if (io) io.disconnect();
        io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) more(); }, { root: box, rootMargin: '300px' });
        if (!all.length) { box.innerHTML = sel.value === 'mine' ? `<div class="empty">Your gradient library is empty.<br>Pick a collection above, or open <b>Iris</b> to create, generate or import gradients.</div>` : '<div class="empty">Collection unavailable offline.</div>'; return; }
        if (!items.length) { box.innerHTML = '<div class="empty">No match.</div>'; return; }
        more();
      }
      const off = onChange(() => { if (sel.value === 'mine' || sel.value === '*') render(); });
      root.addEventListener('click', e => {
        const t = e.target.closest('[data-id],[data-a]');
        if (!t) { if (e.target.classList.contains('bk')) finish(null); return; }
        if (t.dataset.a === 'close') finish(null);
        else if (t.dataset.id) finish(byId.get(t.dataset.id) || get(t.dataset.id));
      });
      input.addEventListener('input', render);
      sel.addEventListener('change', render);
      ['keydown', 'keyup', 'touchstart', 'touchmove', 'wheel'].forEach(ev => host.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); finish(null); } };
      document.addEventListener('keydown', key, true);
      render();
      if (!matchMedia('(pointer: coarse)').matches) input.focus();
    });
  }

  Object.assign(api, {
    VERSION, KEY, GLSL,
    packBase: null,               // override where collections are fetched from (Iris sets its own folder)
    list, get, save, remove, setFav, onChange,
    collections, collection, resolve, random,
    lut, rgb, stops, sample, css, canvas, texture, pick, editUrl, buttons, saveLut,
    _encode: encode, _decode: decode,
  });
  window.SnickerGradients = api;
})();
