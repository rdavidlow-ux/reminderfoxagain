'use strict';
// 0.9.9: calendar files and booking details that come with an email (src/host/invites.js, src/host/bookings.js), and how
// the host offers them. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { Store, dayKey, timeKey } = require('../src/core/store');
const { readInvitation, applyInvitation } = require('../src/host/invites');

const T = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const cal = (method, ...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//made up//EN', ...(method ? [`METHOD:${method}`] : []), ...lines.flat(), 'END:VCALENDAR', ''].join('\r\n');
const ev = (uid, title, seq, ...lines) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, `SEQUENCE:${seq}`, `DTSTAMP:2026122${seq}T080000Z`, 'ORGANIZER;CN=Olivia Brown:mailto:olivia@example.com', 'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:leo@example.com', ...lines.flat(), 'END:VEVENT'];
const when = (ms) => `${dayKey(ms)} ${timeKey(ms)}`;
const dates = (s, uid) => s.occurrences(T(2026, 12, 1), T(2027, 6, 1)).filter((o) => o.uid === uid).map((o) => (o.allDay ? o.date : when(o.start)));
const one = (s, text) => { const r = readInvitation(s, text); assert.equal(r.length, 1); return r[0]; };

const meeting = (seq = 0, start = '20270107T140000', title = 'Team meeting', ...more) => cal('REQUEST', ev('m1', title, seq, `DTSTART:${start}`, 'DURATION:PT1H', 'LOCATION:Room 4', 'BEGIN:VALARM', 'ACTION:EMAIL', 'TRIGGER:-PT1H', 'END:VALARM', ...more));

test('invitations 1. a new one: read exactly, added with the usual alarm and its email', () => {
  const s = new Store('');
  const e = one(s, meeting());
  assert.deepEqual([e.title, e.state, when(e.start), when(e.end), e.location, e.organizer, e.double], ['Team meeting', 'new', '2027-01-07 14:00', '2027-01-07 15:00', 'Room 4', 'Olivia Brown', undefined]);
  assert.equal(s.count(), 0);
  assert.deepEqual(applyInvitation(s, meeting(), ['m1'], { alarmMinutes: 15, messageId: '<a@b>' }), { added: ['m1'], changed: [], removed: [] });
  const d = s.get('m1');
  assert.deepEqual([d.date, d.time, d.endTime, d.alarms.map((a) => a.minutes), d.messageId], ['2027-01-07', '14:00', '15:00', [15], '<a@b>']);
  assert.equal(one(s, meeting()).state, 'same');
  // only what was picked
  assert.deepEqual(applyInvitation(new Store(''), meeting(), []), { added: [], changed: [], removed: [] });
  // no usual alarm: the invitation's own, but not one that sends an email
  const s2 = new Store('');
  applyInvitation(s2, meeting(), ['m1']);
  assert.deepEqual(s2.get('m1').alarms, []);
  // a whole day: at 9:00, as for a new reminder
  const s3 = new Store('');
  const t3 = cal('PUBLISH', ev('d', 'Fair', 0, 'DTSTART;VALUE=DATE:20270110'));
  applyInvitation(s3, t3, ['d'], { alarmMinutes: 15 });
  assert.deepEqual(s3.alarms(T(2027, 1, 9), T(2027, 1, 12)).map((a) => when(a.at)), ['2027-01-10 09:00']);
});

test('invitations 2. a change: what the organizer decides is taken over, what is your own stays', () => {
  const s = new Store('');
  applyInvitation(s, meeting(), ['m1'], { alarmMinutes: 15 });
  s.upsert({ ...s.get('m1'), categories: ['Work'], important: true, alarms: [{ minutes: 30 }] }); // (counts SEQUENCE up here)
  s.upsert({ ...s.get('m1'), alarms: [{ minutes: 30 }, { minutes: 1440 }] });
  assert.equal(one(s, meeting()).state, 'same');
  const next = meeting(1, '20270108T100000', 'Team meeting (moved)');
  const e = one(s, next);
  assert.deepEqual([e.state, when(e.start), when(e.before.start)], ['changed', '2027-01-08 10:00', '2027-01-07 14:00']);
  assert.deepEqual(applyInvitation(s, next, ['m1']).changed, ['m1']);
  const d = s.get('m1');
  assert.deepEqual([d.summary, d.date, d.time, d.categories, d.important, d.alarms.map((a) => a.minutes).sort((a, b) => a - b)], ['Team meeting (moved)', '2027-01-08', '10:00', ['Work'], true, [30, 1440]]);
  // the first email again: here is a newer one, and it isn't put back
  assert.equal(one(s, meeting()).state, 'older');
  assert.deepEqual(applyInvitation(s, meeting(), ['m1']), { added: [], changed: [], removed: [] });
  assert.equal(new Store(s.toString()).get('m1').date, '2027-01-08');
});

test('invitations 3. cancelled: deleted when you say so; one you don\'t have is only told', () => {
  const s = new Store('');
  applyInvitation(s, meeting(), ['m1']);
  const off = cal('CANCEL', ev('m1', '', 2, 'DTSTART:20270107T140000', 'STATUS:CANCELLED'));
  const e = one(s, off);
  assert.deepEqual([e.state, e.title, when(e.start)], ['cancel', 'Team meeting', '2027-01-07 14:00']);
  assert.deepEqual(applyInvitation(s, off, ['m1']).removed, ['m1']);
  assert.equal(s.count(), 0);
  assert.equal(one(s, off).state, 'gone');
  assert.deepEqual(applyInvitation(s, off, ['m1']).removed, []);
});

const weekly = (seq = 0, ...more) => cal('REQUEST', ev('w', 'Choir', seq, 'DTSTART:20270104T190000', 'DTEND:20270104T210000', 'RRULE:FREQ=WEEKLY;COUNT=4', ...more));
test('invitations 4. one date of a series is moved or cancelled: the others stay', () => {
  const s = new Store('');
  applyInvitation(s, weekly(), ['w'], { alarmMinutes: 60 });
  assert.equal(one(s, weekly()).repeatText, 'Weekly on Mon, 4 times');
  const moved = cal('REQUEST', ev('w', 'Choir (hall B)', 1, 'RECURRENCE-ID:20270111T190000', 'DTSTART:20270112T180000', 'DTEND:20270112T200000'));
  const e = one(s, moved);
  assert.deepEqual([e.state, when(e.start), when(e.before.start)], ['changed', '2027-01-12 18:00', '2027-01-11 19:00']);
  applyInvitation(s, moved, ['w']);
  assert.deepEqual(dates(s, 'w'), ['2027-01-04 19:00', '2027-01-12 18:00', '2027-01-18 19:00', '2027-01-25 19:00']);
  assert.deepEqual(s.alarms(T(2027, 1, 1), T(2027, 2, 1)).map((a) => when(a.at)), ['2027-01-04 18:00', '2027-01-12 17:00', '2027-01-18 18:00', '2027-01-25 18:00']);
  assert.equal(one(s, moved).state, 'same');
  // the moved one is cancelled, then one that was never moved
  const cancel = (rid) => cal('CANCEL', ev('w', 'Choir', 2, `RECURRENCE-ID:${rid}`, `DTSTART:${rid}`));
  assert.equal(one(s, cancel('20270111T190000')).state, 'cancelDate');
  applyInvitation(s, cancel('20270111T190000'), ['w']);
  applyInvitation(s, cancel('20270125T190000'), ['w']);
  assert.deepEqual(dates(s, 'w'), ['2027-01-04 19:00', '2027-01-18 19:00']);
  assert.equal(one(s, cancel('20270125T190000')).state, 'gone');
});

test('invitations 5. a series is changed: dates you deleted stay deleted while its dates are the same', () => {
  const s = new Store('');
  applyInvitation(s, weekly(), ['w']);
  s.remove('w', T(2027, 1, 18, 19));
  const place = weekly(1, 'LOCATION:Hall B');
  assert.equal(one(s, place).state, 'changed');
  applyInvitation(s, place, ['w']);
  assert.deepEqual([dates(s, 'w'), s.get('w').location], [['2027-01-04 19:00', '2027-01-11 19:00', '2027-01-25 19:00'], 'Hall B']);
  const later = cal('REQUEST', ev('w', 'Choir', 2, 'DTSTART:20270105T190000', 'DTEND:20270105T210000', 'RRULE:FREQ=WEEKLY;COUNT=4'));
  applyInvitation(s, later, ['w']);
  assert.deepEqual(dates(s, 'w'), ['2027-01-05 19:00', '2027-01-12 19:00', '2027-01-19 19:00', '2027-01-26 19:00']);
});

test('invitations 6. a time zone of its own, no UID, several events, one that you wrote down yourself', () => {
  const zone = ['BEGIN:VTIMEZONE', 'TZID:Head office', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0200', 'END:STANDARD', 'END:VTIMEZONE'];
  const s = new Store('');
  s.upsert({ kind: 'event', summary: 'team  Meeting', date: '2027-01-07', time: '13:30', allDay: false });
  const text = cal('REQUEST', zone, ev('z', 'Call', 0, 'DTSTART;TZID=Head office:20270107T100000'), ev('m1', 'Team meeting', 0, 'DTSTART:20270107T140000'));
  const [z, m] = readInvitation(s, text);
  assert.deepEqual([new Date(z.start).toISOString(), z.double, m.double], ['2027-01-07T08:00:00.000Z', undefined, true]);
  applyInvitation(s, text, ['z']);
  assert.deepEqual([s.count(), new Date(new Store(s.toString()).occurrences(T(2027, 1, 6), T(2027, 1, 9)).find((o) => o.uid === 'z').start).toISOString()], [2, '2027-01-07T08:00:00.000Z']);
});

test('invitations 7. what is no invitation: answers, other text, a damaged file', () => {
  const s = new Store('');
  for (const t of [cal('REPLY', ev('m1', 'x', 0, 'DTSTART:20270107T140000')), 'Hello', '', cal('REQUEST').slice(0, 40)]) assert.deepEqual(readInvitation(s, t), []);
});

// ---------------------------------------------------------------- booking details (all made up)
const { bookingsOf } = require('../src/host/bookings');
const NOW = T(2026, 12, 29, 9);
const book = (data) => bookingsOf(data, { now: NOW });
const flight = (n, from, to, dep, arr, more = {}) => ({ '@context': 'http://schema.org', '@type': 'FlightReservation', reservationNumber: 'ABC123', reservationStatus: 'http://schema.org/ReservationConfirmed', underName: { '@type': 'Person', name: 'Leo' },
  reservationFor: { '@type': 'Flight', flightNumber: n, airline: { '@type': 'Airline', name: 'Sample Air', iataCode: 'XX' }, departureAirport: { '@type': 'Airport', name: 'Maple City', iataCode: from }, arrivalAirport: { '@type': 'Airport', name: 'Bay Town', iataCode: to }, departureTime: dep, arrivalTime: arr }, ...more });

test('bookings 1. flights: there and back, once for two travellers', () => {
  const out = book([flight('110', 'MPC', 'BYT', '2027-03-04T20:15:00', '2027-03-04T22:30:00'), flight('110', 'MPC', 'BYT', '2027-03-04T20:15:00', '2027-03-04T22:30:00', { underName: { name: 'Olivia' } }),
    flight('111', 'BYT', 'MPC', '2027-03-11T23:10:00', '2027-03-12T06:05:00')]);
  assert.deepEqual(out.map((b) => [b.summary, b.date, b.time, b.endDate, b.endTime, b.location, b.notes]), [
    ['Flight XX 110, MPC to BYT', '2027-03-04', '20:15', null, '22:30', 'Maple City (MPC)', 'Sample Air\nReservation number: ABC123'],
    ['Flight XX 111, BYT to MPC', '2027-03-11', '23:10', '2027-03-12', '06:05', 'Maple City (BYT)', 'Sample Air\nReservation number: ABC123']]);
});

test('bookings 2. a time somewhere else is this computer\'s, with the time there in the notes', () => {
  const start = '2027-07-04T20:15:00+05:45';
  const [b] = book(flight('9', 'AAA', 'BBB', start, '2027-07-04T21:00:00+05:45'));
  const d = new Date(start);
  assert.deepEqual([b.start, b.date, b.time], [d.getTime(), dayKey(d), timeKey(d)]);
  assert.match(b.notes, /^Local time there: 20:15\n/);
  // (UTC says nothing about the place)
  assert.doesNotMatch(book(flight('9', 'AAA', 'BBB', '2027-07-04T20:15:00Z', ''))[0].notes, /there/);
});

test('bookings 3. hotel, restaurant, rental car, train, event, delivery, bill', () => {
  const adr = { '@type': 'PostalAddress', streetAddress: '1 Pine Street', addressLocality: 'Bay Town', postalCode: 'A1A 1A1' };
  const out = book({ '@graph': [
    { '@type': 'LodgingReservation', reservationNumber: 'H1', checkinDate: '2027-03-04', checkoutDate: '2027-03-07', reservationFor: { '@type': 'LodgingBusiness', name: 'Harbour Inn', address: adr, telephone: '555-0100' } },
    { '@type': 'FoodEstablishmentReservation', startTime: '2027-03-05T19:00:00', reservationFor: { name: 'Blue Spoon', address: '2 Pine Street' } },
    { '@type': 'RentalCarReservation', pickupTime: '2027-03-06T09:00:00', dropoffTime: '2027-03-06T18:00:00', pickupLocation: { name: 'Bay Cars', address: adr }, reservationFor: { '@type': 'RentalCar', name: 'Small car', rentalCompany: { name: 'Bay Cars' } } },
    { '@type': 'TrainReservation', reservationFor: { '@type': 'TrainTrip', trainNumber: '42', departureStation: { name: 'Bay Town' }, arrivalStation: { name: 'Hillside' }, departureTime: '2027-03-07T08:00', arrivalTime: '2027-03-07T10:00' } },
    { '@type': 'EventReservation', reservationFor: { '@type': 'MusicEvent', name: 'Spring concert', startDate: '2027-03-08T20:00', location: { name: 'Town Hall' } } },
    { '@type': 'Order', orderDelivery: { '@type': 'ParcelDelivery', itemShipped: { name: 'Desk lamp' }, carrier: { name: 'Parcel Co' }, trackingNumber: 'T-77', trackingUrl: 'https://parcels.example/T-77', expectedArrivalFrom: '2027-03-09', expectedArrivalUntil: '2027-03-11' } },
    { '@type': 'Invoice', provider: { name: 'City Water' }, paymentDueDate: '2027-03-20T00:00:00', totalPaymentDue: { price: '64.20', priceCurrency: 'CAD' }, url: 'javascript:alert(1)' },
  ] });
  assert.deepEqual(out.map((b) => [b.summary, b.date, b.time, b.endDate, b.endTime, b.location, b.notes, b.url]), [
    ['Hotel: Harbour Inn', '2027-03-04', null, '2027-03-07', null, 'Harbour Inn, 1 Pine Street, Bay Town, A1A 1A1', 'Reservation number: H1\n555-0100', ''],
    ['Restaurant: Blue Spoon', '2027-03-05', '19:00', null, null, 'Blue Spoon, 2 Pine Street', '', ''],
    ['Rental car: Bay Cars', '2027-03-06', '09:00', null, '18:00', 'Bay Cars, 1 Pine Street, Bay Town, A1A 1A1', '', ''],
    ['Train 42, Bay Town to Hillside', '2027-03-07', '08:00', null, '10:00', 'Bay Town', '', ''],
    ['Spring concert', '2027-03-08', '20:00', null, null, 'Town Hall', '', ''],
    ['Delivery: Desk lamp', '2027-03-11', null, null, null, '', 'Parcel Co\nTracking number: T-77', 'https://parcels.example/T-77'],
    ['Bill: City Water', '2027-03-20', null, null, null, '', '64.20 CAD', '']]);
});

test('bookings 4. what is over, cancelled, has no date or is something else is left out', () => {
  assert.deepEqual(book([
    flight('1', 'AAA', 'BBB', '2026-12-01T10:00', ''), flight('2', 'AAA', 'BBB', '2027-12-01T10:00', '', { reservationStatus: 'http://schema.org/ReservationCancelled' }), flight('3', 'AAA', 'BBB', 'soon', ''),
    { '@type': 'Event', name: 'No date' }, { '@type': 'Organization', name: 'Shop' }, { '@type': 'EmailMessage', potentialAction: {} }, null, 'text', 7, [[[[[[[[[]]]]]]]]], { '@type': 'FlightReservation' },
    { '@type': 'LodgingReservation', checkinDate: '2027-13-40', reservationFor: { name: 'x' } }]), []);
  const many = book(Array.from({ length: 500 }, (x, i) => ({ '@type': 'Event', name: `E${i} ${'x'.repeat(5000)}`, startDate: '2027-01-01' })));
  assert.ok(many.length <= 40 && many.every((b) => b.summary.length <= 200));
  assert.equal(book({ '@type': 'Event', name: '<b>Bold</b> <img src=x>', startDate: '2027-01-01' })[0].summary, 'Bold');
});
