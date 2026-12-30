'use strict';
// Calendar files that come with an email (0.9.9): an invitation, a change to one, a cancellation, or an event that a
// shop or a club sends along. They say exactly what, when and where, and which event it is (its UID), so a change or a
// cancellation finds the reminder it is about. Nothing is done before the person has seen what it is.
//
// readInvitation(store, text)  → [{ uid, title, state, start, end, allDay, endDate, repeatText, location, organizer, before }]
//   state: 'new' · 'changed' · 'same' (already here as it is) · 'older' (here is a newer one) · 'cancel' (all of it) ·
//          'cancelDate' (some of its dates) · 'gone' (cancelled, and not here)
//   before: { start, allDay } of the one that is here, for 'changed'; double: a new one that looks like one that is here
// applyInvitation(store, text, uids, { alarmMinutes, messageId }) → { added, changed, removed } (uids)
const INVITE_PROP = 'x-reminderfoxagain-invite'; // which version of an invitation an item is: "<sequence>;<dtstamp>"
const MESSAGEID_PROP = 'x-reminderfox-messageid';
// what the organizer decides; everything else (alarms, categories, the star, ticks…) stays as the person has it
const THEIRS = new Set(['summary', 'dtstart', 'dtend', 'due', 'duration', 'rrule', 'rdate', 'exdate', 'exrule', 'location', 'description', 'status', 'organizer', 'attendee', 'sequence', 'dtstamp',
  'last-modified', 'created', 'class', 'url', 'geo', 'transp', 'recurrence-id', 'comment', 'contact', 'attach', 'resources', 'request-status', INVITE_PROP]);
const SHOWN = ['summary', 'dtstart', 'dtend', 'due', 'duration', 'rrule', 'rdate', 'exdate', 'location', 'description']; // what counts as a change

const props = (c, name) => c[1].filter((p) => p[0] === name);
const value = (c, name) => { const p = props(c, name)[0]; return p == null ? null : p[3]; };
const without = (c, names) => { c[1] = c[1].filter((p) => !names.has(p[0])); return c; };
const jcal = (c) => JSON.parse(JSON.stringify(c.jCal));
// the moment a date value stands for (a day without a time: its midnight here)
const at = (t) => (t ? (t.isDate ? new Date(t.year, t.month - 1, t.day) : t.toJSDate()).getTime() : null);
const ridOf = (c) => at(c.getFirstPropertyValue('recurrence-id'));

function methodOf(text) { const m = /^METHOD[^:\r\n]*:\s*([A-Z-]+)/im.exec(String(text)); return m ? m[1].toUpperCase() : ''; }
function versionOf(c) {
  const seq = parseInt(value(c, 'sequence'), 10); const t = Date.parse(value(c, 'dtstamp') || '');
  return [Number.isFinite(seq) ? seq : 0, Number.isNaN(t) ? 0 : t];
}
function recorded(c) { const m = /^(\d+);(\d+)$/.exec(String(value(c, INVITE_PROP) || '')); return m ? [Number(m[1]), Number(m[2])] : null; }
const compare = (a, b) => a[0] - b[0] || a[1] - b[1];
const shown = (c) => JSON.stringify(SHOWN.map((n) => props(c, n).map((p) => [p[1].tzid || '', ...p.slice(3)])));

// the events of a calendar file, and what each is to what is here
function look(store, text) {
  const Store = store.constructor;
  const method = methodOf(text);
  if (!['', 'REQUEST', 'PUBLISH', 'ADD', 'CANCEL'].includes(method)) return { inc: null, list: [] }; // (an answer to an invitation is something else)
  let inc = null;
  try { inc = new Store(text); } catch (e) { return { inc: null, list: [] }; }
  const list = [];
  for (const [uid, it] of inc.items) {
    const all = [it.master, ...it.exceptions]; const first = jcal(it.master);
    const parts = all.every((c) => c.hasProperty('recurrence-id')); // only some dates of a series
    const cancelled = method === 'CANCEL' || String(value(first, 'status') || '').toUpperCase() === 'CANCELLED';
    const here = store.items.get(uid);
    const e = { uid, it, parts, state: 'new', dates: parts ? all.map(ridOf) : null };
    if (!here) e.state = cancelled ? 'gone' : 'new';
    else {
      const mine = jcal(here.master); const had = recorded(mine); const now = versionOf(first);
      const same = () => all.every((c) => {
        const other = c.hasProperty('recurrence-id') ? here.exceptions.find((x) => ridOf(x) === ridOf(c)) || (here.master.hasProperty('recurrence-id') ? here.master : null) : here.master;
        return other && shown(jcal(other)) === shown(jcal(c));
      });
      if (had && !parts && compare(now, had) < 0) e.state = 'older';
      else if (cancelled) {
        e.state = parts && (here.master.hasProperty('rrule') || here.master.hasProperty('rdate')) ? 'cancelDate' : 'cancel';
        if (e.state === 'cancelDate') { e.dates = e.dates.filter((d) => store._startsAt(here, d) || here.exceptions.some((x) => ridOf(x) === d)); if (!e.dates.length) e.state = 'gone'; }
      } else e.state = (had && !parts && compare(now, had) === 0) || same() ? 'same' : 'changed';
    }
    list.push(e);
  }
  return { inc, list };
}

function readInvitation(store, text) {
  const { inc, list } = look(store, text);
  if (!inc) return [];
  const doubles = store._dupKeys();
  return list.map(({ uid, state, dates, it }) => {
    // a cancellation says little more than which one: what is shown is the one that is here
    const from = (state === 'cancel' || state === 'cancelDate') ? store : inc;
    const d = from.get(uid, state === 'cancelDate' ? dates[0] : undefined) || inc.get(uid);
    const ms = (date, time) => { if (!date) return null; const [y, m, dd] = date.split('-').map(Number); const [h, mi] = (time || '0:0').split(':').map(Number); return new Date(y, m - 1, dd, h, mi).getTime(); };
    const out = { uid, title: d.summary, state, start: ms(d.date, d.time), end: d.endTime ? ms(d.endDate || d.date, d.endTime) : null, allDay: d.allDay, endDate: d.endDate,
      repeatText: state === 'cancelDate' ? '' : d.repeatText, location: d.location, organizer: d.organizer ? d.organizer.name || d.organizer.email : '' };
    if (state === 'changed') { const o = store.get(uid, dates ? dates[0] : undefined) || store.get(uid); out.before = { start: ms(o.date, o.time), allDay: o.allDay }; }
    if (state === 'new' && doubles.has(store.constructor.dupKey(it.master))) out.double = true;
    return out;
  });
}

const alarm = (minutes, title) => {
  const s = -Math.round(minutes) * 60; const n = Math.abs(s);
  const [d, h, m] = [Math.floor(n / 86400), Math.floor((n % 86400) / 3600), Math.floor((n % 3600) / 60)];
  const v = `${s < 0 ? '-' : ''}P${d ? `${d}D` : ''}${h || m || !d ? 'T' : ''}${h ? `${h}H` : ''}${m || (!h && !d) ? `${m}M` : ''}`;
  return ['valarm', [['trigger', {}, 'duration', v], ['action', {}, 'text', 'DISPLAY'], ['description', {}, 'text', title || 'Reminder']], []];
};
// theirs, with what is the person's own of mine
function joined(mine, theirs) {
  const out = JSON.parse(JSON.stringify(theirs));
  const own = mine[1].filter((p) => !THEIRS.has(p[0]));
  without(out, new Set(own.map((p) => p[0])));
  out[1].push(...own);
  out[2] = mine[2].filter((c) => c[0] === 'valarm');
  return out;
}

function applyInvitation(store, text, uids, { alarmMinutes = null, messageId = '' } = {}) {
  const { inc, list } = look(store, text);
  const want = new Set((uids || []).map(String));
  const out = { added: [], changed: [], removed: [] };
  const back = [];
  for (const { uid, it, state, parts, dates } of list) {
    if (!want.has(uid)) continue;
    const here = store.items.get(uid);
    if (state === 'cancel') { store.remove(uid); out.removed.push(uid); continue; }
    if (state === 'cancelDate') { for (const d of dates) { const x = here.exceptions.find((c) => ridOf(c) === d); store.remove(uid, x ? at(x.getFirstPropertyValue('dtstart')) : d); } out.changed.push(uid); continue; }
    if (state !== 'new' && state !== 'changed') continue;
    const theirs = [it.master, ...it.exceptions].map(jcal);
    const mark = (c) => { without(c, new Set([INVITE_PROP])); c[1].push([INVITE_PROP, {}, 'text', versionOf(c).join(';')]); return c; };
    if (state === 'new') {
      for (const c of theirs) {
        const day0 = props(c, 'dtstart')[0] || props(c, 'due')[0];
        // the person's own usual alarm, when there is one; at 9:00 for a whole day, as for a new reminder
        if (alarmMinutes != null) c[2] = [alarm(day0 && day0[2] === 'date' ? -540 : alarmMinutes, value(c, 'summary'))];
        else c[2] = c[2].filter((a) => a[0] === 'valarm' && value(a, 'trigger') != null && String(value(a, 'action')).toUpperCase() !== 'EMAIL');
      }
      mark(theirs[0]);
      if (messageId) { without(theirs[0], new Set([MESSAGEID_PROP])); theirs[0][1].push([MESSAGEID_PROP, {}, 'text', messageId]); }
      back.push([uid, { uid, comps: theirs }]); out.added.push(uid);
      continue;
    }
    const mine = jcal(here.master); const myDates = here.exceptions.map((x) => [ridOf(x), jcal(x)]);
    if (parts && !here.master.hasProperty('recurrence-id')) { // some dates of the series that is here
      const news = [it.master, ...it.exceptions].map((c) => { const id = ridOf(c); const old = myDates.find(([d]) => d === id); return [id, joined(old ? old[1] : ['vevent', [], []], jcal(c))]; });
      const kept = myDates.filter(([d]) => !news.some(([n]) => n === d));
      back.push([uid, { uid, comps: [mine, ...kept.map((x) => x[1]), ...news.map((x) => x[1])] }]);
    } else {
      const master = joined(mine, theirs[0]);
      const rest = it.exceptions.map((c, i) => { const old = myDates.find(([d]) => d === ridOf(c)); return joined(old ? old[1] : ['vevent', [], []], theirs[i + 1]); });
      // the same dates as before: those the person deleted or changed stay so
      if (JSON.stringify([props(mine, 'dtstart'), props(mine, 'rrule')]) === JSON.stringify([props(theirs[0], 'dtstart'), props(theirs[0], 'rrule')])) {
        const has = new Set(props(master, 'exdate').map((p) => JSON.stringify(p.slice(3))));
        master[1].push(...props(mine, 'exdate').filter((p) => !has.has(JSON.stringify(p.slice(3)))));
        rest.push(...myDates.filter(([d]) => !it.exceptions.some((c) => ridOf(c) === d)).map((x) => x[1]));
      }
      back.push([uid, { uid, comps: [mark(master), ...rest] }]);
    }
    out.changed.push(uid);
  }
  if (back.length) store.putBack(back, inc.zones());
  return out;
}

module.exports = { readInvitation, applyInvitation, methodOf };
