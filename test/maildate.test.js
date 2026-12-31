'use strict';
// Unit tests for finding the date an email is about (src/host/maildate.js), used by "Add reminder…" on an email in
// the Thunderbird add-on. The email was sent on Thu Oct 29, 2026 at 10:00; "today" is Sat Oct 31, 2026.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findDate, reminderFromEmail } = require('../src/host/maildate');

const REF = new Date(2026, 9, 29, 10, 0).getTime();
const NOW = new Date(2026, 9, 31, 9, 0).getTime();
const find = (text, locale = 'en-US', now = NOW, ref = REF) => { const r = findDate(text, { ref, now, locale }); return r && [r.date, r.time]; };

test('maildate 1. written dates, with and without a year or weekday', () => {
  assert.deepEqual(find('Dentist appointment on November 3, 2026'), ['2026-11-03', null]);
  assert.deepEqual(find('Your car service is booked for Tuesday, Nov 3rd'), ['2026-11-03', null]);
  assert.deepEqual(find('Renewal due 15 December 2026'), ['2026-12-15', null]);
  assert.deepEqual(find('the 3rd of November'), ['2026-11-03', null]);
  assert.deepEqual(find('Party on Sept 12'), ['2027-09-12', null]); // no year: the next Sep 12 after the email
  assert.deepEqual(find('ISO style 2026-11-20 please'), ['2026-11-20', null]);
});

test('maildate 2. times next to the date', () => {
  assert.deepEqual(find('Meeting on Nov 4 at 2:30 pm in room 4'), ['2026-11-04', '14:30']);
  assert.deepEqual(find('Call: November 5, 2026, 9 a.m.'), ['2026-11-05', '09:00']);
  assert.deepEqual(find('Flight leaves 2026-11-12 14:05'), ['2026-11-12', '14:05']);
  assert.deepEqual(find('Lunch at noon on Friday', 'en-US', NOW, NOW), ['2026-11-06', '12:00']); // read on Saturday: next Friday
  assert.deepEqual(find('at 3pm on November 9'), ['2026-11-09', '15:00']);
  assert.deepEqual(find('Nov 10, 2026, 12 people are coming'), ['2026-11-10', null]); // a bare number is not a time
});

test('maildate 3. numbers in the order of the locale', () => {
  assert.deepEqual(find('Due 11/03/2026', 'en-US'), ['2026-11-03', null]);
  assert.deepEqual(find('Due 03/11/2026', 'en-GB'), ['2026-11-03', null]);
  assert.deepEqual(find('Fällig am 3.11.2026 um 14:00 Uhr', 'de'), ['2026-11-03', '14:00']);
  assert.equal(find('Due 13/13/2026', 'en-US'), null);
  // year first is always year, month, day, whatever the locale (found in a real email: "Due date\n\n2026/11/02")
  assert.deepEqual(find('Due date\n\n2026/11/02', 'en-US'), ['2026-11-02', null]);
  assert.deepEqual(find('Due date: 2026/11/02', 'en-GB'), ['2026-11-02', null]);
  assert.deepEqual(find('Frist 2026.11.02 14:00', 'de'), ['2026-11-02', '14:00']);
  assert.deepEqual(find('締め切り：2026年11月2日', 'ja-JP'), ['2026-11-02', null]);
  assert.equal(find('2026/13/02 or 2026/11-02', 'en-US'), null); // no month 13; mixed separators are not a date
});

test('maildate 4. words: today, tomorrow and weekdays are read from the day the email was sent', () => {
  // sent Thu Oct 29: "tomorrow" was Fri Oct 30, which is already past today (Oct 31), so nothing is found
  assert.equal(find('Can we talk tomorrow?'), null);
  // read the same day it was sent
  assert.deepEqual(find('Can we talk tomorrow at 10:30?', 'en-US', REF, REF), ['2026-10-30', '10:30']);
  assert.deepEqual(find('See you next Monday'), ['2026-11-02', null]);
  assert.deepEqual(find('Book club this Thursday 7pm'), ['2026-11-05', '19:00']);
  assert.equal(find('the sun was out and we wed in May'), null);
});

test('maildate 5. other languages: month and weekday names of the locale', () => {
  assert.deepEqual(find('Rendez-vous le 12 novembre 2026 à 15h30', 'fr'), ['2026-11-12', '15:30']);
  assert.deepEqual(find('Termin am 3. Dezember', 'de'), ['2026-12-03', null]);
  assert.deepEqual(find('Cita el 5 de noviembre de 2026', 'es-ES'), ['2026-11-05', null]);
  assert.deepEqual(find('Встреча 20 ноября 2026', 'ru-RU'), ['2026-11-20', null]);
});

test('maildate 6. past dates and quoted replies are passed over; the first date ahead wins', () => {
  assert.deepEqual(find('We met on October 1, 2026. Next meeting: November 18, 2026.'), ['2026-11-18', null]);
  const reply = 'Sounds good.\n\nOn Thu, Oct 29, 2026 at 10:00 AM, Olivia <o@example.com> wrote:\n> Let us meet on December 1, 2026.';
  assert.equal(find(reply), null);
  assert.equal(find('> quoted: January 5, 2027'), null);
  assert.equal(find('Save the date: 2031-05-01'), null); // years away
});

test('maildate 7. the reminder for an email: subject without Re:, date from the subject first, then the text', () => {
  const r = reminderFromEmail({ subject: 'Re: Fwd: Car service at the dealer', date: REF, body: 'Hi Leo,\nyour car service is on Tuesday, Nov 3rd at 8:00 am.\nThanks' }, { now: NOW, locale: 'en-CA' });
  assert.deepEqual(r, { summary: 'Car service at the dealer', date: '2026-11-03', time: '08:00', location: null, found: 'Tuesday, Nov 3rd' });
  const s = reminderFromEmail({ subject: 'Parent-teacher interview Nov 12 at 6:30 pm', date: REF, body: 'Another date: Nov 20' }, { now: NOW, locale: 'en-US' });
  assert.equal(s.date, '2026-11-12');
  assert.equal(s.time, '18:30');
  const none = reminderFromEmail({ subject: 'Newsletter', date: REF, body: 'No dates here.' }, { now: NOW, locale: 'en-US' });
  assert.deepEqual(none, { summary: 'Newsletter', date: null, time: null, location: null, found: null });
});

test('maildate 8. a time with its own label, next to the date or on another line', () => {
  // found in a real email
  assert.deepEqual(find('Appointment Date: Thursday, November 26, 2026 , Time 11:40 AM , Location: Canadian Blood Services'), ['2026-11-26', '11:40']);
  assert.deepEqual(find('Date: Nov 26, 2026\nTime: 9:15 am\nRoom 4'), ['2026-11-26', '09:15']);
  assert.deepEqual(find('Datum: 26.11.2026\nUhrzeit: 14:30 Uhr', 'de'), ['2026-11-26', '14:30']);
  assert.deepEqual(find('Date : 26 novembre 2026 - Heure : 15h30', 'fr'), ['2026-11-26', '15:30']);
  assert.deepEqual(find('Date: Nov 26, 2026\nTime zone: Eastern'), ['2026-11-26', null]); // no time after the label
});

test('maildate 9. the place: a labelled field, with the address lines under it, or a street address', () => {
  const { findLocation } = require('../src/host/maildate');
  // found in a real email: the location field, a blank line, then the street address
  assert.equal(findLocation('Appointment Date: Thursday, November 26, 2026 , Time 11:40 AM , Location: Canadian Blood Services, Yonge & Bloor\n\n2 Bloor St E, M4W 1A8.'),
    'Canadian Blood Services, Yonge & Bloor, 2 Bloor St E, M4W 1A8');
  assert.equal(findLocation('Where: Room 4B  Phone: 416-555-0100'), 'Room 4B');
  assert.equal(findLocation('Address:\n123 Main Street\nToronto, ON M5V 2T6\n\nSee you there'), '123 Main Street, Toronto, ON M5V 2T6');
  assert.equal(findLocation('Hi,\nwe are at\n55 Queen St W, Toronto\nfrom 9.'), '55 Queen St W, Toronto');
  assert.equal(findLocation('Ort: Praxis Dr. Weber, Hauptstraße 12\n10115 Berlin'), 'Praxis Dr. Weber, Hauptstraße 12, 10115 Berlin');
  assert.equal(findLocation('Lieu : Salle des fêtes'), 'Salle des fêtes');
  assert.equal(findLocation('Thanks!\n> Location: an old place'), null); // quoted
  assert.equal(findLocation('No place in this one. We have 3 kids.'), null);
});

// ---------------------------------------------------------------- 0.9.9
const off = (text, locale = 'en-US', ref = REF, now = NOW) => { const r = findDate(text, { ref, now, locale }); return r && [r.date, r.weekday ? [r.weekday.said, r.weekday.other] : null]; };
test('maildate 10. a weekday that is not the date\'s: said, with the nearest date that has it', () => {
  // found in a real email
  assert.deepEqual(off('Appointment: Saturday, November 26, 2026 at 11:40 AM'), ['2026-11-26', [6, '2026-11-28']]);
  assert.deepEqual(off('Thursday, November 26, 2026'), ['2026-11-26', null]);
  for (const t of ['Sat, Nov 26', 'Sat. 26 November 2026', 'Saturday 26th of November', 'Saturday 2026-11-26', 'Saturday, 11/26/2026', 'November 26, 2026 (Saturday)', 'Nov 26, Saturday, at noon']) {
    assert.deepEqual(off(t), ['2026-11-26', [6, '2026-11-28']], t);
  }
  assert.deepEqual(off('Monday, November 26, 2026'), ['2026-11-26', [1, '2026-11-23']]); // the nearest is before it
  assert.deepEqual(off('Friday, November 2, 2026'), ['2026-11-02', [5, '2026-11-06']]); // October 30 has passed
  assert.deepEqual(off('Samstag, 26. November 2026', 'de'), ['2026-11-26', [6, '2026-11-28']]);
  assert.deepEqual(off('Sa., 26.11.2026', 'de'), ['2026-11-26', [6, '2026-11-28']]);
  assert.deepEqual(off('sam. 26 novembre 2026', 'fr'), ['2026-11-26', [6, '2026-11-28']]);
  assert.deepEqual(off('Суббота, 26 ноября 2026', 'ru-RU'), ['2026-11-26', [6, '2026-11-28']]);
});

test('maildate 11. what is no weekday of the date is left alone', () => {
  assert.deepEqual(off('We sat November 26, 2026 aside'), ['2026-11-26', null]); // a word
  assert.deepEqual(off('Voici mon 26 novembre 2026', 'fr'), ['2026-11-26', null]);
  assert.deepEqual(off('On Nov 26, Saturday Nov 28 and Sunday'), ['2026-11-26', null]); // the next date's weekday
  assert.deepEqual(off('See you next Monday'), ['2026-11-02', null]);
  // without a year: the one that has just been is not next year's
  assert.equal(off('Thanks for coming on Saturday, October 24!'), null);
  assert.deepEqual(off('Saturday, January 9'), ['2027-01-09', null]);
});

test('mail dates: from when to when (0.9.10)', () => {
  const at = (text) => { const r = findDate(text, { ref: new Date(2026, 9, 20).getTime(), now: new Date(2026, 9, 20).getTime(), locale: 'en-CA' }); return r && r.time; };
  for (const [text, want] of [['on October 28 from 9:00 am to noon', '09:00'], ['November 3 between 8 and 10 am', '08:00'], ['Nov 3, 2–3:30 pm', '14:00'], ['Nov 3 from 11 to 1 pm', '11:00'], ['Nov 3, 11 am - 1 pm', '11:00'],
    ['Nov 3, 14:00-15:00', '14:00'], ['Nov 3 from 5 to 9 people', null], ['Nov 3 to 5', null], ['Nov 3 and 4', null], ['Nov 3, 12 to 1 pm', '12:00'], ['November 3 at 2:30 pm', '14:30']]) assert.equal(at(text), want, text);
});
