// previews.mjs — screenshots every live app in apps.json into previews/<Name>.webp
// MIT License — Copyright (c) 2026 Brad Stefanov (snicker02)
//
// Usage:   node tools/previews.mjs                 only apps that have no preview yet (new apps)
//          node tools/previews.mjs --all           re-shoot every app
//          node tools/previews.mjs Kyma,Iris       re-shoot just these
// Env:     BASE=https://snicker02.github.io  (or http://localhost:8000 for a local copy)
//
// Per-app options, all optional, in apps.json:
//   "preview": { "wait": 6000,              ms to let the app render after load (default 5000)
//                "clicks": ["#randomize"],  selectors to click first (e.g. a demo/random button)
//                "hide": [".intro"],        selectors to hide before the shot
//                "selector": "canvas#view", shoot just this element (default: the art area, see below)
//                "ui": true,                show the whole app with its controls instead of just the art
//                "skip": true }             never auto-shoot this app
// Default framing: apps on snicker-kit go into clean view (Tab: UI hidden) and the .sk-view art area is shot;
// other apps get their largest visible canvas if it fills a good part of the window, else the whole window.
// If the art area looks empty it waits longer, then presses a Random/Demo-style button, then loads
// tools/preview-sample.jpg into the app's file input; only if all that fails does it shoot the full UI.
// A hand-made image in previews/manual/<Name>.(webp|png|jpg) always wins and is never overwritten.
// Writes previews/index.json: { "<Name>": "auto/<Name>.webp?v=<hash>" | "manual/<file>?v=<hash>" }

import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'previews'), AUTO = join(OUT, 'auto'), MANUAL = join(OUT, 'manual');
const BASE = (process.env.BASE || 'https://snicker02.github.io').replace(/\/$/, '');
const W = 800, H = 600;                 // card thumbnails are 4:3
const VIEW = { width: 1280, height: 960 };
mkdirSync(AUTO, { recursive: true }); mkdirSync(MANUAL, { recursive: true });

const MAN = JSON.parse(readFileSync(join(ROOT, 'apps.json'), 'utf8'));
const apps = MAN.apps.filter(a => a.url && !(MAN.hidden || []).includes(a.name));
const args = process.argv.slice(2).filter(Boolean), ALL = args.includes('--all');
const only = args.filter(x => x !== '--all').join(',') ? new Set(args.filter(x => x !== '--all').join(',').split(',').map(x => x.trim()).filter(Boolean)) : null;
const hash = buf => createHash('sha1').update(buf).digest('hex').slice(0, 8);
const manualFor = name => readdirSync(MANUAL).find(f => f.replace(/\.(webp|png|jpe?g)$/i, '') === name);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
await ctx.route(/gc\.zgo\.at|goatcounter/, r => r.abort());          // don't count the bot in analytics
if (BASE !== 'https://snicker02.github.io')                             // local runs: serve absolute site URLs from BASE too
  await ctx.route(/^https:\/\/snicker02\.github\.io\//, r => r.fulfill({ status: 302, headers: { location: r.request().url().replace('https://snicker02.github.io', BASE) } }));
await ctx.addInitScript(() => { try { localStorage.removeItem('snicker02.theme'); } catch (e) {} });
const enc = await ctx.newPage();                                        // helper page: resize + WebP encode + blank check
await enc.setContent('<canvas></canvas>');

let ok = 0, kept = 0, failed = [];
for (const a of apps) {
  const name = a.name, opt = a.preview || {};
  if (only && !only.has(name)) continue;
  if (opt.skip || manualFor(name)) { kept++; continue; }
  if (!only && !ALL && existsSync(join(AUTO, name + '.webp'))) { kept++; continue; }   // already has one
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  try {
    await page.goto(BASE + a.url, { waitUntil: 'load', timeout: 45000 });
    await page.addStyleTag({ content: '#snicker-theme{display:none!important} body.sk-clean .sk-stage{grid-column:2}' });
    for (const sel of opt.clicks || []) { await page.click(sel, { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(400); }
    for (const sel of opt.hide || []) await page.$$eval(sel, els => els.forEach(e => e.style.setProperty('display', 'none', 'important'))).catch(() => {});
    await page.waitForTimeout(opt.wait || 5000);
    const shoot = async (artOnly) => {
      let target = null;
      if (opt.selector) target = await page.$(opt.selector);
      else if (artOnly) {
        if (await page.$('.sk-view')) {
          await page.evaluate(() => document.body.classList.add('sk-clean'));
          await page.waitForTimeout(1500);                              // let the view resize and re-render
          target = await page.$('.sk-view');
        } else {
          const h = await page.evaluateHandle((min) => {
            let best = null, area = 0;
            for (const c of document.querySelectorAll('canvas')) {
              const r = c.getBoundingClientRect(), vis = getComputedStyle(c).visibility !== 'hidden' && r.width > 0;
              const a = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
              if (vis && a > area) { area = a; best = c; }
            }
            return area >= min ? best : null;
          }, VIEW.width * VIEW.height * 0.25);
          target = h.asElement();
        }
      } else await page.evaluate(() => document.body.classList.remove('sk-clean'));
      let clip;                                                         // clip a page shot to the element: element shots wait for
      if (target) {                                                     // the element to stop moving, which animated canvases never do
        const b = await target.boundingBox();
        if (b && b.width > 50 && b.height > 50) clip = { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(b.width, VIEW.width - Math.max(0, b.x)), height: Math.min(b.height, VIEW.height - Math.max(0, b.y)) };
      }
      const png = await page.screenshot({ type: 'png', timeout: 30000, clip });
      return enc.evaluate(async ({ b64, W, H }) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.querySelector('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s;   // cover-fit
        g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
        const d = g.getImageData(0, 0, W, H).data; let m = 0, m2 = 0, n = 0;
        for (let i = 0; i < d.length; i += 64) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; m += v; m2 += v * v; n++; }
        m /= n; const sd = Math.sqrt(Math.max(0, m2 / n - m * m));
        return { url: c.toDataURL('image/webp', 0.82), sd };
      }, { b64: png.toString('base64'), W, H });
    };
    let res = await shoot(!opt.ui), mode = opt.ui ? 'ui' : 'art';
    if (res.sd < 12 && !opt.ui) {
      // art area looks empty: give it more time, then try a Random/Demo-style button, then a sample image
      await page.waitForTimeout(8000); res = await shoot(true); mode = 'art (slow start)';
      if (res.sd < 12) {
        const clicked = await page.evaluate(() => {
          document.body.classList.remove('sk-clean');
          const re = /^\s*(random(ize)?|surprise( me)?|demo|example|try (a |an )?(example|demo)|generate|shuffle|reroll)\b/i;
          const b = [...document.querySelectorAll('button, [role=button]')].find(e => e.offsetParent && re.test(e.textContent || e.title || ''));
          if (b) { b.click(); return (b.textContent || b.title).trim().slice(0, 30); }
          return null;
        });
        if (clicked) { await page.waitForTimeout(4000); res = await shoot(true); mode = 'art (after "' + clicked + '")'; }
      }
      if (res.sd < 12) {
        const input = await page.$('input[type=file][accept*="image"], input[type=file]:not([accept])');
        if (input) {
          await page.evaluate(() => document.body.classList.remove('sk-clean'));
          await input.setInputFiles(join(ROOT, 'tools', 'preview-sample.jpg')).catch(() => {});
          await page.waitForTimeout(5000); res = await shoot(true); mode = 'art (sample image)';
        }
      }
      if (res.sd < 6 && !opt.selector) { res = await shoot(false); mode = 'ui (art area was empty)'; }
    }
    if (res.sd < 4) throw new Error('blank-looking capture (std ' + res.sd.toFixed(1) + ')');
    writeFileSync(join(AUTO, name + '.webp'), Buffer.from(res.url.split(',')[1], 'base64'));
    ok++; console.log('ok   ', name.padEnd(20), mode, errs.length ? '(page errors: ' + errs[0].slice(0, 80) + ')' : '');
  } catch (e) {
    failed.push(name); console.log('FAIL ', name, '-', e.message.split('\n')[0]);   // previous image (if any) is kept
  }
  await page.close();
}
await browser.close();

// manifest: every app that has an image, manual first
const index = {};
for (const a of JSON.parse(readFileSync(join(ROOT, 'apps.json'), 'utf8')).apps) {
  const m = manualFor(a.name);
  const rel = m ? 'manual/' + m : existsSync(join(AUTO, a.name + '.webp')) ? 'auto/' + a.name + '.webp' : null;
  if (rel) index[a.name] = rel + '?v=' + hash(readFileSync(join(OUT, rel)));
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
console.log(`\n${ok} captured, ${kept} kept as-is (existing/manual/skip), ${failed.length} failed${failed.length ? ': ' + failed.join(', ') : ''}`);
