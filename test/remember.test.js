'use strict';
// Each item remembers its dates, its ticks and its repeat text until it changes (0.9.6). After every one of many random
// changes, a store that has been in use has to answer exactly like one freshly read from the same file.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Store, setPhrases } = require('../src/core/store');

const DAY = 86400000;
const NOW = new Date(2027, 1, 10, 12).getTime();
// the same "random" numbers on every run
function dice(seed) {
  let a = seed;
  const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const upTo = (n) => Math.floor(next() * n);
  return { next, upTo, pick: (list) => list[upTo(list.length)], maybe: (p) => next() < p };
}
const pad = (n) => String(n).padStart(2, '0');
const day = (d) => { const x = new Date(NOW + d * DAY); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

function repeat(r) {
  const end = r.pick([{ end: 'never' }, { end: 'never' }, { end: 'count', count: 2 + r.upTo(12) }, { end: 'until', until: day(r.upTo(200) - 40) }]);
  const interval = 1 + r.upTo(3);
  return r.pick([
    null, null,
    { freq: 'DAILY', interval, ...end },
    { freq: 'WEEKLY', interval, byday: DAYS.filter(() => r.maybe(0.3)), ...end },
    { freq: 'MONTHLY', interval, mode: 'date', ...end },
    { freq: 'MONTHLY', interval, mode: 'weekday', nth: r.pick([1, 2, 3, 4, -1]), wd: r.pick(DAYS), ...end },
    { freq: 'YEARLY', interval: 1, mode: 'date', ...end },
  ]);
}
const LISTS = ["To-Do's", 'Groceries', 'Garden'];
function fields(r) {
  const allDay = r.maybe(0.35);
  return {
    summary: r.pick(['Pills', 'Piano', 'Pay the rent', 'Water the plants', "Olivia's birthday <1990>", 'Dentist']), notes: r.maybe(0.3) ? 'a note' : '',
    date: day(r.upTo(400) - 300), allDay, time: allDay ? null : `${pad(r.upTo(24))}:${r.pick(['00', '15', '30'])}`, endTime: null, endDate: null,
    repeat: repeat(r), alarm: r.maybe(0.6) ? { minutes: r.pick([0, 15, 60, 1440]) } : null, categories: r.maybe(0.4) ? [r.pick(['Home', 'Kids'])] : [], important: r.maybe(0.2),
  };
}
const ZONED = (uid) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTIMEZONE', 'TZID:Europe/London', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0100', 'DTSTART:19700329T010000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0000', 'DTSTART:19701025T020000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE',
  'BEGIN:VEVENT', `UID:${uid}`, 'DTSTART;TZID=Europe/London:20261102T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE;TZID=Europe/London:20270208T090000', 'SUMMARY:London call', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT',
  'BEGIN:VEVENT', `UID:${uid}`, 'RECURRENCE-ID;TZID=Europe/London:20270215T090000', 'DTSTART;TZID=Europe/London:20270216T110000', 'SUMMARY:London call (moved)', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');

// files as other programs write them (0.9.7): a zone that is only named, a list item with a start and a due date, dates
// listed one by one
const cal = (...l) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...l, 'END:VCALENDAR', ''].join('\r\n');
const OTHERS = {
  'o1@x': cal('BEGIN:VEVENT', 'UID:o1@x', 'DTSTART;TZID=Asia/Tokyo:20261207T090000', 'RRULE:FREQ=WEEKLY;UNTIL=20270405', 'EXDATE;TZID=Asia/Tokyo:20270201T090000', 'SUMMARY:Tokyo call', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT'),
  'o2@x': cal('BEGIN:VTODO', 'UID:o2@x', 'DTSTART:20270201T090000', 'DUE:20270204T170000', 'RRULE:FREQ=WEEKLY;COUNT=12', 'SUMMARY:Report', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', 'END:VALARM', 'END:VTODO'),
  'o3@x': cal('BEGIN:VEVENT', 'UID:o3@x', 'DTSTART:20270203T180000', 'DURATION:PT1H', 'RDATE:20270210T180000,20270224T180000', 'SUMMARY:Lesson', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT'),
  'o5@x': cal('BEGIN:VTODO', 'UID:o5@x', 'DTSTART;VALUE=DATE:20270205', 'RRULE:FREQ=DAILY;INTERVAL=2;COUNT=6', 'EXDATE;VALUE=DATE:20270209', 'RDATE;VALUE=DATE:20270208,20270220', 'SUMMARY:Payments', 'END:VTODO'),
  'o4@x': cal('BEGIN:VTODO', 'UID:o4@x', 'DTSTART;VALUE=DATE:20270115', 'DUE;VALUE=DATE:20270212', 'SUMMARY:Taxes', 'END:VTODO'),
};

// everything the windows ask for
function answers(s) {
  const order = (rows) => rows.map((x) => JSON.stringify(x)).sort();
  return {
    range: order(s.occurrences(NOW - 40 * DAY, NOW + 40 * DAY)),
    next: order(s.nextOccurrences(NOW, { count: 4, until: NOW + 200 * DAY })),
    history: order(s.completedHistory(NOW, { since: null })), ticked: order(s.completedHistory(NOW)),
    alarms: order(s.alarms(NOW - 3 * DAY, NOW + 9 * DAY)),
    items: order(s.list()), finished: s.finishedBefore(NOW).map((x) => x.uid).sort(),
  };
}

function change(r, s, archive) {
  const uids = [...s.items.keys()];
  const uid = r.pick(uids);
  const what = r.pick(['add', 'add', 'edit', 'edit', 'edit', 'words', 'tick', 'tick', 'tick', 'untick', 'drop a date', 'delete', 'copy', 'to a list', 'import', 'away and back', 'rename', 'invite', 'language', 'order']);
  if (!uid || (what === 'add' && uids.length < 14)) { const kind = r.pick(['event', 'event', 'todo']); s.upsert({ kind, ...fields(r), list: r.pick(LISTS), untilDone: kind === 'event' && r.maybe(0.25), remind: null }); return 'add'; }
  const d = s.get(uid);
  const some = (n) => r.pick(s.occurrences(NOW - n * DAY, NOW + n * DAY).filter((x) => x.uid === uid));
  if (what === 'edit') s.upsert({ ...d, ...fields(r) });
  else if (what === 'words') s.upsert({ ...d, summary: `${d.summary}!`, repeat: r.maybe(0.7) ? d.repeat : repeat(r), untilDone: d.kind === 'event' && r.maybe(0.3) });
  else if (what === 'tick' || what === 'untick') { const o = some(30); s.setCompleted(uid, what === 'tick', o && d.kind === 'event' ? o.start : undefined); }
  else if (what === 'drop a date') { const o = some(40); if (o) s.remove(uid, o.start); }
  else if (what === 'delete') { if (uids.length > 5) s.remove(uid); }
  else if (what === 'copy') { if (uids.length < 14) s.duplicate(uid, r.maybe(0.5) ? { suffix: ' (copy)' } : { list: r.pick(LISTS) }); }
  else if (what === 'to a list') s.moveToList(uid, r.pick(LISTS));
  else if (what === 'import' && r.maybe(0.5)) s.import(OTHERS[r.pick(Object.keys(OTHERS))]);
  else if (what === 'import') s.import(r.maybe(0.5) || !d.repeat ? ZONED(r.pick(['z1@x', 'z2@x'])) : s.export({ uids: [uid] }).replace(/SUMMARY:/g, 'SUMMARY:New ').replace(/LAST-MODIFIED:\d{4}/g, 'LAST-MODIFIED:2099'));
  else if (what === 'away and back') { archive.insert(s.extract(uid), null); s.insert(archive.extract(uid), null); }
  else if (what === 'rename') { s.renameCategory('Home', 'House'); s.renameCategory('House', 'Home'); s.renameList('Garden', 'Yard'); s.renameList('Yard', 'Garden'); }
  else if (what === 'invite') s.invite(uid, { email: 'me@example.com' }, ['liam@example.com']);
  else if (what === 'language') setPhrases(r.maybe(0.5) ? { weekday: (c) => c.toLowerCase(), ordinal: (n) => `${n}.` } : null);
  else if (what === 'order') s.setOrder(uids.reverse());
  return what;
}

test('remembered dates: the same answers as a fresh reading of the file, after each of many changes', () => {
  try {
    const seen = {};
    for (const seed of [1, 2, 3, 4]) {
      const r = dice(seed);
      let clock = NOW;
      const s = new Store(''); s.clock = () => clock;
      const archive = new Store('');
      for (let i = 0; i < 160; i++) {
        const before = s.toString();
        const what = change(r, s, archive);
        seen[what] = (seen[what] || 0) + 1;
        clock += 1000;
        const fresh = new Store(s.toString()); fresh.clock = () => clock;
        const got = answers(s); const want = answers(fresh);
        for (const k of Object.keys(want)) assert.deepEqual(got[k], want[k], `seed ${seed}, change ${i} (${what}): ${k}\n${before}`);
        assert.deepEqual(answers(s), got); // and asking doesn't change the answer
      }
    }
    assert.ok(Object.keys(seen).length >= 14, JSON.stringify(seen));
  } finally { setPhrases(null); }
});

test('remembered dates: deleting one date takes away exactly that one, for every kind of time', () => {
  const ev = (...l) => cal('BEGIN:VEVENT', 'UID:a@x', ...l, 'SUMMARY:x', 'END:VEVENT');
  const zone = ZONED('a@x').split('\r\n').slice(2, 17);
  const kinds = {
    // 2:30 at night doesn't exist on the day the clock goes forward (Mar 14, 2027 in Toronto, Mar 28 in London)
    'a time at night over the clock change': ev('DTSTART:20270310T023000', 'RRULE:FREQ=DAILY;COUNT=24'),
    'all day': ev('DTSTART;VALUE=DATE:20270310', 'RRULE:FREQ=DAILY;COUNT=24'),
    'several days': ev('DTSTART;VALUE=DATE:20270310', 'DTEND;VALUE=DATE:20270313', 'RRULE:FREQ=WEEKLY;COUNT=5'),
    UTC: ev('DTSTART:20270310T013000Z', 'DURATION:PT90M', 'RRULE:FREQ=DAILY;COUNT=24'),
    'a time zone': cal(...zone, 'BEGIN:VEVENT', 'UID:a@x', 'DTSTART;TZID=Europe/London:20270310T013000', 'RRULE:FREQ=DAILY;COUNT=24', 'SUMMARY:x', 'END:VEVENT'),
    'dates listed one by one': ev('DTSTART:20270310T090000', 'RDATE:20270312T090000,20270330T090000'),
    'a date moved on its own': ZONED('a@x').replace('BYDAY=MO,WE', 'BYDAY=MO,WE;COUNT=40'),
    'a time zone that is only named': ev('DTSTART;TZID=Europe/London:20270310T013000', 'RRULE:FREQ=DAILY;COUNT=24'),
    'a to-do that starts before it is due': cal('BEGIN:VTODO', 'UID:a@x', 'DTSTART:20270308T090000', 'DUE:20270310T023000', 'RRULE:FREQ=DAILY;COUNT=24', 'SUMMARY:x', 'END:VTODO'),
    'a to-do': cal('BEGIN:VTODO', 'UID:a@x', 'DTSTART:20270310T023000', 'DUE:20270310T023000', 'RRULE:FREQ=DAILY;COUNT=24', 'SUMMARY:x', 'END:VTODO'),
  };
  const starts = (s) => s.occurrences(NOW - 100 * DAY, NOW + 100 * DAY).map((x) => x.start);
  for (const [name, text] of Object.entries(kinds)) {
    const all = starts(new Store(text));
    assert.ok(all.length >= 2, name);
    for (const at of all) {
      const s = new Store(text);
      starts(s); // (its dates are remembered)
      assert.equal(s.remove('a@x', at), 'occurrence', name);
      const rest = all.filter((x) => x !== at);
      assert.deepEqual(starts(s), rest, `${name}: ${new Date(at)}`);
      assert.deepEqual(starts(new Store(s.toString())), rest, `${name}, read again: ${new Date(at)}`);
    }
  }
});
