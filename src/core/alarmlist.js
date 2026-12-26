'use strict';
// Alarms, shared by the desktop main process (src/main.js) and the host core (src/host/core.js: the Thunderbird
// add-on): what is ringing now (dueAlarms), answering it (dismissAlarm, snoozeAlarm), and the Alarms view (listAlarms).
//
// Both hosts keep the same alarm state in state.json:
//   dismissed   { key: when }              answered, or skipped ahead of time in the Alarms view
//   snoozed     { key: { until, alarm } }  rings again at `until` (under: the card this one was folded into)
//   waiting     { key: 1 }                 rang, or was missed, and not answered yet: it stays until it is (0.9.6)
//   lastCheck   ms                         when alarms were last looked at, kept to the hour: what fell due since then,
//                                          with the app closed or the computer off, still rings (0.9.6)
//   quickAlarms [{ id, at, text, notes }]
//
// An alarm's key is "uid|occurrence start|alarm time" ("quick|id|time" for a quick alarm). A time that follows the
// clock on the wall, such as a reminder at 9:00, is written as that ("20261020T090000"), so an alarm you answered stays
// answered when the computer moves to another time zone; a time that belongs to a time zone is in milliseconds.
const HOUR = 3600000;
const DAY = 24 * HOUR;
const LIMIT = 500;
// how far back an alarm still counts as new when the app was running all along: a reminder entered or imported late
const LOOKBACK = 48 * HOUR;

// ---------------------------------------------------------------- keys
const pad = (n, w = 2) => String(n).padStart(w, '0');
const wall = (ms) => { const d = new Date(ms); return `${pad(d.getFullYear(), 4)}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };
const keyPart = (ms, fixed) => (ms == null ? '0' : fixed ? String(ms) : wall(ms));
function partTime(s) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime();
  return /^\d+$/.test(s) ? Number(s) : NaN;
}
// startFixed, atFixed: the time belongs to a time zone (or is UTC) instead of following the clock on the wall
const alarmKey = (uid, start, at, startFixed, atFixed) => `${uid}|${keyPart(start, startFixed)}|${keyPart(at, atFixed)}`;
// { uid, start, at } in milliseconds here and now (start is NaN for a quick alarm; its id is in the middle part)
function keyParts(key) {
  const s = String(key);
  const j = s.lastIndexOf('|'); const i = j > 0 ? s.lastIndexOf('|', j - 1) : -1;
  if (i < 0) return { uid: s, start: NaN, at: NaN };
  const uid = s.slice(0, i); const mid = s.slice(i + 1, j);
  return { uid, start: uid === 'quick' ? NaN : partTime(mid), at: partTime(s.slice(j + 1)), id: uid === 'quick' ? mid : undefined };
}
const alarmTime = (key) => keyParts(key).at;

// A dismissed alarm is forgotten a week after it was dismissed, unless it is still to come (skipped ahead of time) or
// could still count as new (`since`: how far back dueAlarms looks for those).
function keepDismissed(key, when, at, since) {
  if (at - when <= 7 * DAY) return true;
  const t = alarmTime(key);
  return Number.isFinite(t) && t > Math.min(at - LOOKBACK, since == null ? Infinity : since - 1);
}

// Rewrites the kept keys once when an update writes them another way; true when it did. Before 0.9.6 a key had both
// times in milliseconds (1). Since 0.9.7 a time in a zone the file only names belongs to that zone, instead of following
// the clock here (3).
const KEY_FORMAT = 3;
function upgradeKeys(state, store) {
  if (state.keyFormat === KEY_FORMAT) return false;
  const next = (k) => {
    const p = keyParts(k);
    return p.uid === 'quick' || !Number.isFinite(p.start) || !Number.isFinite(p.at) ? k : store.alarmKeyOf(p.uid, p.start, p.at) || k;
  };
  const rekey = (o, fn) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => { const n = next(k); return [n, fn ? fn(v, n) : v]; }));
  state.dismissed = rekey(state.dismissed);
  state.snoozed = rekey(state.snoozed, (sn, key) => {
    if (sn && sn.under) return { ...sn, under: next(sn.under) };
    return sn && sn.alarm ? { ...sn, alarm: { ...sn.alarm, key, ...(sn.alarm.folded ? { folded: sn.alarm.folded.map(next) } : {}) } } : sn;
  });
  if (state.waiting) state.waiting = rekey(state.waiting);
  state.keyFormat = KEY_FORMAT;
  return true;
}

// ---------------------------------------------------------------- what is ringing now
// Returns { due, changed }: the cards for the alarm window, newest first, and whether the state has to be saved.
// An alarm rings when its time comes, or when it is first seen after that: one since the last check (however long the
// app was closed) or in the last 48 hours. From then on it stays until it is dismissed, snoozed or done, or its item no
// longer has it. One reminder is one card: dates of it that are over fold into its newest card (`earlier`: their
// starts, newest first; `folded`: their keys, answered together with it).
function dueAlarms({ store, state, at, quickRow }) {
  let changed = false;
  const dismissed = state.dismissed || (state.dismissed = {});
  const snoozed = state.snoozed || (state.snoozed = {});
  const was = state.waiting || {};
  const last = Number(state.lastCheck) || 0;
  const since = Math.min(at - LOOKBACK, last > 0 ? last : at);
  const fired = store.alarms(since, at + 1, { now: at });
  // further back only for the items that still have an unanswered or snoozed alarm from then
  let from = since; const uids = new Set();
  for (const k of [...Object.keys(was), ...Object.keys(snoozed)]) { const p = keyParts(k); if (p.at < since) { uids.add(p.uid); from = Math.min(from, p.at); } }
  if (uids.size) fired.push(...store.alarms(from, since, { now: at, uids }));
  for (const q of state.quickAlarms || []) if (q.at <= at) fired.push(quickRow(q));

  for (const [k, t] of Object.entries(dismissed)) if (!keepDismissed(k, t, at, since)) { delete dismissed[k]; changed = true; }
  for (const k of Object.keys(snoozed)) {
    const p = keyParts(k);
    const gone = p.uid === 'quick' ? !(state.quickAlarms || []).some((q) => q.id === p.id) : !store.has(p.uid) || store.isDone(p.uid, p.start);
    if (gone) { delete snoozed[k]; changed = true; }
  }

  const ringing = []; const keys = new Set();
  for (const a of fired) {
    if (keys.has(a.key) || dismissed[a.key]) continue;
    const sn = snoozed[a.key];
    if (sn && sn.until > at) continue;
    if (!a.quick && !sn && a.at < since && !was[a.key]) continue; // older than what counts as new, and it never rang
    keys.add(a.key);
    ringing.push(a);
  }
  // a snooze that ended rings again even when the item's alarm was moved meanwhile
  for (const [k, sn] of Object.entries(snoozed)) {
    if (sn.until > at || sn.under || !sn.alarm || keys.has(k) || dismissed[k]) continue;
    keys.add(k);
    ringing.push(atItsTimes(sn.alarm, k));
  }

  ringing.sort((x, y) => y.at - x.at || (x.start || 0) - (y.start || 0));
  const due = []; const newest = new Map(); // item → its newest card
  for (const a of ringing) {
    const top = newest.get(a.uid);
    const over = a.start != null && (a.end > a.start ? a.end : a.start) <= at;
    if (top && (a.start === top.start || over)) {
      top.folded.push(a.key, ...(a.folded || []));
      if (a.start !== top.start && !top.earlier.includes(a.start)) top.earlier.push(a.start);
      continue;
    }
    const card = { ...a, folded: [...(a.folded || [])], earlier: [...(a.earlier || [])] };
    if (!top) newest.set(a.uid, card);
    due.push(card);
  }

  const waiting = {};
  for (const k of keys) if (!k.startsWith('quick|')) waiting[k] = 1;
  const n = Object.keys(waiting);
  if (!state.waiting || n.length !== Object.keys(was).length || n.some((k) => !was[k])) { state.waiting = waiting; changed = true; }
  if (!(last > 0 && last <= at && at - last < HOUR)) { state.lastCheck = at; changed = true; }
  return { due, changed };
}
// an alarm kept with its snooze, with the times its key stands for now (the computer may have changed time zone)
function atItsTimes(alarm, key) {
  const p = keyParts(key);
  if (!Number.isFinite(p.at)) return { ...alarm, key };
  const start = Number.isFinite(p.start) && alarm.start != null ? p.start : alarm.start;
  return { ...alarm, key, at: p.at, start, end: alarm.end != null && alarm.start != null ? start + (alarm.end - alarm.start) : alarm.end };
}

// ---------------------------------------------------------------- answering
// card: the alarm as dueAlarms or a snooze gave it (null: the key alone). What was folded into it is answered with it.
const cardKeys = (key, card) => [key, ...((card && card.folded) || [])];
function dismissAlarm(state, key, card, at) {
  for (const k of cardKeys(key, card)) {
    state.dismissed[k] = at;
    delete state.snoozed[k];
    if (state.waiting) delete state.waiting[k];
  }
}
function snoozeAlarm(state, key, card, until) {
  for (const k of cardKeys(key, card)) {
    state.snoozed[k] = k === key ? { until, alarm: { ...card, key } } : { until, under: key, alarm: { ...atItsTimes(card, k), folded: [], earlier: [] } };
    delete state.dismissed[k];
    if (state.waiting) delete state.waiting[k];
  }
}

// ---------------------------------------------------------------- the Alarms view
// Every alarm that is ringing, snoozed or still to ring in the next days, with what it is.
function rowOf(a, status, when) {
  return {
    key: a.key, uid: a.uid, kind: a.kind || 'event', summary: a.summary || '', start: a.start == null ? null : a.start, at: a.at,
    when, status, allDay: !!a.allDay, location: a.location || '', quick: !!a.quick, remind: !!a.remind, repeat: !!(a.repeating || a.repeat),
    important: !!a.important, list: a.list || '', earlier: a.earlier || [], sub: a.sub || '', subName: a.subName || '',
  };
}

// current: the alarms ringing now (the alarm window's list); quickRow(q): a quick alarm as an alarm row
function listAlarms({ store, state, current, quickRow, at, days }) {
  const span = Math.max(1, Math.min(366, Number(days) || 7));
  // calendar days, so a clock change on the way doesn't cut off the last day's alarm
  const end = new Date(at); end.setDate(end.getDate() + span);
  const until = end.getTime();
  const dismissed = state.dismissed || {};
  const out = [];
  const seen = new Set();
  const add = (a, status, when) => { if (!a || !a.key || seen.has(a.key)) return; seen.add(a.key); out.push(rowOf(a, status, when)); };
  for (const a of current || []) add(a, 'ringing', a.at);
  for (const [key, sn] of Object.entries(state.snoozed || {})) {
    if (sn && sn.until > at && sn.alarm && !sn.under && !dismissed[key]) add({ ...sn.alarm, key }, 'snoozed', sn.until);
  }
  let rows = [];
  try { rows = store.alarms(at + 1, until, { now: at }); } catch (e) { rows = []; }
  for (const q of state.quickAlarms || []) if (q.at > at && q.at < until) rows.push(quickRow(q));
  rows.sort((x, y) => x.at - y.at);
  for (const a of rows) add(a, dismissed[a.key] ? 'skipped' : 'upcoming', a.at);
  const rank = { ringing: 0, snoozed: 1, upcoming: 2, skipped: 2 };
  out.sort((x, y) => rank[x.status] - rank[y.status] || x.when - y.when);
  return { alarms: out.slice(0, LIMIT), more: out.length > LIMIT, days: span, until };
}

module.exports = { alarmKey, keyParts, alarmTime, keepDismissed, upgradeKeys, dueAlarms, dismissAlarm, snoozeAlarm, listAlarms };
