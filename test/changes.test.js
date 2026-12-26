'use strict';
// 0.9.8: a repeat on the last day of the month, one date of a repeat changed on its own, several alarms for one
// reminder, undo, settings in the backups, and alarms for calendars you subscribe to. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { Store, dayKey, timeKey } = require('../src/core/store');
const { fakeThunderbird } = require('./fake-host');
const { DEFAULT_SETTINGS } = require('../src/host/core');
const { addSettings, readSettings } = require('../src/core/settingsfile');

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

// ---------------------------------------------------------------- settings in the backups you make yourself
const TEAM = cal('X-WR-CALNAME:Team', event('match', 'DTSTART:20261024T100000', 'DTEND:20261024T110000'));
async function withSettings() {
  const tb = fakeThunderbird(); // Oct 20, 2026, 9:00
  await tb.host.start();
  tb.log.web.set('https://cal.example.com/team.ics', TEAM);
  await tb.call('data:save', { kind: 'event', summary: 'Keep me', date: '2026-10-22', allDay: true });
  const sub = await tb.call('subs:add', { url: 'https://cal.example.com/team.ics' });
  await tb.call('subs:update', sub.id, { name: 'The team', color: '#123456', refreshHours: 6, showList: false });
  await tb.call('data:complete', `sub:${sub.id}:match`, true, T(2026, 10, 24, 10));
  await tb.call('settings:set', { lists: ['Groceries', 'Gift ideas'], categories: ['Travel'], theme: 'custom:t1', customThemes: [{ id: 't1', name: 'Moss', bg: '#f0fff0', surface: '#ffffff', ink: '#102010', accent: '#2e7d32', star: '#8b3fc9', itPast: '#777777' }],
    views: [{ name: 'Birthdays', criteria: [{ field: 'categories', value: 'Birthday' }], date: { from: { n: 0, unit: 'D' }, to: { n: 1, unit: 'Y' } }, includeTodos: false }],
    weekStart: 1, defaultAlarm: 30, pastRepeatDays: 365, remColumnsHidden: ['cat'], startWithWindows: false, timeFormat: '24', tbTagEmails: false });
  return { tb, sub };
}
const chosen = (m) => { const x = m.settings; return JSON.stringify([m.todoLists, m.categories, x.theme, x.customThemes, x.views, x.weekStart, x.defaultAlarm, x.pastRepeatDays, x.remColumnsHidden, x.timeFormat, x.tbTagEmails]); };

test('backups 1. a backup made by you holds the settings, empty lists, saved filters and subscriptions', async () => {
  const { tb, sub } = await withSettings();
  const was = chosen(await tb.call('data:meta'));
  const file = await tb.call('backup:now');
  assert.equal((await tb.call('backup:list')).find((b) => b.path === file).settings, true);
  // everything changes, and the subscription goes
  await tb.call('settings:set', { lists: ['Other'], categories: [], theme: 'dark', customThemes: [], views: [], weekStart: 0, defaultAlarm: null, pastRepeatDays: 'all', remColumnsHidden: [], startWithWindows: true, timeFormat: '', tbTagEmails: true });
  await tb.call('subs:remove', sub.id);
  await tb.call('data:save', { kind: 'event', summary: 'Added later', date: '2026-10-23', allDay: true });
  // only the reminders: the settings stay as they are
  let r = await tb.call('backup:restore', file);
  assert.deepEqual([(await tb.call('data:all')).map((d) => d.summary), (await tb.call('data:meta')).settings.theme], [['Keep me'], 'dark']);
  // with the settings
  r = await tb.call('backup:restore', file, { settings: true });
  await tb.settle();
  assert.equal(chosen(await tb.call('data:meta')), was);
  const m = await tb.call('data:meta');
  assert.deepEqual([m.todoLists, m.settings.views[0].name, m.settings.startWithWindows], [["To-Do's", 'Groceries', 'Gift ideas'], 'Birthdays', true]); // (starting with Windows belongs to the computer)
  // the subscription is back, fetched again, with what was ticked in it
  const [s] = await tb.call('subs:list');
  assert.deepEqual([s.id, s.name, s.color, s.refreshHours, s.showList, s.error, s.count, s.updated === tb.now()], [sub.id, 'The team', '#123456', 6, false, '', 1, true]);
  assert.deepEqual((await tb.call('subs:range', T(2026, 10, 20), T(2026, 11, 1), 'month')).map((x) => `${x.summary} ${x.completed}`), ['match true']);
  // what there was before is saved first, with its settings: a restore can be undone whole
  await tb.call('backup:restore', `backups/${r.safety}`, { settings: true });
  assert.equal((await tb.call('data:meta')).settings.theme, 'dark');
});

test('backups 2. another computer: a picked backup brings the settings; the language is left to the window', async () => {
  const { tb } = await withSettings();
  await tb.call('settings:set', { language: 'de' });
  await tb.advance(1000);
  const { text } = await tb.call('backup:text', await tb.call('backup:now'));
  const other = fakeThunderbird();
  await other.host.start();
  other.log.web.set('https://cal.example.com/team.ics', new Error('Not allowed yet.'));
  const [tok] = await other.call('upload', [{ name: 'ReminderFoxAgain-backup.ics', text }]);
  assert.deepEqual([(await other.call('backup:describe', tok)).settings, (await other.call('backup:describe', tok)).items], [true, 1]);
  const r = await other.call('backup:restore', tok, { settings: true });
  await other.settle();
  assert.equal(chosen(await other.call('data:meta')), chosen(await tb.call('data:meta')));
  assert.deepEqual([r.language, (await other.call('data:meta')).settings.language], ['de', '']);
  // its calendar could not be fetched: it says so and is tried again
  const [s] = await other.call('subs:list');
  assert.match(s.error, /Not allowed yet/);
  other.log.web.set('https://cal.example.com/team.ics', TEAM);
  await other.advance(2 * 60000); await other.settle();
  assert.deepEqual([(await other.call('subs:list'))[0].error, (await other.call('subs:list'))[0].count], ['', 1]);
  // the settings never get into the reminders file, an export or an import
  await other.host.flush();
  assert.doesNotMatch(other.files.get('reminders.ics').text, /SETTINGS/);
  assert.doesNotMatch((await tb.call('ics:exportText', { kind: 'all' })).text, /SETTINGS/);
  await other.call('settings:set', { lists: [] });
  await other.call('ics:importPaths', [tok], { mode: 'replace' });
  assert.deepEqual([(await other.call('data:meta')).settings.lists, (await other.call('data:meta')).count], [[], 1]);
  await other.host.flush();
  assert.doesNotMatch(other.files.get('reminders.ics').text, /SETTINGS/);
});

test('backups 3. what a file says about settings is checked: a strange or damaged one can do no harm', () => {
  const read = (o) => { const s = new Store(''); s.root.addPropertyWithValue('x-reminderfoxagain-settings', typeof o === 'string' ? o : JSON.stringify(o)); return readSettings(reread(s), DEFAULT_SETTINGS); };
  assert.equal(readSettings(new Store(cal(event('a', 'DTSTART:20261024T100000'))), DEFAULT_SETTINGS), null);
  for (const bad of ['{"v":1,"settings":{', 'null', '[]', '"x"', '{"v":1}']) assert.equal(read(bad), null, bad);
  const r = read({ v: 1, settings: { theme: 5, weekStart: 'x', textSize: null, sidePanel: 'yes', lists: ['Fine', 'a,b', '', 7, 'Fine'], categories: 'x', views: [null, { name: '' }, { name: 'V', criteria: [{ field: 'evil', value: 3 }], date: { from: 1 } }],
    startWithWindows: false, soundFile: '../../secret', somethingElse: { a: 1 }, __proto__: { x: 1 }, customThemes: [{ id: '../x', name: 'n' }, { id: 'ok', name: 'Fine', bg: 'red', accent: '#ABCDEF' }],
    subscriptions: [{ id: '../../evil', url: 'https://cal.example.com/a.ics', name: 'A' }, { id: 'b1', url: 'file:///etc/passwd', name: 'B' }, { id: 'c1', url: 'webcal://cal.example.com/c.ics', name: 'C', color: 'url(x)', refreshHours: 0.001 }] },
  ticks: { c1: { 'x|2026-10-24': 5, 'y|2026-10-25': 'z' }, zz: { 'x|2026-10-24': 5 } } });
  assert.deepEqual(r.settings, { lists: ['Fine'], views: [{ name: 'V', criteria: [], date: null, includeTodos: false }], customThemes: [{ id: 'ok', name: 'Fine', accent: '#abcdef' }],
    subscriptions: [{ id: 'c1', url: 'https://cal.example.com/c.ics', name: 'C', color: '#2e7d32', refreshHours: 24, showList: true, showMonth: true, autoDone: false, alarm: null }] });
  assert.deepEqual(r.ticks, { c1: { 'x|2026-10-24': 5 } });
  // and what is written is read back the same, whatever is typed
  const s = new Store(''); const names = ['BEGIN:VCALENDAR', 'x'.repeat(200), '   many      spaces   here'.repeat(6).trim(), 'Größe 🦊 “q” \\ ; : = "', 'line\u2028sep'];
  addSettings(s, { settings: { ...DEFAULT_SETTINGS, lists: names, startWithWindows: false }, subsDone: {} });
  assert.deepEqual(readSettings(reread(s), DEFAULT_SETTINGS).settings.lists, names.filter((n) => !/[,:]/.test(n)));
  assert.equal('startWithWindows' in readSettings(reread(s), DEFAULT_SETTINGS).settings, false);
});

// ---------------------------------------------------------------- several alarms for one reminder
const rings = (s, from, to, uid) => s.alarms(from, to).filter((a) => !uid || a.uid === uid).map((a) => when(a.at));
test('alarms 1. several alarms are read, changed, added and taken away one by one', () => {
  const s = new Store('');
  const uid = s.upsert({ kind: 'event', summary: 'Flight', date: '2026-11-20', time: '14:00', allDay: false, alarms: [{ minutes: 1440 }, { minutes: 180 }, { minutes: 30 }] });
  assert.deepEqual(rings(s, T(2026, 11, 1), T(2026, 12, 1)), ['2026-11-19 14:00', '2026-11-20 11:00', '2026-11-20 13:30']);
  let d = reread(s).get(uid);
  assert.deepEqual([d.alarms, d.alarm], [[{ minutes: 1440 }, { minutes: 180 }, { minutes: 30 }], { minutes: 1440 }]);
  s.upsert({ ...d, alarms: [{ minutes: 180 }, { minutes: 15 }] });
  d = s.get(uid);
  assert.deepEqual(d.alarms.map((a) => a.minutes).sort((a, b) => b - a), [180, 15]);
  // the same one twice is one; none at all; and a save that says nothing about them leaves them
  s.upsert({ ...s.get(uid), alarms: [{ minutes: 5 }, { minutes: 5 }] });
  assert.equal(line(s, 'BEGIN:VALARM').length, 1);
  const { alarm: a1, alarms: a2, ...rest } = s.get(uid);
  s.upsert({ ...rest, alarm: a1, notes: 'x' });
  assert.deepEqual([s.get(uid).alarms, a2], [[{ minutes: 5 }], [{ minutes: 5 }]]);
  s.upsert({ ...s.get(uid), alarms: [] });
  assert.deepEqual([s.get(uid).alarm, s.get(uid).alarms, line(s, 'BEGIN:VALARM').length], [null, [], 0]);
  assert.equal(s.occurrences(T(2026, 11, 1), T(2026, 12, 1))[0].hasAlarm, false);
});

test('alarms 2. alarms from other programs: those the editor cannot show stay, and can be taken away', () => {
  const file = () => new Store(cal(event('e', 'DTSTART:20261120T140000', 'DTEND:20261120T150000',
    alarm('TRIGGER:-PT15M', 'X-SOUND:ping'), alarm('TRIGGER;RELATED=END:-PT5M'), alarm('TRIGGER;VALUE=DATE-TIME:20261119T200000Z'),
    ['BEGIN:VALARM', 'ACTION:EMAIL', 'SUMMARY:x', 'DESCRIPTION:x', 'ATTENDEE:mailto:leo@example.com', 'TRIGGER:-PT15M', 'END:VALARM'], alarm('TRIGGER:-P1D'))));
  let s = file();
  const d = s.get('e');
  // (two at the same time are one to the editor)
  assert.deepEqual(d.alarms.map((a) => (a.keep ? 'keep' : a.minutes)), [15, 'keep', 'keep', 1440]);
  assert.match(d.alarms[2].text, /^At 2026-11-(19|20) \d\d:\d\d$/);
  const before = s.toString();
  s.upsert({ ...d, notes: 'x' });
  assert.deepEqual(line(s, 'TRIGGER'), line(new Store(before), 'TRIGGER'));
  assert.equal(line(s, 'X-SOUND').length, 1);
  // one the editor cannot show goes, another is added, the rest is as it was
  s.upsert({ ...s.get('e'), alarms: [d.alarms[0], d.alarms[2], { minutes: 60 }] });
  assert.deepEqual(line(s, 'TRIGGER').sort(), ['TRIGGER:-PT15M', 'TRIGGER:-PT15M', 'TRIGGER:-PT1H', 'TRIGGER;VALUE=DATE-TIME:20261119T200000Z']);
  assert.equal(line(s, 'ACTION:EMAIL').length, 1);
  // the first one alone, as before 0.9.8: the others stay
  s = file();
  const { alarms: _none, ...old } = s.get('e');
  s.upsert({ ...old, alarm: { minutes: 45 } });
  assert.deepEqual(s.get('e').alarms.map((a) => (a.keep ? 'keep' : a.minutes)), [45, 'keep', 'keep', 15, 1440]);
  // "no alarm" as Apple's calendar writes it
  s = new Store(cal(event('none', 'DTSTART:20261120T140000', ['BEGIN:VALARM', 'ACTION:NONE', 'TRIGGER;VALUE=DATE-TIME:19760401T005545Z', 'END:VALARM'])));
  assert.deepEqual([s.get('none').alarms, s.occurrences(T(2026, 11, 1), T(2026, 12, 1))[0].hasAlarm], [[], false]);
});

test('alarms 3. they are one card at a time: the next one rings after the first was answered', async () => {
  const tb = fakeThunderbird(new Map(), T(2026, 11, 18, 12), { ticking: 60000 });
  await tb.host.start();
  await tb.call('data:save', { kind: 'event', summary: 'Flight', date: '2026-11-20', time: '14:00', allDay: false, alarms: [{ minutes: 1440 }, { minutes: 30 }] });
  await tb.advance(26 * 3600000 + 60000);
  let on = (await tb.call('alarm:state')).alarms;
  assert.deepEqual(on.map((a) => when(a.at)), ['2026-11-19 14:00']);
  await tb.call('alarm:dismiss', on[0].key);
  assert.equal((await tb.call('alarm:state')).alarms.length, 0);
  await tb.advance(23.5 * 3600000);
  on = (await tb.call('alarm:state')).alarms;
  assert.deepEqual(on.map((a) => `${when(a.at)} ${a.folded.length}`), ['2026-11-20 13:30 0']);
  // nobody answered the first: both are one card
  const t2 = fakeThunderbird(new Map(), T(2026, 11, 18, 12), { ticking: 60000 });
  await t2.host.start();
  await t2.call('data:save', { kind: 'event', summary: 'Flight', date: '2026-11-20', time: '14:00', allDay: false, alarms: [{ minutes: 1440 }, { minutes: 30 }] });
  await t2.advance(50 * 3600000);
  on = (await t2.call('alarm:state')).alarms;
  assert.deepEqual(on.map((a) => `${when(a.at)} ${a.folded.length}`), ['2026-11-20 13:30 1']);
  await t2.call('alarm:dismiss', on[0].key);
  assert.equal((await t2.call('alarm:state')).alarms.length, 0);
});

// ---------------------------------------------------------------- one date of a repeating reminder
const weekly = (more = {}) => ({ kind: 'event', summary: 'Team stand-up', date: '2026-10-05', time: '09:30', endTime: '10:00', allDay: false, notes: 'Room 4', alarms: [{ minutes: 10 }],
  repeat: { freq: 'WEEKLY', interval: 1, byday: ['MO'], end: 'never' }, ...more });
const rows = (s, from, to) => s.occurrences(from, to).map((r) => `${r.date} ${r.time || 'all day'} ${r.summary}`);
const OCT = [T(2026, 10, 1), T(2026, 11, 1)];

test('one date 1. it is shown with its own day, and changed alone', () => {
  const s = new Store('');
  const uid = s.upsert(weekly());
  const occ = T(2026, 10, 19, 9, 30);
  const d = s.get(uid, occ);
  assert.deepEqual([d.date, d.time, d.endTime, d.occ.start, d.occ.changed, d.repeatText], ['2026-10-19', '09:30', '10:00', occ, false, 'Weekly on Mon']);
  assert.equal(s.get(uid).date, '2026-10-05');
  // an hour later, in another room
  assert.equal(s.upsertOne({ ...d, time: '10:30', endTime: '11:00', location: 'Room 7' }, occ), uid);
  assert.deepEqual(rows(s, ...OCT), ['2026-10-05 09:30 Team stand-up', '2026-10-12 09:30 Team stand-up', '2026-10-19 10:30 Team stand-up', '2026-10-26 09:30 Team stand-up']);
  const now = T(2026, 10, 19, 10, 30);
  const one = reread(s).get(uid, now);
  assert.deepEqual([one.time, one.endTime, one.location, one.notes, one.occ.changed, one.alarms], ['10:30', '11:00', 'Room 7', 'Room 4', true, [{ minutes: 10 }]]);
  assert.deepEqual([s.get(uid).location, s.get(uid).time], ['', '09:30']);
  assert.deepEqual(rings(s, T(2026, 10, 18), T(2026, 10, 27)), ['2026-10-19 10:20', '2026-10-26 09:20']);
  // written the way calendar programs do
  assert.deepEqual([line(s, 'RECURRENCE-ID'), line(s, 'BEGIN:VEVENT').length, line(s, 'RRULE').length], [['RECURRENCE-ID:20261019T093000'], 2, 1]);
  // put back as the others: it is no date of its own any more
  s.upsertOne({ ...s.get(uid, now), time: '09:30', endTime: '10:00', location: '' }, now);
  assert.deepEqual([line(s, 'BEGIN:VEVENT').length, line(s, 'RECURRENCE-ID').length], [1, 0]);
  // deleted: only that one
  s.upsertOne({ ...s.get(uid, occ), summary: 'Kick-off' }, occ);
  s.remove(uid, occ);
  assert.deepEqual(rows(s, ...OCT), ['2026-10-05 09:30 Team stand-up', '2026-10-12 09:30 Team stand-up', '2026-10-26 09:30 Team stand-up']);
});

test('one date 2. moved to another day, also far away: every list has it once, in its place, and the others stay', () => {
  const s = new Store('');
  const uid = s.upsert(weekly());
  const move = (from, to) => { s.upsertOne({ ...s.get(uid, from), date: to }, from); };
  move(T(2026, 10, 12, 9, 30), '2026-11-24'); // past the end of the month looked at
  assert.deepEqual(dates(s, ...OCT), ['2026-10-05 09:30', '2026-10-19 09:30', '2026-10-26 09:30']);
  assert.deepEqual(dates(s, T(2026, 11, 1), T(2026, 12, 1)), ['2026-11-02 09:30', '2026-11-09 09:30', '2026-11-16 09:30', '2026-11-23 09:30', '2026-11-24 09:30', '2026-11-30 09:30']);
  move(T(2026, 12, 14, 9, 30), '2026-10-07'); // before others of the series
  assert.deepEqual(dates(s, ...OCT), ['2026-10-05 09:30', '2026-10-07 09:30', '2026-10-19 09:30', '2026-10-26 09:30']);
  assert.deepEqual(s.nextOccurrences(T(2026, 10, 6), { count: 3 }).map((r) => r.date), ['2026-10-07', '2026-10-19', '2026-10-26']);
  assert.deepEqual(rings(s, T(2026, 10, 1), T(2026, 12, 20)).map((x) => x.slice(5, 10)), ['10-05', '10-07', '10-19', '10-26', '11-02', '11-09', '11-16', '11-23', '11-24', '11-30', '12-07']);
  assert.deepEqual(s.completedHistory(T(2026, 10, 20), { since: null }).map((r) => r.date), ['2026-10-05', '2026-10-07', '2026-10-19']);
  // each can be found again by where it is now, and deleted
  for (const [at, left] of [[T(2026, 10, 7, 9, 30), 3], [T(2026, 10, 26, 9, 30), 2]]) { assert.equal(s.get(uid, at).occ.start, at); s.remove(uid, at); assert.equal(dates(s, ...OCT).length, left); }
  s.remove(uid, T(2026, 11, 24, 9, 30));
  assert.deepEqual(dates(s, T(2026, 11, 20), T(2026, 12, 20)), ['2026-11-23 09:30', '2026-11-30 09:30', '2026-12-07 09:30']);
  assert.deepEqual(dates(reread(s), T(2026, 11, 20), T(2026, 12, 20)), dates(s, T(2026, 11, 20), T(2026, 12, 20)));
});

test('one date 3. a tick goes with the date it belongs to', () => {
  const s = new Store(''); s.clock = () => T(2026, 10, 20, 12);
  const uid = s.upsert(weekly());
  const done = () => s.occurrences(...OCT).filter((r) => r.completed).map((r) => r.date);
  for (const day of [5, 12]) s.setCompleted(uid, true, T(2026, 10, day, 9, 30));
  s.upsertOne({ ...s.get(uid, T(2026, 10, 12, 9, 30)), date: '2026-10-14' }, T(2026, 10, 12, 9, 30));
  assert.deepEqual(done(), ['2026-10-05', '2026-10-14']);
  // one that is not done, moved before the ones that are: still not done
  s.upsertOne({ ...s.get(uid, T(2026, 10, 19, 9, 30)), date: '2026-10-08' }, T(2026, 10, 19, 9, 30));
  assert.deepEqual(done(), ['2026-10-05', '2026-10-14']);
  s.setCompleted(uid, true, T(2026, 10, 8, 9, 30));
  assert.deepEqual(done(), ['2026-10-05', '2026-10-08', '2026-10-14']);
  assert.deepEqual(reread(s).occurrences(...OCT).map((r) => `${r.date} ${r.completed}`), ['2026-10-05 true', '2026-10-08 true', '2026-10-14 true', '2026-10-26 false']);
});

test('one date 4. alarms: none for one date, others for another, and as the series again', () => {
  const s = new Store('');
  const uid = s.upsert(weekly());
  const [a, b] = [T(2026, 10, 12, 9, 30), T(2026, 10, 19, 9, 30)];
  s.upsertOne({ ...s.get(uid, a), alarms: [] }, a);
  s.upsertOne({ ...s.get(uid, b), alarms: [{ minutes: 60 }, { minutes: 5 }] }, b);
  assert.deepEqual(rings(s, ...OCT), ['2026-10-05 09:20', '2026-10-19 08:30', '2026-10-19 09:25', '2026-10-26 09:20']);
  assert.deepEqual([s.get(uid, a).alarms, s.get(uid, b).alarms, s.get(uid).alarms], [[], [{ minutes: 60 }, { minutes: 5 }], [{ minutes: 10 }]]);
  assert.deepEqual(s.occurrences(...OCT).map((r) => r.hasAlarm), [true, false, true, true]);
  assert.deepEqual(rings(reread(s), ...OCT), rings(s, ...OCT));
  s.upsertOne({ ...s.get(uid, a), alarms: [{ minutes: 10 }] }, a);
  assert.deepEqual([line(s, 'RECURRENCE-ID').length, rings(s, T(2026, 10, 12), T(2026, 10, 13))], [1, ['2026-10-12 09:20']]);
  // a changed date from a file without alarms of its own rings as the series does, and shows so
  const f = new Store(cal(event('x', 'DTSTART:20261005T093000', 'RRULE:FREQ=WEEKLY', alarm('TRIGGER:-PT10M')), event('x', 'RECURRENCE-ID:20261012T093000', 'DTSTART:20261012T110000')));
  assert.deepEqual([f.get('x', T(2026, 10, 12, 11)).alarms, f.occurrences(T(2026, 10, 12), T(2026, 10, 13))[0].hasAlarm], [[{ minutes: 10 }], true]);
});

test('one date 5. all of them, from the one shown: the changes go to every date', () => {
  const s = new Store('');
  const uid = s.upsert(weekly({ endDate: null }));
  const own = T(2026, 10, 12, 9, 30);
  s.upsertOne({ ...s.get(uid, own), time: '11:00', endTime: '11:30' }, own); // the 12th is at 11 this once
  s.remove(uid, T(2026, 10, 26, 9, 30));
  const occ = T(2026, 10, 19, 9, 30);
  // only what was changed on it: its title and its notes; its day is not the first day of the series
  s.upsertAll({ ...s.get(uid, occ), summary: 'Stand-up', notes: 'Room 5' }, occ);
  assert.deepEqual([s.get(uid).date, s.get(uid).summary, s.get(uid).notes], ['2026-10-05', 'Stand-up', 'Room 5']);
  assert.deepEqual(rows(s, ...OCT), ['2026-10-05 09:30 Stand-up', '2026-10-12 11:00 Stand-up', '2026-10-19 09:30 Stand-up']); // the changed date too, at its own time
  // another time for all: the one changed on its own keeps its own
  s.upsertAll({ ...s.get(uid, occ), time: '09:00', endTime: '09:30', alarms: [{ minutes: 5 }] }, occ);
  assert.deepEqual(rows(s, ...OCT), ['2026-10-05 09:00 Stand-up', '2026-10-12 11:00 Stand-up', '2026-10-19 09:00 Stand-up']);
  assert.deepEqual(rings(s, ...OCT), ['2026-10-05 08:55', '2026-10-12 10:55', '2026-10-19 08:55']);
  // a day later for all: Tuesdays, with the deleted one
  s.upsertAll({ ...s.get(uid, T(2026, 10, 19, 9)), date: '2026-10-20' }, T(2026, 10, 19, 9));
  assert.deepEqual([s.get(uid).repeatText, dates(s, T(2026, 10, 1), T(2026, 11, 12))], ['Weekly on Tue', ['2026-10-06 09:00', '2026-10-12 11:00', '2026-10-20 09:00', '2026-11-03 09:00', '2026-11-10 09:00']]);
  // from the date changed on its own: what is changed there goes to all, its own time stays unless that was changed
  const at11 = T(2026, 10, 12, 11);
  s.upsertAll({ ...s.get(uid, at11), location: 'Online' }, at11);
  assert.deepEqual([s.get(uid).location, s.get(uid, at11).location, s.get(uid).time, s.get(uid, at11).time], ['Online', 'Online', '09:00', '11:00']);
});

test('one date 6. all of them, for the other kinds of repeat, all-day and with a time zone', () => {
  const s = new Store('');
  const add = (date, repeat, more = {}) => s.upsert({ kind: 'event', summary: 'x', date, allDay: true, repeat: { interval: 1, end: 'never', ...repeat }, ...more });
  const shift = (uid, from, to) => { const occ = new Date(`${from}T00:00`).getTime(); s.upsertAll({ ...s.get(uid, occ), date: to }, occ); return `${s.get(uid).date} ${s.get(uid).repeatText}`; };
  assert.equal(shift(add('2026-01-13', { freq: 'MONTHLY', mode: 'weekday', nth: 2, wd: 'TU' }), '2026-10-13', '2026-10-14'), '2026-01-14 Monthly on the 2nd Wed');
  assert.equal(shift(add('2026-01-15', { freq: 'MONTHLY', mode: 'date' }), '2026-10-15', '2026-10-17'), '2026-01-17 Monthly on day 17');
  assert.equal(shift(add('2026-01-31', { freq: 'MONTHLY', mode: 'lastday' }), '2026-09-30', '2026-09-28'), '2026-01-29 Monthly on day 29');
  assert.equal(shift(add('2026-01-05', { freq: 'WEEKLY', byday: ['MO', 'TH'] }), '2026-10-08', '2026-10-09'), '2026-01-06 Weekly on Tue, Fri');
  assert.equal(shift(add('2026-01-05', { freq: 'WEEKLY', byday: ['MO'], end: 'until', until: '2026-10-19' }), '2026-10-12', '2026-10-13'), '2026-01-06 Weekly on Tue, until 2026-10-20');
  assert.equal(shift(add('2020-10-17', { freq: 'YEARLY', mode: 'date' }), '2026-10-17', '2026-10-16'), '2020-10-16 Yearly on Oct 16');
  assert.equal(shift(add('2026-10-01', { freq: 'DAILY' }), '2026-10-17', '2026-10-17'), '2026-10-01 Daily');
  // a day longer, for all
  const trip = add('2026-10-02', { freq: 'WEEKLY', byday: ['FR'] }, { endDate: '2026-10-03' });
  const fri = T(2026, 10, 16);
  assert.equal(s.get(trip, fri).endDate, '2026-10-17');
  s.upsertAll({ ...s.get(trip, fri), endDate: '2026-10-18' }, fri);
  assert.deepEqual([s.get(trip).date, s.get(trip).endDate], ['2026-10-02', '2026-10-04']);
  // a series in another time zone stays in it, one date changed or all
  const z = new Store(cal(event('z', 'DTSTART;TZID=Europe/Paris:20261005T150000', 'DTEND;TZID=Europe/Paris:20261005T160000', 'RRULE:FREQ=WEEKLY')));
  const d = z.occurrences(T(2026, 10, 12), T(2026, 10, 14))[0];
  z.upsertOne({ ...z.get('z', d.start), location: 'Lyon' }, d.start);
  assert.deepEqual([line(z, 'RECURRENCE-ID'), line(z, 'DTSTART').slice(-1)], [['RECURRENCE-ID;TZID=Europe/Paris:20261012T150000'], ['DTSTART;TZID=Europe/Paris:20261012T150000']]);
  assert.deepEqual(reread(z).occurrences(T(2026, 10, 1), T(2026, 10, 21)).map((r) => r.location), ['', 'Lyon', '']);
});

test('one date 7. what belongs to the whole series, and what has no single dates', () => {
  const s = new Store(''); s.clock = () => T(2026, 10, 20, 12);
  const uid = s.upsert(weekly());
  const occ = T(2026, 10, 26, 9, 30);
  s.upsertOne({ ...s.get(uid, occ), untilDone: true, important: true }, occ); // "remind me daily until completed" is for all of them
  assert.deepEqual([s.get(uid).untilDone, s.get(uid).important, s.get(uid, occ).important, line(s, 'X-REMINDERFOX-REMIND').length], [true, false, true, 1]);
  assert.throws(() => s.upsertOne({ ...s.get(uid, occ) }, T(2026, 10, 27, 9, 30)), /no longer exists/);
  // a list item, and a reminder that does not repeat, have no single dates: they are changed whole
  const t = s.upsert({ kind: 'todo', summary: 'Water the plants', date: '2026-10-21', allDay: true, repeat: { freq: 'WEEKLY', interval: 1, end: 'never' } });
  assert.equal(s.get(t, T(2026, 10, 21)).occ, undefined);
  s.upsertAll({ ...s.get(t, T(2026, 10, 21)), notes: 'all' }, T(2026, 10, 21));
  assert.equal(s.get(t).notes, 'all');
  // made into a list item from one of its dates: due on that date
  s.upsertAll({ ...s.get(uid, occ), kind: 'todo', list: null }, occ);
  assert.deepEqual([s.get(uid).kind, s.get(uid).date, s.get(uid).repeatText, line(s, 'RECURRENCE-ID').length], ['todo', '2026-10-26', 'Weekly on Mon', 0]);
  // dates listed one by one
  const l = new Store(cal(event('l', 'DTSTART:20261005T090000', 'RDATE:20261012T090000,20261019T090000')));
  assert.equal(l.get('l').repeating, true);
  l.upsertOne({ ...l.get('l', T(2026, 10, 12, 9)), time: '10:00' }, T(2026, 10, 12, 9));
  assert.deepEqual(dates(l, ...OCT), ['2026-10-05 09:00', '2026-10-12 10:00', '2026-10-19 09:00']);
});

test('one date 8. many made-up series with dates changed, moved and deleted, counted another way', () => {
  let seed = 98; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const key = (d) => dayKey(new Date(d));
  for (let round = 0; round < 60; round++) {
    const s = new Store(''); s.clock = () => T(2026, 6, 1, 12);
    const allDay = rnd(2) === 0; const time = allDay ? null : '09:30';
    const rep = [{ freq: 'DAILY', interval: 1 + rnd(3) }, { freq: 'WEEKLY', interval: 1 + rnd(2), byday: ['MO', 'WE'] }, { freq: 'WEEKLY', interval: 1 }, { freq: 'MONTHLY', interval: 1, mode: 'date' }][rnd(4)];
    const uid = s.upsert({ kind: 'event', summary: 'x', date: '2026-01-05', time, allDay, repeat: { ...rep, end: rnd(3) ? 'never' : 'count', count: 30 }, alarms: rnd(2) ? [{ minutes: allDay ? -540 : 15 }] : [] });
    const [from, to] = [T(2026, 1, 1), T(2026, 9, 1)];
    // the other way: a plain list of days, changed alongside
    let want = s.occurrences(from, T(2027, 6, 1)).map((r) => ({ day: r.date, title: 'x' }));
    for (let n = 0; n < 12; n++) {
      const shown = want.filter((w) => want.filter((v) => v.day === w.day).length === 1 && w.day < '2026-09-01'); // (two on one day are told apart by nothing)
      if (!shown.length) break;
      const w = shown[rnd(shown.length)]; const occ = new Date(`${w.day}T${time || '00:00'}`).getTime();
      const what = rnd(3);
      if (what === 0) { s.remove(uid, occ); want = want.filter((v) => v !== w); continue; }
      const d = s.get(uid, occ);
      assert.equal(d.occ && d.occ.start, occ, `round ${round}: ${w.day} is not found`);
      if (what === 1) { w.title = `t${n}`; s.upsertOne({ ...d, summary: w.title }, occ); continue; }
      w.day = key(occ + (rnd(80) - 40) * DAY + 6 * 3600000);
      s.upsertOne({ ...d, date: w.day }, occ);
    }
    const seen = want.filter((w) => w.day >= '2026-01-01' && w.day < '2026-09-01');
    const expected = seen.map((w) => `${w.day} ${w.title}`).sort();
    const got = (st) => st.occurrences(from, to).map((r) => `${r.date} ${r.summary}`).sort();
    assert.deepEqual(got(s), expected, `round ${round}`);
    assert.deepEqual(got(reread(s)), expected, `round ${round}, read again`);
    if (s.get(uid).alarms.length) assert.equal(s.alarms(from - DAY, to - 1).filter((a) => a.start < to && a.start >= from).length, new Set(seen.map((w) => w.day)).size, `round ${round}, alarms`);
  }
});

test('one date 9. an import takes the newer copy, a copy and a move to another file keep the changed dates', () => {
  const s = new Store(''); let clock = T(2026, 10, 1, 8); s.clock = () => clock;
  const uid = s.upsert(weekly());
  const old = s.toString();
  clock += 60000;
  const occ = T(2026, 10, 19, 9, 30);
  s.upsertOne({ ...s.get(uid, occ), time: '10:30', endTime: '11:00' }, occ);
  const now = dates(s, ...OCT);
  assert.deepEqual([s.import(old), dates(s, ...OCT)], [{ added: 0, updated: 0, skipped: 1 }, now]);
  const other = new Store(old);
  assert.deepEqual([other.import(s.toString()), dates(other, ...OCT)], [{ added: 0, updated: 1, skipped: 0 }, now]);
  const copy = s.duplicate(uid, { suffix: ' (copy)' });
  assert.deepEqual(dates(s, ...OCT, copy), now);
  const third = new Store(''); third.insert(s.extract(uid), null);
  assert.deepEqual(dates(third, ...OCT), now);
  assert.deepEqual(dates(new Store(third.export()), ...OCT), now);
});

test('one date 10. a file with a change to this and all later dates keeps every date', () => {
  const text = cal(event('class', 'DTSTART:20261005T090000', 'DTEND:20261005T100000', 'RRULE:FREQ=WEEKLY', 'LOCATION:Room 1', alarm('TRIGGER:-PT15M')),
    event('class', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261019T090000', 'DTSTART:20261020T110000', 'DTEND:20261020T120000', 'LOCATION:Room 2'),
    event('class', 'RECURRENCE-ID:20261102T090000', 'DTSTART:20261104T150000', 'DTEND:20261104T160000', 'LOCATION:Room 3'));
  const s = new Store(text);
  const all = () => s.occurrences(T(2026, 10, 1), T(2026, 11, 30)).map((r) => `${when(r.start)} ${r.location}`);
  const later = ['2026-11-04 15:00 Room 3', '2026-11-10 11:00 Room 2', '2026-11-17 11:00 Room 2', '2026-11-24 11:00 Room 2'];
  assert.deepEqual(all(), ['2026-10-05 09:00 Room 1', '2026-10-12 09:00 Room 1', '2026-10-20 11:00 Room 2', '2026-10-27 11:00 Room 2', ...later]);
  assert.deepEqual(rings(s, T(2026, 10, 18), T(2026, 11, 12)), ['2026-10-20 10:45', '2026-10-27 10:45', '2026-11-04 14:45', '2026-11-10 10:45']);
  // a date that is one of those has no change of its own: the reminder is given whole, as before; the others can be changed alone
  for (const at of [T(2026, 10, 20, 11), T(2026, 10, 27, 11), T(2026, 11, 10, 11)]) assert.equal(s.get('class', at).occ, undefined);
  s.upsertOne({ ...s.get('class', T(2026, 10, 12, 9)), location: 'Room 9' }, T(2026, 10, 12, 9));
  s.upsertOne({ ...s.get('class', T(2026, 11, 4, 15)), time: '16:00', endTime: '17:00' }, T(2026, 11, 4, 15));
  later[0] = '2026-11-04 16:00 Room 3';
  assert.deepEqual(all(), ['2026-10-05 09:00 Room 1', '2026-10-12 09:00 Room 9', '2026-10-20 11:00 Room 2', '2026-10-27 11:00 Room 2', ...later]);
  assert.deepEqual(reread(s).occurrences(T(2026, 10, 1), T(2026, 11, 30)).map((r) => `${when(r.start)} ${r.location}`), all());
});

test('one date 11. a date moved onto another one: the moved one is meant when it is opened, changed or deleted', () => {
  const s = new Store('');
  const uid = s.upsert(weekly({ alarms: [] }));
  s.upsertOne({ ...s.get(uid, T(2026, 10, 12, 9, 30)), date: '2026-10-19', summary: 'Moved here' }, T(2026, 10, 12, 9, 30));
  assert.deepEqual(rows(s, ...OCT), ['2026-10-05 09:30 Team stand-up', '2026-10-19 09:30 Moved here', '2026-10-19 09:30 Team stand-up', '2026-10-26 09:30 Team stand-up']);
  const at = T(2026, 10, 19, 9, 30);
  assert.equal(s.get(uid, at).summary, 'Moved here');
  s.upsertOne({ ...s.get(uid, at), notes: 'Bring the plan' }, at);
  assert.equal(s.get(uid, at).notes, 'Bring the plan');
  assert.equal(s.remove(uid, at), 'occurrence');
  assert.deepEqual(rows(s, ...OCT), ['2026-10-05 09:30 Team stand-up', '2026-10-19 09:30 Team stand-up', '2026-10-26 09:30 Team stand-up']);
  assert.equal(s.get(uid, at).summary, 'Team stand-up');
});

test('one date 12. the first of "this and all later" dates is deleted: the later ones keep their change', () => {
  const s = new Store(cal(event('class', 'DTSTART:20261005T090000', 'DTEND:20261005T100000', 'RRULE:FREQ=WEEKLY'),
    event('class', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261019T090000', 'DTSTART:20261019T110000', 'DTEND:20261019T120000', 'LOCATION:Room 2')));
  s.remove('class', T(2026, 10, 19, 11));
  assert.deepEqual(reread(s).occurrences(T(2026, 10, 1), T(2026, 11, 10)).map((r) => `${when(r.start)} ${r.location}`),
    ['2026-10-05 09:00 ', '2026-10-12 09:00 ', '2026-10-26 11:00 Room 2', '2026-11-02 11:00 Room 2', '2026-11-09 11:00 Room 2']);
});

// ---------------------------------------------------------------- undo
async function undoable(more) {
  const tb = fakeThunderbird(new Map(), T(2026, 10, 20, 9), more);
  await tb.host.start();
  const list = async () => (await tb.call('data:all')).map((d) => d.summary).sort().join(', ');
  const last = async () => { const u = await tb.call('undo:get'); return u && `${u.what}${u.title ? ` “${u.title}”` : ''}`; };
  return { tb, list, last };
}
test('undo 1. a delete, an edit, a tick and a new item are taken back, the newest first', async () => {
  const { tb, list, last } = await undoable();
  assert.equal(await last(), null);
  assert.equal(await tb.call('undo:run'), null);
  const a = await tb.call('data:save', { kind: 'event', summary: 'Dentist', date: '2026-10-21', time: '09:00', allDay: false, notes: 'Bring the card', alarms: [{ minutes: 60 }], categories: ['Health'] });
  const b = await tb.call('data:save', weekly({ summary: 'Stand-up' }));
  await tb.call('data:delete', b, T(2026, 10, 26, 9, 30));
  await tb.host.flush();
  const file = tb.files.get('reminders.ics').text;
  const occ = T(2026, 10, 19, 9, 30);
  await tb.call('data:save', { ...(await tb.call('data:get', b, occ)), time: '11:00', endTime: '11:15' }, { occ, only: true });
  await tb.call('data:save', { ...(await tb.call('data:get', a)), summary: 'Dentist, Dr. Lee', notes: '' });
  await tb.call('data:complete', a, true, T(2026, 10, 21, 9));
  await tb.call('data:delete', a);
  await tb.call('data:delete', b);
  assert.equal(await list(), '');
  const back = async () => { const u = await tb.call('undo:run'); return `${u.what} “${u.title}”`; };
  assert.deepEqual([await last(), await back(), await list()], ['Delete “Stand-up”', 'Delete “Stand-up”', 'Stand-up']);
  assert.deepEqual([await back(), (await tb.call('data:get', a)).completed], ['Delete “Dentist, Dr. Lee”', true]);
  assert.deepEqual([await back(), (await tb.call('data:get', a)).completed], ['Completed “Dentist, Dr. Lee”', false]);
  assert.deepEqual([await back(), (await tb.call('data:get', a)).notes, (await tb.call('data:get', a)).summary], ['Edit “Dentist”', 'Bring the card', 'Dentist']);
  assert.equal(await back(), 'Edit “Stand-up”');
  // exactly as it was, also in the file (the items may stand in another order)
  await tb.host.flush();
  const items = (t) => t.split('BEGIN:VEVENT').slice(1).map((x) => x.replace(/END:VCALENDAR[\s\S]*/, '').trim()).sort();
  assert.deepEqual(items(tb.files.get('reminders.ics').text), items(file));
  assert.deepEqual([await back(), await back(), await list(), await back(), await list(), await last()], ['Delete “Stand-up”', 'New reminder “Stand-up”', 'Dentist', 'New reminder “Dentist”', '', null]);
});

test('undo 2. lists, categories, the order, copies, moves and an import', async () => {
  const { tb, list, last } = await undoable();
  const uids = [];
  for (const t of ['Milk', 'Bread', 'Eggs']) uids.push(await tb.call('data:save', { kind: 'todo', summary: t, list: 'Groceries', categories: ['Home'] }));
  await tb.call('settings:set', { lists: ['Errands', 'Groceries', 'Books'], categories: ['Home', 'Travel'] });
  const seen = async () => JSON.stringify([(await tb.call('data:meta')).todoLists, (await tb.call('data:meta')).categories, (await tb.call('data:all')).map((d) => [d.summary, d.list, d.categories, d.order]).sort()]);
  const steps = [
    ['Order', () => tb.call('data:order', [uids[2], uids[0], uids[1]])],
    ['Rename list “Groceries”', () => tb.call('lists:rename', 'Groceries', 'Shop')],
    ['Rename category “Home”', () => tb.call('categories:rename', 'Home', 'House')],
    ['Delete “House”', () => tb.call('categories:rename', 'House', '')],
    ['Move “Milk”', () => tb.call('data:moveToList', uids[0], 'Books')],
    ['Duplicate “Eggs”', () => tb.call('data:duplicate', uids[2], { suffix: ' (copy)' })],
    ['Delete “Shop”', () => tb.call('lists:remove', 'Shop', { deleteItems: true })],
    ['Import', async () => { const [f] = await tb.call('upload', [{ name: 'a.ics', text: cal(todo('n1', 'X-REMINDERFOX-LISTID:New list'), event('n2', 'DTSTART:20261024T100000')) }, { name: 'prefs.js', text: 'user_pref("extensions.reminderFox.todoLists", "Movies");' }]); return tb.call('ics:importPaths', [f], { category: 'Imported' }); }],
    ['Import', async () => { const [f] = await tb.call('upload', [{ name: 'b.ics', text: cal(event('only', 'DTSTART:20261024T100000')) }]); return tb.call('ics:importPaths', [f], { mode: 'replace' }); }],
  ];
  const states = [];
  for (const [name, go] of steps) { states.push(await seen()); await go(); assert.equal(await last(), name); }
  assert.equal(await list(), 'only');
  for (const [name] of [...steps].reverse()) { const u = await tb.call('undo:run'); assert.equal(`${u.what}${u.title ? ` “${u.title}”` : ''}`, name); assert.equal(await seen(), states.pop(), `after undoing ${name}`); }
  // a list made meanwhile stays when an older rename is taken back
  await tb.call('lists:rename', 'Groceries', 'Shop');
  await tb.call('settings:set', { lists: [...(await tb.call('data:meta')).settings.lists, 'Made later'] });
  await tb.call('undo:run');
  assert.deepEqual((await tb.call('data:meta')).settings.lists, ['Errands', 'Groceries', 'Books', 'Made later']);
});

test('undo 3. alarms: what was snoozed or ringing is again, also after Done in the alarm window', async () => {
  const { tb } = await undoable({ ticking: 60000 });
  const uid = await tb.call('data:save', { kind: 'event', summary: 'Call the bank', date: '2026-10-20', time: '09:05', allDay: false, alarms: [{ minutes: 0 }] });
  await tb.advance(6 * 60000);
  const on = async () => (await tb.call('alarm:state')).alarms.map((a) => a.summary).join();
  assert.equal(await on(), 'Call the bank');
  await tb.call('alarm:complete', (await tb.call('alarm:state')).alarms[0].key);
  assert.deepEqual([await on(), (await tb.call('undo:get')).what], ['', 'Completed']);
  await tb.call('undo:run');
  assert.deepEqual([await on(), (await tb.call('data:get', uid)).completed], ['Call the bank', false]);
  // snoozed, then deleted by mistake: still snoozed
  await tb.call('alarm:snooze', (await tb.call('alarm:state')).alarms[0].key, 3600);
  await tb.call('data:delete', uid); await tb.advance(120000);
  await tb.call('undo:run'); await tb.advance(120000);
  assert.equal(await on(), '');
  await tb.advance(3600000);
  assert.equal(await on(), 'Call the bank');
});

test('undo 4. a tick in a calendar you subscribe to; a copy of its event', async () => {
  const { tb, last } = await undoable();
  tb.log.web.set('https://cal.example.com/team.ics', TEAM);
  const sub = await tb.call('subs:add', { url: 'https://cal.example.com/team.ics' });
  const uid = `sub:${sub.id}:match`;
  const ticked = async () => (await tb.call('subs:range', T(2026, 10, 20), T(2026, 11, 1), 'month'))[0].completed;
  await tb.call('data:complete', uid, true, T(2026, 10, 24, 10));
  assert.deepEqual([await ticked(), await last()], [true, 'Completed “match”']);
  await tb.call('data:duplicate', uid, {});
  await tb.call('undo:run'); assert.equal((await tb.call('data:all')).length, 0);
  await tb.call('undo:run'); assert.equal(await ticked(), false);
});

test('undo 5. what the person did not do is not undone, and not lost: replies, birthdays, a restore', async () => {
  const { tb, last } = await undoable();
  const uid = await tb.call('data:save', { kind: 'event', summary: 'Book club', date: '2026-11-05', time: '19:00', allDay: false });
  await tb.call('mail:invite', uid, { email: 'leo@example.com', name: 'Leo' }, ['ana@example.com']);
  assert.equal(await last(), null); // taking back the reminder would take back who was invited
  await tb.call('data:save', { ...(await tb.call('data:get', uid)), location: 'Library' });
  assert.equal(await last(), 'Edit “Book club”');
  await tb.call('mail:reply', cal('METHOD:REPLY', event(uid, 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:ana@example.com')));
  assert.deepEqual([await last(), (await tb.call('data:get', uid)).attendees[0].status], [null, 'accepted']);
  const other = await tb.call('data:save', { kind: 'event', summary: 'Other', date: '2026-11-06', allDay: true });
  await tb.call('contacts:sync', [{ id: 'c1', vcard: 'BEGIN:VCARD\r\nFN:Ana Lima\r\nBDAY:19900314\r\nEND:VCARD' }], true);
  assert.equal(await last(), 'New reminder “Other”');
  await tb.call('data:delete', other);
  await tb.call('backup:restore', await tb.call('backup:now'));
  assert.equal(await last(), null); // a restore has a way back of its own
});

test('undo 6. one certain step, when nothing later touched the same; the last twenty', async () => {
  const { tb, list, last } = await undoable();
  const add = (summary) => tb.call('data:save', { kind: 'event', summary, date: '2026-10-21', allDay: true });
  const a = await add('A'); const b = await add('B');
  await tb.call('data:delete', a); const { id } = await tb.call('undo:get');
  await tb.call('data:save', { ...(await tb.call('data:get', b)), notes: 'x' });
  assert.equal((await tb.call('undo:run', id)).title, 'A');
  assert.deepEqual([await list(), await last()], ['A, B', 'Edit “B”']);
  assert.equal(await tb.call('undo:run', id), null); // gone: not another one instead
  await tb.call('data:save', { ...(await tb.call('data:get', b)), notes: 'y' }); const first = (await tb.call('undo:get')).id;
  await tb.call('data:save', { ...(await tb.call('data:get', b)), notes: 'z' });
  assert.equal(await tb.call('undo:run', first), null); // a later edit of the same one has to go first
  assert.equal((await tb.call('data:get', b)).notes, 'z');
  for (let i = 0; i < 30; i++) await add(`n${i}`);
  let n = 0; while (await tb.call('undo:run')) n++;
  assert.equal(n, 20);
  // beside a message only what was just done is offered: a save that changed nothing has nothing to take back
  await tb.call('data:save', { ...(await tb.call('data:get', b)), notes: 'w' });
  assert.equal((await tb.call('undo:get', true)).what, 'Edit');
  await tb.call('data:save', await tb.call('data:get', b));
  assert.deepEqual([await tb.call('undo:get', true), (await tb.call('undo:get')).what], [null, 'Edit']);
  await tb.call('undo:run');
  // nothing that went wrong is a step
  await assert.rejects(tb.call('lists:rename', 'x', 'a,b'));
  await tb.call('data:order', []);
  assert.equal(await last(), null);
});

// ---------------------------------------------------------------- alarms for calendars you subscribe to
const CLUB = cal('X-WR-CALNAME:Chess club',
  event('evening', 'DTSTART:20261006T190000', 'DTEND:20261006T210000', 'RRULE:FREQ=WEEKLY', alarm('TRIGGER:-PT30M')),
  event('open day', 'DTSTART;VALUE=DATE:20261025'),
  event('match', 'DTSTART:20261022T180000'));
async function club(alarmOf, start = T(2026, 10, 20, 9)) {
  const tb = fakeThunderbird(new Map(), start, { ticking: 60000 });
  await tb.host.start();
  tb.log.web.set('https://cal.example.com/club.ics', CLUB);
  const sub = await tb.call('subs:add', { url: 'https://cal.example.com/club.ics' });
  if (alarmOf !== undefined) await tb.call('subs:update', sub.id, { alarm: alarmOf });
  const on = async () => (await tb.call('alarm:state')).alarms.map((a) => `${a.summary} ${when(a.at)}`);
  const coming = async (days = 7) => (await tb.call('alarms:list', days)).alarms.map((a) => `${a.status} ${a.summary} ${when(a.at)}`);
  return { tb, sub, on, coming, id: (uid) => `sub:${sub.id}:${uid}` };
}
test('subscribed alarms 1. none at first; then the calendar\'s own, or the same time before every event', async () => {
  const { tb, sub, coming } = await club();
  assert.equal(sub.alarm, null);
  assert.deepEqual(await coming(), []);
  const bells = async () => (await tb.call('subs:range', T(2026, 10, 20), T(2026, 10, 27), 'month')).map((r) => `${r.summary} ${r.hasAlarm}`);
  assert.deepEqual(await bells(), ['evening false', 'match false', 'open day false']);
  await tb.call('subs:update', sub.id, { alarm: 'own' });
  assert.deepEqual([await coming(), await bells()], [['upcoming evening 2026-10-20 18:30'], ['evening true', 'match false', 'open day false']]);
  // an all-day event rings at nine, on the day or as many days before
  await tb.call('subs:update', sub.id, { alarm: 15 });
  assert.deepEqual([await coming(), await bells()], [['upcoming evening 2026-10-20 18:45', 'upcoming match 2026-10-22 17:45', 'upcoming open day 2026-10-25 09:00'], ['evening true', 'match true', 'open day true']]);
  await tb.call('subs:update', sub.id, { alarm: 1440 });
  assert.deepEqual(await coming(), ['upcoming match 2026-10-21 18:00', 'upcoming open day 2026-10-24 09:00', 'upcoming evening 2026-10-26 19:00']);
  for (const bad of ['x', -5, 1.5, 1e9, {}]) { await tb.call('subs:update', sub.id, { alarm: bad }); assert.equal((await tb.call('subs:list'))[0].alarm, 1440); }
  // shown for the event, to look at, not part of your own copy of it
  assert.deepEqual((await tb.call('data:get', `sub:${sub.id}:match`)).alarms, [{ minutes: 1440 }]);
  assert.deepEqual((await tb.call('data:get', `sub:${sub.id}:open day`)).alarms, [{ minutes: 900 }]);
  assert.deepEqual((await tb.call('data:get', await tb.call('data:duplicate', `sub:${sub.id}:match`, {}))).alarms, []);
  await tb.call('subs:update', sub.id, { alarm: null });
  assert.deepEqual(await coming(), []);
});

test('subscribed alarms 2. they ring, can be snoozed, dismissed, opened, skipped and done', async () => {
  const { tb, on, id, coming } = await club(15);
  await tb.advance(9 * 3600000 + 46 * 60000);
  assert.deepEqual(await on(), ['evening 2026-10-20 18:45']);
  const [a] = (await tb.call('alarm:state')).alarms;
  assert.deepEqual([a.subName, a.uid, a.readOnly], ['Chess club', id('evening'), true]);
  await tb.call('alarm:snooze', a.key, 600);
  assert.deepEqual([await on(), (await coming(1))[0]], [[], 'snoozed evening 2026-10-20 18:45']);
  await tb.advance(11 * 60000);
  assert.deepEqual(await on(), ['evening 2026-10-20 18:45']);
  await tb.call('alarm:open', a.key);
  assert.deepEqual(tb.log.emits.filter((e) => e.ch === 'ui:edit').map((e) => [e.payload.uid, when(e.payload.start)]), [[id('evening'), '2026-10-20 19:00']]);
  // Done ticks it in the calendar
  await tb.call('alarm:complete', a.key);
  assert.deepEqual([await on(), (await tb.call('subs:range', T(2026, 10, 20), T(2026, 10, 21), 'month')).map((r) => r.completed)], [[], [true]]);
  await tb.call('undo:run');
  assert.deepEqual(await on(), ['evening 2026-10-20 18:45']);
  await tb.call('alarm:dismiss', a.key);
  // skipped ahead of time, and one that is ticked, don't ring
  const next = (await tb.call('alarms:list', 7)).alarms.find((x) => x.summary === 'match');
  await tb.call('alarm:dismiss', next.key);
  await tb.call('data:complete', id('open day'), true, T(2026, 10, 25));
  await tb.advance(6 * DAY - 12 * 3600000);
  assert.deepEqual(await on(), []);
});

test('subscribed alarms 3. switched on, only what is still to come rings; switched off or removed, nothing is left', async () => {
  const { tb, sub, on } = await club(undefined, T(2026, 10, 20, 19, 30)); // the evening has begun, its alarm time was 18:45
  await tb.call('subs:update', sub.id, { alarm: 15 });
  await tb.advance(60000);
  assert.deepEqual(await on(), []);
  await tb.advance(2 * DAY); // the match, 22 Oct, 17:45
  assert.deepEqual(await on(), ['match 2026-10-22 17:45']);
  // another choice of time doesn't bring the old ones back; a new event that is close does ring
  await tb.call('subs:update', sub.id, { name: 'Chess' });
  assert.deepEqual(await on(), ['match 2026-10-22 17:45']);
  tb.log.web.set('https://cal.example.com/club.ics', CLUB.replace('END:VCALENDAR', `${event('extra', 'DTSTART:20261022T193500').join('\r\n')}\r\nEND:VCALENDAR`));
  await tb.call('subs:refresh', sub.id); await tb.advance(60000);
  assert.deepEqual((await on()).sort(), ['extra 2026-10-22 19:20', 'match 2026-10-22 17:45']);
  await tb.call('alarm:snooze', (await tb.call('alarm:state')).alarms[0].key, 60);
  await tb.call('subs:update', sub.id, { alarm: null }); await tb.advance(10 * 60000);
  assert.deepEqual([await on(), Object.keys(tb.host._state().snoozed)], [[], []]);
  await tb.call('subs:update', sub.id, { alarm: 15 }); await tb.advance(60000);
  assert.deepEqual(await on(), []);
  await tb.advance(DAY * 3); // the open day, 25 Oct, 9:00
  assert.deepEqual(await on(), ['open day 2026-10-25 09:00']);
  await tb.call('subs:remove', sub.id); await tb.advance(60000);
  assert.deepEqual(await on(), []);
});

test('subscribed alarms 4. missed while the app was closed; over events of a calendar that marks them completed', async () => {
  const { tb, sub } = await club(15);
  await tb.host.flush();
  const later = async (files) => { const t = fakeThunderbird(files, T(2026, 10, 23, 8)); t.log.web.set('https://cal.example.com/club.ics', CLUB); await t.host.start(); return (await t.call('alarm:state')).alarms.map((a) => a.summary).sort(); };
  assert.deepEqual(await later(new Map(tb.files)), ['evening', 'match']);
  await tb.call('subs:update', sub.id, { autoDone: true }); await tb.host.flush();
  assert.deepEqual(await later(new Map(tb.files)), []);
});
