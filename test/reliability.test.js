'use strict';
// Reliability (0.9.6): alarms that stay until they are answered, files that are damaged or can't be opened or written,
// calendars that can't be reached, and edits that leave alone what they don't change. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeThunderbird } = require('./fake-host');
const { Store } = require('../src/core/store');
const { writeAtomic, readOrNull, folderFiles } = require('../src/host/diskfiles');
const { openFiles } = require('../src/core/startup');

const T = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const MIN = 60000; const HOUR = 60 * MIN; const DAY = 24 * HOUR;
const FRIDAY = T(2027, 1, 8, 16);
const cal = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//made up//EN', ...lines, 'END:VCALENDAR', ''].join('\r\n');
const names = (list) => list.map((a) => a.summary).join(', ');
// starts a pretend Thunderbird whose 15-second alarm check runs as the clock moves
async function running(files, start = FRIDAY, opts = {}) {
  const tb = fakeThunderbird(files, start, { ticking: true, ...opts });
  await tb.host.start();
  return tb;
}
const SLOWLY = { ticking: 5 * MIN }; // for waits of days
const ringing = async (tb) => (await tb.call('alarm:state')).alarms;
const at = (summary, date, time, more = {}) => ({ kind: 'event', summary, date, time, allDay: false, alarm: { minutes: 0 }, ...more });
const quiet = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };

// ---------------------------------------------------------------- alarms
test('reliable 1. an alarm nobody answers stays, however long it takes', async () => {
  const tb = await running(undefined, FRIDAY, SLOWLY);
  await tb.call('data:save', at('Pay the rent', '2027-01-08', '17:00'));
  await tb.advance(2 * DAY + 17 * HOUR); // Monday, 9:00
  assert.equal(names(await ringing(tb)), 'Pay the rent');
  assert.ok(!tb.log.windows.includes('alarm:close'), 'the alarm window closed on its own');
  await tb.advance(30 * DAY);
  const [a] = await ringing(tb);
  assert.equal(a.summary, 'Pay the rent');
  await tb.call('alarm:dismiss', a.key);
  await tb.advance(DAY);
  assert.equal((await ringing(tb)).length, 0);
  assert.equal(tb.log.windows.at(-1), 'alarm:close');
});

test('reliable 2. what fell due while the app was closed rings at the next start, also after a week', async () => {
  const tb = await running(undefined, T(2027, 1, 7, 16));
  await tb.call('data:save', at('Pay the rent', '2027-01-08', '17:00'));
  await tb.call('data:save', at('Dentist', '2027-01-12', '09:00'));
  await tb.call('data:save', at('Long ago', '2026-12-01', '09:00')); // entered after its time: not new, it never rang
  await tb.advance(MIN);
  assert.equal((await ringing(tb)).length, 0);
  const later = await running(tb.files, T(2027, 1, 15, 9));
  assert.equal(names(await ringing(later)), 'Dentist, Pay the rent'); // the newest first
  // answered: gone for good, also after another start
  await later.call('alarm:dismissAll');
  await later.advance(MIN);
  const again = await running(later.files, T(2027, 1, 30, 9));
  assert.equal((await ringing(again)).length, 0);
});

test('reliable 3. dates of one reminder that were missed are one card, answered together', async () => {
  const tb = await running(undefined, T(2027, 1, 8, 8), SLOWLY);
  const uid = await tb.call('data:save', at('Pills', '2027-01-08', '09:00', { repeat: { freq: 'DAILY', interval: 1, end: 'never' } }));
  await tb.advance(4 * DAY + 2 * HOUR); // Tuesday, 10:00
  let list = await ringing(tb);
  assert.equal(list.length, 1);
  assert.equal(`${list[0].summary} ${list[0].date}`, 'Pills 2027-01-12');
  assert.deepEqual(list[0].earlier, [T(2027, 1, 11, 9), T(2027, 1, 10, 9), T(2027, 1, 9, 9), T(2027, 1, 8, 9)]);
  // snoozed: none of them rings meanwhile, and they come back together
  await tb.call('alarm:snooze', list[0].key, 3600);
  assert.equal((await ringing(tb)).length, 0);
  assert.equal((await tb.call('alarms:list', 1)).alarms.filter((a) => a.status === 'snoozed').length, 1);
  await tb.advance(HOUR + MIN);
  list = await ringing(tb);
  assert.equal(`${list.length} ${list[0].earlier.length}`, '1 4');
  // Done ticks the date shown; the earlier ones stay open in Past, and stop ringing
  await tb.call('alarm:complete', list[0].key);
  await tb.advance(MIN);
  assert.equal((await ringing(tb)).length, 0);
  const ticked = (await tb.call('data:range', T(2027, 1, 8), T(2027, 1, 13), {})).filter((r) => r.uid === uid).map((r) => r.completed);
  assert.deepEqual(ticked, [false, false, false, false, true]);
  await tb.advance(DAY);
  assert.deepEqual((await ringing(tb)).map((a) => `${a.date} ${a.earlier.length}`), ['2027-01-13 0']);
});

test('reliable 4. a date still ahead keeps a card of its own beside a missed one', async () => {
  const tb = await running(undefined, T(2027, 1, 4, 8), SLOWLY); // Monday
  // weekly, with an alarm 8 days ahead: on Sunday the 10th the alarm for the 18th comes while the 11th is still ahead
  await tb.call('data:save', at('Report', '2027-01-11', '09:00', { alarm: { minutes: 8 * 1440 }, repeat: { freq: 'WEEKLY', interval: 1, byday: ['MO'], end: 'never' } }));
  await tb.advance(6 * DAY + 2 * HOUR);
  assert.deepEqual((await ringing(tb)).map((a) => `${a.date} ${a.earlier.length}`), ['2027-01-18 0', '2027-01-11 0']);
});

test('reliable 5. an answered alarm stays answered when the computer changes time zone', async () => {
  const before = process.env.TZ;
  try {
    process.env.TZ = 'America/Toronto';
    const tb = await running(undefined, T(2027, 1, 8, 8), SLOWLY);
    for (const [s, t] of [['Pills', '09:00'], ['Call the bank', '11:00'], ['Pick up the kids', '15:30']]) await tb.call('data:save', at(s, '2027-01-08', t));
    // one that belongs to a time zone: 14:00 in London is 9:00 in Toronto
    await tb.call('ics:importPaths', await tb.call('upload', [{ name: 'a.ics', text: cal(...LONDON, 'BEGIN:VEVENT', 'UID:call@x', 'DTSTART;TZID=Europe/London:20270108T140000', 'SUMMARY:Call London', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT') }]), {});
    await tb.advance(8 * HOUR);
    assert.equal((await ringing(tb)).length, 4);
    await tb.call('alarm:dismissAll');
    await tb.call('alarm:unskip', 'nothing'); // (an unknown key changes nothing)
    await tb.host.flush();
    process.env.TZ = 'Europe/London';
    const there = await running(tb.files, tb.now() + 8 * HOUR);
    await there.advance(MIN);
    assert.equal(names(await ringing(there)), '');
    process.env.TZ = 'Asia/Tokyo';
    const east = await running(there.files, there.now() + 8 * HOUR, SLOWLY);
    await east.advance(DAY);
    assert.equal(names(await ringing(east)), '');
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
});

test('reliable 5b. the time zone changes while the app is running: times stay what the clock on the wall says', async () => {
  const before = process.env.TZ;
  try {
    process.env.TZ = 'America/Toronto';
    const tb = await running(undefined, T(2027, 1, 8, 8), SLOWLY);
    await tb.call('data:save', at('Pills', '2027-01-08', '09:00', { repeat: { freq: 'DAILY', interval: 1, end: 'never' } }));
    const url = 'https://cal.example.com/school.ics';
    tb.log.web.set(url, cal('BEGIN:VEVENT', 'UID:s@x', 'DTSTART:20270109T080000', 'SUMMARY:Bake sale', 'END:VEVENT'));
    await tb.call('subs:add', { url });
    await tb.advance(12 * HOUR); // Friday, 8 in the evening
    await tb.call('alarm:dismissAll');
    const saturday = async () => [...await tb.call('data:range', T(2027, 1, 9), T(2027, 1, 10), {}), ...await tb.call('subs:range', T(2027, 1, 9), T(2027, 1, 10), 'month')].map((r) => `${r.summary} ${r.time} ${new Date(r.start).toISOString()}`);
    assert.deepEqual(await saturday(), ['Pills 09:00 2027-01-09T14:00:00.000Z', 'Bake sale 08:00 2027-01-09T13:00:00.000Z']);
    process.env.TZ = 'Europe/London'; // it is 1:00 there
    tb.log.emits.length = 0;
    await tb.advance(10 * MIN);
    assert.equal(tb.log.emits.filter((e) => e.ch === 'data:changed').length, 1); // the windows are drawn again, once
    assert.deepEqual(await saturday(), ['Pills 09:00 2027-01-09T09:00:00.000Z', 'Bake sale 08:00 2027-01-09T08:00:00.000Z']);
    await tb.advance(7 * HOUR); // 8:10 in London
    assert.equal(names(await ringing(tb)), '');
    await tb.advance(HOUR);
    assert.deepEqual((await ringing(tb)).map((a) => `${a.summary} ${new Date(a.at).toISOString()}`), ['Pills 2027-01-09T09:00:00.000Z']);
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
});

test('reliable 6. alarms answered or snoozed before 0.9.6 stay that way', async () => {
  const tb = await running(undefined, T(2027, 1, 8, 8));
  const a = await tb.call('data:save', at('Answered', '2027-01-08', '09:00'));
  const b = await tb.call('data:save', at('Snoozed', '2027-01-08', '09:30'));
  await tb.host.flush();
  // the state as 0.9.5.2 wrote it: both times of a key in milliseconds
  const key = (uid, t) => `${uid}|${t}|${t}`;
  const old = { ...JSON.parse(tb.files.get('state.json').text), dismissed: { [key(a, T(2027, 1, 8, 9))]: T(2027, 1, 8, 9, 5) },
    snoozed: { [key(b, T(2027, 1, 8, 9, 30))]: { until: T(2027, 1, 8, 12), alarm: { key: key(b, T(2027, 1, 8, 9, 30)), uid: b, summary: 'Snoozed', start: T(2027, 1, 8, 9, 30), at: T(2027, 1, 8, 9, 30) } } } };
  delete old.keyFormat; delete old.waiting; delete old.lastCheck;
  tb.files.set('state.json', { text: JSON.stringify(old), mtime: 0 });
  const next = await running(tb.files, T(2027, 1, 8, 10));
  assert.equal(names(await ringing(next)), '');
  await next.advance(2 * HOUR + MIN);
  assert.equal(names(await ringing(next)), 'Snoozed');
});

test('reliable 6c. updating from 0.9.6: an answered alarm stays answered, also one whose file only names its time zone', async () => {
  const tb = await running(undefined, T(2027, 1, 8, 8));
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // (0.9.6 took it for a time on the clock here, which it is: the computer is in that zone)
  const item = (uid, h) => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART;TZID=${here}:20270108T${h}0000`, `SUMMARY:${uid}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT'];
  tb.files.set('reminders.ics', { text: ['BEGIN:VCALENDAR', 'VERSION:2.0', ...item('Answered', '09'), ...item('Open', '10'), 'END:VCALENDAR', ''].join('\r\n'), mtime: 0 });
  tb.files.set('state.json', { text: JSON.stringify({ settings: { welcomeDone: true }, keyFormat: 2, dismissed: { 'Answered|20270108T090000|20270108T090000': T(2027, 1, 8, 9, 5) }, snoozed: {}, waiting: { 'Open|20270108T100000|20270108T100000': 1 }, lastCheck: T(2027, 1, 8, 10), quickAlarms: [] }), mtime: 0 });
  const next = await running(tb.files, T(2027, 1, 8, 11));
  assert.equal(names(await ringing(next)), 'Open');
});

test('reliable 6b. updating from 0.9.5.2 after a weekend: what fell due since it last ran rings', async () => {
  const tb = await running(undefined, T(2027, 1, 7, 16)); // Thursday
  await tb.call('data:save', at('Pay the rent', '2027-01-08', '17:00'));
  await tb.call('data:save', at('Answered', '2027-01-07', '15:55'));
  await tb.host.flush();
  // its state had no "last check", but the file was written with every check
  const old = { settings: { welcomeDone: true }, dismissed: {}, snoozed: {}, quickAlarms: [] };
  tb.files.set('state.json', { text: JSON.stringify(old), mtime: T(2027, 1, 7, 18) });
  const monday = await running(tb.files, T(2027, 1, 11, 9));
  assert.equal(names(await ringing(monday)), 'Pay the rent');
});

test('reliable 7. a snoozed reminder that is ticked meanwhile does not ring again', async () => {
  const tb = await running(undefined, T(2027, 1, 8, 8));
  const uid = await tb.call('data:save', at('Call the bank', '2027-01-08', '09:00'));
  const todo = await tb.call('data:save', { kind: 'todo', summary: 'Water the plants', date: '2027-01-08', time: '09:00', allDay: false, alarm: { minutes: 0 }, repeat: { freq: 'DAILY', interval: 1, end: 'never' } });
  await tb.advance(HOUR + MIN);
  for (const a of await ringing(tb)) await tb.call('alarm:snooze', a.key, 600);
  await tb.call('data:complete', uid, true, T(2027, 1, 8, 9));
  await tb.call('data:complete', todo, true);
  await tb.advance(20 * MIN);
  assert.equal(names(await ringing(tb)), '');
});

test('reliable 8. "remind daily until completed": an unanswered alarm stays past midnight, and rings anew at its time', async () => {
  const tb = await running(undefined, T(2027, 1, 8, 8), SLOWLY);
  await tb.call('data:save', at('Pay the bill', '2027-01-08', '17:00', { untilDone: true }));
  await tb.advance(15 * HOUR); // 23:00
  const [first] = await ringing(tb);
  await tb.advance(4 * HOUR); // the next day, 3:00
  assert.deepEqual((await ringing(tb)).map((a) => a.key), [first.key]);
  tb.log.windows.length = 0;
  await tb.advance(14 * HOUR + MIN); // 17:01: today's alarm, one card
  const now = await ringing(tb);
  assert.equal(now.length, 1);
  assert.notEqual(now[0].key, first.key);
  assert.ok(tb.log.windows.includes('alarm:raise'));
  // dismissed on the day it was missed, it stays quiet until the next day's time
  await tb.call('alarm:dismiss', now[0].key);
  await tb.advance(20 * HOUR);
  assert.equal((await ringing(tb)).length, 0);
  await tb.advance(5 * HOUR);
  assert.equal((await ringing(tb)).length, 1);
});

test('reliable 9. nothing is written while nothing happens', async () => {
  const tb = await running();
  await tb.call('data:save', at('In a month', '2027-02-08', '17:00'));
  await tb.advance(MIN);
  tb.log.writes.length = 0;
  await tb.advance(3 * HOUR);
  assert.ok(tb.log.writes.length <= 4, `${tb.log.writes.length} writes in three idle hours`); // the time of the last check, once an hour
});

// ---------------------------------------------------------------- saving
test('reliable 10. a save the storage refuses is said, kept, and tried again until it works', async () => {
  let full = false;
  const tb = await running(undefined, FRIDAY, { fail: (what) => what === 'write' && full });
  await tb.call('data:save', at('First', '2027-01-09', '10:00'));
  await tb.host.flush();
  await quiet(async () => {
    full = true;
    await tb.call('data:save', at('Second', '2027-01-10', '10:00'));
    await tb.host.flush();
    assert.equal((await tb.call('data:meta')).saveProblem, true);
    assert.ok(tb.log.emits.some((e) => e.ch === 'save:state' && e.payload === true));
    await tb.advance(MIN);
    assert.ok(!tb.files.get('reminders.ics').text.includes('Second'));
    assert.equal((await tb.call('data:all')).length, 2); // still here
    full = false;
    await tb.advance(MIN);
  });
  assert.equal((await tb.call('data:meta')).saveProblem, false);
  assert.equal(tb.log.emits.filter((e) => e.ch === 'save:state').at(-1).payload, false);
  assert.equal(names(await (await running(tb.files)).call('data:all')), 'First, Second');
});

test('reliable 11. a storage that can\'t be read at the start is never overwritten', async () => {
  const first = await running();
  for (let i = 0; i < 40; i++) await first.call('data:save', at(`r${i}`, '2027-02-09', '10:00'));
  await first.call('settings:set', { theme: 'ocean' });
  await first.host.flush();
  const stored = first.files.get('reminders.ics').text; const state = first.files.get('state.json').text;
  let broken = true;
  await quiet(async () => {
    const tb = fakeThunderbird(first.files, FRIDAY + HOUR, { ticking: true, fail: (what) => what !== 'write' && broken });
    const started = tb.host.start();
    for (let i = 0; i < 8; i++) { await tb.settle(); await tb.advance(5000); }
    await started;
    const m = await tb.call('data:meta');
    assert.equal(m.closed, true);
    assert.match(m.loadError, /could not be opened just now.*nothing has been changed.*restart Thunderbird/);
    assert.equal((await tb.call('data:all')).length, 0);
    await assert.rejects(tb.call('data:save', at('New', '2027-01-10', '10:00')), /could not be opened/);
    await assert.rejects(tb.call('settings:set', { theme: 'dark' }), /could not be opened/);
    await assert.rejects(tb.call('mail:linked'), /could not be opened/); // (an empty answer would take the tags off all emails)
    await tb.advance(5 * MIN);
    assert.equal(first.files.get('reminders.ics').text, stored);
    assert.equal(first.files.get('state.json').text, state);
    // it can be read again: the pages load afresh, everything is there
    broken = false;
    await tb.advance(MIN);
    assert.ok(tb.log.emits.some((e) => e.ch === 'host:reload'));
    assert.equal((await tb.call('data:all')).length, 40);
    assert.equal((await tb.call('data:meta')).settings.theme, 'ocean');
    await tb.call('data:save', at('New', '2027-01-10', '10:00'));
    await tb.host.flush();
    assert.equal(first.files.get('reminders.ics').text.match(/BEGIN:VEVENT/g).length, 41);
  });
  // a moment's trouble goes unnoticed
  let times = 2;
  await quiet(async () => {
    const tb = fakeThunderbird(first.files, FRIDAY + DAY, { ticking: true, fail: (what) => what === 'list' && times-- > 0 });
    const started = tb.host.start();
    await tb.settle(); await tb.advance(3000);
    await started;
    assert.equal((await tb.call('data:meta')).closed, false);
    assert.equal((await tb.call('data:all')).length, 41);
  });
});

// ---------------------------------------------------------------- damaged files
test('reliable 12. a damaged reminders file: the newest good backup is used, the file is kept, and it is said', async () => {
  const tb = await running(undefined, T(2027, 1, 6, 9));
  await tb.call('data:save', at('Monday\'s', '2027-02-01', '10:00'));
  await tb.advance(DAY);
  await tb.call('data:save', at('Tuesday\'s', '2027-02-02', '10:00')); // the backup of Jan 7: one item
  await tb.advance(DAY);
  await tb.call('data:save', at('Wednesday\'s', '2027-02-03', '10:00')); // of Jan 8: two
  await tb.host.flush();
  const good = new Map(tb.files);
  for (const [what, text] of [['cut off', tb.files.get('reminders.ics').text.slice(0, 300)], ['empty', ''], ['zeros', '\0'.repeat(4096)]]) {
    const files = new Map(good);
    files.set('reminders.ics', { text, mtime: tb.now() });
    const next = await running(files, tb.now() + DAY);
    await next.host.flush();
    const m = await next.call('data:meta');
    assert.equal(m.count, 2, what);
    assert.deepEqual(m.loadFiles, ['reminders']);
    assert.match(m.loadError, /reminders file was damaged.*backup from Jan 8, .*\(2 items\).*kept as reminders\.ics\.unreadable/, what);
    assert.equal(files.get('reminders.ics.unreadable').text, text, what);
    assert.equal(files.get('reminders.ics').text.match(/BEGIN:VEVENT/g).length, 2, what);
    assert.equal(next.log.windows.at(-1), 'main', what); // told in the window, which opens for it, and in a notification
    assert.match(next.log.notes[0].body, /was damaged/, what);
    // the next change is saved as usual, and the damaged file didn't become a backup
    await next.call('data:save', at('Later', '2027-02-04', '10:00'));
    await next.host.flush();
    assert.equal(files.get('reminders.ics').text.match(/BEGIN:VEVENT/g).length, 3, what);
    assert.ok([...files].filter(([n]) => n.startsWith('backups/reminders-')).every(([, f]) => f.text !== text), what);
    // and it is said once
    assert.equal((await (await running(files, next.now() + HOUR)).call('data:meta')).loadError, null, what);
  }
});

test('reliable 13. a damaged reminders file without a backup: an empty list, the reason, and the file kept', async () => {
  const files = new Map([['reminders.ics', { text: 'half a calen', mtime: 0 }]]);
  const tb = await running(files);
  await tb.host.flush();
  const m = await tb.call('data:meta');
  assert.equal(m.count, 0);
  assert.match(m.loadError, /could not be read, and there is no backup to use instead, so your list is empty/);
  assert.equal(files.get('reminders.ics').text, 'half a calen'); // nothing replaces it before there is something to save
  assert.equal(files.get('reminders.ics.unreadable').text, 'half a calen');
  await tb.call('data:save', at('New', '2027-02-04', '10:00'));
  await tb.host.flush();
  assert.match(files.get('reminders.ics').text, /SUMMARY:New/);
  assert.equal([...files.keys()].filter((n) => n.startsWith('backups/reminders-')).length, 0);
});

test('reliable 14. a damaged settings file: its copy of the day before is used, and it is said', async () => {
  const tb = await running(undefined, T(2027, 1, 6, 9));
  await tb.call('settings:set', { lists: ['Groceries', 'Movies'], theme: 'ocean' });
  await tb.advance(DAY);
  await tb.call('quick:add', { text: 'Tea', at: tb.now() + 40 * DAY }); // the copy of Jan 7 has the lists
  await tb.host.flush();
  assert.equal([...tb.files.keys()].filter((n) => /^backups\/state-\d{4}-\d{2}-\d{2}\.json$/.test(n)).length >= 1, true);
  assert.ok((await tb.call('backup:list')).every((b) => /\.ics$/.test(b.name))); // not in the Restore dialog
  const cut = tb.files.get('state.json').text.slice(0, 200);
  const files = new Map(tb.files); files.set('state.json', { text: cut, mtime: tb.now() });
  const next = await running(files, tb.now() + HOUR);
  await next.host.flush();
  const m = await next.call('data:meta');
  assert.deepEqual(m.todoLists, ["To-Do's", 'Groceries', 'Movies']);
  assert.equal(m.settings.theme, 'ocean');
  assert.deepEqual(m.loadFiles, ['settings']);
  assert.match(m.loadError, /settings file was damaged.*using its copy from Jan 7.*kept as state\.json\.unreadable/);
  assert.equal(files.get('state.json.unreadable').text, cut);
  assert.equal(JSON.parse(files.get('state.json').text).settings.theme, 'ocean');
  // no copy: the standard settings, and that is said too
  const bare = new Map([['state.json', { text: '', mtime: 0 }]]);
  const fresh = await running(bare);
  assert.match((await fresh.call('data:meta')).loadError, /settings, empty lists and calendar subscriptions start afresh/);
  assert.equal(bare.has('state.json.unreadable'), true);
});

// ---------------------------------------------------------------- the desktop's files
test('reliable 15. files on disk: whole or not at all, and "can\'t be read" is not "not there"', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-files-'));
  try {
    const f = path.join(dir, 'a', 'reminders.ics');
    assert.equal(readOrNull(f), null);
    writeAtomic(f, 'one'); writeAtomic(f, 'two — é');
    assert.equal(readOrNull(f), 'two — é');
    assert.deepEqual(fs.readdirSync(path.dirname(f)), ['reminders.ics']); // no .tmp left
    fs.mkdirSync(path.join(dir, 'reminders.ics')); // stands in for a file that can't be read
    assert.throws(() => readOrNull(path.join(dir, 'reminders.ics')));
    await assert.rejects(openFiles({ files: folderFiles(dir), Store }));
    fs.rmdirSync(path.join(dir, 'reminders.ics'));
    const got = await openFiles({ files: folderFiles(dir), Store });
    assert.equal(`${got.store.count()} ${got.state} ${got.notes.length}`, '0 null 0');
    // busy for a moment (Windows: another program has it open): tried again
    const rename = fs.renameSync; let busy = 3;
    fs.renameSync = (...a) => { if (busy-- > 0) throw Object.assign(new Error('busy'), { code: 'EPERM' }); return rename(...a); };
    try { writeAtomic(f, 'three', { wait: 1 }); } finally { fs.renameSync = rename; }
    assert.equal(readOrNull(f), 'three');
    fs.renameSync = () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); };
    try { assert.throws(() => writeAtomic(f, 'four', { tries: 2, wait: 1 }), /busy/); } finally { fs.renameSync = rename; }
    assert.equal(readOrNull(f), 'three');
    // a damaged file and its backup, on disk
    fs.mkdirSync(path.join(dir, 'backups'));
    const s = new Store(''); s.upsert({ kind: 'event', summary: 'Kept', date: '2027-01-04', allDay: true });
    fs.writeFileSync(path.join(dir, 'backups', 'reminders-2027-01-03.ics'), s.toString());
    fs.writeFileSync(path.join(dir, 'reminders.ics'), Buffer.alloc(100));
    const r = await openFiles({ files: folderFiles(dir), Store });
    assert.equal(`${r.storeBad} ${r.recovered.store} ${r.store.list()[0].summary}`, 'true true Kept');
    assert.equal(fs.statSync(path.join(dir, 'reminders.ics.unreadable')).size, 100);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- calendar subscriptions
test('reliable 16. a calendar that can\'t be reached is tried again after a while, not every few seconds', async () => {
  const tb = await running();
  const url = 'https://cal.example.com/holidays.ics';
  tb.log.web.set(url, cal('BEGIN:VEVENT', 'UID:h@x', 'DTSTART;VALUE=DATE:20270201', 'SUMMARY:Holiday', 'END:VEVENT'));
  const sub = await tb.call('subs:add', { url });
  tb.log.web.set(url, new Error('The calendar could not be fetched.'));
  const start = tb.now();
  await tb.advance(DAY - MIN);
  const before = tb.log.fetched.length;
  tb.log.emits.length = 0;
  await tb.advance(HOUR); // due after a minute; then 1, 5, 15 and 30 minutes apart
  assert.equal(tb.log.fetched.length - before, 5);
  assert.equal(tb.log.emits.filter((e) => e.ch === 'data:changed').length, 1, 'the windows are drawn again once, for the error');
  await tb.advance(4 * HOUR);
  assert.equal(tb.log.fetched.length - before, 5 + 8);
  assert.match((await tb.call('subs:list'))[0].error, /could not be fetched/);
  assert.equal((await tb.call('subs:range', start, start + 60 * DAY, 'month')).length, 1); // the last good copy
  // back again: fetched, and then on its usual time
  tb.log.web.set(url, cal('BEGIN:VEVENT', 'UID:h@x', 'DTSTART;VALUE=DATE:20270202', 'SUMMARY:Holiday', 'END:VEVENT'));
  await tb.advance(31 * MIN);
  const ok = (await tb.call('subs:list')).find((s) => s.id === sub.id);
  assert.equal(`${ok.error} ${ok.fails}`, ' 0');
  const n = tb.log.fetched.length;
  await tb.advance(23 * HOUR);
  assert.equal(tb.log.fetched.length, n);
});

// ---------------------------------------------------------------- birthdays
test('reliable 17. address books that can\'t be read take no birthday reminders away', async () => {
  const tb = await running();
  const people = [{ id: '1', vcard: 'BEGIN:VCARD\r\nFN:Olivia Martin\r\nBDAY:19900315\r\nEND:VCARD' }, { id: '2', vcard: 'BEGIN:VCARD\r\nFN:Liam Chen\r\nBDAY:19850702\r\nEND:VCARD' }];
  await tb.call('contacts:sync', people, true);
  const o = await tb.call('data:get', 'contact-1@reminderfoxagain');
  await tb.call('data:save', { ...o, alarm: { minutes: 3780 }, notes: 'Likes books' });
  assert.deepEqual(await tb.call('contacts:sync', [], true), { added: 0, updated: 0, removed: 0 });
  await tb.call('contacts:sync', people, true);
  const kept = await tb.call('data:get', 'contact-1@reminderfoxagain');
  assert.equal(`${kept.alarm.minutes} ${kept.notes}`, '3780 Likes books');
  assert.equal((await tb.call('contacts:sync', [people[0]], true)).removed, 1); // one contact gone is still a birthday gone
});

// ---------------------------------------------------------------- edits
const TORONTO = ['BEGIN:VTIMEZONE', 'TZID:America/Toronto', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'TZNAME:EDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'TZNAME:EST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD', 'END:VTIMEZONE'];
const LONDON = ['BEGIN:VTIMEZONE', 'TZID:Europe/London', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0100', 'TZNAME:BST', 'DTSTART:19700329T010000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0000', 'TZNAME:GMT', 'DTSTART:19701025T020000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
const item = (zone, ...lines) => cal(...zone, 'BEGIN:VEVENT', 'UID:a@x', 'DTSTAMP:20260101T000000Z', ...lines, 'SUMMARY:Meeting', 'END:VEVENT');
const starts = (s, from = T(2027, 1, 1), to = T(2028, 1, 1)) => s.occurrences(from, to).map((r) => new Date(r.start).toISOString().slice(0, 16));
const lines = (s, re) => s.toString().replace(/\r\n /g, '').split('\r\n').filter((l) => re.test(l) && !/1970|BYDAY=(2SU|1SU|-1SU)/.test(l));

test('reliable 18. an edit that changes no date leaves every date as it was, whatever the file says about them', () => {
  const cases = {
    'local time': item([], 'DTSTART:20270104T090000', 'DTEND:20270104T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE:20270118T090000'),
    'all day': item([], 'DTSTART;VALUE=DATE:20270104', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;VALUE=DATE:20270118'),
    'a time zone': item(TORONTO, 'DTSTART;TZID=America/Toronto:20270104T090000', 'DTEND;TZID=America/Toronto:20270104T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=America/Toronto:20270118T090000'),
    'another time zone': item(LONDON, 'DTSTART;TZID=Europe/London:20270104T140000', 'DURATION:PT45M', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=Europe/London:20270118T140000'),
    UTC: item([], 'DTSTART:20270104T140000Z', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE:20270118T140000Z'),
    'dates listed one by one': item([], 'DTSTART:20270104T090000', 'RDATE:20270106T090000,20270115T090000,20270203T090000'),
    'weeks that start on Sunday': item([], 'DTSTART;VALUE=DATE:20270105', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,TU;WKST=SU'),
    'until a time in UTC': item([], 'DTSTART:20270104T200000', 'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270209T010000Z'),
    'one date changed': `${item(TORONTO, 'DTSTART;TZID=America/Toronto:20270104T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO').replace('END:VCALENDAR\r\n', '')}${['BEGIN:VEVENT', 'UID:a@x', 'RECURRENCE-ID;TZID=America/Toronto:20270118T090000', 'DTSTART;TZID=America/Toronto:20270119T140000', 'SUMMARY:Moved', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')}`,
  };
  for (const [name, text] of Object.entries(cases)) {
    const s = new Store(text);
    const was = starts(s);
    const dated = lines(s, /^(DTSTART|DTEND|DURATION|RRULE|EXDATE|RDATE|RECURRENCE-ID)/);
    s.upsert({ ...s.get('a@x'), summary: 'Meeting with Leo', notes: 'Room 3', important: true });
    s.upsert({ ...s.get('a@x'), untilDone: true });
    assert.deepEqual(starts(s), was, name);
    assert.deepEqual(starts(new Store(s.toString())), was, `${name}, saved and read again`);
    assert.deepEqual(lines(s, /^(DTSTART|DTEND|DURATION|RRULE|EXDATE|RDATE|RECURRENCE-ID)/), dated, name);
  }
});

test('reliable 19. a new time keeps the time zone, and the deleted and changed dates', () => {
  // half an hour later, in the time zone the item has: 9:00 in Toronto is 9:30 in Toronto, summer and winter
  const s = new Store(item(TORONTO, 'DTSTART;TZID=America/Toronto:20270104T090000', 'DTEND;TZID=America/Toronto:20270104T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=America/Toronto:20270118T090000'));
  const later = (d, min) => { const x = new Date(T(2000, 1, 1, ...d.time.split(':').map(Number)) + min * MIN); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
  const d = s.get('a@x');
  const was = starts(s).map((x) => new Date(new Date(`${x}Z`).getTime() + 30 * MIN).toISOString().slice(0, 16));
  s.upsert({ ...d, time: later(d, 30) });
  assert.deepEqual(starts(s), was);
  assert.deepEqual(lines(s, /^(DTSTART|EXDATE)/), ['DTSTART;TZID=America/Toronto:20270104T093000', 'EXDATE;TZID=America/Toronto:20270118T093000']);
  // your own reminders: a new time keeps the date you deleted
  const mine = new Store('');
  const uid = mine.upsert({ kind: 'event', summary: 'Piano', date: '2027-01-04', time: '16:15', repeat: { freq: 'WEEKLY', interval: 1, byday: ['MO'], end: 'never' } });
  mine.remove(uid, T(2027, 1, 18, 16, 15));
  mine.upsert({ ...mine.get(uid), time: '17:00' });
  const days = () => mine.occurrences(T(2027, 1, 1), T(2027, 2, 10)).map((r) => `${r.date.slice(5)} ${r.time || 'all day'}`);
  assert.deepEqual(days(), ['01-04 17:00', '01-11 17:00', '01-25 17:00', '02-01 17:00', '02-08 17:00']);
  // all day; then every Tuesday instead of every Monday; then starting a week later: the same week stays deleted
  mine.upsert({ ...mine.get(uid), allDay: true, time: null });
  assert.deepEqual(days(), ['01-04 all day', '01-11 all day', '01-25 all day', '02-01 all day', '02-08 all day']);
  mine.upsert({ ...mine.get(uid), date: '2027-01-05', repeat: { freq: 'WEEKLY', interval: 1, byday: ['TU'], end: 'never' } });
  assert.deepEqual(days(), ['01-05 all day', '01-12 all day', '01-26 all day', '02-02 all day', '02-09 all day']);
  mine.upsert({ ...mine.get(uid), date: '2027-01-12' });
  assert.deepEqual(days(), ['01-12 all day', '01-26 all day', '02-02 all day', '02-09 all day']);
  // a changed date: one whose time was moved keeps its own; one whose words were changed goes along
  const ex = (id, start, sum) => ['BEGIN:VEVENT', 'UID:a@x', `RECURRENCE-ID:${id}`, `DTSTART:${start}`, `SUMMARY:${sum}`, 'END:VEVENT'];
  const t = new Store(cal('BEGIN:VEVENT', 'UID:a@x', 'DTSTART:20270104T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=4', 'SUMMARY:Class', 'END:VEVENT', ...ex('20270111T090000', '20270112T140000', 'Class (Tuesday)'), ...ex('20270118T090000', '20270118T090000', 'Class (exam)')));
  t.upsert({ ...t.get('a@x'), time: '10:00' });
  assert.deepEqual(t.occurrences(T(2027, 1, 1), T(2027, 3, 1)).map((r) => `${r.date.slice(5)} ${r.time} ${r.summary}`), ['01-04 10:00 Class', '01-12 14:00 Class (Tuesday)', '01-18 10:00 Class (exam)', '01-25 10:00 Class']);
  // a repeat taken away takes its deleted dates with it
  mine.upsert({ ...mine.get(uid), repeat: null });
  assert.deepEqual(lines(mine, /^(EXDATE|RRULE|RDATE)/), []);
});

test('reliable 20. dates an edit before 0.9.6 brought back are deleted again', () => {
  // what 0.9.5.2 left: the start without its time zone, the deleted date still with it
  const zoned = new Store(item(TORONTO, 'DTSTART;TZID=America/Toronto:20270104T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=America/Toronto:20270118T090000'));
  const local = zoned.get('a@x').time.replace(':', '');
  const day = zoned.get('a@x').date.replace(/-/g, '');
  const s = new Store(item(TORONTO, `DTSTART:${day}T${local}00`, 'RRULE:FREQ=WEEKLY', 'EXDATE;TZID=America/Toronto:20270118T090000'));
  assert.equal(starts(s, T(2027, 1, 1), T(2027, 2, 10)).length, starts(zoned, T(2027, 1, 1), T(2027, 2, 10)).length);
  // and what other programs write: a day for a timed item, a time for an all-day one, a bare time beside a time zone
  const gone = (text) => { const o = new Store(text).occurrences(T(2027, 1, 14), T(2027, 1, 22)); return o.length === 0; };
  assert.ok(gone(item([], 'DTSTART:20270104T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;VALUE=DATE:20270118')));
  assert.ok(gone(item([], 'DTSTART;VALUE=DATE:20270104', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE:20270118T000000')));
  assert.ok(gone(item(TORONTO, 'DTSTART;TZID=America/Toronto:20270104T120000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE:20270118T120000')));
});

test('reliable 21. a priority the star doesn\'t show is kept, and a repeat ends on the day chosen in any time zone', () => {
  for (const p of [2, 3, 5, 9]) {
    const s = new Store(item([], 'DTSTART:20270104T090000', `PRIORITY:${p}`));
    s.upsert({ ...s.get('a@x'), summary: 'x' });
    assert.deepEqual(lines(s, /^PRIORITY/), [`PRIORITY:${p}`]);
    s.upsert({ ...s.get('a@x'), important: !(p <= 4) });
    assert.deepEqual(lines(s, /^PRIORITY/), p <= 4 ? [] : ['PRIORITY:1']);
  }
  const s = new Store(item(LONDON, 'DTSTART;TZID=Europe/London:20270104T230000', 'RRULE:FREQ=DAILY'));
  const first = s.get('a@x').date; const last = new Date(T(...first.split('-').map(Number)) + 4 * DAY + 12 * HOUR);
  const until = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  s.upsert({ ...s.get('a@x'), repeat: { freq: 'DAILY', interval: 1, end: 'until', until } });
  const list = s.occurrences(T(2027, 1, 1), T(2027, 3, 1));
  assert.equal(`${list.length} ${list.at(-1).date}`, `5 ${until}`);
  assert.equal(s.get('a@x').repeat.until, until);
});
