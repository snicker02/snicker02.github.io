#!/usr/bin/env node
/*
 * whatsnew.mjs — builds whatsnew.json for the "What's new" strip on snicker02.github.io.
 * MIT License — Copyright (c) 2026 Brad Stefanov (snicker02)
 *
 * For every live app in apps.json (one with a url, not hidden):
 *   updated  = date of the newest commit on the repo's default branch
 *   changes  = the newest entries of the README's "Changelog" section, if it has one;
 *              otherwise the titles of recently merged pull requests;
 *              otherwise recent commit messages (housekeeping filtered out)
 *
 * No dependencies. Run in GitHub Actions with GITHUB_TOKEN set (raises the API limit to 1,000/h);
 * works without a token too for a handful of apps.
 *
 *   node tools/whatsnew.mjs            -> writes whatsnew.json
 *   node tools/whatsnew.mjs --stdout   -> prints it instead
 *
 * The README parser is exported (parseChangelog) so tests can run it on sample text.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = 'snicker02';
const MAX_ENTRIES = 3;        // changelog entries / PR titles kept per app
const MAX_ITEMS = 4;          // sub-bullets kept per entry
const MAX_TEXT = 320;         // characters per line of text

// ───────────────────────── README changelog parsing ─────────────────────────

// a version: 2.1.1, v3.3.0, 1.x, 2.0  (at least one dot, so "- 5 new maps" is not a version)
const VER = String.raw`v?(\d+\.(?:\d+|x)(?:\.(?:\d+|x))*(?:[-+][0-9A-Za-z.]+)?)`;
// "- **2.0.1** — text", "- 2.1.1: text", "**2.0.2** — text", "- **v3.3.0**", "**2.0.0**", "- v1.2 - text"
const ENTRY_LINE = new RegExp(String.raw`^(?:[-*+]\s+)?(?:\*\*|__)?${VER}(?:\*\*|__)?\s*(?:(?:[—–:]|-(?=\s))\s*(.*))?$`);
// "## 1.6.0", "### v2.0.0 — text", "#### 2.1 (2026-11-02)"
const ENTRY_HEAD = new RegExp(String.raw`^(#{2,6})\s+${VER}\b\s*(?:\([^)]*\))?\s*(?:(?:[—–:]|-(?=\s))\s*(.*))?$`);
const CHANGELOG_HEAD = /^(#{1,6})\s+.*\b(change\s*log|changes|version history|release notes|what'?s new|history)\b/i;

const clip = s => (s.length > MAX_TEXT ? s.slice(0, MAX_TEXT - 1).replace(/\s+\S*$/, '') + '…' : s);
const tidy = s => { const t = s.replace(/\s+/g, ' ').trim(); return clip(t.charAt(0).toUpperCase() + t.slice(1)); };

/** Returns [{version, text, items:[...]}] newest first (as written), or [] when there is no changelog. */
export function parseChangelog(md) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  let start = -1, level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(CHANGELOG_HEAD);
    if (m) { start = i + 1; level = m[1].length; break; }
  }
  let end = lines.length;
  if (start >= 0) {
    for (let i = start; i < lines.length; i++) {
      const h = lines[i].match(/^(#{1,6})\s/);
      if (h && h[1].length <= level && !ENTRY_HEAD.test(lines[i])) { end = i; break; }
    }
  } else {
    // no "Changelog" heading: fall back to version headings anywhere ("## 1.6.0")
    const first = lines.findIndex(l => ENTRY_HEAD.test(l));
    if (first < 0) return [];
    start = first;
    const lvl = lines[first].match(/^#+/)[0].length;
    for (let i = first + 1; i < lines.length; i++) {
      const h = lines[i].match(/^(#{1,6})\s/);
      if (h && h[1].length <= lvl && !ENTRY_HEAD.test(lines[i])) { end = i; break; }
    }
  }

  const out = [];
  let cur = null, inFence = false;
  const flush = () => { if (cur) { cur.text = tidy(cur.text); cur.items = cur.items.map(tidy).filter(Boolean).slice(0, MAX_ITEMS); if (cur.text || cur.items.length) out.push(cur); } cur = null; };
  for (let i = start; i < end; i++) {
    const raw = lines[i];
    if (/^\s*```/.test(raw)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const line = raw.trimEnd();
    const head = line.match(ENTRY_HEAD);
    const ent = !head && !/^\s/.test(line) ? line.match(ENTRY_LINE) : null;
    if (head || ent) {
      flush();
      const m = head ? [null, head[2], head[3]] : ent;
      cur = { version: m[1], text: (m[2] || '').trim(), items: [], _fromHead: !!head };
      continue;
    }
    if (!cur) continue;
    const t = line.trim();
    if (!t) continue;
    const bullet = t.match(/^[-*+]\s+(.*)$/) || t.match(/^\d+[.)]\s+(.*)$/);
    if (bullet) {
      // only top-level sub-bullets become items; deeper ones fold into the item above
      const indent = line.length - line.trimStart().length;
      if (cur.items.length && indent > 3 && cur._lastIndent !== undefined && indent > cur._lastIndent) cur.items[cur.items.length - 1] += ' ' + bullet[1];
      else { cur.items.push(bullet[1]); cur._lastIndent = indent; }
    } else if (cur.items.length) {
      cur.items[cur.items.length - 1] += ' ' + t;          // wrapped bullet
    } else {
      // wrapped paragraph; a heading's title and the paragraph under it read as two sentences
      cur.text += cur.text ? (cur._fromHead && !cur._joined && !/[.!?:]$/.test(cur.text) ? '. ' : ' ') + t : t;
      cur._joined = true;
    }
    if (out.length >= MAX_ENTRIES) break;
  }
  flush();
  return out.slice(0, MAX_ENTRIES).map(({ version, text, items }) => ({ version, text, items }));
}

// housekeeping that is not news
const NOISE = /\[skip ci\]|^merge (pull request|branch)|^bump |dependabot|^update (app )?previews?|^update readme\.?$|^initial commit|^add files via upload|^create (readme|license)|^update [\w.-]+\.(md|json|yml)$/i;

// ───────────────────────── GitHub ─────────────────────────

function makeGh(token) {
  const headers = { 'Accept': 'application/vnd.github+json', 'User-Agent': 'snicker02-whatsnew', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return async function gh(path, raw = false) {
    const res = await fetch('https://api.github.com' + path, { headers: raw ? { ...headers, Accept: 'application/vnd.github.raw' } : headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
    return raw ? res.text() : res.json();
  };
}

async function appInfo(gh, app) {
  const repo = `${OWNER}/${app.repo || app.name}`;
  const commits = await gh(`/repos/${repo}/commits?per_page=30`);
  if (!commits || !commits.length) return null;
  const updated = commits[0].commit.committer.date;
  const site = (app.url || `/${app.name}/`);
  const info = { name: app.name, url: site, updated, version: null, source: null, history: `https://github.com/${repo}`, changes: [] };

  const readme = await gh(`/repos/${repo}/readme`, true);
  if (readme) {
    const entries = parseChangelog(readme);
    if (entries.length) {
      info.source = 'changelog';
      info.version = entries[0].version;
      info.changes = entries;
      info.history = `https://github.com/${repo}#changelog`;
      return info;
    }
  }
  const pulls = await gh(`/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=30`);
  const merged = (pulls || []).filter(p => p.merged_at && !NOISE.test(p.title))
    .sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, MAX_ENTRIES);
  if (merged.length) {
    info.source = 'pulls';
    info.changes = merged.map(p => ({ version: null, text: tidy(p.title), items: [], date: p.merged_at.slice(0, 10), link: p.html_url }));
    info.history = `https://github.com/${repo}/pulls?q=is%3Apr+is%3Amerged`;
    return info;
  }
  const msgs = commits.map(c => ({ text: c.commit.message.split('\n')[0], date: c.commit.committer.date.slice(0, 10), link: c.html_url }))
    .filter(c => !NOISE.test(c.text)).slice(0, MAX_ENTRIES);
  info.source = 'commits';
  info.changes = msgs.map(c => ({ version: null, text: tidy(c.text), items: [], date: c.date, link: c.link }));
  info.history = `https://github.com/${repo}/commits`;
  return info;
}

export async function build({ gh, apps, log = () => {} }) {
  const result = [];
  for (const app of apps) {
    try {
      const info = await appInfo(gh, app);
      if (info) result.push(info);
      log(`${app.name}: ${info ? `${info.source}, ${info.changes.length} entries` : 'no commits'}`);
    } catch (e) {
      log(`${app.name}: skipped (${e.message})`);
    }
  }
  result.sort((a, b) => b.updated.localeCompare(a.updated));
  return { generated: new Date().toISOString(), apps: result };
}

// ───────────────────────── CLI ─────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'apps.json'), 'utf8'));
  const hidden = new Set(manifest.hidden || []);
  const apps = manifest.apps.filter(a => a.url && !hidden.has(a.name) && !a.hidden);
  const gh = makeGh(process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '');
  const data = await build({ gh, apps, log: m => console.error(m) });
  // keep the file stable when nothing changed, so the bot does not commit every day
  const file = join(ROOT, 'whatsnew.json');
  if (process.argv.includes('--stdout')) { console.log(JSON.stringify(data, null, 1)); process.exit(0); }
  try {
    const old = JSON.parse(readFileSync(file, 'utf8'));
    if (JSON.stringify(old.apps) === JSON.stringify(data.apps)) data.generated = old.generated;
  } catch { /* first run */ }
  writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
  console.error(`wrote whatsnew.json: ${data.apps.length} apps`);
}
