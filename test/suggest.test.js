'use strict';
// Suggestions from new email, and which email is an answer (src/host/suggest.js). All emails are made up. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { suggestionOf, isBulk, isAuto, answers, isAnswer, WORDS } = require('../src/host/suggest');
const I18N = require('../src/ui/i18n.js');

const NOW = new Date(2026, 9, 20, 10, 0).getTime(); // Tuesday, October 20, 2026
const read = (subject, body, opts = {}) => suggestionOf({ subject, body, date: NOW }, { now: NOW, locale: 'en-CA', ...opts });
const say = (s) => (s ? `${s.kind} ${s.date} ${s.time || '-'}` : 'nothing');

test('suggest 1. what it finds', () => {
  const cases = [
    ['Quarterly report', 'Hi Leo,\n\nPlease send me your part by Friday. Thanks!\n\nAna', 'deadline 2026-10-23 -'],
    ['Quarterly report', 'Could you send me your comments before October 30 at 5 pm?', 'deadline 2026-10-30 17:00'],
    ['Invoice 2031 from Maple Power', 'Your statement is ready.\n\nAmount due: $84.20\nDue date: November 12, 2026\nAccount: 1234', 'pay 2026-11-12 -'],
    ['Your insurance', 'Your home insurance policy expires on December 1, 2026. Contact us to renew.', 'renew 2026-12-01 -'],
    ['Appointment confirmation', 'Your appointment with Dr. Patel is on Thursday, October 29, 2026 at 2:30 pm.\n\nLocation: 12 Main St, Toronto', 'meet 2026-10-29 14:30'],
    ['Lunch?', 'Lunch tomorrow at 12:30? I found a new place.', 'meet 2026-10-21 12:30'],
    ['School trip', 'The form must be returned no later than Nov. 6. Bring a raincoat.', 'deadline 2026-11-06 -'],
    ['Book club on November 5', 'See you there!', 'meet 2026-11-05 -'],
    ['Water shut-off', 'The water will be turned off on October 28 from 9:00 am to noon.', 'meet 2026-10-28 09:00'],
    ['Your files', 'Hi Bill, please send them by Friday.', 'deadline 2026-10-23 -'],
    ['Re: plan', 'Sure, please confirm by tomorrow.', 'deadline 2026-10-21 -'],
  ];
  for (const [subject, body, want] of cases) assert.equal(say(read(subject, body)), want, subject);
  const s = read('Appointment confirmation', 'Hello.\n\nYour appointment with Dr. Patel is on Thursday, October 29, 2026 at 2:30 pm. Bring your card.\n\nLocation: 12 Main St, Toronto');
  assert.equal(s.quote, 'Your appointment with Dr. Patel is on Thursday, October 29, 2026 at 2:30 pm.');
  assert.equal(s.location, '12 Main St, Toronto');
  assert.deepEqual([s.summary, s.alarms, s.untilDone], ['Appointment confirmation', [{ minutes: 60 }], false]);
  assert.deepEqual(read('Lunch?', 'Lunch tomorrow at 12:30?', { alarm: 15 }).alarms, [{ minutes: 15 }]);
});

test('suggest 2. what it leaves alone', () => {
  const none = [
    ['Hello', 'How are you today? It was nice to see you on Friday. Talk soon!'],
    ['Photos', 'Here are the photos from last week.'],
    ['Out of office', 'I am out of the office until November 2, 2026. Please contact Ben.'],
    ['Deal', 'Everything 30% off! The sale ends on October 25, 2026.'],
    ['Your subscription', 'Your payment will be taken automatically by October 25, 2026.'],
    ['Old news', 'The meeting on October 1, 2026 at 3 pm went well.'],
    ['Fiscal year', 'Our fiscal year changes on January 1, 2027.'],
    ['Re: report', 'Thanks, got it.\n\nOn Oct 19, 2026, Leo wrote:\n> Please send it by November 3, 2026.'],
    ['RE: report', 'Thanks, got it.\n\nFrom: Leo Park <leo@example.com>\nSent: Monday, October 19, 2026 9:12 AM\nTo: Ana Lima <ana@example.com>\nSubject: report\n\nPlease send it by November 3, 2026.'],
    ['Meeting', 'The meeting is today at 9 am.'], // that was an hour ago
    ['', ''],
  ];
  for (const [subject, body] of none) assert.equal(say(read(subject, body)), 'nothing', `${subject}: ${body.slice(0, 40)}`);
});

test('suggest 3. the clearest of several dates; alarms that have not passed; long emails', () => {
  assert.equal(say(read('Project', 'The kick-off was moved to November 2, 2026 at 9:00.\n\nPlease submit your plan by October 28, 2026.')), 'deadline 2026-10-28 -');
  assert.deepEqual(read('Bill', 'Please pay the bill by October 21, 2026.').alarms, [{ minutes: -540 }]); // two days before is over
  assert.deepEqual(read('Bill', 'Please pay the bill by October 30, 2026.').alarms, [{ minutes: 2340 }, { minutes: -540 }]);
  const s = read('Notice', `${'This is a long sentence that goes on '.repeat(20)}and please reply by October 28, 2026 ${'because of many things that follow '.repeat(20)}.`);
  assert.ok(s.quote.length < 200 && s.quote.includes('October 28, 2026') && s.quote.startsWith('… ') && s.quote.endsWith(' …'), s.quote);
  const t0 = Date.now();
  read('Big', 'Please send it by Friday, or on Monday, November 2, 2026. '.repeat(3000));
  read('Big', 'x'.repeat(400000)); read('Big', `${'a: b@c '.repeat(9000)}\n`.repeat(5));
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
});

test('suggest 4. every language of the app has its words, and they are found', () => {
  for (const [code] of I18N.LANGUAGES) assert.ok(WORDS[code] || WORDS[code.split('-')[0]], code);
  const cases = [
    ['de', 'Stromrechnung', 'Bitte zahlen Sie den Betrag bis zum 12. November 2026.', 'pay 2026-11-12 -'],
    ['de', 'Unterlagen', 'Könnten Sie mir die Unterlagen bis Freitag schicken?', 'deadline 2026-10-23 -'],
    ['fr', 'Dossier', 'Merci de renvoyer le formulaire avant le 6 novembre 2026.', 'deadline 2026-11-06 -'],
    ['fr', 'Rendez-vous', 'Votre rendez-vous est le 29 octobre 2026 à 14:30.', 'meet 2026-10-29 14:30'],
    ['es-ES', 'Factura', 'El pago vence el 12 de noviembre de 2026.', 'pay 2026-11-12 -'],
    ['it', 'Modulo', 'Si prega di inviare il modulo entro il 6 novembre 2026.', 'deadline 2026-11-06 -'],
    ['nl', 'Formulier', 'Graag het formulier terugsturen vóór 6 november 2026.', 'deadline 2026-11-06 -'],
    ['pt-BR', 'Boleto', 'O pagamento deve ser feito até 12 de novembro de 2026.', 'pay 2026-11-12 -'],
    ['pl', 'Formularz', 'Proszę odesłać formularz do 6 listopada 2026.', 'deadline 2026-11-06 -'],
    ['ru-RU', 'Анкета', 'Пожалуйста, пришлите анкету до 6 ноября 2026.', 'deadline 2026-11-06 -'],
    ['ja-JP', '請求書', 'お支払いは2026年11月12日までにお願いします。', 'pay 2026-11-12 -'],
    ['zh-CN', '表格', '请在2026年11月6日前提交表格。', 'deadline 2026-11-06 -'],
    ['sv-SE', 'Blankett', 'Vänligen skicka blanketten senast 6 november 2026.', 'deadline 2026-11-06 -'],
    ['fi', 'Lomake', 'Pyydämme lähettämään lomakkeen viimeistään 6.11.2026.', 'deadline 2026-11-06 -'],
  ];
  for (const [locale, subject, body, want] of cases) assert.equal(say(read(subject, body, { locale })), want, `${locale} ${body}`);
});

test('suggest 5. newsletters and automatic emails by their headers', () => {
  assert.deepEqual([{}, { 'list-unsubscribe': ['<mailto:x>'] }, { 'list-id': ['a'] }, { precedence: ['bulk'] }, { precedence: ['normal'] }].map(isBulk), [false, true, true, true, false]);
  assert.deepEqual([{}, { 'auto-submitted': ['no'] }, { 'auto-submitted': ['auto-replied'] }, { 'x-autoreply': ['yes'] }, { 'content-type': ['multipart/report; report-type=delivery-status'] }].map(isAuto), [false, false, true, true, true]);
  assert.deepEqual(answers({ 'in-reply-to': ['<b@x>'], references: ['<a@x>\r\n <b@x>'] }), ['b@x', 'a@x']);
});

test('suggest 6. which email is the answer', () => {
  const w = { messageId: '<r1@example.com>', to: ['ana@example.com'], subject: 'Quarterly report draft' };
  const m = (x) => ({ answers: [], from: 'ana@example.com', mine: false, auto: false, subject: 'Re: Quarterly report draft', ...x });
  const yes = [m({ answers: ['r1@example.com'], from: 'ben@example.com', subject: 'Something else' }), m({}), m({ subject: 'AW: quarterly  report draft', from: 'Ana@Example.com' })];
  const no = [m({ answers: ['r1@example.com'], auto: true }), m({ answers: ['r1@example.com'], mine: true }), m({ from: 'zoe@example.com' }), m({ subject: 'Quarterly report draft' }), m({ subject: 'Re: Lunch' }), m({ answers: ['other@example.com'] }), null];
  assert.deepEqual(yes.map((x) => isAnswer(w, x)), yes.map(() => true));
  assert.deepEqual(no.map((x) => isAnswer(w, x)), no.map(() => false));
  assert.equal(isAnswer({ ...w, messageId: '', subject: '' }, m({ subject: 'Re: ' })), false);
});
