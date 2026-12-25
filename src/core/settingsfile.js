'use strict';
// The settings in a backup (0.9.8). A backup is an ordinary .ics file. The ones you make yourself, and the copies saved
// before a restore or before an import replaces everything, also hold the settings, the empty lists and categories, the
// saved filters, your themes, the calendar subscriptions and what is ticked in those. They are a property of the calendar
// itself, which other programs and older versions pass over:
//   X-REMINDERFOXAGAIN-SETTINGS:{"v":1,"settings":{…},"ticks":{…}}
// It is only ever in a backup: never in reminders.ics or an export.
// Shared by the desktop main process (src/main.js) and the host core of the Thunderbird add-on (src/host/core.js).
const { cleanSubscription } = require('./subscriptions');

const PROP = 'x-reminderfoxagain-settings';
// What belongs to one computer, or only to the program, stays out: starting with the system, the tray, the sound file (it
// is a file of its own) and what the program notes for itself.
const STAYS_HERE = new Set(['startWithWindows', 'closeToTray', 'closeToTrayChosen', 'trayHintShown', 'soundFile', 'soundName', 'welcomeDone', 'themeVersion']);
// settings the Thunderbird add-on has besides (tb.js)
const MORE = { tbTagEmails: true, tbBirthdays: false };

const isText = (v, max = 1000) => typeof v === 'string' && v.length <= max;
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const names = (v, bad) => [...new Set(v.filter((x) => isText(x) && x.trim() && !bad.test(x)))];
const HEX = /^#[0-9a-f]{6}$/i;
const FIELDS = ['any', 'summary', 'categories', 'notes', 'location'];
function theme(t) {
  if (!isObject(t) || !/^[\w-]{1,40}$/.test(t.id || '') || !isText(t.name, 80) || !t.name.trim()) return null;
  const out = { id: t.id, name: t.name };
  for (const [k, v] of Object.entries(t)) if (/^[a-zA-Z]{1,12}$/.test(k) && !(k in out) && HEX.test(v)) out[k] = String(v).toLowerCase();
  return out;
}
function view(v) {
  if (!isObject(v) || !isText(v.name, 120) || !v.name.trim()) return null;
  const end = (x) => (isObject(x) && isNumber(Number(x.n)) && /^[DWMY]$/.test(x.unit) ? { n: Number(x.n), unit: x.unit } : null);
  const date = isObject(v.date) && end(v.date.from) && end(v.date.to) ? { from: end(v.date.from), to: end(v.date.to) } : null;
  const criteria = (Array.isArray(v.criteria) ? v.criteria : []).filter((c) => isObject(c) && FIELDS.includes(c.field) && isText(c.value)).map((c) => ({ field: c.field, value: c.value }));
  return { name: v.name, criteria, date, includeTodos: !!v.includeTodos };
}
const LISTS = {
  lists: (v) => names(v, /[,:]/), categories: (v) => names(v, /,/), remColumnsHidden: (v) => names(v, /\W/), todoColumnsHidden: (v) => names(v, /\W/),
  views: (v) => v.map(view).filter(Boolean), customThemes: (v) => v.map(theme).filter(Boolean), subscriptions: (v) => v.map(cleanSubscription).filter(Boolean),
};
// Only settings the program knows, each of the kind it should be: the file may come from anywhere.
function clean(settings, defaults) {
  const known = { ...defaults, ...MORE };
  const out = {};
  for (const [k, v] of Object.entries(settings)) {
    if (!Object.prototype.hasOwnProperty.call(known, k) || STAYS_HERE.has(k)) continue;
    if (LISTS[k]) { if (Array.isArray(v)) out[k] = LISTS[k](v); continue; }
    const ok = k === 'defaultAlarm' ? v === null || isNumber(v) : k === 'pastRepeatDays' ? v === 'all' || isNumber(v)
      : typeof known[k] === 'number' ? isNumber(v) : typeof known[k] === 'string' ? isText(v) : typeof v === typeof known[k];
    if (ok) out[k] = v;
  }
  return out;
}
function cleanTicks(ticks, subscriptions) {
  const out = {};
  for (const { id } of subscriptions || []) {
    const all = isObject(ticks) && Object.prototype.hasOwnProperty.call(ticks, id) && isObject(ticks[id]) ? Object.entries(ticks[id]).filter(([k, at]) => isText(k) && isNumber(at)) : [];
    if (all.length) out[id] = Object.fromEntries(all);
  }
  return out;
}

// store: the copy of the reminders that becomes the backup; state: what the host keeps in state.json
function addSettings(store, state, defaults) {
  const settings = clean(state.settings, defaults || state.settings);
  store.root.updatePropertyWithValue(PROP, JSON.stringify({ v: 1, settings, ticks: cleanTicks(state.subsDone, settings.subscriptions) }));
}
// → { settings, ticks }, or null when the file has none (that can be read)
function readSettings(store, defaults) {
  let v = null;
  try { v = JSON.parse(String(store.root.getFirstPropertyValue(PROP) || 'null')); } catch (e) { return null; }
  if (!isObject(v) || !isObject(v.settings)) return null;
  const settings = clean(v.settings, defaults);
  return { settings, ticks: cleanTicks(v.ticks, settings.subscriptions) };
}

module.exports = { addSettings, readSettings };
