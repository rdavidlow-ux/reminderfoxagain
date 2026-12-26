'use strict';
// Made-up calendars to subscribe to in the UI checks: four events around today (tools/ui/subscriptions.js), and a club's,
// some with an alarm of their own (tools/ui/sub-alarms.js).
//   node tools/sample-calendar.js serve <port>   serves them at /_cal/holidays.ics and /_cal/club.ics (a 404 for the rest)
const pad = (n) => String(n).padStart(2, '0');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; };
const ev = (uid, start, summary, extra = []) => ['BEGIN:VEVENT', `UID:${uid}@sample.example`, 'DTSTAMP:20260101T000000Z', start, `SUMMARY:${summary}`, ...extra, 'END:VEVENT'];
function text() {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ReminderFoxAgain//Sample holidays//EN', 'X-WR-CALNAME:Sample holidays',
    ...ev('founders', `DTSTART;VALUE=DATE:${day(3)}`, "Founders' Day (sample)"),
    ...ev('lantern', `DTSTART;VALUE=DATE:${day(10)}`, 'Lantern Night (sample)', ['LOCATION:Harbour Park']),
    ...ev('marathon', `DTSTART:${day(1)}T180000`, 'City marathon (sample)'),
    ...ev('fair', `DTSTART;VALUE=DATE:${day(-5)}`, 'Spring Fair (sample)'),
    'END:VCALENDAR', ''].join('\r\n');
}
// the club's: the warm-up starts half a minute after its alarm, which rings half a minute from now
function club() {
  const rings = (trigger) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Club', `TRIGGER:${trigger}`, 'END:VALARM'];
  const d = new Date(Date.now() + 60000);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ReminderFoxAgain//Sample club//EN', 'X-WR-CALNAME:Sample club',
    ...ev('warmup', `DTSTART:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`, 'Warm-up (sample)', rings('-PT30S')),
    ...ev('training', `DTSTART:${day(2)}T183000`, 'Training (sample)', rings('-PT45M')),
    ...ev('dinner', `DTSTART:${day(3)}T190000`, 'Club dinner (sample)'),
    ...ev('clubday', `DTSTART;VALUE=DATE:${day(4)}`, 'Club day (sample)'),
    'END:VCALENDAR', ''].join('\r\n');
}
// a calendar of 11 MB with no stated length, sent in parts: it is refused once it is over 10 MB (security audit)
function sendHuge(res) {
  res.writeHead(200, { 'content-type': 'text/calendar' });
  const part = `BEGIN:VCALENDAR\r\n${'X-PAD:'.padEnd(1022, 'x')}\r\n`.repeat(64);
  let n = 0;
  const more = () => { while (n < 170) { n++; if (!res.write(part)) { res.once('drain', more); return; } } res.end(); };
  res.on('error', () => {}); more();
}
module.exports = { text, club, sendHuge };
if (require.main === module && process.argv[2] === 'serve') {
  require('http').createServer((req, res) => {
    if (req.url.split('?')[0] === '/_cal/huge.ics') { sendHuge(res); return; }
    if (req.url.split('?')[0] === '/_cal/holidays.ics') { res.writeHead(200, { 'content-type': 'text/calendar' }); res.end(text()); return; }
    if (req.url.split('?')[0] === '/_cal/club.ics') { res.writeHead(200, { 'content-type': 'text/calendar' }); res.end(club()); return; }
    res.writeHead(404); res.end('not found');
  }).listen(Number(process.argv[3]) || 8765, '127.0.0.1');
}
