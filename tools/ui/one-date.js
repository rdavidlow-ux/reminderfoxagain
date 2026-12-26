// E2E (0.9.8): one date of a repeating reminder. Opened from a date the editor shows that date; when something on it was
// changed, Save asks: only this one, or all of them? How it repeats is changed for all, behind Edit….
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const T = RF.T;
const cf = $('confirm'); const ed = $('editor');
const type = (id, v) => { const el = $(id); el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const asks = () => (cf.open ? [...document.querySelectorAll('#cfFoot button')].map((b) => b.textContent).join(' / ') : 'no question');
const answer = async (label) => { const b = [...document.querySelectorAll('#cfFoot button')].find((x) => x.textContent === T(label)); if (b) b.click(); else console.log(`E2E no button "${label}" WRONG`); await sleep(600); };
const save = async () => { $('edSave').click(); await sleep(500); };
const press = async (k) => { console.log(`KEY ${k}`); await sleep(400); };
const WHICH = ['Cancel', 'Only this one', 'All occurrences'].join(' / ');
const pad = (n) => String(n).padStart(2, '0');
// Wednesdays in a month to come, so the days are the same however late in the month this runs
const first = new Date(); first.setDate(1); first.setMonth(first.getMonth() + 1); while (first.getDay() !== 3) first.setDate(first.getDate() + 1);
const day = (n) => { const d = new Date(first); d.setDate(d.getDate() + 7 * n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const next = (k) => { const d = new Date(`${k}T12:00`); d.setDate(d.getDate() + 1); return RF.dayKey(d); };
const at = (k, t) => new Date(`${k}T${t}`).getTime();
const list = () => [...document.querySelectorAll('#listView tbody tr[data-key]')].filter((tr) => /Choir/.test(tr.querySelector('.t').textContent));
const seen = () => list().slice(0, 4).map((tr) => { const d = new Date(Number(tr.dataset.start)); return `${pad(d.getHours())}:${pad(d.getMinutes())} ${tr.querySelector('.t').textContent}`; }).join(', ');
try {
  const uid = await window.rf.save({ kind: 'event', summary: 'Choir', date: day(0), time: '19:00', endTime: '20:30', allDay: false, notes: '', location: 'Hall ', repeat: { freq: 'WEEKLY', interval: 1, byday: ['WE'], end: 'never' }, alarms: [{ minutes: 30 }] });
  await R.setTab('reminders'); $('remFilter').value = 'upcoming'; $('remFilter').dispatchEvent(new Event('change')); await sleep(800);
  const open = async (n) => { const tr = list()[n]; tr.querySelector('.t').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await sleep(600); };

  await open(1);
  check('a date opened from the list: its own day', `${$('edDate').value} ${$('edTime').value} ${$('edEndTime').value}`, `${day(1)} 19:00 20:30`);
  check('how it repeats is said, not asked', `${$('edRepeatRule').textContent} | ${$('edFreq').offsetParent === null} | ${$('edSeriesNote').classList.contains('hidden')}`, '↻ Weekly on Wed | true | true');
  await save();
  check('nothing changed: saved without a question', `${ed.open} ${asks()}`, 'false no question');
  check('… and nothing to undo comes from it', ((await window.rf.undoable()) || {}).what, 'New reminder');

  // an hour later, just this once
  await open(1); type('edTime', '20:00'); type('edEndTime', '21:30'); await save();
  check('changed: it asks', asks(), WHICH);
  check('… and names the day', $('cfBody').textContent.includes(RF.fmt.long(at(day(1), '12:00'))) && $('cfBody').textContent.includes('“Choir” repeats (Weekly on Wed).'), true);
  await answer('Cancel');
  check('Cancel: still in the editor', `${ed.open} ${$('edTime').value}`, 'true 20:00');
  await save(); await answer('Only this one'); await sleep(500);
  check('Only this one: that one alone is changed', seen(), '19:00 Choir, 20:00 Choir, 19:00 Choir, 19:00 Choir');
  check('… and can be taken back', ((await window.rf.undoable()) || {}).what, 'Edit');
  await open(1);
  check('opened again: as it is on that date', `${$('edDate').value} ${$('edTime').value} ${$('edEndTime').value}`, `${day(1)} 20:00 21:30`);
  $('edCancel').click(); await sleep(200);

  // a new title for all of them, from the third
  await open(2); type('edSummary', 'Choir practice'); type('edLocation', 'Church'); await save(); await answer('All occurrences'); await sleep(500);
  check('All occurrences: every date has it, the changed one keeps its time', seen(), '19:00 Choir practice, 20:00 Choir practice, 19:00 Choir practice, 19:00 Choir practice');
  check('… and the series still starts on its first day', (await window.rf.get(uid)).date, day(0));
  // moved a day, for all: the date changed on its own stays where it is
  await open(2); type('edDate', next(day(2))); await save(); await answer('All occurrences'); await sleep(500);
  check('moved a day, for all', `${(await window.rf.get(uid)).date} ${(await window.rf.get(uid)).repeatText}`, `${next(day(0))} Weekly on Thu`);
  await R.undo(); await sleep(700);
  check('taken back', `${(await window.rf.get(uid)).date} ${(await window.rf.get(uid)).repeatText}`, `${day(0)} Weekly on Wed`);

  // moved this once, to a day after the next ones
  await open(0); type('edDate', next(day(2))); await save(); await answer('Only this one'); await sleep(500);
  check('one date moved past others: it is where it is now', list().slice(0, 3).map((tr) => RF.dayKey(new Date(Number(tr.dataset.start)))).join(' '), `${day(1)} ${day(2)} ${next(day(2))}`);
  await R.undo(); await sleep(700);

  // Edit…: the whole reminder, with what was typed
  await open(3); type('edNotes', 'Bring the red folder'); $('edRepeatEdit').click(); await sleep(600);
  check('Edit…: the whole reminder, from its first day', `${$('edDate').value} ${$('edFreq').value} ${$('edFreq').offsetParent !== null} ${$('edSeriesNote').classList.contains('hidden')}`, `${day(0)} WEEKLY true false`);
  check('… with what was typed', $('edNotes').value, 'Bring the red folder');
  check('… and its rows are gone', $('edRepeatOne').offsetParent === null, true);
  await press('Escape');
  check('… which counts as not saved yet', asks(), "Keep editing / Don't save / Save"); await answer('Keep editing');
  $('edFreq').value = 'BIWEEKLY'; $('edFreq').dispatchEvent(new Event('change', { bubbles: true })); await save();
  check('saved for all, without a question', `${ed.open} ${asks()} ${(await window.rf.get(uid)).repeatText} | ${(await window.rf.get(uid)).notes}`, 'false no question Every 2 weeks on Wed | Bring the red folder');
  await R.undo(); await sleep(700);
  await open(3); $('edRepeatEdit').click(); await sleep(500); await press('Escape');
  check('Edit… and nothing typed: Escape closes at once', `${ed.open} ${asks()}`, 'false no question');

  // what belongs to the whole reminder doesn't ask
  await open(3); $('edRuc').click(); await save();
  check('"until completed" is for all of them: no question', `${ed.open} ${asks()} ${(await window.rf.get(uid)).untilDone}`, 'false no question true');
  // Escape with something typed: Save, then which
  await open(3); type('edNotes', 'x'); await press('Escape'); await answer('Save');
  check('Escape, Save: then it asks which', asks(), WHICH);
  await answer('Only this one'); await sleep(400);
  check('… saved for that one', `${ed.open} [${(await window.rf.get(uid)).notes}] [${(await window.rf.get(uid, at(day(3), '19:00'))).notes}]`, 'false [] [x]');
  // an alarm of its own, and none
  await open(3); $('edAlarm').value = ''; $('edAlarm').dispatchEvent(new Event('change', { bubbles: true })); await save(); await answer('Only this one'); await sleep(500);
  check('no alarm for one date', list().slice(0, 5).map((tr) => (tr.querySelector('.bell') ? 'rings' : 'silent')).join(' '), 'rings rings rings silent rings');

  // from the calendar, and deleted there
  const month = new Date(at(day(2), '12:00')); R.S.monthView = new Date(month.getFullYear(), month.getMonth(), 1); await R.setTab('month'); await R.goToDate(day(2)); await sleep(900);
  // (a day with more items than fit shows only some of them: the first of these weeks on which this one can be seen)
  const chipOn = (n) => [...document.querySelectorAll('#monthGrid .ev')].find((c) => c.dataset.uid === uid && c.dataset.start === String(at(day(n), '19:00')));
  const wk = [2, 1, 4, 5].find((n) => chipOn(n)) || 2;
  if (chipOn(wk)) chipOn(wk).click(); await sleep(600);
  check('a date opened from the Month view', `${ed.open} ${$('edDate').value}`, `true ${day(wk)}`);
  $('edDelete').click(); await sleep(400); await answer('Only this one'); await sleep(400);
  check('Delete, only this one', `${ed.open} ${!!(await window.rf.get(uid, at(day(wk), '19:00'))).occ}`, 'false false');
  // made into a list item: the whole of it, due on the date shown
  await R.setTab('reminders'); await sleep(600);
  await open(0); document.querySelector('#editor .seg button[data-kind=todo]').click(); await sleep(200); await save();
  const t = await window.rf.get(uid);
  check('made into a list item, due on that date', `${asks()} ${t.kind} ${t.date} ${t.repeatText}`, `no question todo ${day(0)} Weekly on Wed`);
  await window.rf.remove(uid);
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
