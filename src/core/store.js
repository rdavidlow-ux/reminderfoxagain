'use strict';
// ReminderFoxAgain data layer. The .ics file is the source of truth: items are kept as
// ical.js components and edited in place, so properties the app does not know survive.
// No Electron imports here, so this file runs under plain Node for the unit tests.

const crypto = require('crypto');
const ICAL = require('ical.js');
const { alarmKey } = require('./alarmlist');
const { namedZone, zoneText, zoneName } = require('./zones');

const DEFAULT_LIST = "To-Do's";
const PRODID = '-//ReminderFoxAgain//ReminderFoxAgain 0.6//EN'; // written into the file; the add-on ignores it
const MAX_STEPS = 20000;
const DAY_MS = 86400000;
// Flags written by the ReminderFox add-on
const RUC_PROP = 'x-reminderfox-remind-until-completed'; // 1 = remind daily until completed, 2 = a missed occurrence is being carried
const RUC_LOOKBACK_DAYS = 90; // like the add-on, a flag of 1 only picks up an occurrence missed in the last 90 days
const TOOLTIP_PROP = 'x-reminderfox-show-in-tooltip';
const TOOLTIP_DAYS = 15; // the add-on's default "upcoming days" for the tooltip
// Archive (kept in a separate archive.ics; these stamp an item while it is there)
const ARCHIVED_PROP = 'x-reminderfoxagain-archived';
const ARCHIVE_REASON_PROP = 'x-reminderfoxagain-archive-reason';
// Manual to-do order: the same property Apple Reminders uses, so the order survives other apps
const ORDER_PROP = 'x-apple-sort-order';
// The email an item was made from: ReminderFox's own property (in Thunderbird it opened the message)
const MESSAGEID_PROP = 'x-reminderfox-messageid';
// A to-do's reminder plan (0.4.0): "remind me from <start> at <time>, then every <step> until it's done".
//   start=before;days=7  (7 days before the due date)  or  start=date;date=2026-11-23
//   at=09:00; every=once|day|2days|week|2weeks|month; overdue=1 (keep reminding after the due date)
// A standard VALARM with an absolute first trigger (and REPEAT/DURATION for day and week steps) is written beside
// it, so other calendar apps still get a reminder; ReminderFoxAgain itself follows the plan.
const REMIND_PROP = 'x-reminderfoxagain-remind';
// "3 months after it's done" (0.9.10): freq=MONTHLY;interval=3. Such an item has one date, the next one: when it is
// ticked, it moves on to so long after that day, and the day is kept. Other programs see an item with one date.
const AFTER_PROP = 'x-reminderfoxagain-after-done';
const LAST_DONE_PROP = 'x-reminderfoxagain-last-done';
// "Remind me if nobody replies" (0.9.10): what an answer to its email looks like, as JSON { to: [addresses], since, subject }
const WAIT_PROP = 'x-reminderfoxagain-waiting';
// what belongs to a whole series, not to one of its dates
const OF_THE_SERIES = ['rrule', 'rdate', 'exdate', 'exrule', 'x-reminderfox-completed', 'x-reminderfox-done', RUC_PROP, MESSAGEID_PROP, ORDER_PROP, ARCHIVED_PROP, ARCHIVE_REASON_PROP];
const REMIND_STEPS = { once: null, day: [1, 'd'], '2days': [2, 'd'], week: [7, 'd'], '2weeks': [14, 'd'], month: [1, 'm'] };

const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const WD_SHORT = { SU: 'Sun', MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat' };
const WEEK_ORDER = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------------------------------------------------------------- small helpers
const pad = (n) => String(n).padStart(2, '0');
const toDate = (d) => (d instanceof Date ? d : new Date(d));
function dayKey(d) { d = toDate(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function timeKey(d) { d = toDate(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
const compact = (key) => key.replace(/-/g, '');
const expand = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
function parseDay(key) { const [y, m, d] = key.split('-').map(Number); return { y, m, d }; }
function addDaysKey(key, n) { const { y, m, d } = parseDay(key); return dayKey(new Date(y, m - 1, d + n)); }
const ordinal = (n) => (n === -1 ? 'last' : n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'));
// Words the store writes into what it returns (repeat descriptions, ages): English unless the host sets a language
// pack with setPhrases({t(key, vars), ordinal(n), weekday(code), month(m), monthDay(m, d), date(key)}).
const EN_SHORT_WD = { SU: 'Sun', MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat' };
const EN_SHORT_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_PHRASES = {
  t: (key, vars) => String(key).replace(/\{([a-z][a-z0-9]*)\}/gi, (m, k) => (vars && vars[k] != null ? vars[k] : m)),
  ordinal: (n) => { const m100 = n % 100; const m10 = n % 10; return `${n}${m100 >= 11 && m100 <= 13 ? 'th' : m10 === 1 ? 'st' : m10 === 2 ? 'nd' : m10 === 3 ? 'rd' : 'th'}`; },
  weekday: (code) => EN_SHORT_WD[code],
  month: (m) => EN_SHORT_MON[(m || 1) - 1],
  monthDay: (m, d) => `${EN_SHORT_MON[(m || 1) - 1]} ${d}`,
  date: (key) => key,
};
let PH = EN_PHRASES;
let phrasesSet = 0; // goes up with every language pack: repeat texts worked out before it are made again
function setPhrases(p) { PH = p ? { ...EN_PHRASES, ...p } : EN_PHRASES; phrasesSet++; }
function ordinalNumber(n) { return PH.ordinal(n); }
// The add-on's title variables: "<1960>" → years since 1960 as an ordinal ("66th"), "<1960#>" → just the number ("66").
function expandAges(summary, year) {
  if (!summary || String(summary).indexOf('<') < 0) return summary;
  return String(summary).replace(/<(\d{4})(#?)>/g, (m, y, plain) => {
    const n = Math.abs(year - Number(y));
    return plain ? String(n) : ordinalNumber(n);
  });
}
const startOfDayMs = (msValue) => { const d = new Date(msValue); d.setHours(0, 0, 0, 0); return d.getTime(); };
const ms = (v) => (v == null ? v : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : new Date(v).getTime());

function dateTime(dateKeyStr, time) {
  const { y, m, d } = parseDay(dateKeyStr);
  if (!time) return ICAL.Time.fromData({ year: y, month: m, day: d, isDate: true });
  const [hh, mm] = time.split(':').map(Number);
  return ICAL.Time.fromData({ year: y, month: m, day: d, hour: hh, minute: mm, second: 0, isDate: false });
}
const utcNow = () => ICAL.Time.fromJSDate(new Date(), true);
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone; // the computer's, such as "America/Toronto"
function utcStamp(msValue) {
  const d = new Date(msValue);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}
function parseUtcStamp(s) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(String(s || '').trim());
  if (!m) return null;
  const a = m.slice(1, 7).map(Number);
  return m[7] ? Date.UTC(a[0], a[1] - 1, a[2], a[3], a[4], a[5]) : new Date(a[0], a[1] - 1, a[2], a[3], a[4], a[5]).getTime();
}
const tzidOf = (t) => {
  if (!t || t.isDate) return null;
  const id = (t.zone && t.zone.tzid) || t.timezone;
  return id && id !== 'floating' && id !== 'UTC' && id !== 'Z' ? id : null;
};
// local Date for an ICAL.Time (dates → local midnight; floating → local wall time)
const jsDate = (t) => (t.isDate ? new Date(t.year, t.month - 1, t.day) : t.toJSDate());
// a time that belongs to a time zone (or is UTC), not one that follows the clock on the wall wherever the computer is.
// A TZID that is neither described in the file nor the name of a zone counts as the clock on the wall.
const isFixed = (t) => !!(t && !t.isDate && t.zone && t.zone !== ICAL.Timezone.localTimezone);
const inNamedZone = (t) => isFixed(t) && t.zone !== ICAL.Timezone.utcTimezone;
// the day a date or time means beside an all-day start: the day it has where it was written; for a time in UTC, midnight
// is that day, and any other time is on the day it has here
function dayOf(t) {
  const utc = !t.isDate && t.zone === ICAL.Timezone.utcTimezone && (t.hour || t.minute || t.second);
  return utc ? dayKey(jsDate(t)) : `${String(t.year).padStart(4, '0')}-${pad(t.month)}-${pad(t.day)}`;
}
// the local day and time of `day` ("2026-10-20") at `time` ("09:30"; null: all day), as the kind of time `like` is: a
// time in a named zone stays in that zone, everything else follows the clock on the wall
function timeLike(like, day, time) {
  const t = dateTime(day, time);
  if (!time || !inNamedZone(like)) return t;
  return ICAL.Time.fromJSDate(new Date(t.year, t.month - 1, t.day, t.hour, t.minute, 0), true).convertToZone(like.zone);
}

// One date of an item. Thousands of them are remembered, so it keeps its times as numbers (an ICAL.Time takes half a
// kilobyte): startT and endT make them again, exactly as they were.
const digits = (t) => ((((t.year * 100 + t.month) * 100 + t.day) * 100 + (t.hour || 0)) * 100 + (t.minute || 0)) * 100 + (t.second || 0);
function fromDigits(n, isDate, zone) {
  const two = () => { const v = n % 100; n = Math.floor(n / 100); return v; };
  const second = two(); const minute = two(); const hour = two(); const day = two(); const month = two();
  return isDate ? ICAL.Time.fromData({ year: n, month, day, isDate: true }) : ICAL.Time.fromData({ year: n, month, day, hour, minute, second, isDate: false }, zone);
}
class OneDate {
  // item: the component it comes from (a date changed on its own has one of its own, and recurrenceId: which date it was)
  constructor(startT, endT, item, recurrenceId) {
    this.startMs = jsDate(startT).getTime();
    this.endMs = jsDate(endT).getTime();
    this.allDay = !!startT.isDate;
    this.item = item;
    this.recurrenceId = recurrenceId && recurrenceId !== startT ? recurrenceId : null;
    this.start = digits(startT); this.zone = startT.zone;
    this.end = digits(endT); this.endZone = endT.zone; this.endDay = !!endT.isDate;
  }
  get startT() { return fromDigits(this.start, this.allDay, this.zone); }
  get endT() { return fromDigits(this.end, this.endDay, this.endZone); }
}

// ---------------------------------------------------------------- parsing
function parseCalendars(text) {
  let s = String(text == null ? '' : text);
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  s = s.replace(/\r\n?/g, '\n');
  // Cut into VCALENDAR blocks. They begin and end at the start of a line: the same words can stand in a text, such as an
  // invitation pasted into the notes, and the file was cut there and could not be read any more (0.9.7). Only a file
  // without any such line is searched elsewhere. (Searched as written: some letters, such as ß, take more room in capitals.)
  // ((?<![^\n]) is the start of a line: ^ also stands after U+2028, which a text can hold)
  s = s.replace(/(?<![^\n])(END:VCALENDAR)[ \t]*(?=BEGIN:VCALENDAR)/gi, '$1\n'); // two files put together without a line break
  const marks = (word) => {
    for (const re of [`(?<![^\\n])${word}:VCALENDAR`, `(?<![^\\n])[ \\t]*${word}:VCALENDAR[ \\t]*(?![^\\n])`, `${word}:VCALENDAR`]) {
      const at = [...s.matchAll(new RegExp(re, 'gi'))].map((m) => m.index + m[0].search(/\S/));
      if (at.length) return at;
    }
    return [];
  };
  const begins = marks('BEGIN'); const ends = marks('END');
  if (!begins.length) throw new Error('This file does not contain any iCalendar data (no BEGIN:VCALENDAR).');
  const blocks = begins.map((pos, i) => {
    const next = i + 1 < begins.length ? begins[i + 1] : s.length;
    const end = ends.find((e) => e > pos && e < next);
    return `${s.slice(pos, end != null ? end : next)}\nEND:VCALENDAR`;
  });
  let root = null;
  for (const block of blocks) {
    const all = block.split('\n');
    // a line of only spaces belongs to a long text when that text goes on after it; other blank lines are left out
    const goesOn = (i) => { let j = i + 1; while (j < all.length && /^[ \t]+$/.test(all[j])) j++; return /^[ \t]/.test(all[i]) && /^[ \t]+\S/.test(all[j] || ''); };
    const lines = all.filter((l, i) => (l.trim() === '' ? goesOn(i) : /^[ \t]/.test(l) || l.includes(':')));
    const jcal = ICAL.parse(repairDates(lines).join('\r\n') + '\r\n');
    const comps = (Array.isArray(jcal[0]) ? jcal : [jcal]).map((j) => new ICAL.Component(j));
    for (const c of comps) {
      if (c.name !== 'vcalendar') continue;
      if (!root) { root = c; continue; }
      for (const sub of c.getAllSubcomponents()) {
        if (sub.name === 'vtimezone' && root.getAllSubcomponents('vtimezone').some((z) => z.getFirstPropertyValue('tzid') === sub.getFirstPropertyValue('tzid'))) continue;
        c.removeSubcomponent(sub);
        root.addSubcomponent(sub);
      }
    }
  }
  if (!root) throw new Error('This file does not contain any iCalendar data (no BEGIN:VCALENDAR).');
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    // one that says nothing about its clocks is as good as none
    const id = tz.getFirstPropertyValue('tzid');
    if (tz.getFirstSubcomponent('standard') || tz.getFirstSubcomponent('daylight') || !zoneName(id)) registerZone(tz);
    else root.removeSubcomponent(tz);
  }
  nameZones(root);
  return root;
}
// The zones a file uses but doesn't describe, by their names (0.9.7): their times were read as if they were here.
function nameZones(root) {
  const described = new Set(root.getAllSubcomponents('vtimezone').map((z) => String(z.getFirstPropertyValue('tzid'))));
  const used = new Set();
  // (looked up in the raw data: turning every property into an object would take long)
  const look = (jcal) => { for (const p of jcal[1]) if (p[1] && p[1].tzid) used.add(String(p[1].tzid)); for (const c of jcal[2]) look(c); };
  for (const c of root.jCal[2]) if (c[0] === 'vevent' || c[0] === 'vtodo') look(c);
  for (const id of used) if (!described.has(id)) useNamedZone(id);
}
const zoneNamed = (id) => { const z = ICAL.TimezoneService.has(id) ? ICAL.TimezoneService.get(id) : null; return z && z.named ? z : null; };
function useNamedZone(id) {
  if (zoneNamed(id) || ['Z', 'UTC', 'GMT'].includes(id)) return;
  const zone = namedZone(id);
  if (zone) ICAL.TimezoneService.register(zone, id);
}
// Dates written the way some programs do (JavaScript's "Tue Oct 21 2026 10:00:00 GMT-0400", e-mail's "Tue, 21 Oct
// 2026 14:00:00 GMT", ISO "2026-10-21T14:00:00Z") instead of iCalendar's 20261021T140000Z: ical.js stops the whole
// file on them ("Could not extract integer from "Tue ""). Each DATE / DATE-TIME value that isn't iCalendar is read as a
// date and written the iCalendar way (a time → UTC); one that can't be read is left out with its line, so the rest of
// the file still comes in. Lines are unfolded first (folding again isn't needed: ical.js reads long lines).
const ICAL_DATE = /^\d{8}$/;
const ICAL_DATETIME = /^\d{8}T\d{6}Z?$/;
// Properties whose value can be a day as well as a time. A day has to say so (VALUE=DATE), which many programs forget;
// ical.js then can't read it, and the item was left without its date (0.9.7).
const DAY_OR_TIME = new Set(['dtstart', 'dtend', 'due', 'exdate', 'rdate', 'recurrence-id']);
// a day or time with small letters, without seconds or with parts of a second, the way iCalendar writes it; else null
function tidyDate(v) {
  if (ICAL_DATE.test(v) || ICAL_DATETIME.test(v)) return v;
  const m = /^(\d{8})T(\d{2})(\d{2})(\d{2})?(?:[.,]\d+)?(Z)?$/i.exec(v);
  return m ? `${m[1]}T${m[2]}${m[3]}${m[4] || '00'}${m[5] ? 'Z' : ''}` : null;
}
function splitProp(line) {
  // name;params:value — a ':' inside a quoted parameter value doesn't end the parameters
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') q = !q;
    else if (ch === ':' && !q) return [line.slice(0, i), line.slice(i + 1)];
  }
  return [line, ''];
}
function readLooseDate(v, asDate) {
  const t = String(v).trim();
  if (!t) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (iso) return asDate ? `${iso[1]}${iso[2]}${iso[3]}` : `${iso[1]}${iso[2]}${iso[3]}T000000`;
  const ms = Date.parse(t);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const hasTime = /\d{1,2}:\d{2}/.test(t);
  if (asDate || !hasTime) {
    const local = /(GMT|UTC|Z\b|[+-]\d{2}:?\d{2}\b)/.test(t) ? null : d;   // a date alone is that day, wherever you are
    const x = local || d;
    const y = local ? x.getFullYear() : x.getUTCFullYear(); const m = (local ? x.getMonth() : x.getUTCMonth()) + 1; const dd = local ? x.getDate() : x.getUTCDate();
    const day = `${y}${pad(m)}${pad(dd)}`;
    return asDate ? day : `${day}T000000`;
  }
  return utcStamp(ms);
}
function repairDates(lines) {
  // unfold
  const un = [];
  for (const l of lines) { if (/^[ \t]/.test(l) && un.length) un[un.length - 1] += l.slice(1); else un.push(l); }
  const props = (ICAL.design && ICAL.design.defaultSet && ICAL.design.defaultSet.property) || {};
  const out = [];
  let inZone = false; // inside a VTIMEZONE a start is always a time
  for (const line of un) {
    const [head, value] = splitProp(line);
    const parts = head.split(';');
    const name = parts[0].trim().toLowerCase();
    if (name === 'begin' || name === 'end') { if (/^vtimezone$/i.test(value.trim())) inZone = name === 'begin'; }
    if (!name || name === 'begin' || name === 'end') { out.push(line); continue; }
    const vparam = parts.slice(1).find((p) => /^value=/i.test(p));
    const type = vparam ? vparam.slice(6).trim().toLowerCase() : props[name] && props[name].defaultType;
    if (name === 'rrule' || name === 'exrule') {
      // UNTIL=Tue Oct 21 2026… inside a repeat rule
      out.push(line.replace(/(UNTIL=)([^;]*)/i, (all, k, u) => {
        const t = tidyDate(u.trim());
        if (t) return k + t;
        const f = readLooseDate(u, !/\d{1,2}:\d{2}/.test(u));
        return f ? k + f : '';
      }).replace(/;;+/g, ';').replace(/:;/, ':').replace(/;$/, ''));
      continue;
    }
    if (type !== 'date' && type !== 'date-time') { out.push(line); continue; }
    const v = value.trim();
    const vals = v.split(',').map((x) => x.trim());
    const okRe = type === 'date' ? ICAL_DATE : ICAL_DATETIME;
    if (vals.every((x) => okRe.test(x))) { out.push(line); continue; }
    const canBeDay = DAY_OR_TIME.has(name) && !inZone;
    const loose = (x) => tidyDate(x) || readLooseDate(x, type === 'date' || (canBeDay && !/\d{1,2}:\d{2}/.test(x)));
    // a whole value like "Tue, 21 Oct 2026 14:00:00 GMT" has a comma of its own: try it whole first
    let fixed = [loose(v)];
    if (!fixed[0]) fixed = vals.map(loose);
    if (fixed.some((x) => !x)) continue;   // unreadable: leave the line out
    // a day that was said to be one but has a time is that time, unless it is midnight; a day where only a time can be
    // is its midnight
    fixed = fixed.map((x) => (canBeDay ? (type === 'date' ? x.replace(/T000000Z?$/, '') : x) : ICAL_DATE.test(x) && type !== 'date' ? `${x}T000000` : x));
    const days = fixed.filter((x) => ICAL_DATE.test(x)); const times = fixed.filter((x) => !ICAL_DATE.test(x));
    if (days.length) out.push(`${parts.filter((p, i) => i === 0 || !/^(tzid|value)=/i.test(p)).join(';')};VALUE=DATE:${days.join(',')}`);
    if (times.length) {
      // a time written in UTC no longer belongs to the TZID it named
      const utc = times.some((x) => x.endsWith('Z'));
      out.push(`${parts.filter((p, i) => i === 0 || !((utc && /^tzid=/i.test(p)) || /^value=date$/i.test(p.trim()))).join(';')}:${times.join(',')}`);
    }
  }
  return out;
}
function registerZone(tzComp) {
  try {
    const id = tzComp.getFirstPropertyValue('tzid');
    if (id && !ICAL.TimezoneService.has(id)) ICAL.TimezoneService.register(tzComp);
  } catch (e) { /* a broken VTIMEZONE: times in it are treated as floating */ }
}
function emptyCalendar() {
  const c = new ICAL.Component('vcalendar');
  c.addPropertyWithValue('version', '2.0');
  c.addPropertyWithValue('prodid', PRODID);
  return c;
}

// ---------------------------------------------------------------- repeats
// (an ICAL.Time: its months count from 1)
const isLastDay = (t) => new Date(t.year, t.month, 0).getDate() === t.day;
function parseRule(recur, start) {
  const raw = recur.toString();
  const custom = { custom: true, rrule: raw };
  const freq = recur.freq;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return custom;
  const parts = Object.assign({}, recur.parts);
  delete parts.WKST;
  const keys = Object.keys(parts);
  const sd = start ? (start.isDate ? start : ICAL.Time.fromJSDate(jsDate(start), false)) : null;
  const rep = { freq, interval: recur.interval || 1 };
  if (recur.count) { rep.end = 'count'; rep.count = recur.count; }
  else if (recur.until) { rep.end = 'until'; rep.until = start && start.isDate ? dayOf(recur.until) : recur.until.isDate ? expand(recur.until.toICALString()) : dayKey(jsDate(recur.until)); }
  else rep.end = 'never';
  const one = (k) => parts[k] && parts[k].length === 1;
  const nthDay = (v) => { const m = /^([+-]?\d)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(String(v)); return m ? { nth: m[1] ? Number(m[1]) : 0, wd: m[2] } : null; };
  if (freq === 'DAILY') { if (keys.length) return custom; return rep; }
  if (freq === 'WEEKLY') {
    if (keys.some((k) => k !== 'BYDAY')) return custom;
    const days = (parts.BYDAY || []).map(nthDay);
    if (days.some((d) => !d || d.nth)) return custom;
    rep.byday = days.length ? WEEK_ORDER.filter((w) => days.some((d) => d.wd === w)) : (sd ? [WD[sd.dayOfWeek() - 1]] : []);
    return rep;
  }
  if (freq === 'MONTHLY') {
    if (!keys.length) { rep.mode = 'date'; return rep; }
    if (keys.length === 1 && one('BYMONTHDAY') && sd && Number(parts.BYMONTHDAY[0]) === sd.day) { rep.mode = 'date'; return rep; }
    // the last day of the month, whatever its number: the 31st alone skips the shorter months (0.9.8)
    if (keys.length === 1 && one('BYMONTHDAY') && sd && Number(parts.BYMONTHDAY[0]) === -1 && isLastDay(sd)) { rep.mode = 'lastday'; return rep; }
    if (keys.length === 1 && one('BYDAY')) {
      const d = nthDay(parts.BYDAY[0]);
      if (d && ((d.nth >= 1 && d.nth <= 4) || d.nth === -1)) { rep.mode = 'weekday'; rep.nth = d.nth; rep.wd = d.wd; return rep; }
    }
    return custom;
  }
  // YEARLY
  const startMonth = sd ? sd.month : null;
  if (!keys.length) { rep.mode = 'date'; return rep; }
  if (keys.every((k) => k === 'BYMONTH' || k === 'BYMONTHDAY') && one('BYMONTH') && Number(parts.BYMONTH[0]) === startMonth &&
      (!parts.BYMONTHDAY || (one('BYMONTHDAY') && Number(parts.BYMONTHDAY[0]) === sd.day))) { rep.mode = 'date'; return rep; }
  if (keys.length === 2 && one('BYMONTH') && one('BYDAY') && Number(parts.BYMONTH[0]) === startMonth) {
    const d = nthDay(parts.BYDAY[0]);
    if (d && ((d.nth >= 1 && d.nth <= 4) || d.nth === -1)) { rep.mode = 'weekday'; rep.nth = d.nth; rep.wd = d.wd; return rep; }
  }
  return custom;
}

// old: the rule the item had, for the day its weeks start on
// The end of a rule the way its start is written. A day beside a time is that whole day: the add-on writes it so, and
// its last date was missing (0.9.7). A time beside an all-day start is its day.
function lastOf(until, start) {
  if (until.isDate === start.isDate) return until;
  if (start.isDate) return dateTime(dayOf(until));
  const t = start.clone(); t.year = until.year; t.month = until.month; t.day = until.day; t.hour = 23; t.minute = 59; t.second = 59;
  return t;
}
function buildRule(rep, start, old) {
  if (rep.custom) return ICAL.Recur.fromString(rep.rrule);
  const r = new ICAL.Recur({ freq: rep.freq });
  const interval = Math.max(1, parseInt(rep.interval, 10) || 1);
  if (interval > 1) r.interval = interval;
  if (rep.end === 'count' && rep.count) r.count = Math.max(1, parseInt(rep.count, 10));
  const sd = start.isDate ? start : ICAL.Time.fromJSDate(jsDate(start), false);
  if (rep.freq === 'WEEKLY') {
    const days = (rep.byday && rep.byday.length ? rep.byday : [WD[sd.dayOfWeek() - 1]]);
    r.setComponent('BYDAY', WEEK_ORDER.filter((w) => days.includes(w)));
    if (old && old.wkst) r.wkst = old.wkst; // which weeks "every 2 weeks on Sun, Tue" means
  } else if ((rep.freq === 'MONTHLY' || rep.freq === 'YEARLY') && rep.mode === 'weekday') {
    if (rep.freq === 'YEARLY') r.setComponent('BYMONTH', [sd.month]);
    r.setComponent('BYDAY', [`${rep.nth}${rep.wd}`]);
  } else if (rep.freq === 'MONTHLY' && rep.mode === 'lastday') r.setComponent('BYMONTHDAY', [-1]);
  if (rep.end === 'until' && rep.until) {
    const { y, m, d } = parseDay(rep.until);
    r.until = start.isDate ? ICAL.Time.fromData({ year: y, month: m, day: d, isDate: true })
      : isFixed(start) ? ICAL.Time.fromJSDate(new Date(y, m - 1, d, 23, 59, 59), true) // in UTC, as iCalendar asks beside a time zone
        : ICAL.Time.fromData({ year: y, month: m, day: d, hour: 23, minute: 59, second: 59, isDate: false });
  }
  return r;
}
// the same repeat, however its parts are written
function sameRepeat(a, b) {
  if (!a || !b) return !a && !b;
  if (a.custom || b.custom) return !!a.custom && !!b.custom && a.rrule === b.rrule;
  const form = (r) => {
    const end = r.end === 'count' && r.count ? `count ${Number(r.count)}` : r.end === 'until' && r.until ? `until ${r.until}` : 'never';
    const on = r.freq === 'WEEKLY' ? WEEK_ORDER.filter((w) => (r.byday || []).includes(w)).join()
      : (r.freq === 'MONTHLY' || r.freq === 'YEARLY') && r.mode === 'weekday' ? `${Number(r.nth)}${r.wd}` : r.freq === 'MONTHLY' && r.mode === 'lastday' ? 'last day' : '';
    return [r.freq, Math.max(1, parseInt(r.interval, 10) || 1), end, on].join('|');
  };
  return form(a) === form(b);
}

// a repeat counted from the day it is done, { freq, interval }, or null
function normAfter(a) {
  const n = a && parseInt(a.interval, 10);
  return a && ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(a.freq) && n >= 1 ? { freq: a.freq, interval: Math.min(n, 999) } : null;
}
function describeAfter(a) {
  const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[a.freq];
  return PH.t("After it's done: {time}", { time: PH.t(a.interval === 1 ? `{n} ${unit}` : `{n} ${unit}s`, { n: a.interval }) });
}
// so long after a day; a month without that day gives its last one
function dayAfter(day, a) {
  if (a.freq === 'DAILY' || a.freq === 'WEEKLY') return addDaysKey(day, a.interval * (a.freq === 'WEEKLY' ? 7 : 1));
  const { y, m, d } = parseDay(day);
  const mo = m - 1 + a.interval * (a.freq === 'YEARLY' ? 12 : 1);
  return dayKey(new Date(y, mo, Math.min(d, new Date(y, mo + 1, 0).getDate())));
}

function describeRecur(rep, startDate) {
  if (!rep) return '';
  const T = PH.t;
  if (rep.custom) return T('Custom ({rule})', { rule: String(rep.rrule).replace(/^FREQ=/i, '').toLowerCase().split(';').join(', ') });
  const n = Math.max(1, parseInt(rep.interval, 10) || 1);
  const st = startDate ? parseDay(startDate) : null;
  const nth = (k) => (k === -1 ? T('last') : PH.ordinal(k));
  let s;
  switch (rep.freq) {
    case 'DAILY': s = n === 1 ? T('Daily') : T('Every {n} days', { n }); break;
    case 'WEEKLY': {
      const days = WEEK_ORDER.filter((w) => (rep.byday || []).includes(w));
      const list = days.map((w) => PH.weekday(w)).join(', ');
      if (n === 1 && days.join() === 'MO,TU,WE,TH,FR') s = T('Every weekday');
      else if (!list) s = n === 1 ? T('Weekly') : T('Every {n} weeks', { n });
      else s = n === 1 ? T('Weekly on {days}', { days: list }) : T('Every {n} weeks on {days}', { n, days: list });
      break;
    }
    case 'MONTHLY': {
      if (rep.mode === 'weekday') s = n === 1 ? T('Monthly on the {nth} {weekday}', { nth: nth(rep.nth), weekday: PH.weekday(rep.wd) }) : T('Every {n} months on the {nth} {weekday}', { n, nth: nth(rep.nth), weekday: PH.weekday(rep.wd) });
      else if (rep.mode === 'lastday') s = n === 1 ? T('Monthly on the last day') : T('Every {n} months on the last day', { n });
      else if (st) s = n === 1 ? T('Monthly on day {day}', { day: st.d }) : T('Every {n} months on day {day}', { n, day: st.d });
      else s = n === 1 ? T('Monthly on the same day') : T('Every {n} months on the same day', { n });
      break;
    }
    case 'YEARLY': {
      if (rep.mode === 'weekday') s = n === 1 ? T('Yearly on the {nth} {weekday} of {month}', { nth: nth(rep.nth), weekday: PH.weekday(rep.wd), month: PH.month(st && st.m) }) : T('Every {n} years on the {nth} {weekday} of {month}', { n, nth: nth(rep.nth), weekday: PH.weekday(rep.wd), month: PH.month(st && st.m) });
      else if (st) s = n === 1 ? T('Yearly on {date}', { date: PH.monthDay(st.m, st.d) }) : T('Every {n} years on {date}', { n, date: PH.monthDay(st.m, st.d) });
      else s = n === 1 ? T('Yearly on the same date') : T('Every {n} years on the same date', { n });
      break;
    }
    default: s = T('Repeats');
  }
  if (rep.end === 'count' && rep.count) s = rep.count == 1 ? T('{rule}, once', { rule: s }) : T('{rule}, {n} times', { rule: s, n: rep.count });
  else if (rep.end === 'until' && rep.until) s = T('{rule}, until {date}', { rule: s, date: PH.date(rep.until) });
  return s;
}

// ---------------------------------------------------------------- the store
class Store {
  constructor(text) { this.clock = null; this.zone = timeZone(); this.load(text); }
  _now() { return this.clock ? ms(this.clock()) : Date.now(); } // tests can set store.clock

  load(text) {
    this.root = (text == null || String(text).replace(/^﻿/, '').trim() === '') ? emptyCalendar() : parseCalendars(text);
    this._reindex();
    return this;
  }

  _reindex() {
    const before = this.items;
    this.items = new Map();
    for (const c of this.root.getAllSubcomponents()) {
      if (c.name !== 'vevent' && c.name !== 'vtodo') continue;
      let uid = c.getFirstPropertyValue('uid');
      if (!uid) { uid = newUid(); c.updatePropertyWithValue('uid', uid); }
      uid = String(uid);
      let it = this.items.get(uid);
      if (!it) { it = { master: null, exceptions: [] }; this.items.set(uid, it); }
      if (c.hasProperty('recurrence-id') && (it.master || this._hasMaster(uid, c))) it.exceptions.push(c);
      else if (!it.master) it.master = c;
      else it.exceptions.push(c);
    }
    for (const [uid, it] of this.items) if (!it.master) { it.master = it.exceptions.shift(); if (!it.master) this.items.delete(uid); }
    for (const [uid, it] of this.items) {
      // what was worked out for an item stays with it as long as it is the same one
      const old = before && before.get(uid);
      if (old && old.master === it.master && old.exceptions.length === it.exceptions.length && old.exceptions.every((c, i) => c === it.exceptions[i])) this.items.set(uid, old);
      else alignDeleted(it.master);
    }
  }
  _hasMaster(uid, except) {
    return this.root.getAllSubcomponents().some((c) => c !== except && (c.name === 'vevent' || c.name === 'vtodo') &&
      String(c.getFirstPropertyValue('uid')) === uid && !c.hasProperty('recurrence-id'));
  }

  toString() {
    this.root.updatePropertyWithValue('prodid', PRODID);
    if (!this.root.hasProperty('version')) this.root.addPropertyWithValue('version', '2.0');
    let s = this.root.toString().replace(/\r?\n/g, '\r\n');
    if (!s.endsWith('\r\n')) s += '\r\n';
    return s;
  }

  count() { return this.items.size; }
  list() { return [...this.items.keys()].map((uid) => this.get(uid)); }

  categories() {
    const set = new Set();
    for (const it of this.items.values()) for (const c of readCategories(it.master)) set.add(c);
    return [...set].sort((a, b) => a.localeCompare(b));
  }
  todoLists() {
    const set = new Set();
    for (const it of this.items.values()) {
      if (it.master.name !== 'vtodo') continue;
      const l = it.master.getFirstPropertyValue('x-reminderfox-listid');
      if (l && String(l) !== DEFAULT_LIST) set.add(String(l));
    }
    return [DEFAULT_LIST, ...[...set].sort((a, b) => a.localeCompare(b))];
  }

  has(uid) { return this.items.has(String(uid)); }
  // whether an occurrence of a reminder is ticked, or a to-do is done (a repeating one: has moved past that date)
  isDone(uid, startMs) {
    const it = this.items.get(String(uid));
    if (!it) return false;
    const m = it.master;
    if (m.name === 'vtodo') {
      if (todoDone(m)) return true;
      const st = startOf(m);
      return !!(st && m.hasProperty('rrule') && Number.isFinite(startMs) && startMs > 0 && jsDate(st).getTime() > startMs);
    }
    return Number.isFinite(startMs) && !!this._ticks(it).isDone(dayKey(startMs));
  }

  // ------------------------------------------------------------ what is remembered per item (0.9.6)
  // Working out a repeat's dates with ical.js, reading its ticks and describing its rule take most of the time of every
  // list, count and alarm check, and they only change with the item. So each item keeps them (dates, ticks, words)
  // until _forget(it), which every method that changes one of its date, repeat or tick properties calls.
  _forget(it) { it.dates = null; it.ticks = null; it.words = null; }
  // Dates that follow the clock on the wall are other moments in another time zone. The hosts ask this with every alarm
  // check: when the computer has moved to one (travel), all dates are worked out again, and it returns true.
  checkZone() {
    const zone = timeZone();
    if (zone === this.zone) return false;
    this.zone = zone;
    for (const it of this.items.values()) this._forget(it);
    return true;
  }
  _ticks(it) { return it.ticks || (it.ticks = completionState(it.master)); }
  _repeatText(it) {
    const rr = it.master.getFirstPropertyValue('rrule');
    const after = rr ? null : readAfter(it.master);
    if (after) return describeAfter(after);
    if (!rr) return '';
    if (!it.words || it.words.set !== phrasesSet) {
      const st = startOf(it.master);
      it.words = { set: phrasesSet, text: describeRecur(parseRule(rr, st), dayKey(jsDate(st))) };
    }
    return it.words.text;
  }

  // ------------------------------------------------------------ DTO
  // occMs: one date of a repeating reminder, by when it starts (0.9.8): the reminder as it is on that date, with what was
  // changed on it alone, and `occ`: { start, changed }. What has no single dates is given whole, without `occ`.
  get(uid, occMs) {
    const it = this.items.get(String(uid));
    if (!it) return null;
    const m = it.master;
    const one = occMs == null ? null : this._dateAt(it, ms(occMs));
    const c = one ? one.item : m;
    const kind = c.name === 'vtodo' ? 'todo' : 'event';
    const startT = one ? one.startT : startOf(c);
    const dto = {
      uid: String(uid), kind,
      summary: rawSummary(c, m),
      notes: str(c.getFirstPropertyValue('description')),
      location: str(c.getFirstPropertyValue('location')),
      url: str(c.getFirstPropertyValue('url')),
      categories: readCategories(c),
      important: isImportant(c),
      allDay: !!(startT && startT.isDate),
      date: null, time: null, endDate: null, endTime: null,
      repeat: null, repeatText: '', repeatAfter: m.hasProperty('rrule') ? null : readAfter(m), lastDone: null, waiting: readWaiting(m), alarm: null, timezone: tzidOf(startT),
      completed: false, completedDate: null, doneLog: {},
      list: kind === 'todo' ? str(c.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST : null,
      untilDone: kind === 'event' && rucValue(m) > 0,
      showInTooltip: kind === 'todo' && flagOn(c, TOOLTIP_PROP),
      remind: null,
      display: '',
      archivedAt: (() => { const v = m.getFirstPropertyValue(ARCHIVED_PROP); return v && v.toJSDate ? v.toJSDate().getTime() : (v ? parseUtcStamp(v) : null); })(),
      archiveReason: str(m.getFirstPropertyValue(ARCHIVE_REASON_PROP)),
      order: (() => { const v = parseInt(str(m.getFirstPropertyValue(ORDER_PROP)), 10); return Number.isFinite(v) ? v : null; })(),
      // the email it came from: the Message-ID ReminderFox kept, e.g. "<abc123@mail.example.com>" (the Thunderbird
      // add-on opens it; the desktop app only keeps it)
      messageId: str(m.getFirstPropertyValue(MESSAGEID_PROP)),
      // invitations: who was invited and what they answered ({email, name, status}: accepted, declined, tentative, needs-action)
      organizer: personOf(m.getFirstProperty('organizer')),
      attendees: m.getAllProperties('attendee').map(personOf).filter(Boolean),
      // it has more dates than one: a rule, or dates listed one by one
      repeating: m.hasProperty('rrule') || m.hasProperty('rdate'),
      ...(one ? { occ: { start: one.startMs, changed: c !== m } } : {}),
    };
    if (startT) {
      const sd = jsDate(startT);
      dto.date = dayKey(sd);
      dto.time = startT.isDate ? null : timeKey(sd);
      if (kind === 'event') {
        const endT = one && c === m ? (endOf(m, startT) ? one.endT : null) : endOf(c, startT);
        if (endT) {
          if (startT.isDate) {
            const last = addDaysKey(dayKey(jsDate(endT)), -1);
            if (endT.isDate && last > dto.date) dto.endDate = last;
          } else if (endT.compare(startT) > 0) {
            const ed = jsDate(endT);
            if (dayKey(ed) !== dto.date) dto.endDate = dayKey(ed);
            dto.endTime = timeKey(ed);
          }
        }
      }
      const rr = m.getFirstPropertyValue('rrule');
      if (rr) {
        dto.repeat = parseRule(rr, anchorOf(m));
        // a list item's rule counts from the day it starts; shown is the day it is due
        const apart = startAndDue(m);
        if (apart && !dto.repeat.custom) dto.repeat = ruleMoved(dto.repeat, daysBetween(apart.start, apart.due)) || { custom: true, rrule: rr.toString() };
        dto.repeatText = describeRecur(dto.repeat, one ? dayKey(jsDate(startOf(m))) : dto.date);
      }
    }
    if (dto.repeatAfter) {
      dto.repeatText = describeAfter(dto.repeatAfter);
      const t = str(m.getFirstPropertyValue(LAST_DONE_PROP));
      if (/^\d{8}$/.test(t)) dto.lastDone = expand(t);
    }
    dto.remind = kind === 'todo' ? readRemind(c) : null;
    // every alarm (0.9.8), and the first one for what only knows one
    dto.alarms = dto.remind ? [] : one ? alarmsOfDate(c, m) : readAlarms(c);
    dto.alarm = dto.alarms[0] || null;
    if (kind === 'todo') {
      dto.completed = todoDone(c);
      const cd = c.getFirstPropertyValue('completed');
      if (dto.completed && cd) dto.completedDate = dayKey(cd.isDate ? jsDate(cd) : cd.toJSDate());
    } else {
      const st = this._ticks(it);
      for (const [d, at] of st.done) dto.doneLog[d] = at;
      if (dto.date && (one || !dto.repeat)) dto.completed = st.isDone(dto.date);
      if (st.through) dto.completedDate = st.through;
    }
    dto.display = expandAges(dto.summary, new Date(this._now()).getFullYear());
    return dto;
  }

  // ------------------------------------------------------------ edit
  // The texts, the categories, the star and the email of an item, or of one of its dates (c). was: what get() gave for it.
  _writeTexts(c, dto, was) {
    setText(c, 'summary', dto.summary);
    setText(c, 'description', dto.notes);
    setText(c, 'location', dto.location);
    setText(c, 'url', dto.url);
    // categories
    c.removeAllProperties('categories');
    c.removeAllProperties('x-reminderfox-categories');
    const cats = uniq((dto.categories || []).map((x) => String(x).trim()).filter(Boolean));
    if (cats.length) { const p = new ICAL.Property('categories'); p.setValues(cats); c.addProperty(p); }
    // importance (1 to 4 count as important; a file's own level stays unless the star is changed)
    if (!was || !!dto.important !== was.important || !c.hasProperty('priority') || c.hasProperty('x-reminderfox-priority')) {
      c.removeAllProperties('priority');
      c.removeAllProperties('x-reminderfox-priority');
      if (dto.important) c.addPropertyWithValue('priority', 1);
    }
    // the email it came from: written only when it changes, so the add-on's own form of the line is kept otherwise
    if (typeof dto.messageId === 'string' && dto.messageId.trim() !== str(c.getFirstPropertyValue(MESSAGEID_PROP))) {
      c.removeAllProperties(MESSAGEID_PROP);
      if (dto.messageId.trim()) c.addPropertyWithValue(MESSAGEID_PROP, dto.messageId.trim());
    }
  }
  // the end of a reminder, or of one of its dates, that starts at `start`
  _writeEnd(c, dto, start) {
    const endDate = dto.endDate && dto.endDate !== dto.date ? dto.endDate : null;
    const endTime = dto.allDay ? null : (dto.endTime || null);
    c.removeAllProperties('duration');
    c.removeAllProperties('dtend');
    if (dto.allDay) {
      const endKey = endDate && endDate >= dto.date ? endDate : dto.date;
      replaceTime(c, 'dtend', dateTime(addDaysKey(endKey, 1)));
    } else if (endTime || endDate) {
      const end = timeLike(start, endDate || dto.date, endTime || dto.time || '09:00');
      if (end.compare(start) > 0) replaceTime(c, 'dtend', end);
    }
  }

  // What the DTO doesn't change stays as the file has it (0.9.6): the start and end with their time zone, the repeat rule,
  // the dates deleted, listed or changed one by one, the priority. Compared with what get() gives for the item.
  upsert(dto) {
    let it = dto.uid ? this.items.get(String(dto.uid)) : null;
    const was = it ? this.get(dto.uid) : null;
    const oldStart = it ? startOf(it.master) : null;
    const oldAnchor = it ? anchorOf(it.master) : null;
    const apart = it ? startAndDue(it.master) : null; // a list item that starts before it is due
    const wantName = dto.kind === 'todo' ? 'vtodo' : 'vevent';
    let c;
    let isNew = false;
    if (!it) {
      c = new ICAL.Component(wantName);
      c.addPropertyWithValue('uid', dto.uid || newUid());
      this.root.addSubcomponent(c);
      it = { master: c, exceptions: [] };
      this.items.set(String(c.getFirstPropertyValue('uid')), it);
      isNew = true;
    } else {
      c = it.master;
      if (c.name !== wantName) {
        const copy = new ICAL.Component([wantName, c.jCal[1], c.jCal[2]]);
        this.root.removeSubcomponent(c);
        for (const ex of it.exceptions) this.root.removeSubcomponent(ex);
        it.exceptions = [];
        this.root.addSubcomponent(copy);
        it.master = c = copy;
        if (wantName === 'vtodo') { c.removeAllProperties('dtend'); c.removeAllProperties('duration'); stripEventCompletion(c); }
        else { c.removeAllProperties('due'); c.removeAllProperties('completed'); c.removeAllProperties('percent-complete'); if (String(c.getFirstPropertyValue('status') || '').toUpperCase() === 'COMPLETED') c.removeAllProperties('status'); }
      }
    }
    const uid = String(c.getFirstPropertyValue('uid'));
    this._writeTexts(c, dto, was);
    // to-do list
    c.removeAllProperties('x-reminderfox-listid');
    if (wantName === 'vtodo' && dto.list && dto.list.trim() && dto.list.trim() !== DEFAULT_LIST) c.addPropertyWithValue('x-reminderfox-listid', dto.list.trim());

    // dates
    const time = dto.allDay ? null : (dto.time || '09:00');
    const endDate = dto.endDate && dto.endDate !== dto.date ? dto.endDate : null;
    const endTime = dto.allDay ? null : (dto.endTime || null);
    const sameStart = !!(was && oldStart && dto.date && dto.date === was.date && !!dto.allDay === was.allDay && (dto.allDay || time === was.time));
    const sameEnd = sameStart && was.kind === 'event' && endDate === was.endDate && endTime === was.endTime;
    let start = null;
    if (dto.date) {
      start = sameStart ? oldStart : timeLike(oldStart, dto.date, time);
      if (wantName === 'vtodo') {
        if (!sameStart && apart) {
          // the day it starts stays, unless that would be after it is due, or it repeats: then the whole of it moves
          const moves = c.hasProperty('rrule') || c.hasProperty('rdate') || apart.start.compare(start) > 0;
          const from = moves ? movedAlong(apart.start, apart.due, start) : apart.start;
          c.removeAllProperties('duration');
          replaceTime(c, 'dtstart', sameKind(from, start));
          replaceTime(c, 'due', start);
        } else if (!sameStart) {
          // the start and the due date are one (the add-on writes the start, often both)
          const hadDue = c.hasProperty('due');
          if (c.hasProperty('dtstart') || !hadDue) replaceTime(c, 'dtstart', start);
          if (hadDue) replaceTime(c, 'due', start);
        }
      } else {
        // (a list item made into a reminder: on the day it was due)
        if (!sameStart || !c.hasProperty('dtstart') || apart) replaceTime(c, 'dtstart', start);
        if (!sameEnd) this._writeEnd(c, dto, start);
      }
    } else {
      // undated (to-dos only); an event without a date keeps no start
      for (const p of ['dtstart', 'due', 'dtend', 'duration', 'rrule', 'rdate', 'exdate']) c.removeAllProperties(p);
    }

    // so long after it is done: that is no rule, the item has one date
    const after = start && !dto.repeat ? ('repeatAfter' in dto ? normAfter(dto.repeatAfter) : readAfter(c)) : null;
    if (after) c.updatePropertyWithValue(AFTER_PROP, `freq=${after.freq};interval=${after.interval}`);
    else { c.removeAllProperties(AFTER_PROP); c.removeAllProperties(LAST_DONE_PROP); }
    if ('waiting' in dto) writeWaiting(c, dto.waiting);

    // repeat (an item with dates listed one by one, without a rule, shows as not repeating: it keeps them)
    const listed = !!was && !was.repeat && !after && c.hasProperty('rdate');
    if (!start || (!dto.repeat && !listed)) {
      c.removeAllProperties('rrule'); c.removeAllProperties('exdate'); c.removeAllProperties('rdate');
      this._dropExceptions(it);
    } else {
      if (dto.repeat && !(sameStart && sameRepeat(dto.repeat, was.repeat) && !(apart && wantName === 'vevent'))) {
        // the rule of a list item that starts before it is due counts from its start; what can't be said from there
        // (the 2nd Tuesday) makes it start on the day it is due
        const now = startAndDue(c);
        let repeat = dto.repeat;
        if (now && !repeat.custom) {
          repeat = ruleMoved(repeat, daysBetween(now.due, now.start));
          if (!repeat) { repeat = dto.repeat; replaceTime(c, 'dtstart', now.due); }
        }
        const rule = buildRule(repeat, anchorOf(c), c.getFirstPropertyValue('rrule'));
        c.removeAllProperties('rrule');
        c.addPropertyWithValue('rrule', rule);
      }
      const anchor = anchorOf(c);
      if (oldAnchor && (!sameStart || oldAnchor.compare(anchor) !== 0)) this._followStart(it, oldAnchor, anchor);
    }
    this._forget(it);

    // to-do completion
    if (wantName === 'vtodo') {
      if (dto.completed) { if (!todoDone(c)) markTodoDone(c, this._now()); }
      else clearTodoDone(c);
    }

    // alarm: a to-do's reminder plan, or an ordinary alarm
    // (one that stays the same is left as the file has it where it may count from the day a list item starts)
    const setAlarm = (alarm) => {
      if (sameStart && alarm && was.alarm && !was.alarm.keep && was.alarm.minutes === alarm.minutes && startAndDue(c)) return;
      writeAlarm(c, alarm, dto.summary);
    };
    const plan = wantName === 'vtodo' ? normRemind(dto.remind) : null;
    if (plan && plan.start === 'before' && !dto.date) { plan.start = 'date'; plan.date = dayKey(new Date(this._now())); }
    if (plan && plan.start === 'before' && plan.every === 'once') {
      // "once, N days before the due date at HH:MM" is exactly an ordinary alarm relative to the due date: write it the
      // add-on's way (TRIGGER:-P6DT15H, no plan property), so the original add-on and other apps read it unchanged
      const dueMin = dto.allDay || !dto.time ? 0 : toMinutes(dto.time);
      c.removeAllProperties(REMIND_PROP);
      setAlarm({ minutes: plan.days * 1440 + dueMin - toMinutes(plan.at) });
    } else if (plan) {
      writeRemind(c, plan);
      writeRemindAlarm(c, plan, dto.date, dto.summary);
    } else {
      c.removeAllProperties(REMIND_PROP);
      // (dto.alarm alone, or changed while the list of them wasn't: from something that knows only the first)
      const first = !Array.isArray(dto.alarms) || (!!was && dto.alarm !== undefined && sameAlarms(dto.alarms, was.alarms) && !sameAlarms([dto.alarm], [was.alarm]));
      if (first) setAlarm(dto.alarm);
      else if (!(sameStart && sameAlarms(dto.alarms, was.alarms))) writeAlarms(c, dto.alarms, dto.summary);
    }
    if (was && it.exceptions.length) this._tellDates(it, was);
    // done already: the next date is so long after that day
    const doneOn = after ? this._doneOn(it) : null;
    if (doneOn) this._moveAfterDone(it, doneOn);

    // the add-on's flags
    if (wantName === 'vtodo') c.removeAllProperties(RUC_PROP);
    const newlyFlagged = wantName === 'vevent' && 'untilDone' in dto && this._flagUntilDone(uid, it, dto.untilDone);
    if (wantName === 'vtodo' && 'showInTooltip' in dto) {
      if (dto.showInTooltip) c.updatePropertyWithValue(TOOLTIP_PROP, '1'); else c.removeAllProperties(TOOLTIP_PROP);
    }
    if (!newlyFlagged) this._syncUntilDone(uid, it, this._now());

    touch(c, isNew, this._now());
    return uid;
  }

  // "remind me daily until completed", for all dates of a reminder; → true when it is new
  _flagUntilDone(uid, it, on) {
    const c = it.master;
    if (!on) { c.removeAllProperties(RUC_PROP); return false; }
    if (rucValue(c)) return false;
    // like the add-on: a one-off that is already missed is carried straight away; a repeating reminder
    // starts with its next occurrence (earlier misses happened before this edit)
    const repeatingNow = c.hasProperty('rrule') || c.hasProperty('rdate');
    c.updatePropertyWithValue(RUC_PROP, !repeatingNow && this._lastMissed(uid, it, this._now(), Infinity) ? '2' : '1');
    return true;
  }

  // ------------------------------------------------------------ one date of a repeating reminder (0.9.8)
  // Changes one date, and that one only. It becomes a component of its own, as calendar programs write it: its
  // RECURRENCE-ID says which date of the series it is. "Remind me daily until completed" belongs to the whole series.
  upsertOne(dto, occMs) {
    const uid = String(dto.uid);
    const it = this.items.get(uid);
    const o = it ? this._dateAt(it, ms(occMs)) : null;
    if (!o) throw new Error('That item no longer exists.');
    const m = it.master;
    const was = this.get(uid, occMs);
    const wasDone = was.completed; const doneAt = this._ticks(it).done.get(was.date);
    let ex = o.item === m ? null : o.item;
    if (!ex) {
      const first = m.getFirstProperty('dtstart');
      const zone = first && first.getParameter('tzid');
      ex = new ICAL.Component(JSON.parse(JSON.stringify(m.jCal)));
      for (const p of OF_THE_SERIES) ex.removeAllProperties(p);
      for (const a of ex.getAllSubcomponents('valarm')) if (readOneAlarm(ex, a).at != null) ex.removeSubcomponent(a); // a moment of its own rings once, for the series
      addTime(ex, 'recurrence-id', o.startT, zone);
      ex.removeAllProperties('dtstart'); addTime(ex, 'dtstart', o.startT, zone);
      if (endOf(m, o.startT)) { ex.removeAllProperties('duration'); ex.removeAllProperties('dtend'); addTime(ex, 'dtend', o.endT, zone); }
      this.root.addSubcomponent(ex);
      it.exceptions.push(ex);
    }
    this._writeDate(ex, m, dto, was);
    if ('untilDone' in dto && !!dto.untilDone !== was.untilDone) this._flagUntilDone(uid, it, dto.untilDone);
    this._forget(it);
    // the same as the others again: no date of its own any more
    const now = startOf(ex); const nowMs = jsDate(now).getTime();
    if (this._plainAgain(it, ex)) { this.root.removeSubcomponent(ex); it.exceptions.splice(it.exceptions.indexOf(ex), 1); this._forget(it); } else touch(ex, false, this._now());
    this._moveTick(uid, it, was.date, dayKey(nowMs), wasDone, doneAt, nowMs);
    this._syncUntilDone(uid, it, this._now());
    touch(m, false, this._now());
    return uid;
  }
  // what the DTO says, written to one date (ex) of m; was: what get() gave for that date
  _writeDate(ex, m, dto, was) {
    this._writeTexts(ex, dto, was);
    ex.removeAllProperties(MESSAGEID_PROP);
    const time = dto.allDay ? null : (dto.time || '09:00');
    const sameStart = !dto.date || (dto.date === was.date && !!dto.allDay === was.allDay && (dto.allDay || time === was.time));
    const span = (d) => `${d.endDate && d.endDate !== d.date ? d.endDate : ''} ${d.allDay ? '' : d.endTime || ''}`;
    const start = sameStart ? startOf(ex) : timeLike(startOf(ex), dto.date, time);
    if (!sameStart) replaceTime(ex, 'dtstart', start);
    if (!sameStart || span(dto) !== span(was)) this._writeEnd(ex, dto, start);
    // no alarm at all for this date is written down: without any of its own it rings as the series does
    if (!Array.isArray(dto.alarms) || sameAlarms(dto.alarms, was.alarms)) return;
    if (!hasOwnAlarms(ex)) for (const a of m.getAllSubcomponents('valarm')) if (readOneAlarm(m, a).at == null) ex.addSubcomponent(new ICAL.Component(JSON.parse(JSON.stringify(a.jCal))));
    writeAlarms(ex, dto.alarms, dto.summary);
    if (!hasOwnAlarms(ex) && alarmDefs(m).length) ex.addSubcomponent(noAlarm());
  }
  // whether a date changed on its own is again just what the series has there
  _plainAgain(it, ex) {
    const rid = ex.getFirstPropertyValue('recurrence-id'); const start = startOf(ex);
    if (!rid || rid.isDate !== start.isDate || rid.compare(start) !== 0) return false;
    const others = it.exceptions.filter((x) => x !== ex);
    const plain = new Store(''); // (the series without this one, to read from)
    plain.items.set('x', { master: it.master, exceptions: others });
    const mine = new Store('');
    mine.items.set('x', { master: it.master, exceptions: it.exceptions });
    const at = jsDate(start).getTime();
    const [a, b] = [plain.get('x', at), mine.get('x', at)];
    if (!a || !b) return false;
    const said = (d) => JSON.stringify([d.summary, d.notes, d.location, d.url, d.categories, d.important, d.allDay, d.date, d.time, d.endDate, d.endTime, d.alarms]);
    return said(a) === said(b);
  }
  // A tick belongs to a day. When a date is moved to another one, its tick goes along; one that isn't done isn't done
  // there either (a day before the last one ticked would count as done), unless another date of the series is on that day.
  _moveTick(uid, it, from, to, done, doneAt, startMs) {
    if (from === to) return;
    const on = (day) => { let n = 0; const next = addDaysKey(day, 1); this._iter(it, (o) => { const d = dayKey(o.startMs); if (d === day) n++; return d < next; }); return n; };
    const c = it.master;
    if (!on(from)) for (const p of c.getAllProperties('x-reminderfox-done')) if (String(p.getFirstValue()).trim() === compact(from)) c.removeProperty(p);
    it.ticks = null;
    if (!!this._ticks(it).isDone(to) === !!done || on(to) > 1) return;
    if (done) { addDone(c, to, doneAt == null ? null : doneAt); it.ticks = null; this._recomputeThrough(it); } else this.setCompleted(uid, false, startMs);
  }
  // Changes every date, from what was changed on the one shown: its texts, star, alarms and time become those of all, and
  // when it was put on another day, all of them move by as many days.
  upsertAll(dto, occMs) {
    const was = this.get(dto.uid, occMs);
    const all = this.seriesWith(dto, occMs);
    const it = this.items.get(String(dto.uid));
    const o = was && was.occ && was.occ.changed ? this._dateAt(it, ms(occMs)) : null;
    const uid = this.upsert(all);
    // the one shown was changed on its own before: what was changed on it now is on it too
    if (o && it.exceptions.includes(o.item)) { this._writeDate(o.item, it.master, dto, was); this._forget(it); }
    return uid;
  }
  // the whole reminder with what was changed on the date shown, not saved
  seriesWith(dto, occMs) {
    const was = this.get(dto.uid, occMs);
    const { occ: _occ, ...plain } = dto;
    if (!was || !was.occ || dto.kind !== was.kind) return plain; // no single dates; or it becomes a list item, due on this date
    const all = this.get(dto.uid);
    const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
    for (const k of ['summary', 'notes', 'location', 'url', 'categories', 'important', 'untilDone', 'messageId']) if (k in dto && !same(dto[k], was[k])) all[k] = dto[k];
    if ('repeat' in dto && !sameRepeat(dto.repeat, was.repeat)) all.repeat = dto.repeat;
    if (Array.isArray(dto.alarms) && !sameAlarms(dto.alarms, was.alarms)) { all.alarms = [...dto.alarms, ...all.alarms.filter((a) => a.at != null)]; all.alarm = all.alarms[0] || null; }
    const days = dto.date ? daysOf(was.date, dto.date) : 0;
    const span = (d) => (d.endDate ? daysOf(d.date, d.endDate) : 0);
    const last = span(all);
    if (days) {
      const from = all.date;
      all.date = addDaysKey(from, days);
      if (all.repeat) all.repeat = repeatMoved(all.repeat, from, all.date);
    }
    const timed = !!dto.allDay !== was.allDay || (dto.time || null) !== was.time;
    if (timed) { all.allDay = !!dto.allDay; all.time = dto.allDay ? null : dto.time; }
    const ends = span(dto) !== span(was) || (dto.allDay ? null : dto.endTime || null) !== was.endTime;
    const more = ends ? span(dto) : last;
    if (ends) all.endTime = dto.allDay ? null : dto.endTime || null;
    all.endDate = more ? addDaysKey(all.date, more) : null;
    return all;
  }
  // The series was changed: a date changed on its own follows in what it had in common with it (a new title, another
  // room), and keeps what is its own. was: what get() gave for the series before.
  _tellDates(it, was) {
    const now = this.get(str(it.master.getFirstPropertyValue('uid')));
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const texts = ['summary', 'notes', 'location', 'url', 'categories', 'important'];
    if (texts.every((k) => same(was[k], now[k])) && sameAlarms(was.alarms, now.alarms)) return;
    const ofDate = (list) => list.filter((a) => a.at == null);
    for (const ex of it.exceptions) {
      const mine = { summary: rawSummary(ex, it.master), notes: str(ex.getFirstPropertyValue('description')), location: str(ex.getFirstPropertyValue('location')), url: str(ex.getFirstPropertyValue('url')), categories: readCategories(ex), important: isImportant(ex) };
      const next = { ...mine };
      for (const k of texts) if (same(mine[k], was[k])) next[k] = now[k];
      const own = hasOwnAlarms(ex) ? readAlarms(ex) : [];
      const ringsNow = own.length > 0 && !sameAlarms(was.alarms, now.alarms) && sameAlarms(own, ofDate(was.alarms));
      if (!ringsNow && same(mine, next)) continue;
      if (ringsNow) { writeAlarms(ex, ofDate(now.alarms), next.summary); if (!hasOwnAlarms(ex) && alarmDefs(it.master).length) ex.addSubcomponent(noAlarm()); }
      const unnamed = !ex.hasProperty('summary'); // it shows the series' title
      this._writeTexts(ex, next, mine);
      if (unnamed) ex.removeAllProperties('summary');
      touch(ex, false, this._now());
    }
  }

  _dropExceptions(it) {
    for (const ex of it.exceptions) this.root.removeSubcomponent(ex);
    it.exceptions = [];
  }
  // The series has a new time or first day, and its rule is already the new one. The dates deleted (EXDATE), listed
  // (RDATE) or changed (RECURRENCE-ID) one by one go along: each stays on its day when the series still falls on it, or
  // moves by as many days as the first day did (every Monday made every Tuesday); one that fits neither way goes.
  _followStart(it, oldStart, start) {
    const c = it.master;
    const time = start.isDate ? null : timeKey(jsDate(start));
    const shift = Math.round((startOfDayMs(jsDate(start).getTime()) - startOfDayMs(jsDate(oldStart).getTime())) / DAY_MS);
    const valuesOf = (name) => c.getAllProperties(name).flatMap((p) => p.getValues()).map((v) => (v && v.start) || v).filter((v) => v instanceof ICAL.Time);
    const deleted = valuesOf('exdate').map((v) => dayKey(jsDate(v)));
    const listed = valuesOf('rdate').map((v) => dayKey(jsDate(v)));
    c.removeAllProperties('exdate');
    c.removeAllProperties('rdate');
    for (const day of uniq(listed)) addTime(c, 'rdate', timeLike(start, day, time));
    const changed = it.exceptions.map((ex) => { const r = ex.getFirstPropertyValue('recurrence-id'); return { ex, r, day: r ? dayKey(jsDate(r)) : null }; });
    // the days the series falls on now, as far as the last of those
    const wanted = [...deleted, ...changed.map((x) => x.day).filter(Boolean)];
    const last = wanted.reduce((m, d) => { const e = addDaysKey(d, Math.max(0, shift)); return e > m ? e : m; }, '');
    const days = new Set();
    if (last) for (const o of this._walk(c, [])) { const d = dayKey(o.recurrenceId ? jsDate(o.recurrenceId) : o.startMs); if (d > last) break; days.add(d); }
    const place = (day) => { const moved = shift ? addDaysKey(day, shift) : day; return days.has(day) ? day : days.has(moved) ? moved : null; };
    for (const day of uniq(deleted.map(place).filter(Boolean))) addTime(c, 'exdate', timeLike(start, day, time));
    for (const { ex, r, day } of changed) {
      if (!r) continue;
      const to = place(day);
      if (!to) { this.root.removeSubcomponent(ex); it.exceptions.splice(it.exceptions.indexOf(ex), 1); continue; }
      const id = timeLike(start, to, time);
      const own = ex.getFirstPropertyValue('dtstart');
      if (own && own.compare(r) === 0) { // only its text was changed, not its time: it goes along with the series
        const end = endOf(ex, own);
        ex.removeAllProperties('duration'); ex.removeAllProperties('dtend');
        replaceTime(ex, 'dtstart', id);
        if (end && !id.isDate) { const e = id.clone(); e.addDuration(end.subtractDate(own)); replaceTime(ex, 'dtend', e); }
      }
      replaceTime(ex, 'recurrence-id', id);
    }
  }

  // the day an item that isn't open any more was done (of a series: its last one), else null
  _doneOn(it) {
    const c = it.master;
    const today = dayKey(this._now());
    let day = null;
    if (c.name === 'vtodo') {
      if (!todoDone(c)) return null;
      const cd = c.getFirstPropertyValue('completed');
      day = cd ? dayKey(cd.isDate ? jsDate(cd) : cd.toJSDate()) : today;
    } else {
      const st = this._ticks(it);
      if (!st.isDone(dayKey(jsDate(startOf(c))))) return null;
      day = [st.through, ...st.done.keys()].filter(Boolean).sort().pop();
      const at = st.done.get(day);
      if (at != null) day = dayKey(at);
    }
    return day > today ? today : day;
  }
  // An item that repeats after it is done was done on `day`: it goes to its next date, open again, with its time of day,
  // its end and its alarms.
  _moveAfterDone(it, day) {
    const c = it.master;
    const days = daysOf(dayKey(jsDate(startOf(c))), dayAfter(day, readAfter(c)));
    const moved = (t) => (t.isDate ? dateTime(addDaysKey(dayOf(t), days)) : timeLike(t, addDaysKey(dayKey(jsDate(t)), days), timeKey(jsDate(t))));
    for (const name of ['dtstart', 'due', 'dtend']) { const t = c.getFirstPropertyValue(name); if (t) replaceTime(c, name, moved(t)); }
    for (const a of c.getAllSubcomponents('valarm')) { // one at a moment of its own
      const p = a.getFirstProperty('trigger'); const t = p && p.getFirstValue();
      if (t instanceof ICAL.Time && !isNone(a)) { const n = t.clone(); n.adjust(days, 0, 0, 0); p.setValue(n); }
    }
    if (c.name === 'vtodo') clearTodoDone(c); else stripEventCompletion(c);
    c.updatePropertyWithValue(LAST_DONE_PROP, compact(day));
    this._forget(it);
    const plan = readRemind(c);
    if (plan) {
      if (plan.date) { plan.date = addDaysKey(plan.date, days); writeRemind(c, plan); }
      writeRemindAlarm(c, plan, dayKey(jsDate(startOf(c))), str(c.getFirstPropertyValue('summary')));
    }
  }

  // ------------------------------------------------------------ waiting for an answer (0.9.10)
  // the open items that wait for an answer to their email (or this one, if it does)
  waiting(only) {
    const out = [];
    for (const [uid, it] of only == null ? this.items : [[String(only), this.items.get(String(only))]].filter((x) => x[1])) {
      const w = readWaiting(it.master);
      if (!w) continue;
      const d = this.get(uid);
      if (!d.completed) out.push({ uid, messageId: d.messageId, ...w });
    }
    return out;
  }
  // the answer is here: the item is done, and waits no more (ticked off again, it is one like any other)
  answered(uid) {
    const it = this.items.get(String(uid));
    if (!it || !it.master.hasProperty(WAIT_PROP)) return false;
    it.master.removeAllProperties(WAIT_PROP);
    this.setCompleted(uid, true);
    return true;
  }

  setCompleted(uid, done, occurrenceStartMs) {
    const it = this.items.get(String(uid));
    if (!it) throw new Error('That item no longer exists.');
    const c = it.master;
    if (done && !c.hasProperty('rrule') && readAfter(c) && startOf(c)) {
      this._moveAfterDone(it, dayKey(this._now()));
      this._syncUntilDone(uid, it, this._now());
      touch(c, false, this._now());
      return 'advanced';
    }
    if (c.name === 'vtodo') {
      if (done && (c.hasProperty('rrule') || c.hasProperty('rdate')) && startOf(c)) {
        const res = this._advanceTodo(it);
        this._forget(it);
        touch(c, false, this._now());
        if (res) return 'advanced';
        markTodoDone(c, this._now());
        touch(c, false, this._now());
        return true;
      }
      if (done) markTodoDone(c, this._now()); else clearTodoDone(c);
      touch(c, false, this._now());
      return !!done;
    }
    // reminder (VEVENT)
    const st0 = startOf(c);
    if (!st0) return false;
    const occMs = occurrenceStartMs == null ? jsDate(st0).getTime() : ms(occurrenceStartMs);
    const D = dayKey(occMs);
    const st = this._ticks(it);
    if (done) {
      if (!st.isDone(D)) addDone(c, D, this._now());
    } else {
      if (st.through && D <= st.through) {
        const have = new Set(st.done.keys());
        this._iter(it, (o) => {
          const d = dayKey(o.startMs);
          if (d > st.through) return false;
          if (d !== D && !have.has(d)) { addDone(c, d, null); have.add(d); }
          return true;
        });
        c.removeAllProperties('x-reminderfox-completed');
      }
      for (const p of c.getAllProperties('x-reminderfox-done')) if (String(p.getFirstValue()).trim() === compact(D)) c.removeProperty(p);
    }
    it.ticks = null;
    this._recomputeThrough(it);
    this._syncUntilDone(uid, it, this._now());
    touch(c, false, this._now());
    return !!done;
  }

  // ------------------------------------------------------------ remind daily until completed
  // The last occurrence that ended before today and isn't done (only one within `lookbackDays` counts).
  _lastMissed(uid, it, nowMs, lookbackDays = RUC_LOOKBACK_DAYS) {
    const m = it.master;
    if (m.name !== 'vevent' || !startOf(m)) return null;
    const today0 = startOfDayMs(nowMs);
    let last = null;
    this._iter(it, (o) => {
      if (o.startMs >= today0) return false;
      if (o.endMs <= today0 || o.endMs === o.startMs) last = o;
      return true;
    });
    if (!last) return null;
    if (this._ticks(it).isDone(dayKey(last.startMs))) return null;
    if (last.startMs < today0 - lookbackDays * DAY_MS) return null;
    return last;
  }
  // For a flag of 1 on a repeating reminder the add-on only carries an occurrence that came after the last edit
  // (an edit after the miss, such as ticking it, means it was dealt with).
  _missedSinceEdit(it, o) {
    const m = it.master;
    if (!(m.hasProperty('rrule') || m.hasProperty('rdate'))) return true;
    const lm = lastModified(m);
    return lm == null || dayKey(lm) <= dayKey(o.startMs);
  }
  // The occurrence being carried over to today (flag 2 keeps carrying however old it is).
  _carried(uid, it, nowMs) {
    const v = rucValue(it.master);
    if (!v) return null;
    const o = this._lastMissed(uid, it, nowMs, v === 2 ? Infinity : RUC_LOOKBACK_DAYS);
    if (o && v === 1 && !this._missedSinceEdit(it, o)) return null;
    return o;
  }
  // Today's copy of a carried occurrence: same time of day, shown and alarmed as today's.
  _carriedRow(uid, it, o, nowMs) {
    const base = this._row(uid, it, o);
    const sd = new Date(o.startMs); const now = new Date(nowMs);
    const s = o.allDay ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
      : new Date(now.getFullYear(), now.getMonth(), now.getDate(), sd.getHours(), sd.getMinutes());
    let e;
    if (o.allDay) { e = new Date(s); e.setDate(e.getDate() + 1); } else e = new Date(s.getTime() + (o.endMs - o.startMs));
    return { ...base, summary: expandAges(rawSummary(o.item || it.master, it.master), s.getFullYear()),
      start: s.getTime(), end: e.getTime(), date: dayKey(s), occStart: o.startMs, carried: true, overdueSince: dayKey(o.startMs),
      completed: false, completedAt: null };
  }
  // Keeps the stored flag at 2 while an occurrence is being carried and 1 otherwise, so the add-on reads it the same way.
  _syncUntilDone(uid, it, nowMs) {
    const m = it.master;
    const v = rucValue(m);
    if (!v || m.name !== 'vevent') return false;
    const want = this._carried(uid, it, nowMs) ? 2 : 1;
    if (want === v) return false;
    m.updatePropertyWithValue(RUC_PROP, String(want));
    return true;
  }
  // Called by the app now and then (no edit timestamps change). Returns true when the file should be saved.
  syncUntilDone(now = this._now()) {
    let changed = false;
    for (const [uid, it] of this.items) if (this._syncUntilDone(uid, it, ms(now))) changed = true;
    return changed;
  }
  // To-dos flagged "show in tooltip": open, and undated or due within the next 15 days.
  tooltipTodos(now = this._now()) {
    const limit = dayKey(startOfDayMs(ms(now)) + TOOLTIP_DAYS * DAY_MS);
    return this.list().filter((d) => d.kind === 'todo' && d.showInTooltip && !d.completed && (!d.date || d.date <= limit))
      .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || a.display.localeCompare(b.display));
  }

  _recomputeThrough(it) {
    const c = it.master;
    const st = this._ticks(it);
    let last = null;
    this._iter(it, (o) => {
      const d = dayKey(o.startMs);
      if (!st.isDone(d)) return false;
      last = d;
      return true;
    });
    c.removeAllProperties('x-reminderfox-completed');
    if (last) c.addPropertyWithValue('x-reminderfox-completed', compact(last));
    it.ticks = null;
  }

  // A repeating list item is ticked: its first date is done, and it moves on to the next. False when there is none.
  _advanceTodo(it) {
    const c = it.master;
    let first = null; let next = null;
    this._iter(it, (o) => { if (!first) { first = o; return true; } next = o; return false; });
    if (!next) return false;
    const from = anchorOf(c); const target = next.recurrenceId || next.startT;
    const rp = c.getFirstProperty('rrule'); const r = rp && rp.getFirstValue();
    if (r && r.count) {
      // "4 times" counts every date of the rule that is behind it now, a deleted one too
      let passed = 0; let iter = null;
      try { iter = r.iterator(from); } catch (e) { /* none */ }
      for (let t = iter && safeNext(iter); t && t.compare(target) < 0; t = safeNext(iter)) passed++;
      if (passed >= r.count) c.removeProperty(rp); // only dates listed one by one are left
      else if (passed) { const nr = r.clone(); nr.count = r.count - passed; rp.setValue(nr); }
    }
    // the dates listed one by one that are behind it
    for (const p of c.getAllProperties('rdate')) {
      const left = p.getValues().filter((v) => ((v && v.start) || v).compare(target) > 0);
      if (!left.length) c.removeProperty(p); else if (left.length < p.getValues().length) p.setValues(left);
    }
    const delta = target.subtractDate(from);
    for (const name of ['dtstart', 'due']) {
      const p = c.getFirstProperty(name);
      if (!p) continue;
      const v = p.getFirstValue().clone();
      v.addDuration(delta);
      p.setValue(v);
    }
    clearTodoDone(c);
    const plan = readRemind(c);
    if (plan) { const st = startOf(c); writeRemindAlarm(c, plan, st ? dayKey(jsDate(st)) : null, str(c.getFirstPropertyValue('summary'))); }
    return true;
  }

  // The reminder times of a to-do's plan that fall in [from, to): only the latest one is returned, so a to-do never
  // shows twice in the alarm window (each fire time has its own key, so dismissing one doesn't stop the next).
  _remindFires(it, r, from, to) {
    const m = it.master;
    const st = startOf(m);
    const dueKey = st ? dayKey(jsDate(st)) : null;
    const first = remindFirst(r, dueKey);
    if (!first) return [];
    const step = REMIND_STEPS[r.every] || null;
    let end = Infinity;
    if (dueKey && !r.afterDue) end = st.isDate ? new Date(parseDay(dueKey).y, parseDay(dueKey).m - 1, parseDay(dueKey).d, 23, 59, 59).getTime() : jsDate(st).getTime();
    let k = 0;
    const t0 = remindAt(first, 0, step);
    if (step && from > t0) {
      const per = step[1] === 'm' ? 28 * DAY_MS * step[0] : step[0] * DAY_MS;
      k = Math.max(0, Math.floor((from - t0) / per) - 2);
    }
    let last = null;
    for (let i = 0; i < 2000; i++, k++) {
      const at = remindAt(first, k, step);
      if (at == null || at >= to || at > end) break;
      if (at >= from) last = at;
      if (!step) break;
    }
    return last == null ? [] : [last];
  }
  _todoRow(uid, it) {
    const m = it.master;
    const st = startOf(m);
    if (!st) return this._undatedRow(uid, it);
    const s = jsDate(st).getTime();
    return this._row(uid, it, { allDay: !!st.isDate, startMs: s, endMs: s, item: m });
  }
  _undatedRow(uid, it) { return { ...this._row(uid, it, { allDay: false, startMs: 0, endMs: 0, item: it.master }), start: null, end: null, date: null, time: null }; }

  remove(uid, occurrenceStartMs) {
    const it = this.items.get(String(uid));
    if (!it) return false;
    const c = it.master;
    const repeating = c.hasProperty('rrule') || c.hasProperty('rdate');
    if (occurrenceStartMs != null && repeating) {
      const hit = this._startsAt(it, ms(occurrenceStartMs));
      if (hit) {
        const rid = (hit.recurrenceId || hit.startT).clone();
        const dtp = c.getFirstProperty('dtstart') || c.getFirstProperty('due');
        addTime(c, 'exdate', rid, dtp && dtp.getParameter('tzid'));
        for (const ex of [...it.exceptions]) {
          const r = ex.getFirstPropertyValue('recurrence-id');
          if (r && jsDate(r).getTime() === jsDate(rid).getTime() && !isRange(ex)) { this.root.removeSubcomponent(ex); it.exceptions.splice(it.exceptions.indexOf(ex), 1); }
        }
        this._forget(it);
        let left = false;
        this._iter(it, () => { left = true; return false; });
        if (left) { touch(c, false, this._now()); return 'occurrence'; }
        // that was its last date: nothing of it would ever show again, so it goes (0.9.7)
      }
    }
    this.root.removeSubcomponent(c);
    for (const ex of it.exceptions) this.root.removeSubcomponent(ex);
    this.items.delete(String(uid));
    return true;
  }

  // ------------------------------------------------------------ occurrences
  // Goes over an item's occurrences (each a OneDate) in order; fn(o) returns false to stop. Each one is worked out once:
  // the item keeps them, and goes on from the last one when more are asked for.
  _iter(it, fn) {
    const known = it.dates || (it.dates = { list: [], more: this._walk(it.master, it.exceptions) });
    for (let i = 0; ; i++) {
      if (i === known.list.length) {
        const n = known.more ? known.more.next() : null;
        if (!n || n.done) { known.more = null; return; }
        known.list.push(n.value);
      }
      if (fn(known.list[i]) === false) return;
    }
  }
  // the date that starts at this moment; of two (one was moved onto another) the one changed on its own
  _startsAt(it, target) {
    let hit = null;
    this._iter(it, (o) => { if (o.startMs === target && (!hit || hit.item === it.master)) hit = o; return o.startMs <= target; });
    return hit;
  }
  // the same, as a date that can be changed on its own; null when there is none, or for what has no single dates (nor has
  // one that a change to "this and all later" dates is about, which some programs write)
  _dateAt(it, target) {
    const m = it.master;
    if (m.name !== 'vevent' || !(m.hasProperty('rrule') || m.hasProperty('rdate'))) return null;
    const hit = this._startsAt(it, target);
    return hit && hit.item !== m && isRange(hit.item) ? null : hit;
  }
  *_walk(comp, exceptions) {
    if (comp.name === 'vtodo') {
      const apart = startAndDue(comp);
      const start = apart ? apart.start : startOf(comp);
      if (!start) return;
      for (const { t } of datesOf(comp, start)) {
        const s = apart ? movedAlong(apart.due, apart.start, t) : t;
        const e = s.clone(); if (s.isDate) e.day += 1;
        yield new OneDate(s, e, comp, apart ? t : null);
      }
      return;
    }
    if (!startOf(comp)) return;
    let ev;
    try { ev = new ICAL.Event(comp, { strictExceptions: false, exceptions: exceptions || [] }); } catch (e) { return; }
    const span = (s, e) => {
      let end = e;
      if (!end || end.compare(s) < 0) { end = s.clone(); if (s.isDate) end.day += 1; }
      return end;
    };
    if (!ev.isRecurring()) {
      const s = ev.startDate; const e = span(s, endOf(comp, s));
      yield new OneDate(s, e, comp);
      return;
    }
    const dateOf = ({ t, end }) => {
      let d;
      try { d = ev.getOccurrenceDetails(t); } catch (e) { return null; }
      const own = d.item.component && d.item.component !== comp; // changed on its own
      const s = d.startDate; const e = span(s, end && !own ? end : d.endDate);
      return new OneDate(s, e, d.item.component || comp, d.recurrenceId);
    };
    // The dates moved on their own come where they are now, not where they were (0.9.8): whatever goes over the dates
    // stops at the first one that is too late, and lost the ones after a date that was moved far ahead. They are looked
    // up first, by when they were. (The later dates that a change to "this and all later" ones is about are not among
    // them: those go on in their order.)
    const moved = [];
    const ids = new Set();
    for (const ex of exceptions || []) {
      const id = ex.getFirstPropertyValue('recurrence-id'); const st = startOf(ex);
      if (id instanceof ICAL.Time && st && jsDate(id).getTime() !== jsDate(st).getTime()) ids.add(jsDate(id).getTime());
    }
    const isMoved = (x) => ids.size > 0 && ids.has(jsDate(x.t).getTime());
    if (ids.size) {
      const last = Math.max(...ids) + DAY_MS;
      for (const x of datesOf(comp, ev.startDate)) {
        if (isMoved(x)) { const o = dateOf(x); if (o && o.item !== comp) moved.push(o); } else if (jsDate(x.t).getTime() > last) break;
      }
      moved.sort((a, b) => a.startMs - b.startMs);
    }
    for (const x of datesOf(comp, ev.startDate)) {
      const o = dateOf(x);
      if (!o || (o.item !== comp && isMoved(x))) continue;
      const before = (m) => m.startMs < o.startMs || (m.startMs === o.startMs && jsDate(m.recurrenceId).getTime() < jsDate(x.t).getTime()); // (at the same moment: the one that was first)
      while (moved.length && before(moved[0])) yield moved.shift();
      yield o;
    }
    yield* moved;
  }

  _row(uid, it, o) {
    const m = it.master;
    const c = o.item || m;
    const kind = m.name === 'vtodo' ? 'todo' : 'event';
    const repeating = m.hasProperty('rrule') || m.hasProperty('rdate');
    let completed = false;
    let completedAt = null;
    if (kind === 'todo') {
      completed = todoDone(m);
      const cd = m.getFirstPropertyValue('completed');
      if (completed && cd) completedAt = cd.toJSDate().getTime();
    } else {
      const st = this._ticks(it);
      const d = dayKey(o.startMs);
      completed = st.isDone(d);
      completedAt = st.done.has(d) ? st.done.get(d) : null;
    }
    const startDateKey = dayKey(o.startMs);
    return {
      uid, kind,
      summary: expandAges(rawSummary(c, m), new Date(o.startMs).getFullYear()),
      start: o.startMs, end: o.endMs,
      date: startDateKey, time: o.allDay ? null : timeKey(o.startMs),
      allDay: o.allDay,
      repeating,
      repeatText: this._repeatText(it),
      important: isImportant(c),
      categories: readCategories(c),
      hasAlarm: rings(c, m),
      completed, completedAt,
      notes: str(c.getFirstPropertyValue('description')),
      location: str(c.getFirstPropertyValue('location')),
      list: kind === 'todo' ? str(m.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST : null,
      untilDone: kind === 'event' && rucValue(m) > 0,
      showInTooltip: kind === 'todo' && flagOn(m, TOOLTIP_PROP),
    };
  }

  occurrences(from, to, opts = {}) {
    const includeTodos = opts.includeTodos !== false;
    const a = ms(from); const b = ms(to);
    const now = opts.now == null ? this._now() : ms(opts.now);
    const overlaps = (s, e) => (s < b) && (e > s ? e > a : s >= a);
    const out = [];
    for (const [uid, it] of this.items) {
      if (!includeTodos && it.master.name === 'vtodo') continue;
      const rows = [];
      this._iter(it, (o) => {
        if (o.startMs >= b) return false;
        if (overlaps(o.startMs, o.endMs)) rows.push(this._row(uid, it, o));
        return true;
      });
      // a missed "remind until completed" occurrence moves to today
      const c = this._carried(uid, it, now);
      if (c) {
        const cr = this._carriedRow(uid, it, c, now);
        if (overlaps(cr.start, cr.end)) {
          for (let i = rows.length - 1; i >= 0; i--) if (rows[i].start === c.startMs) rows.splice(i, 1);
          rows.push(cr);
        }
      }
      out.push(...rows);
    }
    return out.sort(byStart);
  }

  nextOccurrences(from, opts = {}) {
    const a = ms(from);
    const now = opts.now == null ? this._now() : ms(opts.now);
    // opts.count: how many upcoming occurrences of a repeating item to return; opts.until: and only those starting
    // before then (default a year ahead; the horizon itself excluded). The next occurrence is always returned, however far off.
    const count = Math.max(1, opts.count == null ? 1 : Number(opts.count) || 1);
    const horizon = opts.until == null ? a + 366 * DAY_MS : ms(opts.until);
    const out = [];
    for (const [uid, it] of this.items) {
      const m = it.master;
      const carried = this._carried(uid, it, now);
      if (carried) out.push(this._carriedRow(uid, it, carried, now));
      if (carried && count === 1) continue;
      if (!startOf(m)) {
        out.push(this._undatedRow(uid, it));
        continue;
      }
      const found = []; let last = null;
      const want = carried ? count - 1 : count;
      this._iter(it, (o) => {
        const ended = o.endMs > o.startMs ? o.endMs > a : o.startMs >= a;
        if (ended) {
          if (found.length && (o.startMs >= horizon)) return false; // the horizon itself is excluded
          found.push(o);
          return found.length < want;
        }
        last = o;
        return true;
      });
      for (const o of found) out.push(this._row(uid, it, o));
      if (!found.length && !carried && last) out.push({ ...this._row(uid, it, last), past: true });
    }
    return out.sort(byStart);
  }

  // Past occurrences of repeating reminders, for the All and Past lists. Without opts.since: every occurrence up to the
  // last one ticked. With opts.since: every occurrence from then on, ticked or not (null = since the series began),
  // plus older ones that were ticked.
  // At most maxPerItem per item, the most recent kept.
  completedHistory(before, opts = {}) {
    const maxPerItem = opts.maxPerItem || 2000;
    const b = ms(before);
    const all = 'since' in opts;
    const since = opts.since == null ? -Infinity : ms(opts.since);
    const out = [];
    for (const [uid, it] of this.items) {
      const m = it.master;
      if (m.name !== 'vevent' || !m.hasProperty('rrule')) continue;
      const st = this._ticks(it);
      let latest = st.through;
      for (const d of st.done.keys()) if (!latest || d > latest) latest = d;
      if (!latest && !all) continue;
      const rows = [];
      this._iter(it, (o) => {
        if (o.startMs >= b) return false;
        const d = dayKey(o.startMs);
        if (!all && d > latest) return false;
        // with a limit, older occurrences are kept only when they were ticked themselves
        if (all && o.startMs < since && !st.isDone(d)) return true;
        rows.push(o);
        if (rows.length > maxPerItem) rows.shift();
        return true;
      });
      for (const o of rows) out.push({ ...this._row(uid, it, o), past: true, history: true });
    }
    return out.sort(byStart);
  }

  // The alarms that fire in [from, to), each a row with its fire time (at) and its key (see alarmlist.js).
  // opts.uids: a Set of the only items to look at. opts.instead: every reminder rings that many minutes before it, instead
  // of what it says itself (calendars you subscribe to).
  alarms(from, to, opts = {}) {
    const a = ms(from); const b = ms(to);
    const now = opts.now == null ? this._now() : ms(opts.now);
    const out = [];
    const seen = new Set();
    const add = (row, at, key) => { if (seen.has(key)) return; seen.add(key); row.at = at; row.key = key; out.push(row); };
    for (const [uid, it] of this.items) {
      if (opts.uids && !opts.uids.has(uid)) continue;
      const m = it.master;
      if (m.name === 'vtodo' && todoDone(m)) continue;
      const startT = startOf(m);
      const fixed = isFixed(startT);
      const plan = m.name === 'vtodo' ? readRemind(m) : null;
      if (plan) {
        for (const at of this._remindFires(it, plan, a, b)) {
          const row = this._todoRow(uid, it);
          row.remind = true;
          add(row, at, alarmKey(uid, row.start, at, fixed, false));
        }
        continue;
      }
      if (!startT) continue;
      // a date changed on its own has alarms of its own, for it alone; without any it rings as the series does
      const same = opts.instead == null ? null : [opts.instead, allDayMinutes(opts.instead)].map((n) => ({ dur: ICAL.Duration.fromSeconds(-n * 60), offset: -n * 60000, related: 'START' }));
      const defs = same || alarmDefs(m);
      const own = new Map(same ? [] : it.exceptions.filter(hasOwnAlarms).map((ex) => [ex, alarmDefs(ex)]));
      if (!defs.length && !own.size) continue;
      const defsOf = (o) => (same ? [same[o.allDay ? 1 : 0]] : own.get(o.item) || defs);
      // what an alarm counts from: the start or the end; for a list item the day it starts or the one it is due
      const apart = startAndDue(m);
      const base = (d, o) => (d.related === 'END' ? (apart ? o.startT : o.endT) : apart ? movedAlong(apart.start, apart.due, o.startT) : o.startT);
      const lead = apart ? jsDate(apart.due).getTime() - jsDate(apart.start).getTime() : 0;
      const offs = [...defs, ...[...own.values()].flat()].filter((d) => d.abs == null).map((d) => d.offset - (d.related === 'END' ? 0 : lead));
      const minOff = offs.length ? Math.min(...offs) : 0;
      const maxOff = offs.length ? Math.max(...offs) : 0;
      let first = true;
      const st = m.name === 'vevent' ? this._ticks(it) : null;
      const carried = this._carried(uid, it, now);
      if (carried) {
        // the carried occurrence alarms again every day, at the same offset from today's copy. Until today's is due, the
        // last one that rang still counts: yesterday's, or its own on the day after it was missed.
        const cr = this._carriedRow(uid, it, carried, now);
        const sd = new Date(cr.start);
        const firstDay = startOfDayMs(carried.startMs);
        for (const back of [0, 1]) {
          const day = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate() - back);
          if (day.getTime() < firstDay) break;
          const s0 = carried.allDay ? ICAL.Time.fromData({ year: day.getFullYear(), month: day.getMonth() + 1, day: day.getDate(), isDate: true })
            : ICAL.Time.fromData({ year: day.getFullYear(), month: day.getMonth() + 1, day: day.getDate(), hour: sd.getHours(), minute: sd.getMinutes(), second: 0, isDate: false });
          const e0 = s0.clone(); e0.addDuration(carried.endT.subtractDate(carried.startT));
          let hit = false;
          for (const d of defsOf(carried)) {
            if (d.abs != null) continue;
            const at = fireAt(d.related === 'END' ? e0 : s0, d.dur);
            if (at < a || at >= b) continue;
            hit = true;
            add({ ...cr }, at, alarmKey(uid, carried.startMs, at, fixed, fixed && day.getTime() === firstDay));
          }
          if (hit) break;
        }
      }
      this._iter(it, (o) => {
        if (carried && o.startMs === carried.startMs) return true; // replaced by today's copy
        if (o.startMs + minOff - 2 * DAY_MS >= b && !first) return false;
        // an alarm of the series at a moment of its own rings once, with the first date that is still the series'
        const isFirst = first && !own.has(o.item); if (isFirst) first = false;
        if (!first && !isFirst && o.endMs + maxOff + 2 * DAY_MS < a) return true; // its alarms are long past
        if (st && st.isDone(dayKey(o.startMs))) return o.startMs + minOff - 2 * DAY_MS < b;
        for (const d of defsOf(o)) {
          let at;
          if (d.abs != null) { if (!isFirst) continue; at = d.abs; }
          else at = fireAt(base(d, o), d.dur);
          if (at >= a && at < b) add(this._row(uid, it, o), at, alarmKey(uid, o.startMs, at, fixed, fixed || d.abs != null));
        }
        // keep walking while a later occurrence could still fire inside the window
        return first || o.startMs + minOff - 2 * DAY_MS < b || o.endMs + maxOff - 2 * DAY_MS < b;
      });
      // a changed date's alarm at a moment of its own, however far from that date
      for (const [ex, list] of own) {
        const moments = list.filter((d) => d.abs != null && d.abs >= a && d.abs < b);
        const from = moments.length && ex.hasProperty('recurrence-id') ? startOf(ex) : null;
        if (!from) continue;
        this._iter(it, (o) => {
          if (o.item === ex) { if (!(st && st.isDone(dayKey(o.startMs)))) for (const d of moments) add(this._row(uid, it, o), d.abs, alarmKey(uid, o.startMs, d.abs, fixed, true)); return false; }
          return o.startMs <= jsDate(from).getTime();
        });
      }
    }
    return out.sort((x, y) => x.at - y.at || byStart(x, y));
  }
  // the key alarms() gives an item's alarm at these times (null: no such item), for keys kept from before 0.9.6
  alarmKeyOf(uid, start, at) {
    const it = this.items.get(String(uid));
    if (!it) return null;
    const fixed = isFixed(startOf(it.master));
    const abs = !readRemind(it.master) && alarmDefs(it.master).some((d) => d.abs === at);
    return alarmKey(uid, start > 0 ? start : null, at, fixed, fixed || abs);
  }

  // ------------------------------------------------------------ lists, categories, order
  // Puts an item on a to-do list. A to-do keeps everything (only its list changes, and it goes to the end of the
  // new list's manual order); a reminder becomes a to-do there, as the add-on's "Move to list" did.
  moveToList(uid, list) {
    const it = this.items.get(String(uid));
    if (!it) return null;
    list = String(list || '').trim() || DEFAULT_LIST;
    if (it.master.name === 'vtodo') {
      const cur = str(it.master.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST;
      if (cur === list) return String(uid);
      for (const c of [it.master, ...it.exceptions]) {
        c.removeAllProperties('x-reminderfox-listid');
        if (list !== DEFAULT_LIST) c.addPropertyWithValue('x-reminderfox-listid', list);
      }
      it.master.removeAllProperties(ORDER_PROP);
      touch(it.master, false, this._now());
      return String(uid);
    }
    const dto = this.get(uid);
    return this.upsert({ ...dto, kind: 'todo', list, untilDone: false, completed: false });
  }
  // An exact copy of an item under a new UID: repeats and their exceptions, alarms, reminder plan, notes, categories,
  // star and any property the app doesn't know all come along. The copy starts fresh (not completed, not archived).
  // opts.list puts the copy on that to-do list (a reminder copied to a list becomes a to-do there); without it the
  // copy stays where the original is, right after it in "My order". opts.suffix is added to the title.
  duplicate(uid, opts = {}) {
    const it = this.items.get(String(uid));
    if (!it) throw new Error('That item no longer exists.');
    const nu = newUid();
    const now = this._now();
    const title = str(it.master.getFirstPropertyValue('summary'));
    const comps = [it.master, ...it.exceptions].map((c) => new ICAL.Component(JSON.parse(JSON.stringify(c.jCal))));
    for (const c of comps) {
      c.updatePropertyWithValue('uid', nu);
      if (c.name === 'vtodo') clearTodoDone(c); else stripEventCompletion(c);
      c.removeAllProperties(ARCHIVED_PROP);
      c.removeAllProperties(ARCHIVE_REASON_PROP);
      c.removeAllProperties(LAST_DONE_PROP);
      c.removeAllProperties(WAIT_PROP);
      if (rucValue(c) === 2) c.updatePropertyWithValue(RUC_PROP, '1');
      if (opts.suffix && str(c.getFirstPropertyValue('summary')) === title) c.updatePropertyWithValue('summary', title + opts.suffix);
      if (c.hasProperty('created')) c.updatePropertyWithValue('created', ICAL.Time.fromJSDate(new Date(now), true));
      touch(c, true, now);
    }
    for (const c of comps) this.root.addSubcomponent(c);
    this._reindex();
    const sameList = opts.list == null || (it.master.name === 'vtodo' && (String(opts.list).trim() || DEFAULT_LIST) === (str(it.master.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST));
    if (!sameList) return this.moveToList(nu, opts.list);
    // keep "My order": the copy goes right after the original
    if (it.master.name === 'vtodo' && it.master.hasProperty(ORDER_PROP)) {
      const list = str(it.master.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST;
      const ord = (c) => { const v = parseInt(str(c.getFirstPropertyValue(ORDER_PROP)), 10); return Number.isFinite(v) ? v : 1e9; };
      const ids = [...this.items].filter(([u, x]) => u !== nu && x.master.name === 'vtodo' && (str(x.master.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST) === list)
        .sort((a, b) => ord(a[1].master) - ord(b[1].master)).map(([u]) => u);
      ids.splice(ids.indexOf(String(uid)) + 1, 0, nu);
      this.setOrder(ids);
    }
    return nu;
  }
  // Deletes every to-do on a list (used when a list is removed together with its items).
  removeListItems(name) {
    const uids = [...this.items].filter(([, x]) => x.master.name === 'vtodo' && (str(x.master.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST) === name).map(([u]) => u);
    for (const u of uids) this.remove(u);
    return uids.length;
  }
  // Renames a to-do list on every item that uses it ("To-Do's" is the default list: items there carry no list id).
  renameList(from, to) {
    let n = 0;
    to = String(to || '').trim() || DEFAULT_LIST;
    for (const it of this.items.values()) {
      const m = it.master;
      if (m.name !== 'vtodo') continue;
      const cur = str(m.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST;
      if (cur !== from) continue;
      m.removeAllProperties('x-reminderfox-listid');
      if (to !== DEFAULT_LIST) m.addPropertyWithValue('x-reminderfox-listid', to);
      touch(m, false, this._now());
      n++;
    }
    return n;
  }
  // Renames (or, with an empty name, removes) a category on every item; merging into an existing name is fine.
  renameCategory(from, to) {
    let n = 0;
    const target = String(to || '').trim();
    for (const it of this.items.values()) {
      for (const c of [it.master, ...it.exceptions]) {
        const cats = readCategories(c);
        if (!cats.includes(from)) continue;
        const next = uniq(cats.map((x) => (x === from ? target : x)).filter(Boolean));
        c.removeAllProperties('categories');
        c.removeAllProperties('x-reminderfox-categories');
        if (next.length) { const p = new ICAL.Property('categories'); p.setValues(next); c.addProperty(p); }
        if (c === it.master) { touch(c, false, this._now()); n++; }
      }
    }
    return n;
  }
  categoryCounts() {
    const counts = {};
    for (const it of this.items.values()) for (const c of readCategories(it.master)) counts[c] = (counts[c] || 0) + 1;
    return counts;
  }
  listCounts() {
    const counts = {};
    for (const it of this.items.values()) {
      if (it.master.name !== 'vtodo') continue;
      const l = str(it.master.getFirstPropertyValue('x-reminderfox-listid')) || DEFAULT_LIST;
      counts[l] = (counts[l] || 0) + 1;
    }
    return counts;
  }
  // Manual order: gives the to-dos in `uids` the order 1, 2, 3… (only those whose order changes are touched).
  setOrder(uids) {
    let i = 0;
    for (const uid of uids) {
      i++;
      const it = this.items.get(String(uid));
      if (!it) continue;
      const m = it.master;
      if (parseInt(str(m.getFirstPropertyValue(ORDER_PROP)), 10) === i) continue;
      m.updatePropertyWithValue(ORDER_PROP, String(i));
      touch(m, false, this._now());
    }
    return i;
  }

  // ------------------------------------------------------------ invitations (iTIP by email)
  // Makes the item an invitation from `organizer` {email, name} to `emails` (already invited people keep their answer),
  // and returns the .ics to send (METHOD:REQUEST). SEQUENCE goes up each time, so calendars take the newest one.
  invite(uid, organizer, emails) {
    const it = this.items.get(String(uid));
    if (!it) throw new Error('That item no longer exists.');
    const c = it.master;
    const mail = (e) => String(e || '').trim().replace(/^mailto:/i, '').toLowerCase();
    const want = uniq([].concat(emails || []).map(mail).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)));
    if (!want.length) throw new Error('No email address to invite.');
    const before = new Map(c.getAllProperties('attendee').map((p) => [mail(p.getFirstValue()), p]));
    c.removeAllProperties('organizer');
    const org = new ICAL.Property('organizer'); org.setValue(`mailto:${mail(organizer && organizer.email)}`);
    if (organizer && organizer.name) org.setParameter('cn', organizer.name);
    c.addProperty(org);
    c.removeAllProperties('attendee');
    for (const e of want) {
      const old = before.get(e);
      if (old) { c.addProperty(old); continue; }
      const p = new ICAL.Property('attendee'); p.setValue(`mailto:${e}`);
      p.setParameter('role', 'REQ-PARTICIPANT'); p.setParameter('partstat', 'NEEDS-ACTION'); p.setParameter('rsvp', 'TRUE');
      c.addProperty(p);
    }
    const seq = parseInt(str(c.getFirstPropertyValue('sequence')), 10);
    c.removeAllProperties('sequence'); c.addPropertyWithValue('sequence', Number.isFinite(seq) ? seq + 1 : 0);
    c.removeAllProperties('dtstamp'); c.addPropertyWithValue('dtstamp', ICAL.Time.fromJSDate(new Date(this._now()), true));
    // The copy that is sent: METHOD:REQUEST, and times that follow the clock here as every calendar can place them. A
    // single meeting is in UTC. One that repeats is in this computer's time zone, which the invitation describes, so it
    // stays at its time of day after a clock change; the dates deleted, listed or changed one by one go along, and the
    // end of the repeat is in UTC, as iCalendar asks beside a time zone (0.9.7).
    const copy = (x, Kind) => new Kind(JSON.parse(JSON.stringify(x.jCal)));
    const comps = [c, ...it.exceptions].map((x) => copy(x, ICAL.Component));
    // (a changed date is a part of its own: who invites, who is invited and which version it is go with it too)
    for (const x of comps.slice(1)) for (const name of ['organizer', 'attendee', 'sequence', 'dtstamp']) { x.removeAllProperties(name); for (const p of c.getAllProperties(name)) x.addProperty(copy(p, ICAL.Property)); }
    const repeats = comps.some((x) => x.hasProperty('rrule') || x.hasProperty('rdate') || x.hasProperty('recurrence-id'));
    const here = repeats && zoneName(timeZone());
    const zone = here && !/^(Etc\/)?(UTC|GMT|UCT|Universal|Zulu)$/.test(here) ? here : null;
    const inUtc = (v) => ICAL.Time.fromJSDate(new Date(v.year, v.month - 1, v.day, v.hour, v.minute, v.second), true);
    const onClock = (v) => v instanceof ICAL.Time && !v.isDate && !isFixed(v);
    for (const comp of comps) {
      for (const name of ['dtstart', 'dtend', 'due', 'recurrence-id', 'exdate', 'rdate']) {
        for (const p of comp.getAllProperties(name)) {
          const vals = p.getValues();
          if (!vals.length || p.getParameter('tzid')) continue;
          if (zone && vals.every((v) => onClock((v && v.start) || v))) p.setParameter('tzid', zone);
          else if (vals.every(onClock)) { if (p.isMultiValue) p.setValues(vals.map(inUtc)); else p.setValue(inUtc(vals[0])); }
        }
      }
      const start = anchorOf(comp);
      for (const p of comp.getAllProperties('rrule')) {
        const r = p.getFirstValue(); if (!r || !r.until || !start) continue;
        const until = lastOf(r.until, start);
        if (until !== r.until || onClock(until)) { const nr = r.clone(); nr.until = until.isDate ? until : ICAL.Time.fromJSDate(jsDate(until), true); p.setValue(nr); }
      }
    }
    return { text: this._asFile(comps, 'REQUEST'), attendees: want };
  }
  // Reads an invitation reply (METHOD:REPLY) and records the answer on the matching item. Returns what changed, or null
  // when the reply isn't for one of our items or invited people.
  applyReply(text) {
    let comps = [];
    try { const jc = ICAL.parse(String(text)); const root = new ICAL.Component(jc); if (String(root.getFirstPropertyValue('method') || '').toUpperCase() !== 'REPLY') return null; comps = [...root.getAllSubcomponents('vevent'), ...root.getAllSubcomponents('vtodo')]; } catch (e) { return null; }
    const out = [];
    for (const r of comps) {
      const uid = str(r.getFirstPropertyValue('uid'));
      const it = this.items.get(uid);
      if (!it) continue;
      for (const a of r.getAllProperties('attendee')) {
        const email = String(a.getFirstValue() || '').replace(/^mailto:/i, '').toLowerCase();
        const status = String(a.getParameter('partstat') || '').toUpperCase();
        if (!['ACCEPTED', 'DECLINED', 'TENTATIVE'].includes(status)) continue;
        const mine = it.master.getAllProperties('attendee').find((p) => String(p.getFirstValue() || '').replace(/^mailto:/i, '').toLowerCase() === email);
        if (!mine) continue;
        mine.setParameter('partstat', status);
        const cn = a.getParameter('cn');
        if (cn && !mine.getParameter('cn')) mine.setParameter('cn', cn);
        out.push({ uid, summary: str(it.master.getFirstPropertyValue('summary')), email, name: str(mine.getParameter('cn')) || email, status: status.toLowerCase() });
      }
    }
    return out.length ? out : null;
  }

  // ------------------------------------------------------------ undo support (undo.js)
  // a whole item as plain data: itself, then its dates changed on their own
  copyOf(uid) {
    const it = this.items.get(String(uid));
    return it ? { uid: String(uid), comps: JSON.parse(JSON.stringify([it.master, ...it.exceptions].map((c) => c.jCal))) } : null;
  }
  // the descriptions of the time zones in this calendar
  zones() { return this.root.getAllSubcomponents('vtimezone'); }
  // Puts items back as copyOf gave them, in place of what is here now: entries [uid, data], data null: there was none.
  putBack(entries, zones = []) {
    for (const [uid, data] of entries) {
      const it = this.items.get(uid);
      if (it) for (const c of [it.master, ...it.exceptions]) this.root.removeSubcomponent(c);
      for (const j of (data && data.comps) || []) this.root.addSubcomponent(new ICAL.Component(j));
    }
    const have = new Set(this.zones().map((z) => String(z.getFirstPropertyValue('tzid'))));
    for (const z of zones) if (!have.has(String(z.getFirstPropertyValue('tzid')))) this.root.addSubcomponent(new ICAL.Component(JSON.parse(JSON.stringify(z.jCal))));
    this._reindex();
  }

  // ------------------------------------------------------------ archive support
  // Takes an item out of this calendar, whole (master, exceptions and the time zones it uses), as plain jCal data.
  extract(uid) {
    const it = this.items.get(String(uid));
    if (!it) return null;
    const comps = [it.master, ...it.exceptions];
    const zones = new Set();
    for (const c of comps) collectZones(c, zones);
    const tz = this.root.getAllSubcomponents('vtimezone').filter((z) => zones.has(z.getFirstPropertyValue('tzid'))).map((z) => z.jCal);
    const data = { uid: String(uid), comps: comps.map((c) => JSON.parse(JSON.stringify(c.jCal))), tz: JSON.parse(JSON.stringify(tz)) };
    for (const c of comps) this.root.removeSubcomponent(c);
    this.items.delete(String(uid));
    return data;
  }
  // Puts an extracted item in (replacing one with the same UID). `archive` stamps or clears the archive marks.
  insert(data, archive) {
    if (!data) return null;
    if (this.items.has(data.uid)) { const old = this.items.get(data.uid); for (const c of [old.master, ...old.exceptions]) this.root.removeSubcomponent(c); this.items.delete(data.uid); }
    for (const z of data.tz || []) {
      const tz = new ICAL.Component(z);
      if (!this.root.getAllSubcomponents('vtimezone').some((x) => x.getFirstPropertyValue('tzid') === tz.getFirstPropertyValue('tzid'))) { this.root.addSubcomponent(tz); registerZone(tz); }
    }
    const comps = data.comps.map((j) => new ICAL.Component(j));
    for (const c of comps) this.root.addSubcomponent(c);
    this._reindex();
    const master = this.items.get(data.uid) && this.items.get(data.uid).master;
    if (master && archive) {
      master.removeAllProperties(ARCHIVED_PROP); master.removeAllProperties(ARCHIVE_REASON_PROP);
      if (archive.archived) {
        master.addPropertyWithValue(ARCHIVED_PROP, ICAL.Time.fromJSDate(new Date(this._now()), true));
        if (archive.reason) master.addPropertyWithValue(ARCHIVE_REASON_PROP, String(archive.reason));
      }
    }
    return data.uid;
  }
  // Items that are finished before `cutoff`: one-off reminders that ended, repeating reminders whose series ended,
  // and completed to-dos. Flagged "remind until completed" reminders that are still open are left alone.
  finishedBefore(cutoff) {
    const b = ms(cutoff);
    const out = [];
    for (const [uid, it] of this.items) {
      const m = it.master;
      if (m.name === 'vtodo') {
        if (!todoDone(m)) continue;
        const cd = m.getFirstPropertyValue('completed');
        const when = cd && cd.toJSDate ? cd.toJSDate().getTime() : null;
        if (when == null || when < b) out.push({ uid, kind: 'todo', summary: rawSummary(m), reason: 'Completed' });
        continue;
      }
      if (!startOf(m)) continue;
      const rr = m.getFirstPropertyValue('rrule');
      if (!rr && readAfter(m)) continue; // it goes on once it is done
      if (rr && !rr.count && !rr.until) continue; // repeats forever
      let last = null; let steps = 0;
      this._iter(it, (o) => { last = o; return ++steps < MAX_STEPS; });
      if (!last || last.endMs > b || (last.endMs === last.startMs && last.startMs >= b)) continue;
      if (rucValue(m) && !this._ticks(it).isDone(dayKey(last.startMs))) continue;
      out.push({ uid, kind: 'event', summary: rawSummary(m), reason: rr ? 'Series ended' : 'Expired' });
    }
    return out.sort((x, y) => x.summary.localeCompare(y.summary));
  }

  // ------------------------------------------------------------ import / export
  // What an import of `text` would do, without changing anything: how many reminders and to-dos it holds, how many are
  // already here (same UID), and how many look like duplicates (no UID match, but the same title and date as an item
  // you have). Used by the import dialog.
  previewImport(text) {
    const inc = new Store(text);
    const keys = this._dupKeys();
    const out = { events: 0, todos: 0, existing: 0, duplicates: 0 };
    for (const [uid, it] of inc.items) {
      if (it.master.name === 'vtodo') out.todos++; else out.events++;
      if (this.items.has(uid)) out.existing++;
      else if (keys.has(dupKey(it.master))) out.duplicates++;
    }
    return out;
  }
  _dupKeys() { return new Set([...this.items.values()].map((x) => dupKey(x.master))); }
  // Merges items from another calendar. Same UID: the newer copy (LAST-MODIFIED) wins. opts.duplicates 'skip' leaves out
  // items whose title and date match one you already have under another UID (counted in `duplicates`); opts.category
  // adds that category to every item that comes in (added or updated).
  import(text, opts = {}) {
    const inc = parseCalendars(text);
    const res = { added: 0, updated: 0, skipped: 0, duplicates: 0 };
    const keys = opts.duplicates === 'skip' ? this._dupKeys() : null;
    const cat = String(opts.category || '').trim();
    for (const tz of inc.getAllSubcomponents('vtimezone')) {
      const id = tz.getFirstPropertyValue('tzid');
      if (!this.root.getAllSubcomponents('vtimezone').some((z) => z.getFirstPropertyValue('tzid') === id)) {
        inc.removeSubcomponent(tz);
        this.root.addSubcomponent(tz);
        registerZone(tz);
      }
    }
    const groups = new Map();
    for (const c of inc.getAllSubcomponents()) {
      if (c.name !== 'vevent' && c.name !== 'vtodo') continue;
      let uid = c.getFirstPropertyValue('uid');
      if (!uid) { uid = newUid(); c.updatePropertyWithValue('uid', uid); }
      uid = String(uid);
      if (!groups.has(uid)) groups.set(uid, []);
      groups.get(uid).push(c);
    }
    for (const [uid, comps] of groups) {
      const ex = this.items.get(uid);
      if (ex) {
        const mine = [ex.master, ...ex.exceptions].map((c) => c.toString()).join('\n');
        const theirs = comps.map((c) => c.toString()).join('\n');
        if (mine === theirs) { res.skipped++; continue; }
        const lmMine = lastModified(ex.master);
        const master = comps.find((c) => !c.hasProperty('recurrence-id')) || comps[0];
        const lmTheirs = lastModified(master);
        if (lmMine != null && (lmTheirs == null || lmMine > lmTheirs)) { res.skipped++; continue; }
        this.root.removeSubcomponent(ex.master);
        for (const e of ex.exceptions) this.root.removeSubcomponent(e);
        res.updated++;
      } else {
        const master = comps.find((c) => !c.hasProperty('recurrence-id')) || comps[0];
        if (keys && keys.has(dupKey(master))) { res.duplicates++; continue; }
        if (keys) keys.add(dupKey(master));
        res.added++;
      }
      for (const c of comps) {
        if (cat) addCategory(c, cat);
        inc.removeSubcomponent(c); this.root.addSubcomponent(c);
      }
    }
    this._reindex();
    if (!keys) delete res.duplicates; // only counted when skipping them was asked for
    return res;
  }

  export(opts = {}) {
    const kinds = opts.kinds ? [].concat(opts.kinds) : null;
    const uids = opts.uids ? new Set([].concat(opts.uids).map(String)) : null;
    const comps = [];
    for (const [uid, it] of this.items) {
      const kind = it.master.name === 'vtodo' ? 'todo' : 'event';
      if (kinds && !kinds.includes(kind)) continue;
      if (uids && !uids.has(uid)) continue;
      comps.push(it.master, ...it.exceptions);
    }
    return this._asFile(comps);
  }
  // A calendar file with these components, for other programs: with the time zones they use described, also the ones the
  // file they came from only named (0.9.7).
  _asFile(comps, method) {
    const cal = emptyCalendar();
    if (method) cal.addPropertyWithValue('method', method);
    const zones = new Set();
    for (const c of comps) collectZones(c, zones);
    const copy = (c) => new ICAL.Component(JSON.parse(JSON.stringify(c.jCal)));
    for (const tz of this.root.getAllSubcomponents('vtimezone')) {
      const id = String(tz.getFirstPropertyValue('tzid'));
      if (zones.delete(id)) cal.addSubcomponent(copy(tz));
    }
    if (zones.size) {
      const years = comps.map((c) => anchorOf(c)).filter(Boolean).map((t) => t.year);
      for (const id of zones) {
        const other = ICAL.TimezoneService.has(id) ? ICAL.TimezoneService.get(id).component : null; // described in another file
        const name = zoneName(id);
        if (name) cal.addSubcomponent(new ICAL.Component(ICAL.parse(zoneText(id, name, years.length ? Math.min(...years) : null))));
        else if (other) cal.addSubcomponent(copy(other));
      }
    }
    for (const c of comps) cal.addSubcomponent(copy(c));
    let s = cal.toString().replace(/\r?\n/g, '\r\n');
    if (!s.endsWith('\r\n')) s += '\r\n';
    return s;
  }
}

// ---------------------------------------------------------------- component helpers
// "Same title and date" for the import's duplicate check: the title (letter case and spaces ignored) and the local day
// of its start or due date (none for an undated to-do).
function dupKey(c) {
  const st = startOf(c);
  return `${str(c.getFirstPropertyValue('summary')).trim().replace(/\s+/g, ' ').toLowerCase()}|${st ? dayKey(jsDate(st)) : ''}`;
}
Store.dupKey = dupKey;
function addCategory(c, cat) {
  const cats = readCategories(c);
  if (cats.some((x) => x.toLowerCase() === cat.toLowerCase())) return;
  c.removeAllProperties('categories');
  c.removeAllProperties('x-reminderfox-categories');
  const p = new ICAL.Property('categories'); p.setValues([...cats, cat]); c.addProperty(p);
}
function newUid() { return `${crypto.randomUUID()}@reminderfoxagain`; }
function str(v) { return v == null ? '' : String(v); }
// an ORGANIZER or ATTENDEE property as {email, name, status}
function personOf(p) {
  if (!p) return null;
  const email = String(p.getFirstValue() || '').replace(/^mailto:/i, '').trim();
  if (!email) return null;
  return { email, name: str(p.getParameter('cn')), status: String(p.getParameter('partstat') || 'NEEDS-ACTION').toLowerCase() };
}
function uniq(a) { return [...new Set(a)]; }
function byStart(x, y) { return (x.start == null) - (y.start == null) || (x.start || 0) - (y.start || 0) || String(x.summary).localeCompare(String(y.summary)); }
function safeNext(it) { try { return it.next(); } catch (e) { return null; } }

// The date an item is on: a reminder's start; the date a list item is due, or its start when it has only that.
function startOf(c) { return (c.name === 'vtodo' ? dueOf(c) : null) || c.getFirstPropertyValue('dtstart') || null; }
function dueOf(c) {
  const due = c.getFirstPropertyValue('due');
  if (due) return due;
  const start = c.getFirstPropertyValue('dtstart'); const dur = start ? c.getFirstPropertyValue('duration') : null;
  if (!dur) return null;
  const x = start.clone(); x.addDuration(dur); return x;
}
// What a repeat and its deleted dates count from: the start, also of a list item that is due later.
function anchorOf(c) { return c.getFirstPropertyValue('dtstart') || startOf(c); }
// The start and the due date of a list item that has both, apart from each other (as other programs write them); else null.
function startAndDue(c) {
  const start = c.name === 'vtodo' ? c.getFirstPropertyValue('dtstart') : null; const due = start ? dueOf(c) : null;
  return due && (start.isDate !== due.isDate || start.compare(due) !== 0) ? { start, due } : null;
}
// a change to this date and all later ones, which some calendar programs write
const isRange = (ex) => { const p = ex.getFirstProperty('recurrence-id'); return !!(p && p.getParameter('range')); };
const daysOf = (a, b) => { const [x, y] = [parseDay(a), parseDay(b)]; return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / DAY_MS); };
const daysBetween = (a, b) => Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / DAY_MS);
// `other` moved by as many days as from → to, at its own time of day
function movedAlong(other, from, to) { const x = other.clone(); x.adjust(daysBetween(from, to), 0, 0, 0); return x; }
// t as a day or a time, whichever `like` is (a day becomes that day at like's time)
function sameKind(t, like) {
  if (t.isDate === like.isDate) return t;
  if (like.isDate) return ICAL.Time.fromData({ year: t.year, month: t.month, day: t.day, isDate: true });
  const x = like.clone(); x.year = t.year; x.month = t.month; x.day = t.day; return x;
}
// a repeat whose first day goes from one day to another, as the editor's menu has it: the 2nd Tuesday becomes the 2nd
// Wednesday; one that is written another way stays
function repeatMoved(rep, from, to) {
  if (rep.custom) return rep;
  const days = daysOf(from, to);
  const d = parseDay(to);
  if ((rep.freq === 'MONTHLY' || rep.freq === 'YEARLY') && rep.mode === 'weekday') {
    const n = Math.ceil(d.d / 7); const last = d.d + 7 > new Date(d.y, d.m, 0).getDate();
    const out = { ...rep, wd: WD[new Date(d.y, d.m - 1, d.d).getDay()], nth: (rep.nth === -1 && last) || n > 4 ? -1 : n };
    return rep.end === 'until' && rep.until ? { ...out, until: addDaysKey(rep.until, days) } : out;
  }
  if (rep.mode === 'lastday') return { ...rep, mode: new Date(d.y, d.m, 0).getDate() === d.d ? 'lastday' : 'date', ...(rep.end === 'until' && rep.until ? { until: addDaysKey(rep.until, days) } : {}) };
  return ruleMoved(rep, days);
}
// a repeat seen `days` days later (or earlier): "weekly on Mon" from the start is "weekly on Fri" from a due date four
// days after it; null for one that can't be said that way (the 2nd Tuesday, the last day of the month)
function ruleMoved(rep, days) {
  if (!days) return rep;
  if ((rep.freq === 'MONTHLY' || rep.freq === 'YEARLY') && (rep.mode === 'weekday' || rep.mode === 'lastday')) return null;
  const out = { ...rep };
  if (rep.freq === 'WEEKLY' && rep.byday) out.byday = WEEK_ORDER.filter((w) => rep.byday.some((x) => WD[(((WD.indexOf(x) + days) % 7) + 7) % 7] === w));
  if (rep.end === 'until' && rep.until) out.until = addDaysKey(rep.until, days);
  return out;
}
// The dates of an item in order, before any of them is changed on its own: what its rule gives from `start`, and the
// ones listed one by one (RDATE; beside those the start counts too), without the ones deleted (EXDATE). ical.js has
// this too, but leaves out the first of dates that are only listed, and brings a deleted date back when one before it in
// the list doesn't fit the rule (0.9.7). end: a listed date that says how long it lasts.
function* datesOf(comp, start) {
  const mark = (t) => (t.isDate ? `${t.year}-${t.month}-${t.day}` : String(jsDate(t).getTime()));
  const gone = new Set();
  for (const p of comp.getAllProperties('exdate')) for (const v of p.getValues()) if (v instanceof ICAL.Time) gone.add(mark(v));
  const isGone = (t) => gone.has(mark(t)) || (!t.isDate && gone.has(`${t.year}-${t.month}-${t.day}`));
  const rules = [];
  for (const p of comp.getAllProperties('rrule')) {
    let r = p.getFirstValue(); let iter = null;
    if (r.until && r.until.isDate !== start.isDate) { r = r.clone(); r.until = lastOf(r.until, start); }
    try { iter = r.iterator(start); } catch (e) { continue; }
    const t = safeNext(iter);
    if (t) rules.push({ iter, t: t.clone() });
  }
  const listed = [];
  for (const p of comp.getAllProperties('rdate')) {
    for (const v of p.getValues()) {
      if (v instanceof ICAL.Time) listed.push({ t: sameKind(v, start) });
      else if (v && v.start) listed.push({ t: v.start, end: v.getEnd() });
    }
  }
  if (!comp.hasProperty('rrule')) listed.push({ t: start.clone() });
  listed.sort((a, b) => a.t.compare(b.t) || (b.end ? 1 : 0) - (a.end ? 1 : 0));
  const once = !listed.length && rules.length < 2; // nothing that could come twice
  let last = null;
  for (let steps = 0; steps < MAX_STEPS; steps++) {
    let next = listed[0] || null; let rule = null;
    for (const r of rules) if (r.t && (!next || r.t.compare(next.t) < 0)) { next = r; rule = r; }
    if (!next) return;
    const { t, end } = next;
    if (rule) { const n = safeNext(rule.iter); rule.t = n ? n.clone() : null; } else listed.shift();
    if (!once) { if (last && last.compare(t) === 0) continue; last = t; }
    if (!gone.size || !isGone(t)) yield { t, end };
  }
}
function endOf(c, startT) {
  const e = c.getFirstPropertyValue('dtend');
  if (e) return e;
  const dur = c.getFirstPropertyValue('duration');
  if (dur && startT) { const x = startT.clone(); x.addDuration(dur); return x; }
  return null;
}
function readAfter(c) {
  const m = /^freq=(\w+);interval=(\d+)$/i.exec(str(c.getFirstPropertyValue(AFTER_PROP)).trim());
  return m ? normAfter({ freq: m[1].toUpperCase(), interval: m[2] }) : null;
}
function readWaiting(c) {
  const v = str(c.getFirstPropertyValue(WAIT_PROP));
  if (!v) return null;
  try {
    const o = JSON.parse(v);
    return { to: [].concat(o.to || []).map(String), since: Number(o.since) || 0, subject: str(o.subject) };
  } catch (e) { return null; }
}
function writeWaiting(c, w) {
  if (!w) { c.removeAllProperties(WAIT_PROP); return; }
  const to = [].concat(w.to || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 50);
  c.updatePropertyWithValue(WAIT_PROP, JSON.stringify({ to, since: Number(w.since) || 0, subject: str(w.subject).replace(/\s+/g, ' ').slice(0, 300) }));
}
function readCategories(c) {
  const out = [];
  for (const p of c.getAllProperties('categories')) for (const v of p.getValues()) out.push(...String(v).split(','));
  for (const p of c.getAllProperties('x-reminderfox-categories')) out.push(...String(p.getFirstValue() || '').split(','));
  return uniq(out.map((s) => s.trim()).filter(Boolean));
}
function isImportant(c) {
  const p = c.getFirstPropertyValue('priority');
  if (p != null && p !== '') { const n = Number(p); return n >= 1 && n <= 4; }
  return String(c.getFirstPropertyValue('x-reminderfox-priority') || '') === '1';
}
function setText(c, name, value) {
  const v = value == null ? '' : String(value);
  if (v.trim() === '') { c.removeAllProperties(name); return; }
  const p = c.getFirstProperty(name);
  if (p) p.setValue(v); else c.addPropertyWithValue(name, v);
}
// a date or time as a property of its own (a time in a named zone with its TZID; tzid: one the zone itself doesn't tell)
function timeProp(name, t, tzid) {
  const p = new ICAL.Property(name);
  const zone = t.isDate ? null : inNamedZone(t) ? t.zone.tzid : tzid;
  if (t.isDate) p.resetType('date');
  else if (zone) p.setParameter('tzid', zone);
  p.setValue(t);
  return p;
}
const addTime = (c, name, t, tzid) => c.addProperty(timeProp(name, t, tzid));
// Deleted dates (EXDATE) written another way than the item's start don't match any date, so nothing is deleted: a time in
// a time zone beside a start without one (what an edit before 0.9.6 left behind), a day beside a time… They are
// rewritten the way the start is, meaning the same day and time.
function alignDeleted(c) {
  const start = c.hasProperty('exdate') && (c.hasProperty('rrule') || c.hasProperty('rdate')) ? anchorOf(c) : null;
  if (!start) return;
  const kind = (t) => (t.isDate ? 'day' : isFixed(t) ? 'fixed' : 'wall');
  const want = kind(start);
  for (const p of c.getAllProperties('exdate')) {
    const vals = p.getValues();
    if (!vals.length || vals.every((v) => !(v instanceof ICAL.Time) || kind(v) === want)) continue;
    c.removeProperty(p);
    for (const v of vals) {
      if (!(v instanceof ICAL.Time)) continue;
      let t = v;
      if (kind(v) !== want) {
        if (want === 'day') t = dateTime(dayOf(v));
        else if (v.isDate) { t = start.clone(); t.year = v.year; t.month = v.month; t.day = v.day; } // that day's one
        else if (want === 'wall') t = dateTime(dayKey(jsDate(v)), timeKey(jsDate(v)));
        else { t = v.clone(); t.zone = start.zone; } // a bare time is one in the start's own zone
      }
      addTime(c, 'exdate', t);
    }
  }
}
function replaceTime(c, name, t) {
  const old = c.getFirstProperty(name);
  const p = timeProp(name, t);
  if (old) {
    // keep unknown parameters, drop the ones that describe the old value
    for (const [k, v] of Object.entries(old.jCal[1] || {})) if (!['tzid', 'value'].includes(k)) p.setParameter(k, v);
    c.removeProperty(old);
  }
  c.addProperty(p);
}
function todoDone(c) {
  if (String(c.getFirstPropertyValue('status') || '').toUpperCase() === 'COMPLETED') return true;
  if (c.hasProperty('completed')) return true;
  return Number(c.getFirstPropertyValue('percent-complete')) >= 100;
}
function markTodoDone(c, nowMs) {
  c.updatePropertyWithValue('status', 'COMPLETED');
  c.removeAllProperties('completed');
  c.addPropertyWithValue('completed', nowMs == null ? utcNow() : ICAL.Time.fromJSDate(new Date(nowMs), true));
  c.updatePropertyWithValue('percent-complete', 100);
}
function clearTodoDone(c) {
  c.removeAllProperties('completed');
  c.removeAllProperties('percent-complete');
  if (String(c.getFirstPropertyValue('status') || '').toUpperCase() === 'COMPLETED') c.removeAllProperties('status');
}
function stripEventCompletion(c) { c.removeAllProperties('x-reminderfox-completed'); c.removeAllProperties('x-reminderfox-done'); }
function touch(c, isNew, nowMs) {
  const now = nowMs == null ? utcNow() : ICAL.Time.fromJSDate(new Date(nowMs), true);
  c.updatePropertyWithValue('dtstamp', now);
  c.updatePropertyWithValue('last-modified', now.clone());
  const seq = parseInt(c.getFirstPropertyValue('sequence'), 10);
  c.updatePropertyWithValue('sequence', isNew ? 0 : (Number.isFinite(seq) ? seq + 1 : 1));
}
function rucValue(c) { const v = parseInt(str(c.getFirstPropertyValue(RUC_PROP)).trim(), 10); return v === 1 || v === 2 ? v : 0; }
function flagOn(c, prop) { if (!c.hasProperty(prop)) return false; const v = str(c.getFirstPropertyValue(prop)).trim().toLowerCase(); return v !== '0' && v !== 'false'; }
function rawSummary(c, m) { return str(c.getFirstPropertyValue('summary') || (m && m.getFirstPropertyValue('summary'))); }
function lastModified(c) { const v = c.getFirstPropertyValue('last-modified'); return v && v.toJSDate ? v.toJSDate().getTime() : null; }

// completion of reminders
function completionState(c) {
  const t = str(c.getFirstPropertyValue('x-reminderfox-completed')).trim();
  const through = /^\d{8}/.test(t) ? expand(t) : null;
  const done = new Map();
  for (const p of c.getAllProperties('x-reminderfox-done')) {
    const v = str(p.getFirstValue()).trim();
    if (!/^\d{8}$/.test(v)) continue;
    const at = parseUtcStamp(p.getParameter('x-completed-at'));
    const k = expand(v);
    if (!done.has(k) || (done.get(k) == null && at != null)) done.set(k, at);
  }
  return { through, done, isDone: (d) => (through && d <= through) || done.has(d) };
}
function addDone(c, day, atMs) {
  const p = new ICAL.Property('x-reminderfox-done');
  p.setValue(compact(day));
  if (atMs != null) p.setParameter('x-completed-at', utcStamp(atMs));
  c.addProperty(p);
}

// alarms
// "ACTION:NONE", with a moment long past: there is no alarm here, as Apple's calendar writes it. On one date of a repeat it
// says that this one doesn't ring as the series does.
const isNone = (a) => String(a.getFirstPropertyValue('action') || '').toUpperCase() === 'NONE';
function noAlarm() {
  const a = new ICAL.Component('valarm');
  a.updatePropertyWithValue('action', 'NONE');
  const p = new ICAL.Property('trigger');
  p.resetType('date-time');
  p.setValue(ICAL.Time.fromJSDate(new Date(Date.UTC(1976, 3, 1, 0, 55, 45)), true));
  a.addProperty(p);
  return a;
}
function alarmDefs(c) {
  const out = [];
  for (const a of c.getAllSubcomponents('valarm')) {
    const tp = a.getFirstProperty('trigger');
    if (!tp || isNone(a)) continue;
    const v = tp.getFirstValue();
    if (v instanceof ICAL.Duration) out.push({ dur: v, offset: v.toSeconds() * 1000, related: String(tp.getParameter('related') || 'START').toUpperCase() });
    else if (v && v.toJSDate) out.push({ abs: v.toJSDate().getTime() });
  }
  return out;
}
// fire time of a relative trigger: days and weeks are calendar days, hours and minutes wall-clock
function fireAt(base, dur) {
  const t = base.clone();
  if (t.isDate) { t.isDate = false; t.hour = 0; t.minute = 0; t.second = 0; }
  t.addDuration(dur);
  return t.toJSDate().getTime();
}
// whether a date changed on its own has alarms of its own (or none, which is written down): else it rings as the series does
const hasOwnAlarms = (ex) => ex.getAllSubcomponents('valarm').some((a) => isNone(a) || a.hasProperty('trigger'));
const rings = (c, m) => (c !== m && !hasOwnAlarms(c) ? m : c).getAllSubcomponents('valarm').some((a) => !isNone(a));
// One alarm of c, as the editor has it: { minutes } before the start, or { keep, text, trigger }: one it can't show, by
// its trigger (at: it is at a moment of its own, in milliseconds).
function readOneAlarm(c, a) {
  const tp = a.getFirstProperty('trigger');
  if (!tp) return { keep: true, text: 'Custom alarm', trigger: '' };
  const trigger = tp.toICALString();
  const v = tp.getFirstValue();
  if (v instanceof ICAL.Duration) {
    const minutes = Math.round(-v.toSeconds() / 60);
    const toEnd = String(tp.getParameter('related') || 'START').toUpperCase() === 'END';
    // a list item that starts before it is due: always as minutes before it is due
    const apart = startAndDue(c);
    if (apart) return { minutes: toEnd ? minutes : minutes + wallMinutes(apart.due) - wallMinutes(apart.start) };
    return toEnd ? { keep: true, text: 'Custom alarm', trigger } : { minutes };
  }
  if (v && v.toJSDate) { const d = v.toJSDate(); return { keep: true, text: `At ${dayKey(d)} ${timeKey(d)}`, trigger, at: d.getTime() }; }
  return { keep: true, text: 'Custom alarm', trigger };
}
// so many minutes before, for something that lasts all day: at nine, on the day or as many whole days before
const allDayMinutes = (minutes) => Math.floor(minutes / 1440) * 1440 - 540;
const alarmId = (a) => (a.keep ? `keep ${a.trigger == null ? '' : a.trigger}` : `min ${Math.round(Number(a.minutes))}`);
// all alarms of c, two at the same time as one
function readAlarms(c) {
  const seen = new Set();
  return c.getAllSubcomponents('valarm').filter((a) => !isNone(a)).map((a) => readOneAlarm(c, a)).filter((a) => { const id = alarmId(a); if (seen.has(id)) return false; seen.add(id); return true; });
}
// the alarms of one date: its own, else the series', without those at a moment of their own (they ring once)
const alarmsOfDate = (c, m) => (c !== m && hasOwnAlarms(c) ? readAlarms(c) : readAlarms(m).filter((a) => a.at == null));
const sameAlarms = (a, b) => { const ids = (l) => uniq((l || []).filter(Boolean).map(alarmId)).sort().join('\n'); return ids(a) === ids(b); };
// ---------------------------------------------------------------- to-do reminder plans
const toMinutes = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
function normRemind(r) {
  if (!r || typeof r !== 'object') return null;
  const out = {
    start: r.start === 'date' ? 'date' : 'before',
    days: Math.max(0, Math.min(366, parseInt(r.days, 10) || 0)),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) ? String(r.date) : null,
    at: /^\d{2}:\d{2}$/.test(String(r.at || '')) ? String(r.at) : '09:00',
    every: Object.prototype.hasOwnProperty.call(REMIND_STEPS, r.every) ? r.every : 'once',
    afterDue: r.afterDue !== false,
  };
  if (out.start === 'date' && !out.date) return null;
  return out;
}
function readRemind(c) {
  const v = str(c.getFirstPropertyValue(REMIND_PROP)).trim();
  if (!v) return null;
  const o = {};
  for (const part of v.split(';')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim(); }
  return normRemind({ start: o.start, days: o.days, date: o.date, at: o.at, every: o.every, afterDue: o.overdue !== '0' });
}
function writeRemind(c, r) {
  const parts = r.start === 'date' ? ['start=date', `date=${r.date}`] : ['start=before', `days=${r.days}`];
  parts.push(`at=${r.at}`, `every=${r.every}`, `overdue=${r.afterDue ? 1 : 0}`);
  c.updatePropertyWithValue(REMIND_PROP, parts.join(';'));
}
function remindFirst(r, dueKey) {
  const day = r.start === 'date' ? r.date : (dueKey ? addDaysKey(dueKey, -r.days) : null);
  if (!day) return null;
  const { y, m, d } = parseDay(day);
  const [h, mi] = r.at.split(':').map(Number);
  return { y, m, d, h, mi };
}
// the k-th reminder time (local wall clock); a month step keeps the day, or the month's last day
function remindAt(f, k, step) {
  if (!step) return k ? null : new Date(f.y, f.m - 1, f.d, f.h, f.mi).getTime();
  const [n, u] = step;
  if (u === 'd') return new Date(f.y, f.m - 1, f.d + k * n, f.h, f.mi).getTime();
  const mo = f.m - 1 + k * n;
  const last = new Date(f.y, mo + 1, 0).getDate();
  return new Date(f.y, mo, Math.min(f.d, last), f.h, f.mi).getTime();
}
// the standard VALARM beside a plan, for other apps: the first reminder as an absolute trigger, and for day and week
// steps a REPEAT/DURATION covering the time up to the due date (or 30 repeats when there's no end)
function writeRemindAlarm(c, r, dueKey, summary) {
  for (const a of c.getAllSubcomponents('valarm')) c.removeSubcomponent(a);
  const first = remindFirst(r, dueKey);
  if (!first) return;
  const step = REMIND_STEPS[r.every] || null;
  const at = remindAt(first, 0, step);
  const a = new ICAL.Component('valarm');
  const p = new ICAL.Property('trigger');
  p.resetType('date-time'); // writes TRIGGER;VALUE=DATE-TIME
  p.setValue(ICAL.Time.fromJSDate(new Date(at), true));
  a.addProperty(p);
  if (step && step[1] === 'd') {
    let n = 30;
    if (dueKey && !r.afterDue) {
      const { y, m, d } = parseDay(dueKey);
      n = Math.max(0, Math.floor((new Date(y, m - 1, d, 23, 59).getTime() - at) / (step[0] * DAY_MS)));
    }
    if (n > 0) { a.updatePropertyWithValue('repeat', Math.min(n, 365)); a.updatePropertyWithValue('duration', ICAL.Duration.fromSeconds(step[0] * 86400)); }
  }
  a.updatePropertyWithValue('action', 'DISPLAY');
  a.updatePropertyWithValue('description', (summary && String(summary).trim()) || 'To-do');
  c.addSubcomponent(a);
}
// minutes on the clock here, without the hour a clock change takes or gives
const wallMinutes = (t) => { const d = jsDate(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) / 60000; };
function writeAlarm(c, alarm, summary) {
  if (alarm && alarm.keep) return;
  const all = c.getAllSubcomponents('valarm');
  if (!alarm || alarm.minutes == null || !Number.isFinite(Number(alarm.minutes))) { for (const a of all) c.removeSubcomponent(a); return; }
  let a = all[0];
  if (!a) { a = new ICAL.Component('valarm'); c.addSubcomponent(a); }
  setAlarmTime(c, a, alarm.minutes, summary);
}
// All alarms of an item (0.9.8). One that stays keeps its component, with what the editor doesn't show (its sound, an
// email); the ones taken away go; a new one takes over the component of one that goes, or gets its own.
function writeAlarms(c, list, summary) {
  const want = (list || []).filter((a) => a && (a.keep || Number.isFinite(Number(a.minutes))) && !(a.minutes == null && !a.keep));
  if (want.some((a) => a.keep && a.trigger == null)) return; // "as it is"
  const ids = new Set(want.map(alarmId));
  const have = new Set(); const free = [];
  for (const a of c.getAllSubcomponents('valarm')) {
    const id = isNone(a) ? null : alarmId(readOneAlarm(c, a));
    if (id && ids.has(id)) have.add(id); else if (isNone(a) || readOneAlarm(c, a).keep) c.removeSubcomponent(a); else free.push(a);
  }
  for (const w of want) {
    const id = alarmId(w);
    if (w.keep || have.has(id)) continue;
    have.add(id);
    let a = free.shift();
    if (!a) { a = new ICAL.Component('valarm'); c.addSubcomponent(a); }
    setAlarmTime(c, a, w.minutes, summary);
  }
  for (const a of free) c.removeSubcomponent(a);
}
function setAlarmTime(c, a, minutes, summary) {
  a.removeAllProperties('trigger');
  const p = a.addPropertyWithValue('trigger', ICAL.Duration.fromSeconds(-Math.round(Number(minutes)) * 60));
  if (startAndDue(c)) p.setParameter('related', 'END'); // before it is due, not before the day it starts
  a.updatePropertyWithValue('action', 'DISPLAY');
  a.updatePropertyWithValue('description', (summary && String(summary).trim()) || 'Reminder');
}
function collectZones(c, set) {
  for (const p of c.getAllProperties()) { const tz = p.getParameter('tzid'); if (tz) set.add(tz); }
  for (const s of c.getAllSubcomponents()) collectZones(s, set);
}

module.exports = { allDayMinutes, setPhrases, Store, DEFAULT_LIST, describeRecur, dayKey, timeKey, parseCalendars, expandAges, normRemind, remindFirst, remindAt, REMIND_STEPS };
