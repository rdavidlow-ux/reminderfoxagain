'use strict';
// 0.9.9: another program changes the reminders file while the desktop app is open. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../src/core/store');
const { createDataFile } = require('../src/host/datafile');

const cal = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//made up//EN', ...lines.flat(), 'END:VCALENDAR', ''].join('\r\n');
const event = (uid, title, changed, ...more) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, 'DTSTART;VALUE=DATE:20270105', ...(changed ? [`LAST-MODIFIED:${changed}`] : []), ...more, 'END:VEVENT'];
const titles = (s) => s.list().map((d) => d.summary).sort();

function setup(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-outside-'));
  const file = path.join(dir, 'reminders.ics');
  if (text != null) fs.writeFileSync(file, text);
  const h = { store: new Store(text || ''), kept: {}, before: [], clock: Date.now() };
  h.file = createDataFile({
    file, Store, getStore: () => h.store, setStore: (s) => { h.store = s; }, stamp: () => 'now', now: () => h.clock,
    before: (t) => h.before.push(t), keep: (name, t) => { h.kept[name] = t; return name; },
  });
  h.file.opened(text == null ? null : text);
  h.other = (t) => { fs.writeFileSync(file, t); fs.utimesSync(file, new Date(), new Date(Date.now() + (h.n = (h.n || 0) + 1000))); }; // (a time of its own, however quick the test is)
  h.disk = () => new Store(fs.readFileSync(file, 'utf8'));
  h.path = file;
  return h;
}
const add = (s, summary) => s.upsert({ kind: 'event', summary, date: '2027-02-01', allDay: true });

test('outside 1. nothing changed: nothing happens, also after the app\'s own saves', () => {
  const h = setup(cal(event('a', 'A')));
  assert.equal(h.file.look(), null);
  add(h.store, 'B');
  assert.equal(h.file.write(), null);
  assert.equal(h.file.look(), null);
  const same = fs.readFileSync(h.path, 'utf8');
  h.other(same); // written again as it was (a sync tool)
  assert.equal(h.file.look(), null);
  assert.deepEqual(titles(h.store), ['A', 'B']);
  assert.deepEqual(h.before, []);
});

test('outside 2. new, changed and deleted items are taken in, and the file is not written', () => {
  const first = cal(event('a', 'A'), event('b', 'B'), event('c', 'C'));
  const h = setup(first);
  const theirs = cal(event('a', 'A'), event('b', 'B, moved'), event('d', 'D'));
  h.other(theirs);
  const r = h.file.look();
  assert.deepEqual([r.came, r.went, r.changed, [...r.uids].sort(), r.twice, r.damaged], [1, 1, 1, ['b', 'c', 'd'], null, null]);
  assert.deepEqual(titles(h.store), ['A', 'B, moved', 'D']);
  assert.equal(fs.readFileSync(h.path, 'utf8'), theirs);
  assert.deepEqual(h.before, [first]); // for today's backup
  assert.equal(h.file.look(), null);
});

test('outside 3. a change here that comes at the same moment: both are kept', () => {
  const h = setup(cal(event('a', 'A'), event('b', 'B')));
  h.other(cal(event('a', 'A'), event('b', 'B, theirs'), event('d', 'D')));
  add(h.store, 'Mine'); h.store.remove('a');
  const r = h.file.write();
  assert.deepEqual([[...r.uids].sort(), r.twice], [['b', 'd'], null]);
  assert.deepEqual(titles(h.store), ['B, theirs', 'D', 'Mine']);
  assert.deepEqual(titles(h.disk()), ['B, theirs', 'D', 'Mine']);
});

test('outside 4. the same item changed in both places: the newer change is kept, the other goes to the backups', () => {
  for (const [their, want, lost] of [['20200101T000000Z', 'A, mine', 'A, theirs'], ['20990101T000000Z', 'A, theirs', 'A, mine']]) {
    const h = setup(cal(event('a', 'A', '20190101T000000Z')));
    h.other(cal(event('a', 'A, theirs', their)));
    h.store.upsert({ ...h.store.get('a'), summary: 'A, mine' });
    const r = h.file.write();
    assert.equal(r.twice, 'changed-twice-now.ics');
    assert.deepEqual([titles(h.store), titles(h.disk()), titles(new Store(h.kept[r.twice]))], [[want], [want], [lost]]);
  }
});

test('outside 5. deleted in one place and changed in the other: the change is kept', () => {
  const h = setup(cal(event('a', 'A'), event('b', 'B')));
  h.other(cal(event('b', 'B, theirs'))); // they deleted a and changed b; here it is the other way round
  h.store.upsert({ ...h.store.get('a'), summary: 'A, mine' }); h.store.remove('b');
  assert.equal(h.file.write().twice, null);
  assert.deepEqual(titles(h.disk()), ['A, mine', 'B, theirs']);
});

test('outside 6. half a file: looked at again a moment later, and never taken for the reminders', () => {
  const h = setup(cal(event('a', 'A')));
  h.other(cal(event('a', 'A'), event('b', 'B')).slice(0, 90));
  h.clock = Date.now();
  assert.equal(h.file.look(), null);
  h.other(cal(event('a', 'A'), event('b', 'B')));
  assert.equal(h.file.look().came, 1);
  // still unreadable later: kept for the person, and what is here stays
  const junk = 'this is not a calendar';
  h.other(junk);
  h.clock = Date.now() + 60000;
  const r = h.file.look();
  assert.deepEqual([r.unusable, h.kept[r.damaged], titles(h.store)], [true, junk, ['A', 'B']]);
  h.file.write();
  assert.deepEqual(titles(h.disk()), ['A', 'B']);
  // emptied: the same, with nothing to keep
  h.other('');
  h.clock = Date.now() + 120000;
  assert.deepEqual([h.file.look().unusable, titles(h.store)], [true, ['A', 'B']]);
});

test('outside 7. the file is removed: written again after a while, not while it is being replaced', () => {
  const h = setup(cal(event('a', 'A')));
  h.file.look();
  fs.unlinkSync(h.path);
  assert.deepEqual([h.file.look(), h.file.gone()], [null, false]);
  h.clock += 5000;
  assert.deepEqual([h.file.look(), h.file.gone()], [null, true]);
  h.file.write();
  assert.deepEqual([titles(h.disk()), h.file.gone()], [['A'], false]);
  // a new installation has no file yet: that is no loss
  const n = setup(null);
  n.file.look(); n.clock += 5000; n.file.look();
  assert.equal(n.file.gone(), false);
});

test('outside 8. time zones, dates changed on their own and what the app doesn\'t show come along', () => {
  const zone = ['BEGIN:VTIMEZONE', 'TZID:Office', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'END:STANDARD', 'END:VTIMEZONE'];
  const h = setup(cal(event('a', 'A')));
  h.other(cal(zone, event('a', 'A'),
    ['BEGIN:VEVENT', 'UID:r', 'SUMMARY:R', 'DTSTART;TZID=Office:20270104T100000', 'RRULE:FREQ=WEEKLY;COUNT=3', 'END:VEVENT'],
    ['BEGIN:VEVENT', 'UID:r', 'SUMMARY:R, later', 'RECURRENCE-ID;TZID=Office:20270111T100000', 'DTSTART;TZID=Office:20270111T120000', 'END:VEVENT'],
    ['BEGIN:VJOURNAL', 'UID:j', 'SUMMARY:Notes', 'END:VJOURNAL']));
  add(h.store, 'Mine');
  h.file.write();
  const s = h.disk();
  const from = Date.UTC(2027, 0, 1); const to = Date.UTC(2027, 1, 10);
  assert.deepEqual(s.occurrences(from, to).filter((o) => o.uid === 'r').map((o) => new Date(o.start).toISOString()), ['2027-01-04T07:00:00.000Z', '2027-01-11T09:00:00.000Z', '2027-01-18T07:00:00.000Z']);
  assert.match(s.toString(), /BEGIN:VJOURNAL/);
  assert.equal(s.count(), 3);
});
