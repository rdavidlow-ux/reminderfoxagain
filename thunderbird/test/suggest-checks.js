'use strict';
// The checks of tb-suggest.js (run.js): suggestions from new email as cards, and "Remind me if nobody replies". Everything
// in the emails is made up.
const pad = (n) => String(n).padStart(2, '0');
const at = (n, h = 0, mi = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, mi); };
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const long = (d) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

async function run({ bg, main, line, sleep }) {
  // RF_MAIL_SHOTS=<folder>: pictures of what is shown on the way
  const shot = async (name) => { if (!process.env.RF_MAIL_SHOTS) return; await main.evaluate(() => { for (const t of document.querySelectorAll('.toast')) t.classList.add('hidden'); }); await main.screenshot({ path: `${process.env.RF_MAIL_SHOTS}/${name}.png` }); };
  let no = 700;
  // a new email: in the inbox, or as folder says; more: other headers, other parts; read: it was read on another device
  const mail = async (author, subject, text, { headers = {}, parts, folder, read, date = new Date() } = {}) => {
    const id = ++no;
    const m = { id, author, subject, date: date.toISOString(), headerMessageId: `new.${id}@example.com` };
    await bg.evaluate(([i, p, msg, f, quiet]) => { window.__mock.addMessage(i, p); return quiet ? window.__mock.putEmail(msg) : window.__mock.newEmail([msg], f); },
      [id, { headers, contentType: 'multipart/alternative', parts: parts || [{ contentType: 'text/plain', body: text }] }, m, folder || null, !!read]);
    await sleep(500);
    return m.headerMessageId;
  };
  const bar = () => main.evaluate(() => { const b = document.getElementById('tbSugBar'); return b.offsetParent ? b.textContent : 'hidden'; });
  const click = async (sel, wait = 700) => { await main.evaluate((s) => document.querySelector(s).click(), sel); await sleep(wait); };
  const cards = () => main.evaluate(() => { const d = document.getElementById('tbSuggest'); return d.open ? [...d.querySelectorAll('.sug')].map((c) => (c.classList.contains('done') ? `done: ${c.querySelector('.note').textContent}` : `${c.querySelector('.chip').textContent}: ${c.querySelector('b').textContent}`)).join(' | ') : 'closed'; });
  const all = () => main.evaluate(async () => JSON.stringify(await window.rf.all())).then((x) => JSON.parse(x));
  const item = async (s) => (await all()).find((d) => d.summary === s);
  const says = () => main.evaluate(() => { const t = document.querySelector('.toast:not(.hidden)'); return t ? `${t.firstChild.nodeValue} [${[...t.querySelectorAll('button')].map((b) => b.textContent).join(', ')}]` : 'nothing'; });
  await main.evaluate(async () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); await window.__rf.setSetting({ defaultAlarm: 15 }); });

  // ---------------------------------------------------------------- 1. what makes a suggestion
  line('no suggestions yet', await bar(), 'hidden');
  const due = at(12); const visit = at(9, 14, 30);
  const invoice = await mail('Maple Power <billing@power.example.com>', 'Invoice 2031', '', { parts: [{ contentType: 'text/html', body: `<html><body><p>Hello Leo,</p><table><tr><td>Amount due</td><td>$84.20</td></tr><tr><td>Due date</td><td>${long(due)}</td></tr></table></body></html>` }] });
  line('a bill', await bar(), '✉ Suggestions from email (1)');
  await mail('Ana Lima <ana@example.com>', 'Quarterly report', `Hi Leo,\n\nPlease send me your comments by ${long(at(6))}. Thank you!\n\nAna`);
  await mail('Clinic <desk@clinic.example.com>', 'Your visit', `Your appointment is on ${long(visit)} at 2:30 pm.\n\nLocation: 12 Main St, Toronto`);
  await mail('Shop <news@shop.example.com>', 'Join our party', `Please reply by ${long(at(5))}!`, { headers: { 'list-unsubscribe': ['<https://shop.example.com/u>'] } });
  await mail('Ben Ortiz <ben@example.com>', 'Photos', 'Here they are. How are you today?');
  await mail('Leo Park <leo@example.com>', 'Note to self', `Please pay the rent by ${long(at(5))}.`);
  await mail('Ana Lima <ana@example.com>', 'Old one', `Please reply by ${long(at(5))}.`, { date: at(-9) });
  await mail('Ana Lima <ana@example.com>', 'In another folder', `Please reply by ${long(at(5))}.`, { folder: { path: '/Lists', specialUse: [] } });
  line('not from a newsletter, a chat, an email of your own, an old one or another folder', await bar(), '✉ Suggestions from email (3)');
  line('the button\'s menu has them', await bg.evaluate(() => (window.__mock.state.menus.find((m) => m.id === 'rf-suggestions') || {}).title), 'Suggestions from email (3)');
  const before = (await all()).length;

  // ---------------------------------------------------------------- 2. the cards
  await bg.evaluate(() => window.__mock.clickMenu('rf-suggestions')); await sleep(900);
  line('the cards', await cards(), 'To pay: Invoice 2031 | Deadline: Quarterly report | Appointment: Your visit');
  await shot('suggestions');
  const text = (i) => main.evaluate((n) => [...document.querySelectorAll('#tbSuggest .sug')[n].querySelectorAll(':scope > span, .sug-top > .note, blockquote')].map((x) => x.textContent).join(' / '), i);
  const f = (d, n) => main.evaluate(([t, k]) => window.RF.fmt[k](t), [d.getTime(), n]);
  line('a card: who, when, the words it is from, its alarms', await text(1), `From Ana Lima / ${await f(at(6), 'long')} / Please send me your comments by ${long(at(6))}. / 🔔 ${await f(at(5, 9), 'date')}, ${await f(at(5, 9), 'time')}  ·  ${await f(at(6, 9), 'date')}, ${await f(at(6, 9), 'time')}  ·  Until done`);
  line('nothing is added by itself', (await all()).length, before);
  await click('#tbSuggest .sug [data-sug=add]', 1200);
  let d = await item('Invoice 2031');
  line('Add: a reminder that asks until it is done', d && `${d.date} ${d.time} ${d.alarms.map((a) => a.minutes)} ${d.untilDone} ${d.messageId}`, `${key(due)} null 2340,-540 true <${invoice}>`);
  line('… and the card says so', await cards(), 'done: Added to your reminders | Deadline: Quarterly report | Appointment: Your visit');
  await shot('suggestion-added');
  await click('#tbSuggest [data-u=undo]', 1500);
  line('its Undo takes it back, and the card with it', `${!!(await item('Invoice 2031'))} ${(await cards()).split(' | ').sort().join(' | ')}`, 'false Appointment: Your visit | Deadline: Quarterly report | To pay: Invoice 2031');
  // Edit… opens the editor; the card goes when it is saved
  const press = (title, act, wait) => main.evaluate(([t, a]) => { [...document.querySelectorAll('#tbSuggest .sug:not(.done)')].find((c) => c.querySelector('b').textContent === t).querySelector(`[data-sug=${a}]`).click(); }, [title, act]).then(() => sleep(wait || 900));
  await press('Your visit', 'edit');
  line('Edit… opens it in the editor', await main.evaluate(() => { const v = (x) => document.getElementById(x).value; return `${document.getElementById('editor').open} ${v('edSummary')} ${v('edDate')} ${v('edTime')} ${v('edLocation')} ${v('edAlarm')}`; }), `true Your visit ${key(visit)} 14:30 12 Main St, Toronto 15`);
  await click('#edCancel'); line('… cancelled: still suggested', await bar(), '✉ Suggestions from email (3)');
  await click('#tbSugBar'); await press('Your visit', 'edit');
  await main.evaluate(() => { document.getElementById('edSummary').value = 'Eye clinic'; }); await click('#edSave', 1000);
  line('… saved: no longer', `${(await item('Eye clinic')).time} ${await bar()}`, '14:30 ✉ Suggestions from email (2)');
  // Ignore; after the last one the window closes
  await click('#tbSugBar'); await press('Quarterly report', 'drop');
  line('Ignore', (await cards()).split(' | ').sort().join(' | '), 'To pay: Invoice 2031 | done: Ignored');
  await press('Invoice 2031', 'add', 1300);
  line('the last one closes the window', `${await cards()} / ${await says()} / ${await bar()}`, 'closed / Added to your reminders [Open, Undo] / hidden');

  // ---------------------------------------------------------------- 3. invitations and bookings; the same email again
  const s = at(8, 10); const stamp = (x) => `${key(x).replace(/-/g, '')}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'METHOD:REQUEST', 'BEGIN:VEVENT', 'UID:sug-1@example.com', 'DTSTAMP:20261201T080000Z', 'SUMMARY:Planning', `DTSTART:${stamp(s)}`, 'DURATION:PT1H', 'LOCATION:Room 4', 'ORGANIZER:mailto:olivia@example.com', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  await mail('Olivia Brown <olivia@example.com>', 'Invitation: Planning', '', { parts: [{ contentType: 'text/plain', body: 'Join us.' }, { contentType: 'text/calendar', body: ics }] });
  const ld = { '@context': 'http://schema.org', '@type': 'LodgingReservation', reservationNumber: 'H1', reservationFor: { '@type': 'LodgingBusiness', name: 'Harbour Inn', address: '1 Pine Street' }, checkinDate: `${key(at(20))}T15:00:00`, checkoutDate: `${key(at(22))}T11:00:00` };
  await mail('Harbour Inn <stay@inn.example.com>', 'Your stay', '', { headers: { 'list-unsubscribe': ['<https://x>'] }, parts: [{ contentType: 'text/html', body: `<html><body><script type="application/ld+json">${JSON.stringify(ld)}</script><p>schema.org</p></body></html>` }] });
  await click('#tbSugBar');
  line('an invitation and a booking, exactly', await cards(), 'Invitation: Planning | Booking: Hotel: Harbour Inn');
  await press('Planning', 'add', 1300);
  line('the invitation is added with its ID and the usual alarm', await main.evaluate(async () => { const x = await window.rf.get('sug-1@example.com'); return x && `${x.date} ${x.time} ${x.endTime} ${x.location} ${x.alarms.map((a) => a.minutes)}`; }), `${key(s)} 10:00 11:00 Room 4 15`);
  await click('#tbSugClose');
  await mail('Olivia Brown <olivia@example.com>', 'Reminder: Planning', '', { parts: [{ contentType: 'text/calendar', body: ics }] });
  line('what is there already is not suggested again', await bar(), '✉ Suggestions from email (1)');
  // the text in an email is never read as code
  await mail('Zoe <zoe@example.com>', '<img src=x onerror="window.__hit=1">', `Please reply <img src=x onerror="window.__hit=1"> by ${long(at(5))}.`);
  await click('#tbSugBar');
  line('markup in an email stays text', `${(await cards()).split(' | ')[1]} ${await main.evaluate(() => String(window.__hit))}`, 'Deadline: <img src=x onerror="window.__hit=1"> undefined');
  await click('#tbSugNone');
  line('Ignore all', `${await cards()} ${await bar()}`, 'closed hidden');
  await main.evaluate(() => window.rf.setSettings({ tbSuggest: false })); await sleep(300);
  await mail('Ana Lima <ana@example.com>', 'Another report', `Please send it by ${long(at(6))}.`);
  line('turned off in Settings: none', `${await main.evaluate(() => document.getElementById('stTbSug').checked)} ${await bar()}`, 'false hidden');
  await main.evaluate(() => window.rf.setSettings({ tbSuggest: true }));

  // ---------------------------------------------------------------- 4. Remind me if nobody replies
  const waiting = async (s2) => { const x = await item(`Waiting for a reply: ${s2}`); return x ? `${x.date} ${x.completed ? 'done' : 'open'}` : 'none'; };
  const send = async (tab, days, subject, mid) => {
    await bg.evaluate(([t, n]) => window.__mock.clickMenu(`rf-cmp-${n}`, {}, { id: t }), [tab, days]);
    await bg.evaluate(([t, su, m]) => window.__mock.send(t, { subject: su, plainTextBody: 'Hello', to: ['Ana Lima <ana@example.com>'], cc: ['ben@example.com'] }, { mode: 'sendNow', headerMessageId: m }), [tab, subject, mid]);
    await sleep(900);
  };
  await send(20, 3, 'Budget draft', 'sent.1@example.com');
  d = await item('Waiting for a reply: Budget draft');
  line('after sending: a reminder in three days, linked to the email', d && `${d.date} ${d.allDay} ${d.alarms.map((a) => a.minutes)} ${d.messageId} ${d.notes}`, `${key(at(3))} true -540 <sent.1@example.com> Sent to Ana Lima <ana@example.com>, ben@example.com`);
  line('… without opening the editor', await main.evaluate(() => document.getElementById('editor').open), false);
  line('… and it says so', await bg.evaluate(() => { const n = window.__mock.state.notes.at(-1); return `${n.title} / ${n.message}`; }), `You will be reminded on ${at(3).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })} if nobody replies. / Budget draft`);
  const re = { 'in-reply-to': ['<sent.1@example.com>'], references: ['<sent.1@example.com>'] };
  await mail('Ana Lima <ana@example.com>', 'Automatic reply: Budget draft', 'I am away.', { headers: { ...re, 'auto-submitted': ['auto-replied'] } });
  await mail('Zoe <zoe@example.com>', 'Budget draft ideas', 'Hello');
  line('an automatic answer, or another email, is no answer', await waiting('Budget draft'), `${key(at(3))} open`);
  await mail('Ben Ortiz <ben@example.com>', 'Re: Budget draft', 'Looks good!', { headers: re, folder: { path: '/Work', specialUse: [] } });
  line('an answer, in any folder: done', await waiting('Budget draft'), `${key(at(3))} done`);
  // one sent before: the message list's menu, for the person's own emails only
  const menuOn = (author) => bg.evaluate((a) => window.__mock.showMenu('message_list', { selectedMessages: { messages: [{ id: 1, author: a }] } }), author);
  line('the menu of an email from someone else', (await menuOn('Ana Lima <ana@example.com>')).join(' | '), 'Add reminder… | Add list item…');
  line('… and of one of your own', (await menuOn('Leo Park <LEO@example.com>')).join(' | '), 'Add reminder… | Add list item… | Remind me if nobody replies…');
  await bg.evaluate((when) => window.__mock.clickMenu('rf-mail-wait', { selectedMessages: { messages: [{ id: 1, author: 'Leo Park <leo@example.com>', subject: 'Garden fence', recipients: ['Ana Lima <ana@example.com>'], ccList: [], date: when, headerMessageId: 'sent.2@example.com' }] } }), at(-1, 12).toISOString());
  await sleep(1200);
  await shot('wait-editor');
  line('it opens the editor, three days after it was sent', await main.evaluate(() => `${document.getElementById('edSummary').value} ${document.getElementById('edDate').value}`), `Waiting for a reply: Garden fence ${key(at(2))}`);
  // its day is today: the alarm is due as soon as it is nine; before it rings, the answer is looked for
  await main.evaluate((k) => { const e = document.getElementById('edDate'); e.value = k; e.dispatchEvent(new Event('change', { bubbles: true })); const a = document.getElementById('edAlarmAt'); a.value = '00:00'; a.dispatchEvent(new Event('change', { bubbles: true })); }, key(new Date()));
  await mail('Ana Lima <ana@example.com>', 'Re: Garden fence', 'Yes!', { read: true, headers: { references: ['<sent.2@example.com>'] } });
  const windows = () => bg.evaluate(() => window.__mock.state.windows.size);
  const w0 = await windows();
  await click('#edSave', 1000);
  const rung = await windows();
  line('about to ring: the answer read on the phone is found first', rung - w0, 0);
  for (let i = 0; i < 100 && !/done$/.test(await waiting('Garden fence')); i++) await sleep(500);
  line('… and the reminder is done without ringing', `${(await waiting('Garden fence')).split(' ')[1]} ${(await windows()) - w0}`, 'done 0');
}
// the same in German: a German email, and every word of the card but the email's own
async function german({ bg, main, line, sleep }) {
  const d = at(12);
  const text = `Guten Tag,\n\nbitte zahlen Sie den Betrag bis zum ${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
  await bg.evaluate(([t, day]) => { window.__mock.addMessage(900, { headers: {}, contentType: 'text/plain', body: t }); return window.__mock.newEmail([{ id: 900, author: 'Stadtwerke <info@example.com>', subject: 'Rechnung 7', date: day, headerMessageId: 'de.1@example.com' }]); }, [text, new Date().toISOString()]);
  await sleep(700);
  await main.evaluate(() => document.getElementById('tbSugBar').click()); await sleep(900);
  line('a German email, a German card', await main.evaluate(() => { const c = document.querySelector('#tbSuggest .sug'); return [document.getElementById('tbSugTitle').textContent, c.querySelector('.chip').textContent, c.querySelector('.note').textContent, ...[...c.querySelectorAll('button')].map((b) => b.textContent)].join(' | '); }), 'Vorschläge aus E-Mails | Zu zahlen | Von Stadtwerke | ✉ E-Mail öffnen | Hinzufügen | Bearbeiten… | Ignorieren');
  line('… on the right day', await main.evaluate(async () => (await window.rf.suggestions())[0].date), key(d));
}
module.exports = { run, german };
