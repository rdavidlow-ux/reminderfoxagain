'use strict';
// Repeats counted from the day it is done, and reminders that wait for an answer (0.9.10). Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { Store } = require('../src/core/store');

const D = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const at = (t) => { const s = new Store(''); s.clock = () => t; return s; };
const on = (s, uid) => { const d = s.get(uid); return `${d.date} ${d.time || '-'}`; };

test('after done 1. a reminder moves on from the day it was done, not from its date', () => {
  const s = at(D(2026, 10, 8, 18));
  const uid = s.upsert({ kind: 'event', summary: 'Change the filter', date: '2026-10-01', time: '09:30', endTime: '10:00', repeatAfter: { freq: 'MONTHLY', interval: 3 }, alarms: [{ minutes: 1440 }], untilDone: true });
  let d = s.get(uid);
  assert.deepEqual([d.repeatAfter, d.repeat, d.repeating, d.repeatText, d.lastDone], [{ freq: 'MONTHLY', interval: 3 }, null, false, "After it's done: 3 months", null]);
  assert.equal(s.setCompleted(uid, true, D(2026, 10, 1, 9, 30)), 'advanced');
  d = s.get(uid);
  assert.deepEqual([d.date, d.time, d.endTime, d.completed, d.lastDone, d.untilDone], ['2027-01-08', '09:30', '10:00', false, '2026-10-08', true]);
  // one row, on the new date, and its alarm there
  assert.deepEqual(s.occurrences(D(2026, 1, 1), D(2028, 1, 1)).map((r) => [r.date, r.repeatText, r.completed]), [['2027-01-08', "After it's done: 3 months", false]]);
  assert.deepEqual(s.alarms(D(2026, 10, 9), D(2028, 1, 1)).map((a) => a.at), [D(2027, 1, 7, 9, 30)]);
  // kept in the file
  const again = new Store(s.toString()); again.clock = s.clock;
  assert.equal(on(again, uid), '2027-01-08 09:30');
  assert.equal(again.get(uid).lastDone, '2026-10-08');
});

test('after done 2. days, weeks, years, and months without that day', () => {
  const next = (now, freq, interval) => { const s = at(now); const uid = s.upsert({ kind: 'event', summary: 'x', date: '2026-01-05', allDay: true, repeatAfter: { freq, interval } }); s.setCompleted(uid, true); return s.get(uid).date; };
  assert.equal(next(D(2026, 1, 31, 12), 'MONTHLY', 1), '2026-02-28');
  assert.equal(next(D(2028, 2, 29, 12), 'YEARLY', 1), '2029-02-28');
  assert.equal(next(D(2026, 12, 31, 23, 59), 'DAILY', 1), '2027-01-01');
  assert.equal(next(D(2026, 10, 20, 0, 1), 'WEEKLY', 2), '2026-11-03');
  assert.equal(next(D(2026, 11, 30, 12), 'MONTHLY', 3), '2027-02-28');
});

test('after done 3. several days long, list items with a start, a due date and a plan', () => {
  const s = at(D(2026, 10, 8, 18));
  const long = s.upsert({ kind: 'event', summary: 'Trip', date: '2026-10-01', endDate: '2026-10-03', allDay: true, repeatAfter: { freq: 'YEARLY', interval: 1 } });
  s.setCompleted(long, true);
  assert.deepEqual([s.get(long).date, s.get(long).endDate], ['2027-10-08', '2027-10-10']);
  const todo = s.upsert({ kind: 'todo', summary: 'Water the plants', date: '2026-10-05', allDay: true, list: 'Home', repeatAfter: { freq: 'DAILY', interval: 10 }, remind: { start: 'date', date: '2026-10-04', at: '09:00', every: 'day', afterDue: true } });
  assert.equal(s.setCompleted(todo, true), 'advanced');
  const d = s.get(todo);
  assert.deepEqual([d.date, d.completed, d.remind.date, d.list], ['2026-10-18', false, '2026-10-17', 'Home']);
  const file = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', 'UID:t1', 'SUMMARY:Report', 'DTSTART;VALUE=DATE:20261001', 'DUE;VALUE=DATE:20261005', 'X-REMINDERFOXAGAIN-AFTER-DONE:freq=WEEKLY;interval=1', 'END:VTODO', 'END:VCALENDAR'].join('\r\n');
  const f = new Store(file); f.clock = s.clock;
  f.setCompleted('t1', true);
  assert.match(f.toString(), /DUE;VALUE=DATE:20261015/);
  assert.match(f.toString(), /DTSTART;VALUE=DATE:20261011/);
});

test('after done 4. chosen for something that is done already, or in place of a rule', () => {
  const s = at(D(2026, 12, 30, 12));
  const one = s.upsert({ kind: 'event', summary: 'Oil change', date: '2026-12-28', allDay: true });
  s.setCompleted(one, true, D(2026, 12, 28));
  s.upsert({ ...s.get(one), repeatAfter: { freq: 'MONTHLY', interval: 6 } });
  assert.deepEqual([s.get(one).date, s.get(one).completed, s.get(one).lastDone], ['2027-06-30', false, '2026-12-30']);
  // every month, ticked until November: the next is three months after that
  const rule = s.upsert({ kind: 'event', summary: 'Filter', date: '2026-01-10', allDay: true, repeat: { freq: 'MONTHLY', interval: 1, mode: 'date', end: 'never' } });
  for (let m = 1; m <= 11; m++) { s.clock = () => D(2026, m, 12, 12); s.setCompleted(rule, true, D(2026, m, 10)); }
  s.clock = () => D(2026, 12, 30, 12);
  s.upsert({ ...s.get(rule), repeat: null, repeatAfter: { freq: 'MONTHLY', interval: 3 } });
  assert.deepEqual([s.get(rule).date, s.get(rule).repeating, s.get(rule).completed], ['2027-02-12', false, false]);
  // back to a rule, or to none: nothing of it stays
  s.upsert({ ...s.get(rule), repeat: { freq: 'WEEKLY', interval: 1, end: 'never' }, repeatAfter: { freq: 'MONTHLY', interval: 3 } });
  assert.equal(s.get(rule).repeatAfter, null);
  s.upsert({ ...s.get(one), repeatAfter: null });
  assert.ok(!/AFTER-DONE|LAST-DONE/.test(s.toString()));
  // a change by something that doesn't know it keeps it
  const u = s.upsert({ kind: 'event', summary: 'A', date: '2027-01-01', allDay: true, repeatAfter: { freq: 'DAILY', interval: 1 } });
  s.upsert({ uid: u, kind: 'event', summary: 'B', date: '2027-01-01', allDay: true });
  assert.equal(s.get(u).repeatText, "After it's done: 1 day");
  // never archived as finished; a copy starts afresh; a list item made of it keeps it
  s.clock = () => D(2027, 3, 1);
  assert.ok(!s.finishedBefore(D(2027, 3, 1)).some((x) => x.uid === u));
  s.setCompleted(u, true);
  assert.equal(s.get(s.duplicate(u)).lastDone, null);
  s.moveToList(u, 'Home');
  assert.deepEqual([s.get(u).kind, s.get(u).repeatAfter], ['todo', { freq: 'DAILY', interval: 1 }]);
});

test('after done 5. undone daily until it is, then on to the next date; nothing odd in the file is taken for it', () => {
  const s = at(D(2026, 10, 4, 12));
  const uid = s.upsert({ kind: 'event', summary: 'Filter', date: '2026-10-01', allDay: true, untilDone: true, repeatAfter: { freq: 'WEEKLY', interval: 1 }, alarms: [{ minutes: -540 }] });
  const [r] = s.occurrences(D(2026, 10, 4), D(2026, 10, 5));
  assert.equal(r.carried, true);
  s.setCompleted(uid, true, r.occStart);
  assert.deepEqual(s.occurrences(D(2026, 10, 1), D(2026, 11, 1)).map((x) => [x.date, !!x.carried]), [['2026-10-11', false]]);
  for (const v of ['', 'soon', 'freq=HOURLY;interval=1', 'freq=DAILY;interval=0']) {
    const f = new Store(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nSUMMARY:x\r\nDTSTART;VALUE=DATE:20261001\r\nX-REMINDERFOXAGAIN-AFTER-DONE:${v}\r\nX-REMINDERFOXAGAIN-WAITING:{"to\r\nEND:VEVENT\r\nEND:VCALENDAR`);
    assert.deepEqual([f.get('a').repeatAfter, f.get('a').waiting], [null, null]);
  }
});

test('waiting 1. what it waits for is kept; the answer makes it done', () => {
  const s = at(D(2026, 12, 31, 12));
  const waiting = { to: ['Ana@Example.com', 'ben@example.com'], since: D(2026, 12, 31, 11), subject: 'Quarterly report; draft, "v2"' };
  const uid = s.upsert({ kind: 'event', summary: 'Waiting for a reply: Quarterly report', date: '2027-01-03', allDay: true, messageId: '<r1@example.com>', waiting });
  const f = new Store(s.toString()); f.clock = s.clock;
  assert.deepEqual(f.waiting(), [{ uid, messageId: '<r1@example.com>', to: ['ana@example.com', 'ben@example.com'], since: waiting.since, subject: waiting.subject }]);
  f.upsert({ ...f.get(uid), date: '2027-01-05' }); // put off: it still waits
  assert.equal(f.waiting().length, 1);
  assert.equal(f.answered(uid), true);
  assert.deepEqual([f.get(uid).completed, f.get(uid).waiting, f.waiting()], [true, null, []]);
  assert.equal(f.answered(uid), false);
  s.setCompleted(uid, true);
  assert.deepEqual(s.waiting(), []); // done by hand
});
