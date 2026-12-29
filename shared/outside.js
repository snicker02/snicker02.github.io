/*! snicker02 Outside v1.0.0 — a way out of Facebook's own browser, for every app on snicker02.github.io
 *  MIT License — Copyright (c) 2026 Brad Stefanov (snicker02)
 *
 *  Facebook, Messenger, Instagram and Threads open links in a browser of their own, and that one blocks downloads.
 *  shared/bridge.js and snicker-kit.js load this file there, and only there. It shows a small bar with a button that
 *  opens the app in the visitor's real browser, and when a save is tried it says why nothing would be saved.
 *
 *  - An app can say which address to open, for example one that brings the picture along:
 *      window.snickerLink = () => 'https://snicker02.github.io/App/#…';      (Delirium's own link is used by itself)
 *  - To see it anywhere: add ?fbtest=android or ?fbtest=ios to an app's address.
 */
(function () {
  'use strict';
  if (window.SnickerOutside || window.top !== window) return;
  var ua = navigator.userAgent || '', test = (/[?&]fbtest=(\w+)/.exec(location.search) || [])[1];
  var where = /Instagram/.test(ua) ? 'Instagram' : /Barcelona/.test(ua) ? 'Threads' : /Orca|MessengerForiOS|MessengerLite/i.test(ua) ? 'Messenger' : /FBAN|FBAV|FB_IAB/.test(ua) || test ? 'Facebook' : '';
  if (!where) return;
  var ios = test ? test === 'ios' : /iPhone|iPad|iPod/.test(ua) || /FBIOS|ForiOS/.test(ua), KEY = 'snicker02.outside.closed';

  /* the address to open: the app's own when it has one, without what Facebook added */
  function own() { try { var f = window.snickerLink || (window.delirium && window.delirium.linkNow), l = f && f(); return typeof l === 'string' && /^https?:/.test(l) ? l : ''; } catch (e) { return ''; } }
  function link() { var u = new URL(own() || location.href); ['fbclid', 'igsh', 'igshid', 'mibextid', 'fbtest'].forEach(function (k) { u.searchParams.delete(k); }); return u.href; }
  /* Android hands an intent to the usual browser. Newer iPhones know a Safari address of this kind */
  function way() { var l = link(); return ios ? 'x-safari-' + l : 'intent://' + l.replace(/^https?:\/\//, '') + '#Intent;scheme=' + l.split(':')[0] + ';action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end'; }

  var host = document.createElement('div'), root = host.attachShadow({ mode: 'open' }), kept = null;
  host.id = 'snicker-outside';
  root.innerHTML = '<style>' +
    ':host{all:initial;color-scheme:dark}*{box-sizing:border-box}' +
    '.box{position:fixed;z-index:2147483600;left:8px;right:8px;max-width:460px;margin:0 auto;padding:12px;border:1px solid #6b5320;border-radius:14px;background:#1b1c20;color:#f1f1f3;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.55)}' +
    '.bar{top:calc(8px + env(safe-area-inset-top))}.card{top:50%;transform:translateY(-50%);max-height:92%;overflow:auto}' +
    '.shade{position:fixed;inset:0;z-index:2147483599;background:rgba(0,0,0,.6)}' +
    'p{margin:0 0 10px}.bar p{padding-right:34px}.small{font-size:13.5px;color:#c4c5cc}b{font-weight:650}h2{font-size:17px;line-height:1.3;margin:0 34px 8px 0}' +
    '.row{display:flex;gap:8px;flex-wrap:wrap}' +
    'button,a{appearance:none;display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:8px 14px;border:1px solid #4a4c55;border-radius:10px;background:#2a2c33;color:#f1f1f3;font-family:inherit;font-size:15px;line-height:1.2;font-weight:600;text-decoration:none;cursor:pointer}' +
    '.go{flex:1 1 auto;background:#e9a63a;border-color:#e9a63a;color:#1b1206}' +
    '.x{position:absolute;top:4px;right:4px;width:40px;min-height:40px;padding:0;border:0;background:none;font-size:22px;color:#c4c5cc}' +
    'button:focus-visible,a:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
    '.how{margin:10px 0 0;padding:9px 11px;border-radius:9px;background:#26282f}' +
    'img,video{display:block;max-width:100%;max-height:34vh;margin:0 auto 6px;border-radius:8px;-webkit-touch-callout:default;user-select:auto}[hidden]{display:none!important}' +
    '</style><div class="shade" hidden></div>' +
    '<div class="box bar" role="region" hidden></div><div class="box card" role="dialog" aria-modal="true" hidden></div>';
  var bar = root.querySelector('.bar'), card = root.querySelector('.card'), shade = root.querySelector('.shade');
  bar.setAttribute('aria-label', 'Open in your browser');
  var MENU = 'If nothing opens, tap <b>⋯</b> or <b>⋮</b> at the edge of the screen and pick <b>Open in external browser</b> (it may name Chrome or Safari).';
  var BUTTONS = '<div class="row"><a class="go" href="#">Open in your browser</a><button class="copy" type="button">Copy link</button></div><p class="how small" hidden>' + MENU + '</p>';

  function wire(box) {
    var go = box.querySelector('.go'), how = box.querySelector('.how'), copy = box.querySelector('.copy');
    var aim = function () { go.href = way(); };
    aim(); go.addEventListener('pointerdown', aim); go.addEventListener('focus', aim);
    go.addEventListener('click', function (e) { aim(); e.stopPropagation(); if (test) { e.preventDefault(); window.SnickerOutside.tried = go.href; } setTimeout(function () { if (!document.hidden) how.hidden = false; }, 1200); });
    copy.addEventListener('click', function () {
      var l = link(), done = function (ok) { copy.textContent = ok ? 'Copied' : 'Copy link'; if (ok) how.innerHTML = 'Now open Chrome or Safari and paste the link there.'; else { how.textContent = l; how.style.wordBreak = 'break-all'; } how.hidden = false; };
      var old = function () { var t = document.createElement('textarea'), ok = false; t.value = l; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'; root.appendChild(t); t.focus({ preventScroll: true }); t.select(); t.setSelectionRange(0, l.length); try { ok = document.execCommand('copy'); } catch (e) { /* the link is shown instead */ } t.remove(); done(ok); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(l).then(function () { done(true); }, old); else old();
    });
  }
  function closeCard() { card.hidden = shade.hidden = true; card.textContent = ''; if (kept) { URL.revokeObjectURL(kept); kept = null; } }
  shade.addEventListener('click', closeCard);
  /* the page behind has shortcuts and drags of its own */
  ['keydown', 'keyup', 'pointerdown', 'touchstart', 'wheel'].forEach(function (k) { host.addEventListener(k, function (e) { if (k === 'keydown' && e.key === 'Escape') closeCard(); e.stopPropagation(); }, { passive: true }); });

  function showBar() {
    var closed = false; try { closed = sessionStorage.getItem(KEY) === '1'; } catch (e) { /* no storage here */ }
    if (closed) return;
    bar.innerHTML = '<button class="x" type="button" aria-label="Close">×</button><p><b>Saving is blocked inside ' + where + '.</b> Open this in your own browser to save what you make.</p>' + BUTTONS;
    wire(bar); bar.querySelector('.x').addEventListener('click', function () { bar.hidden = true; try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* no storage here */ } });
    bar.hidden = false;
  }

  /* a save that would do nothing: say so, show the picture, and leave the choice */
  function showCard(name, href, pass) {
    closeCard(); bar.hidden = true;
    var kind = /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(name) || /^data:image/.test(href) ? 'img' : /\.(mp4|webm|mov|m4v)$/i.test(name) || /^data:video/.test(href) ? 'video' : '', carry = !!own();
    card.innerHTML = '<button class="x" type="button" aria-label="Close">×</button><h2>' + where + ' blocks saving here</h2><div class="show" hidden></div>' +
      '<p>' + (carry ? 'Open it in your own browser and save it there. The link brings this same look along.' : 'Open the app in your own browser first, then make it again and save it there. Your work here may not come along.') + '</p>' + BUTTONS +
      '<p style="margin:12px 0 0"><button class="still" type="button" style="min-height:34px;font-size:13.5px;font-weight:500">Try saving anyway</button></p>';
    card.setAttribute('aria-label', where + ' blocks saving here'); wire(card);
    card.querySelector('.x').addEventListener('click', closeCard);
    var src = href, still = card.querySelector('.still'); still.addEventListener('click', function () { pass(src); });
    function put() { if (!kind || card.hidden) return; var b = card.querySelector('.show'), m = document.createElement(kind); m.src = src; if (kind === 'video') { m.controls = m.muted = m.playsInline = true; } else m.alt = 'What you made'; b.textContent = ''; b.appendChild(m); if (kind === 'img') { var s = document.createElement('p'); s.className = 'small'; s.style.textAlign = 'center'; s.textContent = 'On some phones you can press and hold the picture to save it.'; b.appendChild(s); } b.hidden = false; }
    card.hidden = shade.hidden = false; card.scrollTop = 0;
    /* apps let go of their file right after the click, so a copy is kept while the card is open */
    if (/^blob:/.test(href)) { var mine = card.firstChild; fetch(href).then(function (r) { return r.blob(); }).then(function (b) { if (card.firstChild !== mine) return; src = kept = URL.createObjectURL(b); put(); }).catch(function () { /* the card says enough without it */ }); } else put();
  }

  var click0 = HTMLAnchorElement.prototype.click, letIt = false, last = 0;
  function caught(a) {
    if (letIt || !a || !a.hasAttribute('download') || !a.href) return false;
    var name = a.getAttribute('download') || '', now = Date.now(); if (now - last < 400) return true; last = now;
    showCard(name, a.href, function (src) { var b = document.createElement('a'); b.href = src; b.download = name; host.appendChild(b); letIt = true; try { click0.call(b); } finally { letIt = false; b.remove(); } });
    return true;
  }
  HTMLAnchorElement.prototype.click = function () { if (caught(this)) return; return click0.call(this); };
  var send0 = HTMLAnchorElement.prototype.dispatchEvent;
  HTMLAnchorElement.prototype.dispatchEvent = function (e) { if (e && e.type === 'click' && caught(this)) return false; return send0.call(this, e); };
  window.addEventListener('click', function (e) { var a = e.composedPath && e.composedPath().find(function (n) { return n.tagName === 'A'; }); if (a && a.hasAttribute('download') && caught(a)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  window.SnickerOutside = { version: '1.0.0', where: where, link: link, way: way, show: showBar };
  function start() { document.body.appendChild(host); showBar(); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
