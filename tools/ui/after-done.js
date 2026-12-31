// E2E (0.9.10): "After it's done" in the Repeat menu: the next date is counted from the day it is ticked.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf;
const set = (id, v, ev = 'change') => { const el = $(id); el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); };
const shown = (id) => { const el = $(id); return !!el && el.getClientRects().length > 0; };
const key = (n, m = 0) => { const d = new Date(); const x = new Date(d.getFullYear(), d.getMonth() + m, 1); const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return RF.dayKey(new Date(x.getFullYear(), x.getMonth(), (m ? Math.min(d.getDate(), last) : d.getDate()) + n)); };
const item = async (s) => (await window.rf.all()).find((d) => d.summary === s);
try {
  // a reminder that was due four days ago
  await R.openEditor({ kind: 'event', date: key(-4) }); await sleep(500);
  set('edSummary', 'Change the filter', 'input');
  set('edFreq', 'AFTER');
  check('what is asked', ['edEveryRow', 'edEveryWord', 'edWeekRow', 'edMonthRow', 'edEndsRow', 'edAfterNote'].filter(shown).join(), 'edEveryRow,edAfterNote');
  set('edInterval', 3, 'input');
  check('it says what it does', `${$('edRepeatSummary').textContent} | ${$('edUnitSel').selectedOptions[0].textContent}`, "↻ After it's done: 3 months | months");
  check('a missed day is kept for it', $('edRuc').checked, true);
  if (window.__shot) await window.__shot('after-done');
  $('edSave').click(); await sleep(900);
  let d = await item('Change the filter');
  check('saved', JSON.stringify([d.repeat, d.repeatAfter, d.date, d.untilDone]), JSON.stringify([null, { freq: 'MONTHLY', interval: 3 }, key(-4), true]));
  // ticked in the list: today's copy of it
  await R.setTab('reminders'); set('remFilter', 'upcoming'); await sleep(700);
  const row = () => [...document.querySelectorAll('#listView tbody tr')].filter((tr) => tr.dataset.uid === d.uid);
  check('it is in the list once, with how it repeats', `${row().length} ${row()[0] && row()[0].querySelector('.c-repeat').textContent}`, "1 ↻ After it's done: 3 months");
  row()[0].querySelector('.c-chk input, input.chk').click(); await sleep(900);
  check('ticked: it says so', document.querySelector('.toast:not(.hidden)').firstChild.nodeValue, 'Done — moved to the next date');
  d = await item('Change the filter');
  check('three months from today', `${d.date} ${d.completed} ${d.lastDone}`, `${key(0, 3)} false ${key(0)}`);
  await R.openEditor({ uid: d.uid }); await sleep(500);
  check('opens on it again, with the day it was done', `${$('edFreq').value} ${$('edInterval').value} ${$('edUnitSel').value} ${$('edRepeatSummary').textContent}`, `AFTER 3 MONTHLY ↻ After it's done: 3 months  ·  Last done: ${RF.fmt.date(key(0))}`);
  $('editor').close(); await sleep(300);
  await window.rf.undo(); await sleep(600);
  d = await item('Change the filter');
  check('Undo puts it back', `${d.date} ${d.lastDone}`, `${key(-4)} null`);
  // a list item, from another choice: its unit goes along
  await R.openEditor({ kind: 'todo', date: key(2) }); await sleep(500);
  set('edSummary', 'Water the ferns', 'input');
  $('edFreq').focus(); set('edFreq', 'BIWEEKLY'); set('edFreq', 'AFTER');
  check('every 2 weeks becomes 2 weeks after', $('edRepeatSummary').textContent, "↻ After it's done: 2 weeks");
  $('edSave').click(); await sleep(800);
  d = await item('Water the ferns');
  await window.rf.complete(d.uid, true); await sleep(500);
  d = await item('Water the ferns');
  check('the list item moves on too', `${d.date} ${d.completed}`, `${key(14)} false`);
  // back to one that doesn't repeat
  await R.openEditor({ uid: d.uid }); await sleep(500);
  set('edFreq', ''); check('… and it can stop', `${shown('edEveryRow')} ${shown('edAfterNote')} ${$('edRepeatSummary').textContent}`, 'false false ');
  $('edSave').click(); await sleep(700);
  check('saved without it', (await item('Water the ferns')).repeatAfter, null);
} catch (e) { console.log(`E2E ERROR after-done: ${e.stack || e}`); }
