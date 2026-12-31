'use strict';
// A stand-in for Thunderbird, for the tests of the host core (src/host/core.js): files in a Map, a clock the test moves,
// timers it fires, and a log of what the host asked for.
const fs = require('fs');
const path = require('path');
const { createHost } = require('../src/host/core');

const LOCALES = path.join(__dirname, '..', 'src', 'ui', 'locales');

// opts.ticking: the 15-second alarm check runs too, as the clock moves (a number: only that often, for waits of days);
// opts.fail(what, name): throws where the storage should refuse ('read', 'write' or 'list')
function fakeThunderbird(files = new Map(), start = new Date(2026, 9, 20, 9, 0).getTime(), opts = {}) {
  const refuse = (what, name) => { if (opts.fail && opts.fail(what, name)) throw new Error(what === 'write' ? 'QuotaExceededError' : 'An unexpected error occurred'); };
  const log = { emits: [], notes: [], windows: [], badge: null, tooltip: '', menu: [], lang: null, urls: [], writes: [] };
  let clock = start;
  let timers = [];
  let tid = 0;
  const ad = {
    platform: 'thunderbird', os: 'linux', version: 'test', dataLabel: 'your Thunderbird profile',
    files: {
      read: async (n) => { refuse('read', n); return files.has(n) ? files.get(n).text : null; },
      write: async (n, text) => { log.writes.push(n); refuse('write', n); files.set(n, { text, mtime: clock }); },
      remove: async (n) => { files.delete(n); },
      list: async () => { refuse('list'); return [...files].map(([name, f]) => ({ name, size: f.text.length, mtime: f.mtime })); },
    },
    emit: (ch, payload, target) => log.emits.push({ ch, payload, target }),
    windows: {
      showMain: async () => { log.windows.push('main'); },
      alarm: { show: () => log.windows.push('alarm:show'), raise: () => log.windows.push('alarm:raise'), close: () => log.windows.push('alarm:close'), hide: () => log.windows.push('alarm:hide') },
      slider: { show: (c) => log.windows.push(`slider:${c}`), close: () => log.windows.push('slider:close') },
    },
    notify: (title, body) => log.notes.push({ title, body }),
    badge: (n) => { log.badge = n; },
    tooltip: (t) => { log.tooltip = t; },
    menu: (items) => { log.menu = items; },
    openUrl: (u) => log.urls.push(u),
    ...(opts.findReply ? { findReply: opts.findReply } : {}),
    openEmail: async (mid) => { if (mid === '<gone@example.com>') throw new Error('not found'); log.opened = mid; },
    systemLocale: () => 'en-CA',
    loadDict: async (lang) => JSON.parse(fs.readFileSync(path.join(LOCALES, `${lang}.json`), 'utf8')),
    languageChanged: (info) => { log.lang = info; },
    now: () => clock,
    setTimeout: (fn, ms) => { timers.push({ id: ++tid, fn, at: clock + ms }); return tid; },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
    setInterval: (fn, ms) => { if (!opts.ticking) return 0; const every = Math.max(ms, Number(opts.ticking)); timers.push({ id: ++tid, fn, at: clock + every, every }); return tid; },
    clearInterval: (id) => { timers = timers.filter((t) => t.id !== id); },
  };
  // calendar subscriptions: the web as a Map of address → text (or an Error to throw)
  log.web = new Map();
  ad.fetchText = async (url) => { log.fetched = (log.fetched || []).concat(url); const v = log.web.get(url); if (v instanceof Error) throw v; if (v == null) throw new Error('The calendar could not be fetched.'); return v; };
  const host = createHost(ad);
  const call = (ch, ...args) => host.call(ch, args);
  const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
  // move the clock and run the timers that came due (in order); with opts.ticking each at its own time
  async function advance(ms) {
    const end = clock + ms;
    if (!opts.ticking) clock = end;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      if (opts.ticking) clock = Math.max(clock, due.at);
      if (due.every) due.at = clock + due.every; else timers = timers.filter((t) => t !== due);
      await due.fn();
      if (opts.ticking) await settle();
    }
    clock = end;
    await host.flush();
  }
  return { host, call, log, files, advance, settle, now: () => clock };
}

module.exports = { fakeThunderbird };
