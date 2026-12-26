// E2E (0.9.8): Undo. Beside the message, in the status bar, with Alt+Shift+Z and Ctrl+Z; after a delete, a tick, an edit,
// a new item, a list that was removed and an import.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx; const T = RF.T;
const toast = () => document.querySelector('.toast:not(.hidden)');
const says = () => (toast() ? `${toast().firstChild.nodeValue} [${[...toast().querySelectorAll('button')].map((b) => b.textContent).join(', ')}]` : 'nothing');
const act = async (label) => { const b = toast() && [...toast().querySelectorAll('button')].find((x) => x.textContent === T(label)); if (b) b.click(); else console.log(`E2E no button "${label}" WRONG`); await sleep(700); };
const answer = async (label) => { const b = [...document.querySelectorAll('#cfFoot button')].find((x) => x.textContent === T(label)); if (b) b.click(); else console.log(`E2E no button "${label}" WRONG`); await sleep(700); };
const row = (t) => [...document.querySelectorAll('#listView tbody tr[data-key]')].find((x) => x.querySelector('.t') && x.querySelector('.t').textContent === t);
const key = async (k, o) => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: `Key${k.toUpperCase()}`, bubbles: true, cancelable: true, ...o })); await sleep(800); };
const link = () => { const l = $('undoLink'); return l.offsetParent === null ? 'hidden' : l.title; };
const day = (n) => RF.dayKey(new Date(Date.now() + n * 864e5));
try {
  const cf = $('confirm');
  check('nothing done yet: no Undo in the status bar', link(), 'hidden');
  await key('z', { altKey: true, shiftKey: true });
  check('nothing to undo: it says so', says(), 'Nothing to undo. []');
  await R.setTab('reminders'); $('remFilter').value = 'upcoming'; $('remFilter').dispatchEvent(new Event('change')); await sleep(600);
  // a new reminder, from the editor
  await R.openEditor({ kind: 'event', date: day(2), prefill: { summary: 'Bike repair' } }); await sleep(400); $('edSave').click(); await sleep(800);
  check('added: Undo beside the message', says(), 'Reminder added [Undo]');
  check('… and in the status bar', /^Undo: New reminder “Bike repair”( \(.+\))?$/.test(link()) || link(), true);
  // ticked with completed ones hidden: it goes from the list, and comes back
  await R.setSetting({ hideCompleted: true }); await R.refresh(); await sleep(500);
  row('Bike repair').querySelector('input').click(); await sleep(800);
  check('ticked: gone from the list, with Undo', `${!!row('Bike repair')} ${says()}`, 'false Completed [Undo]');
  await act('Undo');
  check('Undo: it is back, not ticked', `${!!row('Bike repair') && !row('Bike repair').querySelector('input').checked} ${says()}`, 'true Undone: Completed “Bike repair” []');
  await R.setSetting({ hideCompleted: false }); await sleep(400);
  // an edit, then a delete: taken back one after the other with the keys
  const uid = row('Bike repair').dataset.uid;
  await R.openEditor({ uid }); await sleep(400); $('edNotes').value = 'Back brake'; $('edSummary').value = 'Bike repair, 5 pm'; $('edSave').click(); await sleep(800);
  check('saved: Undo beside the message', says(), 'Saved [Undo]');
  await R.openEditor({ uid }); await sleep(400); $('edSave').click(); await sleep(800);
  check('saved without a change: no Undo beside it', says(), 'Saved []');
  row('Bike repair, 5 pm').querySelector('.t').click(); await sleep(300);
  await key('Delete', { code: 'Delete' }); await answer('Delete');
  check('deleted: Undo beside the message', `${!!row('Bike repair, 5 pm')} ${says()}`, 'false Deleted [Undo]');
  await key('z', { altKey: true, shiftKey: true });
  check('Alt+Shift+Z brings it back', `${!!row('Bike repair, 5 pm')} ${says()}`, 'true Undone: Delete “Bike repair, 5 pm” []');
  await key('z', { ctrlKey: true });
  check('Ctrl+Z goes one step further back', `${!!row('Bike repair')} [${(await window.rf.get(uid)).notes}]`, 'true []');
  // while typing, Ctrl+Z is the text box's own
  $('search').focus(); $('search').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true })); await sleep(500);
  check('Ctrl+Z in a text box leaves the reminders alone', !!row('Bike repair'), true); $('search').blur();
  $('undoLink').click(); await sleep(800);
  check('the status bar goes back to the start', `${!!row('Bike repair')} ${link()}`, 'false hidden');
  // a repeating list item ticked moves on; back on its date
  const t = await window.rf.save({ kind: 'todo', summary: 'Feed the sourdough', date: day(1), allDay: true, repeat: { freq: 'WEEKLY', interval: 1, end: 'never' } });
  await R.showList("To-Do's"); await sleep(600); row('Feed the sourdough').querySelector('input').click(); await sleep(800);
  check('a repeating list item ticked', `${(await window.rf.get(t)).date} ${says()}`, `${day(8)} Done — moved to the next date [Undo]`);
  await act('Undo');
  check('… is back on its date', (await window.rf.get(t)).date, day(1));
  // a list removed with what is on it
  await window.rf.save({ kind: 'todo', summary: 'Tent', list: 'Camping' }); await window.rf.save({ kind: 'todo', summary: 'Stove', list: 'Camping' });
  await window.rf.removeList('Camping', { deleteItems: true }); await sleep(600);
  check('a list removed', `${(await window.rf.meta()).todoLists.includes('Camping')} ${/^Undo: Delete “Camping”/.test(link()) || link()}`, 'false true');
  $('undoLink').click(); await sleep(800);
  check('… is back, with its items', `${(await window.rf.meta()).todoLists.includes('Camping')} ${(await window.rf.all()).filter((d) => d.list === 'Camping').length}`, 'true 2');
  await window.rf.removeList('Camping', { deleteItems: true });
  // an import says what it did, with Undo
  const before = (await window.rf.meta()).count;
  const file = `${(await window.rf.meta()).dataFile.replace(/[^\\/]*$/, '')}addon-sample.ics`;
  const done = X.askImport([document.documentElement.dataset.host === 'thunderbird' ? 'addon-sample.ics' : file]); await sleep(600); $('imGo').click(); const res = await done; await sleep(500);
  check('an import adds items', res.added > 0 && (await window.rf.meta()).count === before + res.added, true);
  await R.undo(); await sleep(800);
  check('… and can be taken back', (await window.rf.meta()).count, before);
  // not while a window is open
  await window.rf.save({ kind: 'event', summary: 'Keep', date: day(3), allDay: true }); await sleep(400);
  X.openQuick(); await sleep(400); await key('z', { altKey: true, shiftKey: true }); $('quickDlg').close(); await sleep(200);
  check('not while a window is open', (await window.rf.all()).some((d) => d.summary === 'Keep'), true);
  void cf;
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
