'use strict';
// Files from other programs, repeats and invitations (0.9.7): dates written without saying so, list items with a start
// and a due date, time zones a file names but doesn't describe, dates changed, listed or deleted one by one, and
// invitations to repeating meetings. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const ICAL = require('ical.js');
const { Store, dayKey, timeKey } = require('../src/core/store');

const T = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const DAY = 86400000;
const cal = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//made up//EN', ...lines.flat(), 'END:VCALENDAR', ''].join('\r\n');
const event = (uid, ...lines) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${uid}`, ...lines.flat(), 'END:VEVENT'];
const todo = (uid, ...lines) => ['BEGIN:VTODO', `UID:${uid}`, `SUMMARY:${uid}`, ...lines.flat(), 'END:VTODO'];
const alarm = (trigger) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:x', trigger, 'END:VALARM'];
const when = (ms) => `${dayKey(ms)} ${timeKey(ms)}`;
// the item's occurrences as "day time" (all day: just the day)
const dates = (s, from, to, uid) => s.occurrences(from, to).filter((r) => !uid || r.uid === uid).map((r) => (r.allDay ? r.date : `${r.date} ${r.time}`));
const at = (y, m, d, h, mi) => new Date(Date.UTC(y, m - 1, d, h, mi)).getTime(); // a moment in UTC
const line = (s, name) => s.toString().replace(/\r\n[ \t]/g, '').split('\r\n').filter((l) => l.startsWith(name));

// ---------------------------------------------------------------- dates
test('files 1. a date written without VALUE=DATE is that day, all day', () => {
  const s = new Store(cal(
    event('one', 'DTSTART:20261005', 'DTEND:20261006'),
    event('three days', 'DTSTART:20261010', 'DTEND:20261013'),
    event('with a zone', 'DTSTART;TZID=America/Toronto:20261015'),
    event('weekly', 'DTSTART:20261006', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE:20261013'),
    event('iso', 'DTSTART:2026-10-20'),
    todo('due', 'DUE:20261021'),
  ));
  const one = s.get('one');
  assert.deepEqual([one.date, one.allDay, one.time, one.endDate], ['2026-10-05', true, null, null]);
  assert.deepEqual([s.get('three days').date, s.get('three days').endDate], ['2026-10-10', '2026-10-12']);
  assert.deepEqual([s.get('with a zone').date, s.get('with a zone').allDay], ['2026-10-15', true]);
  assert.deepEqual(dates(s, T(2026, 10, 1), T(2026, 11, 15), 'weekly'), ['2026-10-06', '2026-10-20', '2026-10-27']);
  assert.deepEqual([s.get('iso').date, s.get('iso').allDay], ['2026-10-20', true]);
  assert.deepEqual([s.get('due').date, s.get('due').allDay], ['2026-10-21', true]);
  // written the way iCalendar asks, so every program reads it
  assert.deepEqual(line(s, 'DTSTART')[0], 'DTSTART;VALUE=DATE:20261005');
  assert.deepEqual(line(s, 'EXDATE'), ['EXDATE;VALUE=DATE:20261013']);
  assert.equal(line(s, 'DTSTART')[2], 'DTSTART;VALUE=DATE:20261015');
});

test('files 2. a time that says it is a date, and times without seconds', () => {
  const s = new Store(cal(
    event('nine', 'DTSTART;VALUE=DATE:20261005T090000', 'DTEND;VALUE=DATE:20261005T100000'),
    event('midnight', 'DTSTART;VALUE=DATE:20261005T000000', 'DTEND;VALUE=DATE:20261006T000000'),
    event('short', 'DTSTART:20261005T0900', 'DTEND:20261005T0930'),
    event('utc', 'DTSTART:20261005T1300Z'),
  ));
  assert.deepEqual([s.get('nine').date, s.get('nine').time, s.get('nine').endTime], ['2026-10-05', '09:00', '10:00']);
  assert.deepEqual([s.get('midnight').date, s.get('midnight').allDay, s.get('midnight').endDate], ['2026-10-05', true, null]);
  assert.deepEqual([s.get('short').time, s.get('short').endTime], ['09:00', '09:30']);
  assert.equal(`${s.get('utc').date} ${s.get('utc').time}`, when(at(2026, 10, 5, 13, 0)));
});

test('files 3. two calendars in one file, also with letters that get longer in capitals, and a folded line of spaces', () => {
  const two = cal(event('Straße ßßßßßßßßßßßßßßßß', 'DTSTART:20261005T090000')) + cal(event('second', 'DTSTART:20261006T090000'));
  assert.equal(new Store(two).count(), 2);
  assert.equal(new Store(two.toLowerCase()).count(), 2);
  const folded = new Store(cal(event('folded', 'DTSTART:20261005T090000', 'DESCRIPTION:one', '  ', ' two')));
  assert.equal(folded.get('folded').notes, 'one two');
  // blank lines between the lines are still left out
  assert.equal(new Store(cal(event('gaps', 'DTSTART:20261005T090000', '   ', '', 'LOCATION:here', ' '))).get('gaps').location, 'here');
});

// ---------------------------------------------------------------- list items with a start and a due date
const TASK = (...more) => cal(todo('Tax return', 'DTSTART:20261001T090000', 'DUE:20261010T170000', ...more));
test('files 4. a list item is due on its due date, not on the day it starts', () => {
  const s = new Store(TASK());
  assert.deepEqual([s.get('Tax return').date, s.get('Tax return').time], ['2026-10-10', '17:00']);
  assert.deepEqual(dates(s, T(2026, 9, 25), T(2026, 10, 20)), ['2026-10-10 17:00']);
  // changing only the title changes neither date
  s.upsert({ ...s.get('Tax return'), summary: 'Tax return 2025' });
  assert.deepEqual([...line(s, 'DTSTART'), ...line(s, 'DUE')], ['DTSTART:20261001T090000', 'DUE:20261010T170000']);
  // a later due date leaves the start; one before the start takes it along
  s.upsert({ ...s.get('Tax return'), date: '2026-10-17' });
  assert.deepEqual([...line(s, 'DTSTART'), ...line(s, 'DUE')], ['DTSTART:20261001T090000', 'DUE:20261017T170000']);
  s.upsert({ ...s.get('Tax return'), date: '2026-09-20' });
  assert.equal(s.get('Tax return').date, '2026-09-20');
  assert.deepEqual([...line(s, 'DTSTART'), ...line(s, 'DUE')], ['DTSTART:20260904T090000', 'DUE:20260920T170000']);
  // no date any more, and a date again
  s.upsert({ ...s.get('Tax return'), date: null });
  assert.equal(s.get('Tax return').date, null);
  s.upsert({ ...s.get('Tax return'), date: '2026-11-01', allDay: true });
  assert.deepEqual([s.get('Tax return').date, s.get('Tax return').allDay], ['2026-11-01', true]);
});

test('files 5. a repeating list item with a start and a due date', () => {
  // starts every Monday, due the Friday after
  const s = new Store(cal(todo('Report', 'DTSTART;VALUE=DATE:20261005', 'DUE;VALUE=DATE:20261009', 'RRULE:FREQ=WEEKLY;BYDAY=MO')));
  s.clock = () => T(2026, 10, 5, 12);
  assert.deepEqual(dates(s, T(2026, 10, 1), T(2026, 10, 31)), ['2026-10-09', '2026-10-16', '2026-10-23', '2026-10-30']);
  assert.equal(s.setCompleted('Report', true), 'advanced');
  assert.equal(s.get('Report').date, '2026-10-16');
  assert.deepEqual([...line(s, 'DTSTART'), ...line(s, 'DUE')], ['DTSTART;VALUE=DATE:20261012', 'DUE;VALUE=DATE:20261016']);
  // another title keeps the rule as it is; another day moves the whole series
  s.upsert({ ...s.get('Report'), summary: 'Weekly report' });
  assert.deepEqual(line(s, 'RRULE'), ['RRULE:FREQ=WEEKLY;BYDAY=MO']);
  assert.deepEqual(dates(s, T(2026, 10, 10), T(2026, 11, 1)), ['2026-10-16', '2026-10-23', '2026-10-30']);
  s.upsert({ ...s.get('Report'), repeat: { freq: 'MONTHLY', interval: 1, mode: 'date', end: 'never' } });
  assert.deepEqual(dates(s, T(2026, 10, 10), T(2027, 1, 1)), ['2026-10-16', '2026-11-16', '2026-12-16']);
});

test('files 6. the alarm of a list item with a start and a due date', () => {
  const s = new Store(TASK(alarm('TRIGGER:-PT30M'))); // half an hour before it starts
  const fired = () => s.alarms(T(2026, 9, 1), T(2026, 11, 1), { now: T(2026, 9, 1) }).map((a) => when(a.at));
  assert.deepEqual(fired(), ['2026-10-01 08:30']);
  const d = s.get('Tax return');
  assert.equal(d.alarm.minutes, 9 * 1440 + 8 * 60 + 30); // before the due time, which is what the editor shows
  // saved from the editor, which has it as "once, 9 days before, at 8:30"
  s.upsert({ ...d, notes: 'all papers', alarm: null, remind: { start: 'before', days: 9, at: '08:30', every: 'once', afterDue: true } });
  assert.deepEqual(fired(), ['2026-10-01 08:30']);
  const end = new Store(TASK(alarm('TRIGGER;RELATED=END:-PT2H')));
  assert.deepEqual(end.alarms(T(2026, 9, 1), T(2026, 11, 1), { now: T(2026, 9, 1) }).map((a) => when(a.at)), ['2026-10-10 15:00']);
});

test('files 7. a list item with a start and a due date made into a reminder, and found as a duplicate', () => {
  const s = new Store(TASK());
  s.upsert({ ...s.get('Tax return'), kind: 'event', alarm: { minutes: 0 }, remind: null, list: null });
  assert.deepEqual([s.get('Tax return').kind, s.get('Tax return').date, s.get('Tax return').time], ['event', '2026-10-10', '17:00']);
  assert.equal(line(s, 'DUE').length, 0);
  const mine = new Store(cal(todo('mine', 'DUE:20261010T170000')).replace('SUMMARY:mine', 'SUMMARY:Tax return'));
  assert.equal(mine.previewImport(TASK()).duplicates, 1);
});

// ---------------------------------------------------------------- time zones
test('files 8. a time zone the file names but does not describe', () => {
  const s = new Store(cal(
    event('Tokyo', 'DTSTART;TZID=Asia/Tokyo:20261005T090000', 'DTEND;TZID=Asia/Tokyo:20261005T100000'),
    event('with a path', 'DTSTART;TZID=/mozilla.org/20050126_1/Asia/Tokyo:20261005T090000'),
    event('Windows', 'DTSTART;TZID=Tokyo Standard Time:20261005T090000'),
    event('spaces', 'DTSTART;TZID=America/New York:20261005T090000'),
    event('nowhere', 'DTSTART;TZID=Middle-earth/Shire:20261005T090000'),
  ));
  const start = (uid) => s.occurrences(T(2026, 10, 1), T(2026, 10, 10)).find((r) => r.uid === uid).start;
  assert.equal(start('Tokyo'), at(2026, 10, 5, 0, 0));
  assert.equal(start('with a path'), at(2026, 10, 5, 0, 0));
  assert.equal(start('Windows'), at(2026, 10, 5, 0, 0));
  assert.equal(start('spaces'), at(2026, 10, 5, 13, 0));
  assert.equal(start('nowhere'), T(2026, 10, 5, 9)); // as before: 9:00 here
  assert.equal(s.get('Tokyo').timezone, 'Asia/Tokyo');
  // an edit of its words leaves the time as the file has it
  s.upsert({ ...s.get('Tokyo'), summary: 'Call with Tokyo' });
  assert.ok(line(s, 'DTSTART').includes('DTSTART;TZID=Asia/Tokyo:20261005T090000'));
});

test('files 9. its repeats follow that zone\'s own clock changes', () => {
  const s = new Store(cal(event('Berlin', 'DTSTART;TZID=Europe/Berlin:20261019T090000', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;TZID=Europe/Berlin:20261102T090000')));
  // Berlin's clocks change on Oct 25
  assert.deepEqual(s.occurrences(T(2026, 10, 1), T(2026, 12, 1)).map((r) => r.start), [at(2026, 10, 19, 7, 0), at(2026, 10, 26, 8, 0), at(2026, 11, 9, 8, 0)]);
});

test('files 10. an empty description of a zone is no description', () => {
  const s = new Store(cal(['BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'X-LIC-LOCATION:Asia/Seoul', 'END:VTIMEZONE'], event('Seoul', 'DTSTART;TZID=Asia/Seoul:20261005T090000')));
  assert.equal(s.occurrences(T(2026, 10, 1), T(2026, 10, 10))[0].start, at(2026, 10, 5, 0, 0));
});

// reads a calendar the way another program does: only with what is in the file
function asOthersRead(text) {
  const had = ['has', 'get'].map((k) => ICAL.TimezoneService[k]);
  ICAL.TimezoneService.has = () => false; ICAL.TimezoneService.get = (id) => (['Z', 'UTC', 'GMT'].includes(id) ? ICAL.Timezone.utcTimezone : undefined);
  try {
    const root = new ICAL.Component(ICAL.parse(text));
    const used = new Set(text.replace(/\r\n[ \t]/g, '').split('\r\n').map((l) => (/;TZID=([^:;]+)/.exec(l) || [])[1]).filter(Boolean));
    const described = root.getAllSubcomponents('vtimezone').map((z) => z.getFirstPropertyValue('tzid'));
    const moments = {};
    const masters = root.getAllSubcomponents('vevent').filter((c) => !c.hasProperty('recurrence-id'));
    for (const c of masters) {
      const uid = c.getFirstPropertyValue('uid');
      const ev = new ICAL.Event(c, { exceptions: root.getAllSubcomponents('vevent').filter((x) => x !== c && x.getFirstPropertyValue('uid') === uid) });
      const list = [];
      if (!ev.isRecurring()) list.push(ev.startDate.toJSDate().getTime());
      else { const it = ev.iterator(); for (let t = it.next(), n = 0; t && n < 60; t = it.next(), n++) list.push(ev.getOccurrenceDetails(t).startDate.toJSDate().getTime()); }
      moments[uid] = list;
    }
    return { root, moments, undescribed: [...used].filter((z) => !described.includes(z)) };
  } finally { [ICAL.TimezoneService.has, ICAL.TimezoneService.get] = had; }
}

test('files 11. an export describes the zones it uses, also those the file it came from did not', () => {
  const s = new Store(cal(event('Berlin', 'DTSTART;TZID=Europe/Berlin:20261019T090000', 'RRULE:FREQ=WEEKLY;COUNT=4')));
  const got = asOthersRead(s.export());
  assert.deepEqual(got.undescribed, []);
  assert.deepEqual(got.moments.Berlin, [at(2026, 10, 19, 7, 0), at(2026, 10, 26, 8, 0), at(2026, 11, 2, 8, 0), at(2026, 11, 9, 8, 0)]);
});

test('files 12. the description of a zone, checked for every zone there is', () => {
  const { zoneText, zoneName } = require('../src/core/zones');
  const offset = (zone, ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms;
  };
  const year = new Date().getFullYear();
  const wrong = [];
  const all = Intl.supportedValuesOf('timeZone');
  assert.ok(all.length > 300);
  for (const zone of all) {
    assert.equal(zoneName(zone), zone);
    const root = new ICAL.Component(ICAL.parse(`BEGIN:VCALENDAR\r\n${zoneText(zone, zone, year - 1)}\r\nEND:VCALENDAR`));
    const tz = new ICAL.Timezone({ component: root.getFirstSubcomponent('vtimezone'), tzid: zone });
    // a day in each month at noon there, for the next five years
    for (let m = 0; m < 60; m += 1) {
      const ms = Date.UTC(year, m, 15, 12);
      const off = offset(zone, ms); const local = new Date(ms + off);
      const t = ICAL.Time.fromData({ year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate(), hour: local.getUTCHours(), minute: local.getUTCMinutes(), second: 0, isDate: false }, tz);
      if (t.toUnixTime() * 1000 !== ms) { wrong.push(`${zone} ${new Date(ms).toISOString().slice(0, 10)}`); break; }
    }
  }
  assert.deepEqual(wrong, []);
});

test('files 13. a repeat that ends on a day counts that day (the original add-on writes it so)', () => {
  const s = new Store(cal(
    event('timed', 'DTSTART:20261005T090000', 'RRULE:FREQ=DAILY;UNTIL=20261008'),
    event('in UTC', 'DTSTART:20261005T130000Z', 'RRULE:FREQ=DAILY;UNTIL=20261008'),
    todo('to-do', 'DTSTART:20261005T090000', 'RRULE:FREQ=DAILY;UNTIL=20261008'),
    event('all day, an end in UTC', 'DTSTART;VALUE=DATE:20261005', 'RRULE:FREQ=DAILY;UNTIL=20261008T000000Z'),
  ));
  for (const uid of ['timed', 'in UTC', 'to-do', 'all day, an end in UTC']) {
    assert.deepEqual(dates(s, T(2026, 10, 1), T(2026, 11, 1), uid).length, 4, uid);
    assert.equal(s.get(uid).repeat.until, '2026-10-08', uid);
  }
  // it stays in the file as it was; an invitation says it the way iCalendar asks beside a time zone
  assert.deepEqual(line(s, 'RRULE')[0], 'RRULE:FREQ=DAILY;UNTIL=20261008');
  const { text } = s.invite('timed', { email: 'me@example.com' }, ['liam@example.com']);
  const until = /UNTIL=(\w+)/.exec(text)[1];
  assert.equal(until, `${new Date(T(2026, 10, 8, 23, 59) + 59000).toISOString().replace(/[-:]|\.000/g, '')}`);
});

test('files 14. deleted dates of an all-day series, written as times', () => {
  const s = new Store(cal(event('Holiday', 'DTSTART;VALUE=DATE:20261005', 'RRULE:FREQ=DAILY;COUNT=5', 'EXDATE:20261006T000000Z', 'EXDATE:20261007T000000', 'EXDATE;TZID=Asia/Tokyo:20261008T000000')));
  assert.deepEqual(dates(s, T(2026, 10, 1), T(2026, 11, 1)), ['2026-10-05', '2026-10-09']);
});

test('files 15. notes that hold the text of an invitation do not cut the file in two', () => {
  const pasted = 'BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:Copied\nEND:VEVENT\nEND:VCALENDAR';
  for (let n = 0; n < 80; n++) { // a long line is folded after 75 characters: anywhere in the pasted text
    const s = new Store('');
    const notes = `${'x'.repeat(n)}${n % 2 ? '\n' : '\u2028'}${pasted}`;
    const uids = ['First', 'Meeting', 'Last'].map((summary, i) => s.upsert({ kind: 'event', summary, date: `2026-10-0${5 + i}`, allDay: true, notes: i === 1 ? notes : '' }));
    const again = new Store(s.toString());
    assert.deepEqual(uids.map((u) => again.get(u).summary), ['First', 'Meeting', 'Last']);
    assert.equal(again.get(uids[1]).notes, notes);
    assert.equal(again.toString(), s.toString());
  }
  // a file that isn't written neatly is still read
  for (const text of [cal(event('a', 'DTSTART;VALUE=DATE:20261005')).replace('END:VCALENDAR', '  END:VCALENDAR'), `<pre>${cal(event('a', 'DTSTART;VALUE=DATE:20261005'))}</pre>`, cal(event('a', 'DTSTART;VALUE=DATE:20261005')).replace(/END:VCALENDAR\r\n/, '')]) {
    assert.equal(new Store(text).count(), 1);
  }
  assert.equal(new Store(cal(event('a', 'DTSTART;VALUE=DATE:20261005')).trim() + cal(event('b', 'DTSTART;VALUE=DATE:20261006'))).count(), 2);
});

// ---------------------------------------------------------------- repeats
test('repeats 1. an alarm that belongs to one changed date rings for that date only', () => {
  const daily = event('Pills', 'DTSTART:20261005T090000', 'RRULE:FREQ=DAILY;COUNT=4');
  const moved = (...more) => ['BEGIN:VEVENT', 'UID:Pills', 'SUMMARY:Pills', 'RECURRENCE-ID:20261006T090000', 'DTSTART:20261006T100000', ...more.flat(), 'END:VEVENT'];
  const fired = (text) => new Store(text).alarms(T(2026, 10, 1), T(2026, 10, 20), { now: T(2026, 10, 1) }).map((a) => when(a.at));
  assert.deepEqual(fired(cal(daily, moved(alarm('TRIGGER:-PT30M')))), ['2026-10-06 09:30']);
  // the series has one of its own: the changed date has the other one, the rest keep theirs
  const withOwn = [...daily.slice(0, -1), ...alarm('TRIGGER:-PT5M'), 'END:VEVENT'];
  assert.deepEqual(fired(cal(withOwn, moved(alarm('TRIGGER:-PT30M')))), ['2026-10-05 08:55', '2026-10-06 09:30', '2026-10-07 08:55', '2026-10-08 08:55']);
  // a changed date without one still rings as the series does
  assert.deepEqual(fired(cal(withOwn, moved())), ['2026-10-05 08:55', '2026-10-06 09:55', '2026-10-07 08:55', '2026-10-08 08:55']);
  // one that rings days ahead is found too
  assert.deepEqual(new Store(cal(daily, moved(alarm('TRIGGER:-P3D')))).alarms(T(2026, 10, 3), T(2026, 10, 4), { now: T(2026, 10, 3) }).map((a) => when(a.at)), ['2026-10-03 10:00']);
});

test('repeats 1b. an alarm of the series at a moment of its own rings, also when the first date was changed', () => {
  const s = new Store(cal(
    event('Trip', 'DTSTART:20261005T090000', 'RRULE:FREQ=WEEKLY;COUNT=3', ...alarm('TRIGGER;VALUE=DATE-TIME:20261001T120000Z')),
    event('Trip', 'RECURRENCE-ID:20261005T090000', 'DTSTART:20261005T110000', ...alarm('TRIGGER:-PT15M')),
  ));
  assert.deepEqual(s.alarms(T(2026, 9, 25), T(2026, 11, 1), { now: T(2026, 9, 25) }).map((a) => `${new Date(a.at).toISOString()} for ${when(a.start)}`),
    [`2026-10-01T12:00:00.000Z for 2026-10-12 09:00`, `${new Date(T(2026, 10, 5, 10, 45)).toISOString()} for 2026-10-05 11:00`]);
});

test('repeats 2. dates listed one by one: the first date counts too', () => {
  const s = new Store(cal(
    event('Lesson', 'DTSTART:20261005T090000', 'DTEND:20261005T100000', 'RDATE:20261019T090000,20261012T090000'),
    event('Without the first', 'DTSTART:20261005T090000', 'RDATE:20261012T090000', 'EXDATE:20261005T090000'),
    event('Listed twice', 'DTSTART;VALUE=DATE:20261005', 'RDATE;VALUE=DATE:20261005,20261007'),
    event('With their ends', 'DTSTART:20261005T090000', 'RDATE;VALUE=PERIOD:20261006T100000/20261006T120000,20261007T100000/PT1H'),
    event('Rule and list', 'DTSTART:20261005T090000', 'RRULE:FREQ=DAILY;COUNT=2', 'RDATE:20261010T090000'),
    todo('Payments', 'DUE;VALUE=DATE:20261005', 'RDATE;VALUE=DATE:20261020'),
  ));
  const all = (uid) => dates(s, T(2026, 10, 1), T(2026, 11, 1), uid);
  assert.deepEqual(all('Lesson'), ['2026-10-05 09:00', '2026-10-12 09:00', '2026-10-19 09:00']);
  assert.deepEqual(all('Without the first'), ['2026-10-12 09:00']);
  assert.deepEqual(all('Listed twice'), ['2026-10-05', '2026-10-07']);
  assert.deepEqual(all('With their ends'), ['2026-10-05 09:00', '2026-10-06 10:00', '2026-10-07 10:00']);
  assert.deepEqual(s.occurrences(T(2026, 10, 6), T(2026, 10, 7)).filter((r) => r.uid === 'With their ends').map((r) => when(r.end)), ['2026-10-06 12:00']);
  assert.deepEqual(all('Rule and list'), ['2026-10-05 09:00', '2026-10-06 09:00', '2026-10-10 09:00']);
  assert.deepEqual(all('Payments'), ['2026-10-05', '2026-10-20']);
});

test('repeats 3. a reminder goes when its last date is deleted', () => {
  const s = new Store('');
  s.clock = () => T(2026, 10, 1);
  const uid = s.upsert({ kind: 'event', summary: 'Course', date: '2026-10-05', time: '09:00', allDay: false, repeat: { freq: 'DAILY', interval: 1, end: 'count', count: 3 } });
  assert.equal(s.remove(uid, T(2026, 10, 6, 9)), 'occurrence');
  assert.equal(s.remove(uid, T(2026, 10, 5, 9)), 'occurrence');
  assert.deepEqual(dates(s, T(2026, 10, 1), T(2026, 11, 1)), ['2026-10-07 09:00']);
  assert.equal(s.count(), 1);
  s.remove(uid, T(2026, 10, 7, 9));
  assert.equal(s.count(), 0);
  // one that goes on for ever, or still has a date, stays
  const ever = s.upsert({ kind: 'event', summary: 'Pills', date: '2026-10-05', time: '09:00', allDay: false, repeat: { freq: 'DAILY', interval: 1, end: 'never' } });
  s.remove(ever, T(2026, 10, 5, 9));
  assert.equal(s.count(), 1);
});

test('repeats 4. deleted dates that no longer fit the rule do not bring back others', () => {
  // the Tuesday isn't one of its dates; ical.js then forgot the Monday after it
  const s = new Store(cal(event('Weekly', 'DTSTART:20261005T090000', 'RRULE:FREQ=WEEKLY;COUNT=5', 'EXDATE:20261006T090000,20261012T090000,20261013T090000,20261019T090000')));
  assert.deepEqual(dates(s, T(2026, 10, 1), T(2026, 12, 1)), ['2026-10-05 09:00', '2026-10-26 09:00', '2026-11-02 09:00']);
});

test('repeats 5. many made-up repeats, counted another way', () => {
  let a = 7; // the same "random" numbers on every run
  const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const upTo = (n) => Math.floor(next() * n); const pick = (list) => list[upTo(list.length)];
  const p2 = (n) => String(n).padStart(2, '0');
  const key = (n) => { const d = new Date(Date.UTC(2026, 9, 5) + n * DAY); return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`; };
  for (let i = 0; i < 400; i++) {
    const allDay = next() < 0.3; const kind = pick([event, event, todo]);
    const stamp = (n) => key(n) + (allDay ? '' : 'T101500'); const type = allDay ? ';VALUE=DATE' : '';
    const step = 1 + upTo(4); const weekly = next() < 0.4;
    const last = next() < 0.5 ? 5 + upTo(60) : null; const count = last == null ? 1 + upTo(20) : null;
    const rule = next() < 0.8; const days = new Set(); // the days counted from the start
    if (rule) for (let n = 0, k = 0; (count == null || k < count) && n <= (last == null ? 1000 : last); n += step * (weekly ? 7 : 1), k++) days.add(n);
    else days.add(0);
    const listed = next() < (rule ? 0.3 : 1) ? Array.from({ length: 1 + upTo(4) }, () => upTo(80)) : [];
    for (const n of listed) days.add(n);
    // some deleted dates are none of its dates (any more)
    const gone = next() < 0.6 ? Array.from({ length: 1 + upTo(5) }, () => (next() < 0.7 ? pick([...days]) : upTo(80))) : [];
    for (const n of gone) days.delete(n);
    const lines = [`DTSTART${type}:${stamp(0)}`, ...(rule ? [`RRULE:FREQ=${weekly ? 'WEEKLY' : 'DAILY'};INTERVAL=${step}${count == null ? `;UNTIL=${pick([key(last), stamp(last)])}` : `;COUNT=${count}`}`] : []),
      ...listed.map((n) => `RDATE${type}:${stamp(n)}`), ...gone.map((n) => `EXDATE${type}:${stamp(n)}`)];
    const want = [...days].sort((x, y) => x - y).map((n) => key(n));
    const got = new Store(cal(kind('x', lines))).occurrences(T(2026, 10, 1), T(2030, 1, 1)).map((r) => r.date.replace(/-/g, ''));
    assert.deepEqual(got, want, lines.join('\n'));
  }
});

test('repeats 6. a repeating list item that is ticked moves on one date, and loses or gains none', () => {
  const ticks = (...lines) => {
    const s = new Store(cal(todo('x', ...lines))); const out = [];
    while (!s.get('x').completed && out.length < 9) {
      out.push(dates(s, T(2026, 10, 1), T(2026, 12, 1)).map((d) => d.slice(8, 10)).join(' '));
      assert.equal(s.setCompleted('x', true), out[out.length - 1].includes(' ') ? 'advanced' : true);
      assert.deepEqual(new Store(s.toString()).get('x'), s.get('x'));
    }
    return out;
  };
  assert.deepEqual(ticks('DTSTART:20261005T090000', 'RRULE:FREQ=DAILY;COUNT=3'), ['05 06 07', '06 07', '07']);
  assert.deepEqual(ticks('DTSTART:20261005T090000', 'RRULE:FREQ=DAILY;COUNT=4', 'EXDATE:20261006T090000'), ['05 07 08', '07 08', '08']);
  assert.deepEqual(ticks('DTSTART:20261005T090000', 'RRULE:FREQ=DAILY;COUNT=3', 'EXDATE:20261005T090000'), ['06 07', '07']);
  assert.deepEqual(ticks('DTSTART;VALUE=DATE:20261005', 'RDATE;VALUE=DATE:20261007,20261009'), ['05 07 09', '07 09', '09']);
  assert.deepEqual(ticks('DTSTART;VALUE=DATE:20261006', 'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3'), ['12 19 26', '19 26', '26']);
  assert.deepEqual(ticks('DTSTART;VALUE=DATE:20261005', 'RRULE:FREQ=DAILY;COUNT=2', 'RDATE;VALUE=DATE:20261010'), ['05 06 10', '06 10', '10']);
  assert.deepEqual(ticks('DTSTART:20261001T090000', 'DUE:20261005T170000', 'RRULE:FREQ=DAILY;UNTIL=20261003'), ['05 06 07', '06 07', '07']);
});

// ---------------------------------------------------------------- invitations
const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const invited = (s, uid) => s.invite(uid, { email: 'me@example.com', name: 'David' }, ['olivia@example.com']).text;
test('invitations 1. a repeating meeting stays at its time of day after a clock change', () => {
  const s = new Store('');
  const uid = s.upsert({ kind: 'event', summary: 'Team call', date: '2026-09-07', time: '09:00', endTime: '09:30', allDay: false, repeat: { freq: 'WEEKLY', interval: 1, end: 'never' } });
  const got = asOthersRead(invited(s, uid));
  assert.deepEqual(got.undescribed, []);
  const want = Array.from({ length: 60 }, (_, i) => T(2026, 9, 7 + 7 * i, 9)); // 9:00 here, summer and winter
  assert.deepEqual(got.moments[uid].map(when), want.map(when));
  // your own copy stays as it was
  assert.deepEqual(line(s, 'DTSTART'), ['DTSTART:20260907T090000']);
});

test('invitations 2. the dates you deleted, changed and the end date go along', () => {
  const s = new Store(cal(
    event('Series', 'DTSTART:20261005T090000', 'DTEND:20261005T100000', 'RRULE:FREQ=WEEKLY;UNTIL=20261109T235959', 'EXDATE:20261012T090000'),
    ['BEGIN:VEVENT', 'UID:Series', 'SUMMARY:Series (later)', 'RECURRENCE-ID:20261026T090000', 'DTSTART:20261026T140000', 'DTEND:20261026T150000', 'END:VEVENT'],
  ));
  const text = invited(s, 'Series');
  const got = asOthersRead(text);
  assert.deepEqual(got.undescribed, []);
  assert.deepEqual(got.moments.Series.map(when), ['2026-10-05 09:00', '2026-10-19 09:00', '2026-10-26 14:00', '2026-11-02 09:00', '2026-11-09 09:00']);
  const until = /UNTIL=(\d{8}T\d{6})(Z?)/.exec(text.replace(/\r\n[ \t]/g, ''));
  assert.equal(until[2], 'Z', 'the end is in UTC, as iCalendar asks beside a time zone');
  // the changed date says who invites, who is invited and which version it is, as the series does (RFC 5546, 3.2.2);
  // in the person's own file it stays as it was
  const parts = (t) => t.replace(/\r\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1);
  const own = (part) => part.split('\r\n').filter((l) => /^(ORGANIZER|ATTENDEE|SEQUENCE|DTSTAMP)/.test(l)).sort().join('\n');
  const [series, changed] = parts(text);
  assert.match(changed, /RECURRENCE-ID/);
  assert.equal(own(changed), own(series));
  assert.match(own(changed), /ATTENDEE.*olivia@example\.com/);
  assert.equal(own(parts(s.toString())[1]), '');
});

test('invitations 3. all-day repeats, a single meeting, and one that has a zone of its own', () => {
  const s = new Store(cal(
    event('Holiday', 'DTSTART;VALUE=DATE:20261005', 'RRULE:FREQ=WEEKLY;UNTIL=20261102', 'EXDATE;VALUE=DATE:20261012'),
    event('Once', 'DTSTART:20261105T090000', 'DTEND:20261105T100000'),
    event('Berlin', 'DTSTART;TZID=Europe/Berlin:20261019T090000', 'RRULE:FREQ=WEEKLY;COUNT=2'),
  ));
  const holiday = invited(s, 'Holiday');
  assert.ok(!/TZID/.test(holiday), 'a day needs no time zone');
  assert.deepEqual(asOthersRead(holiday).moments.Holiday.map((x) => dayKey(x)), ['2026-10-05', '2026-10-19', '2026-10-26', '2026-11-02']);
  const once = invited(s, 'Once');
  assert.match(once, /DTSTART:\d{8}T\d{6}Z/);
  assert.deepEqual(asOthersRead(once).moments.Once, [T(2026, 11, 5, 9)]);
  const berlin = asOthersRead(invited(s, 'Berlin'));
  assert.deepEqual(berlin.undescribed, []);
  assert.deepEqual(berlin.moments.Berlin, [at(2026, 10, 19, 7, 0), at(2026, 10, 26, 8, 0)]);
});

test('invitations 4. the zone of a repeating meeting is this computer\'s, and a reply still finds it', () => {
  const s = new Store('');
  const uid = s.upsert({ kind: 'event', summary: 'Team call', date: '2026-09-07', time: '09:00', allDay: false, repeat: { freq: 'WEEKLY', interval: 1, end: 'count', count: 10 } });
  const text = invited(s, uid);
  if (['UTC', 'Etc/UTC', 'GMT'].includes(HERE)) assert.match(text, /DTSTART:20260907T090000Z/);
  else { assert.match(text, new RegExp(`DTSTART;TZID=${HERE}:20260907T090000`)); assert.match(text, /BEGIN:VTIMEZONE/); }
  assert.match(text, /METHOD:REQUEST/);
  const reply = cal('METHOD:REPLY', event(uid, 'DTSTART:20260907T130000Z', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:olivia@example.com'));
  assert.equal(s.applyReply(reply)[0].status, 'accepted');
});
