'use strict';
// 0.9.10 in the host core: suggestions from new email, and reminders that wait for an answer. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeThunderbird } = require('./fake-host');

const DAY = 86400000;
const mail = (n, x = {}) => ({ subject: `Report ${n}`, body: 'Please send it to me by October 28, 2026.', date: new Date(2026, 9, 20, 8).getTime(), from: 'Ana Lima <ana@example.com>', messageId: `m${n}@example.com`, headers: {}, calendars: [], data: [], ...x });

test('mail host 1. suggestions are kept until they are dealt with or over, and none comes twice', async () => {
  const tb = fakeThunderbird();
  await tb.host.start();
  assert.equal(await tb.call('mail:suggest', mail(1)), 1);
  assert.equal(await tb.call('mail:suggest', mail(1)), 0); // the same email
  assert.equal(await tb.call('mail:suggest', mail(2, { subject: 'Re: Report 1' })), 0); // the same thing again in the conversation
  assert.equal(await tb.call('mail:suggest', mail(3, { headers: { 'list-id': ['<x>'] } })), 0);
  assert.equal(await tb.call('mail:suggest', mail(4)), 1);
  assert.ok(tb.log.menu.some((m) => m.title === 'Suggestions from email (2)'));
  assert.deepEqual((await tb.call('data:all')).length, 0); // nothing is added
  await tb.advance(1000);
  // after a restart they are still there; so is that the first email was read
  const again = fakeThunderbird(tb.files, tb.now());
  await again.host.start();
  const list = await again.call('sug:list');
  assert.deepEqual(list.map((s) => [s.summary, s.date, s.kind, s.messageId]), [['Report 1', '2026-10-28', 'deadline', '<m1@example.com>'], ['Report 4', '2026-10-28', 'deadline', '<m4@example.com>']]);
  await again.call('sug:drop', [list[0].id]);
  assert.equal(await again.call('mail:suggest', mail(1)), 0);
  assert.equal(await again.call('sug:back', list[0].id), true);
  // added; then its email suggests nothing more, and Undo takes it back
  const uid = await again.call('sug:take', list[1].id, { summary: 'Report 4' });
  assert.deepEqual([(await again.call('data:get', uid)).untilDone, (await again.call('undo:get')).title], [true, 'Report 4']);
  await assert.rejects(again.call('sug:take', list[1].id), /no longer available/);
  await again.call('undo:run');
  assert.equal((await again.call('data:all')).length, 0);
  // its day is over
  await again.advance(9 * DAY);
  assert.deepEqual(await again.call('sug:list'), []);
  // many: the newest 30
  for (let i = 10; i < 50; i++) await again.call('mail:suggest', mail(i, { body: 'Please send it by November 20, 2026.' }));
  assert.equal((await again.call('sug:list')).length, 30);
});

test('mail host 2. a wait of three days; it is looked for an answer before it rings', async () => {
  let asked = 0; let answer = [];
  const tb = fakeThunderbird(new Map(), undefined, { ticking: 60000, findReply: async () => { asked++; return answer; } });
  await tb.host.start();
  const sent = { subject: 'Quarterly report', to: ['ana@example.com'], names: ['Ana Lima <ana@example.com>'], date: tb.now(), messageId: 's1@example.com' };
  const uid = await tb.call('mail:waitFor', sent, 3);
  const d = await tb.call('data:get', uid);
  assert.deepEqual([d.summary, d.date, d.allDay, d.messageId, d.notes], ['Waiting for a reply: Quarterly report', '2026-10-23', true, '<s1@example.com>', 'Sent to Ana Lima <ana@example.com>']);
  assert.match(tb.log.notes.at(-1).title, /^You will be reminded on Friday, October 23 if nobody replies\.$/);
  await tb.advance(3 * DAY - 60000); await tb.settle();
  assert.deepEqual([asked, tb.log.windows.filter((w) => w === 'alarm:show').length], [0, 0]);
  // nobody has answered: it rings
  await tb.advance(5 * 60000); await tb.settle(); await tb.advance(60000);
  assert.deepEqual([asked, tb.log.windows.filter((w) => w === 'alarm:show').length], [1, 1]);
  // the answer comes while it rings: it stops by itself, and that is no step to undo
  assert.deepEqual(await tb.call('mail:answer', { answers: ['s1@example.com'], from: 'ana@example.com', subject: 'Re: Quarterly report', auto: true }), []);
  assert.deepEqual(await tb.call('mail:answer', { answers: ['s1@example.com'], from: 'ana@example.com', subject: 'Re: Quarterly report' }), [uid]);
  assert.equal((await tb.call('data:get', uid)).completed, true);
  assert.equal(tb.log.windows.at(-1), 'alarm:close');
  assert.equal(await tb.call('undo:get'), null);
  // another one, answered in time and read on another device: it never rings
  const two = await tb.call('mail:waitFor', { ...sent, date: tb.now(), messageId: 's2@example.com' }, 1);
  answer = [{ answers: ['s2@example.com'], from: 'ben@example.com', subject: 'x' }];
  const shown = tb.log.windows.length;
  await tb.advance(DAY + 60000); await tb.settle(); await tb.advance(60000);
  assert.deepEqual([(await tb.call('data:get', two)).completed, tb.log.windows.length], [true, shown]);
});

test('mail host 3. an answer that can\'t be looked for, or takes too long, does not keep the alarm back', async () => {
  for (const findReply of [async () => { throw new Error('no search'); }, () => new Promise(() => {})]) {
    const tb = fakeThunderbird(new Map(), undefined, { ticking: 30000, findReply });
    await tb.host.start();
    await tb.call('mail:waitFor', { subject: 'x', to: [], date: tb.now(), messageId: 's@example.com' }, 1);
    await tb.advance(DAY + 5 * 60000); await tb.settle(); await tb.advance(60000);
    assert.equal(tb.log.windows.filter((w) => w === 'alarm:show').length, 1);
  }
});

test('mail host 4. a sent email of last month waits from tomorrow; "Remind me" without an address still works', async () => {
  const tb = fakeThunderbird();
  await tb.host.start();
  const p = await tb.call('mail:wait', { subject: '', to: [], date: new Date(2026, 8, 1).getTime(), messageId: '' });
  assert.deepEqual([p.date, p.prefill.summary, p.prefill.notes, p.prefill.messageId], ['2026-10-21', 'Waiting for a reply: (no description)', '', undefined]);
  const uid = await tb.call('data:save', { kind: 'event', allDay: true, date: p.date, ...p.prefill });
  assert.deepEqual(await tb.call('mail:answer', { answers: [], from: 'ana@example.com', subject: 'Re:' }), []);
  assert.ok((await tb.call('data:get', uid)).waiting);
});
