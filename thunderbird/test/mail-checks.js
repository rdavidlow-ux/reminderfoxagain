'use strict';
// The checks of tb-mail.js (run.js): "Add reminder…" on emails that bring an invitation, booking details for programs, or
// a weekday that isn't the date's, and new mail that changes or cancels something. Everything in the emails is made up.
const pad = (n) => String(n).padStart(2, '0');
const at = (n, h = 0, mi = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, mi); };
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const stamp = (d) => `${key(d).replace(/-/g, '')}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const cal = (method, ...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//made up//EN', `METHOD:${method}`, ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');
const ev = (uid, title, seq, start, ...more) => ['BEGIN:VEVENT', `UID:${uid}`, `SEQUENCE:${seq}`, `DTSTAMP:2026120${seq + 1}T080000Z`, `SUMMARY:${title}`, `DTSTART:${stamp(start)}`, 'DURATION:PT1H', 'ORGANIZER;CN=Olivia Brown:mailto:olivia@example.com', ...more, 'END:VEVENT'];
const html = (body) => ({ contentType: 'multipart/alternative', parts: [{ contentType: 'text/html', body: `<html><body>${body}</body></html>` }] });

async function run({ bg, main, line, sleep }) {
  // RF_MAIL_SHOTS=<folder>: pictures of what is shown on the way
  const shot = async (name) => { if (!process.env.RF_MAIL_SHOTS) return; await main.evaluate(() => { for (const t of document.querySelectorAll('.toast')) t.classList.add('hidden'); }); await main.screenshot({ path: `${process.env.RF_MAIL_SHOTS}/${name}.png` }); };
  let no = 500;
  const put = (part) => bg.evaluate(([id, p]) => window.__mock.addMessage(id, p), [++no, part]).then(() => no);
  const open = async (part, subject, menu = 'rf-mail-reminder') => {
    const id = await put(part);
    await bg.evaluate(([m, i, s]) => window.__mock.clickMenu(m, { selectedMessages: { messages: [{ id: i, subject: s, date: new Date().toISOString(), headerMessageId: `mail.${i}@example.com` }] } }), [menu, id, subject]);
    await sleep(1200);
  };
  const found = () => main.evaluate(() => { const d = document.getElementById('tbFound'); if (!d.open) return 'closed'; const go = document.getElementById('tbFoundGo');
    return `${[...d.querySelectorAll('.found-row')].map((r) => `${r.querySelector('input') ? (r.querySelector('input').checked ? '[x] ' : '[ ] ') : ''}${r.querySelector('b').textContent}; ${[...r.querySelectorAll('.note, .found-state')].map((x) => x.textContent).join('; ')}`).join(' / ')} → ${go ? go.textContent : 'nothing to do'}`; });
  const when = () => main.evaluate(() => document.querySelector('#tbFound .found-row > span > span').textContent);
  const go = async (id = 'tbFoundGo') => { await main.evaluate((x) => document.getElementById(x).click(), id); await sleep(900); };
  const editor = () => main.evaluate(() => { const v = (x) => document.getElementById(x).value; return { open: document.getElementById('editor').open, kind: document.getElementById('edTitle').textContent, summary: v('edSummary'), date: v('edDate'), time: v('edTime'), end: `${v('edEndDate')} ${v('edEndTime')}`.trim(), location: v('edLocation'), notes: v('edNotes'), note: document.getElementById('edWkNote').offsetParent ? document.getElementById('edWkNote').textContent.trim() : '' }; });
  const close = async () => { await main.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); }); await sleep(300); };
  const get = (uid) => main.evaluate(async (u) => JSON.stringify(await window.rf.get(u)), uid).then((x) => JSON.parse(x)); // (as text: Firefox's driver hands over only the first levels)
  const says = () => main.evaluate(() => { const t = document.querySelector('.toast:not(.hidden)'); return t ? `${t.firstChild.nodeValue} [${[...t.querySelectorAll('button')].map((b) => b.textContent).join(', ')}]` : 'nothing'; });
  const fmt = (d, name) => main.evaluate(([ms, n]) => window.RF.fmt[n](ms), [d.getTime(), name]);
  await main.evaluate(async () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); await window.__rf.setSetting({ defaultAlarm: 15 }); });

  // 1. an invitation in the email: shown exactly, added with its ID
  const first = at(9, 14);
  const withCal = (text, ...more) => ({ contentType: 'multipart/mixed', parts: [{ contentType: 'text/plain', body: 'Meeting on January 1, 2030.' }, { contentType: 'text/calendar', body: text }], ...more[0] });
  await open(withCal(cal('REQUEST', ev('team-1@example.com', 'Team meeting', 0, first, 'LOCATION:Room 4'))), 'Invitation: Team meeting');
  line('invitation: what it says', await found(), 'Team meeting; Room 4; From Olivia Brown → Add');
  line('invitation: when', await when(), `${await fmt(first, 'long')}, ${await fmt(first, 'time')} – ${await fmt(at(9, 15), 'time')}`);
  line('invitation: nothing is added before you say so', (await get('team-1@example.com')) === null, true);
  await go();
  let d = await get('team-1@example.com');
  line('invitation: added, with the usual alarm and its email', d && `${d.summary} ${d.date} ${d.time} ${d.endTime} ${d.alarms.map((a) => a.minutes)} ${d.messageId}`, `Team meeting ${key(first)} 14:00 15:00 15 <mail.${no}@example.com>`);
  line('… and it says so', await says(), 'Added to your reminders [Open, Undo]');
  // 2. the same as an attached file, moved: compared with the one that is here
  const moved = at(10, 10); const change = cal('REQUEST', ev('team-1@example.com', 'Team meeting', 1, moved, 'LOCATION:Room 9'));
  await open({ contentType: 'multipart/mixed', parts: [{ contentType: 'text/plain', body: 'Moved.' }], files: [{ name: 'invite.ics', contentType: 'application/ics', text: change }] }, 'Updated: Team meeting');
  await shot('changed');
  line('changed: says what it was', await found(), `Team meeting; Room 9; From Olivia Brown; Changed. Before: ${await fmt(first, 'long')}, ${await fmt(first, 'time')} → Update`);
  await go();
  d = await get('team-1@example.com');
  line('changed: the same reminder, its alarm kept', `${d.date} ${d.time} ${d.location} ${d.alarms.map((a) => a.minutes)}`, `${key(moved)} 10:00 Room 9 15`);
  await main.evaluate(() => [...document.querySelectorAll('.toast button')].at(-1).click()); await sleep(900);
  line('changed: Undo puts it back', (await get('team-1@example.com')).date, key(first));
  await open(withCal(change), 'Updated: Team meeting'); await go();
  await open(withCal(change), 'Updated: Team meeting');
  line('the same email again: nothing to do', await found(), 'Team meeting; Room 9; From Olivia Brown; Already in your reminders. → nothing to do');
  await go('tbFoundText');
  line('the email\'s text can be used instead', (await editor()).summary, 'Updated: Team meeting');
  await close();
  // 3. new mail that cancels it: told; the click shows it, and only Delete deletes it
  const notes = () => bg.evaluate(() => window.__mock.state.notes.length);
  const n0 = await notes();
  let id = await put(withCal(cal('REQUEST', ev('someone-else@example.com', 'Sale!', 0, at(3, 9)))));
  await bg.evaluate((i) => window.__mock.newMail([i]), id); await sleep(500);
  line('new mail with an unknown invitation: no notification', (await notes()) - n0, 0);
  id = await put(withCal(cal('CANCEL', ev('team-1@example.com', 'Team meeting', 2, moved, 'STATUS:CANCELLED'))));
  await bg.evaluate((i) => window.__mock.newMail([i]), id); await sleep(500);
  const note = await bg.evaluate(() => window.__mock.state.notes.at(-1));
  line('new mail cancels it: a notification', `${note.title} / ${note.message}`, 'Cancelled by its organizer: Team meeting / Click here to see it and update your reminders.');
  line('… and the reminder is still there', !!(await get('team-1@example.com')), true);
  await bg.evaluate((x) => window.__mock.clickNote(x), note.id); await sleep(1200);
  line('its click shows it', await found(), 'Team meeting; Room 9; From Olivia Brown; Cancelled by the organizer: this deletes it from your reminders. → Delete');
  await go();
  line('Delete deletes it', `${await get('team-1@example.com')} ${await says()}`, 'null Deleted [Undo]');
  // 4. booking details for programs: one fills the editor in
  const flight = (n, a, b, x, y) => ({ '@context': 'http://schema.org', '@type': 'FlightReservation', reservationNumber: 'ABC123', reservationFor: { '@type': 'Flight', flightNumber: n, airline: { name: 'Sample Air', iataCode: 'XX' }, departureAirport: { name: 'Maple City', iataCode: a }, arrivalAirport: { name: 'Bay Town', iataCode: b }, departureTime: `${key(x)}T${pad(x.getHours())}:${pad(x.getMinutes())}:00`, arrivalTime: `${key(y)}T${pad(y.getHours())}:${pad(y.getMinutes())}:00` } });
  const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script><p>Thank you for booking on January 1, 2030.</p>`;
  await open(html(ld(flight('110', 'MPC', 'BYT', at(20, 20, 15), at(20, 22, 30)))), 'Your booking');
  let e = await editor();
  line('one flight: the editor, filled in', `${e.open} ${e.summary} | ${e.date} ${e.time} | ${e.end} | ${e.location} | ${e.notes.replace(/\n/g, ' / ')}`, `true Flight XX 110, MPC → BYT | ${key(at(20))} 20:15 | 22:30 | Maple City (MPC) | Sample Air / Reservation number: ABC123`);
  await close();
  // several: picked from
  await open(html(ld([flight('110', 'MPC', 'BYT', at(20, 20, 15), at(20, 22, 30)), flight('111', 'BYT', 'MPC', at(27, 9), at(27, 11))])), 'Your booking');
  await shot('bookings');
  line('two flights: both offered', await found(), '[x] Flight XX 110, MPC → BYT; Maple City (MPC) / [x] Flight XX 111, BYT → MPC; Maple City (BYT) → Add');
  await main.evaluate(() => document.querySelector('#tbFound input').click());
  await go();
  line('only what is ticked is added', await main.evaluate(async () => (await window.rf.range(Date.now(), Date.now() + 40 * 864e5, {})).filter((r) => /^Flight/.test(r.summary)).map((r) => r.summary).join()), 'Flight XX 111, BYT → MPC');
  // microdata, and as a list item
  const micro = `<div itemscope itemtype="http://schema.org/LodgingReservation"><meta itemprop="reservationNumber" content="H1"><div itemprop="reservationFor" itemscope itemtype="http://schema.org/LodgingBusiness"><b itemprop="name">Harbour Inn</b><div itemprop="address" itemscope itemtype="http://schema.org/PostalAddress"><span itemprop="streetAddress">1 Pine Street</span></div></div><time itemprop="checkinDate" datetime="${key(at(20))}T15:00">soon</time><time itemprop="checkoutDate" datetime="${key(at(22))}T11:00">later</time></div>`;
  await open(html(micro), 'Your stay');
  e = await editor();
  line('a hotel (microdata)', `${e.summary} | ${e.date} ${e.time} | ${e.end} | ${e.location}`, `Hotel: Harbour Inn | ${key(at(20))} 15:00 | ${key(at(22))} 11:00 | Harbour Inn, 1 Pine Street`);
  await close();
  await open(html(micro), 'Your stay', 'rf-mail-todo');
  e = await editor();
  line('… as a list item', `${e.kind} | ${e.summary} | ${e.date} ${e.time}`, `New list item | Hotel: Harbour Inn | ${key(at(20))} 15:00`);
  await close();
  // damaged details: the text of the email, as before
  await open(html('<script type="application/ld+json">{"@type": "FlightRes</script><p>See you on ' + at(30).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + ' at 9:00 am. schema.org</p>'), 'Plans');
  e = await editor();
  line('damaged details: the email\'s text', `${e.summary} ${e.date} ${e.time}`, `Plans ${key(at(30))} 09:00`);
  await close();
  // 5. the weekday that isn't the date's
  const x = at(12); const wrong = at(14); const long = (y, o) => y.toLocaleDateString('en-US', { ...o, month: 'long', day: 'numeric', year: 'numeric' });
  await open(html(`<p>Appointment: ${wrong.toLocaleDateString('en-US', { weekday: 'long' })}, ${long(x)} at 11:40 am</p>`), 'Appointment');
  e = await editor();
  await shot('weekday');
  line('a weekday that isn\'t the date\'s: said', `${e.date} ${e.time} | ${e.note}`, `${key(x)} 11:40 | The email says ${await fmt(wrong, 'weekdayLong')}, but ${await fmt(x, 'monthDayYear')} is a ${await fmt(x, 'weekdayLong')}. Use ${await fmt(wrong, 'long')}`);
  await main.evaluate(() => document.getElementById('edWkUse').click()); await sleep(300);
  e = await editor();
  line('… its other date, with one click', `${e.date} ${e.time} [${e.note}]`, `${key(wrong)} 11:40 []`);
  await close();
  await open(html(`<p>Appointment: ${long(x, { weekday: 'long' })} at 11:40 am</p>`), 'Appointment');
  line('the right weekday: no note', (await editor()).note, '');
  await close();
}
module.exports = { run };
