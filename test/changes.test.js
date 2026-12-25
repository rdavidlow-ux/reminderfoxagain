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
