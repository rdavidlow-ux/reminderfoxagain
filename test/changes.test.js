'use strict';
// 0.9.8: a repeat on the last day of the month, one date of a repeat changed on its own, several alarms for one
// reminder, undo, settings in the backups, and alarms for calendars you subscribe to. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { Store, dayKey, timeKey } = require('../src/core/store');

const T = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const DAY = 86400000;
const cal = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//made up//EN', ...lines.flat(), 'END:VCALENDAR', ''].join('\r\n');
const event = (uid, ...lines) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${uid}`, ...lines.flat(), 'END:VEVENT'];
const todo = (uid, ...lines) => ['BEGIN:VTODO', `UID:${uid}`, `SUMMARY:${uid}`, ...lines.flat(), 'END:VTODO'];
const alarm = (...lines) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:x', ...lines, 'END:VALARM'];
const when = (ms) => `${dayKey(ms)} ${timeKey(ms)}`;
// the item's occurrences as "day time" (all day: just the day)
const dates = (s, from, to, uid) => s.occurrences(from, to).filter((r) => !uid || r.uid === uid).map((r) => (r.allDay ? r.date : `${r.date} ${r.time}`));
const line = (s, name) => s.toString().replace(/\r\n[ \t]/g, '').split('\r\n').filter((l) => l.startsWith(name));
const reread = (s) => new Store(s.toString());

// ---------------------------------------------------------------- the last day of the month
test('months 1. a repeat on the last day of the month has every month, also February', () => {
  const s = new Store('');
  const uid = s.upsert({ kind: 'event', summary: 'Pay the rent', date: '2026-01-31', time: '18:00', allDay: false, repeat: { freq: 'MONTHLY', interval: 1, mode: 'lastday', end: 'never' } });
  assert.deepEqual(line(s, 'RRULE'), ['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1']);
  assert.deepEqual(dates(s, T(2026, 1, 1), T(2027, 3, 1)), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31', '2026-06-30', '2026-07-31', '2026-08-31', '2026-09-30', '2026-10-31',
    '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28'].map((d) => `${d} 18:00`));
  const d = reread(s).get(uid);
  assert.deepEqual([d.repeat.mode, d.repeat.custom, d.repeatText], ['lastday', undefined, 'Monthly on the last day']);
  // on the 31st it is only in the months that have one, as before
  const u2 = s.upsert({ kind: 'event', summary: 'The 31st', date: '2026-01-31', allDay: true, repeat: { freq: 'MONTHLY', interval: 1, mode: 'date', end: 'never' } });
  assert.deepEqual(dates(s, T(2026, 1, 1), T(2026, 7, 1), u2), ['2026-01-31', '2026-03-31', '2026-05-31']);
  assert.equal(s.get(u2).repeatText, 'Monthly on day 31');
});

test('months 2. every so many months, a number of times, until a date, and changed to it later', () => {
  const s = new Store('');
  const u = s.upsert({ kind: 'event', summary: 'Quarter', date: '2027-11-30', allDay: true, repeat: { freq: 'MONTHLY', interval: 3, mode: 'lastday', end: 'count', count: 3 } });
  assert.deepEqual(dates(s, T(2027, 1, 1), T(2030, 1, 1)), ['2027-11-30', '2028-02-29', '2028-05-31']);
  assert.equal(s.get(u).repeatText, 'Every 3 months on the last day, 3 times');
  s.upsert({ ...s.get(u), repeat: { freq: 'MONTHLY', interval: 1, mode: 'lastday', end: 'until', until: '2028-01-31' } });
  assert.deepEqual(dates(s, T(2027, 1, 1), T(2030, 1, 1)), ['2027-11-30', '2027-12-31', '2028-01-31']);
  // the 31st of each month becomes the last day; the date deleted stays deleted
  const v = s.upsert({ kind: 'event', summary: 'The 31st', date: '2026-01-31', allDay: true, repeat: { freq: 'MONTHLY', interval: 1, mode: 'date', end: 'never' } });
  s.remove(v, T(2026, 5, 31));
  s.upsert({ ...s.get(v), repeat: { ...s.get(v).repeat, mode: 'lastday' } });
  assert.deepEqual(dates(s, T(2026, 1, 1), T(2026, 8, 1), v), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-06-30', '2026-07-31']);
});

test('months 3. files that say it: kept as they are, and a list item with a start and a due date', () => {
  const s = new Store(cal(
    event('last', 'DTSTART:20260228T090000', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'),
    event('not from its first day', 'DTSTART:20260115T090000', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'),
    event('last but one', 'DTSTART:20260130T090000', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-2'),
    todo('due', 'DTSTART;VALUE=DATE:20260130', 'DUE;VALUE=DATE:20260131', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-2'),
    todo('from the last day', 'DTSTART;VALUE=DATE:20260131', 'DUE;VALUE=DATE:20260203', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'),
  ));
  assert.equal(s.get('last').repeat.mode, 'lastday');
  for (const uid of ['not from its first day', 'last but one', 'due', 'from the last day']) assert.equal(s.get(uid).repeat.custom, true, uid);
  for (const uid of ['last', 'last but one', 'from the last day']) s.upsert({ ...s.get(uid), notes: 'x' });
  assert.deepEqual(line(s, 'RRULE'), ['-1', '-1', '-2', '-2', '-1'].map((n) => `RRULE:FREQ=MONTHLY;BYMONTHDAY=${n}`));
});
