// E2E (0.9.9, desktop): another program changes reminders.ics while the app is open (OUTSIDE: tools/console-wrapper.js).
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf;
const says = () => { const t = [...document.querySelectorAll('.toast:not(.hidden)')].at(-1); return t ? t.firstChild.nodeValue : 'nothing'; };
const row = (t) => [...document.querySelectorAll('#listView tbody tr[data-key]')].find((x) => x.querySelector('.t') && x.querySelector('.t').textContent === t);
const other = async (from, to) => { console.log(`OUTSIDE ${JSON.stringify({ from, to })}`); await sleep(300); };
const day = (n) => RF.dayKey(new Date(Date.now() + n * 864e5));
const TOLD = 'Another program changed your reminders file. Its changes are shown here now.';
try {
  const uid = await window.rf.save({ kind: 'event', summary: 'Piano tuner', date: day(1), allDay: true });
  await R.setTab('reminders'); $('remFilter').value = 'upcoming'; $('remFilter').dispatchEvent(new Event('change')); await sleep(700);
  await other('SUMMARY:Piano tuner', 'SUMMARY:Piano tuner second floor');
  await window.rf.meta(); await sleep(900);
  check('its change shows, and is told', `${!!row('Piano tuner second floor')} ${says()}`, `true ${TOLD}`);
  // a change here right after one there: both are in the file
  await other('SUMMARY:Piano tuner second floor', 'SUMMARY:Piano tuner third floor');
  await window.rf.save({ kind: 'event', summary: 'Mine', date: day(2), allDay: true }); await sleep(900);
  check('a change here does not write over it', `${(await window.rf.get(uid)).summary} ${!!row('Mine')}`, 'Piano tuner third floor true');
  // the item is open in the editor: nothing typed, it is shown afresh; something typed, it is said
  await R.openEditor({ uid }); await sleep(500);
  await other('SUMMARY:Piano tuner third floor', 'SUMMARY:Piano tuner garage'); await window.rf.meta(); await sleep(1200);
  check('open in the editor: the new text', `${$('editor').open} ${$('edSummary').value}`, 'true Piano tuner garage');
  $('edSummary').value = 'Typed'; $('edSummary').dispatchEvent(new Event('input', { bubbles: true }));
  await other('SUMMARY:Piano tuner garage', 'SUMMARY:Piano tuner attic'); await window.rf.meta(); await sleep(900);
  check('… with something typed: that stays, and it is said', `${$('edSummary').value} / ${says()}`, 'Typed / Another program changed this item while you have it open. Saving replaces its changes.');
  $('editor').close(); await sleep(300);
  // a file that is no calendar any more
  await other('BEGIN:VCALENDAR', 'BROKEN'); await sleep(3500);
  await window.rf.meta(); await sleep(900);
  check('unreadable: what is here is kept, and the other file too', `${!!row('Mine')} ${/^Another program changed your reminders file, and it could not be read\. Your reminders are kept as they were here\. The other version is in the backups folder as changed-outside-[^ ]+\.$/.test(says()) || says()}`, 'true true');
  // removed: written again
  console.log('OUTSIDE remove'); await sleep(300); await window.rf.meta(); await sleep(3600); await window.rf.meta(); await sleep(600);
  await other('SUMMARY:Mine', 'SUMMARY:Mine changed'); await window.rf.meta(); await sleep(900);
  check('removed: the file is written again', !!row('Mine changed'), true);
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
