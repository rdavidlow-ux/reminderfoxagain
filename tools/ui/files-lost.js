// E2E (a damaged file without a backup): the list is empty, and it says why (tools/break-files.js lost).
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
try {
  for (let i = 0; i < 50 && !document.querySelector('dialog[open]'); i++) await sleep(100);
  const said = /there is no backup to use instead, so your list is empty.*kept as reminders\.ics\.unreadable/;
  const dlg = document.querySelector('dialog[open]');
  check('lost: a dialog says so', !!dlg && said.test(dlg.innerText.replace(/\s+/g, ' ')), true);
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  await sleep(300);
  check('lost: and so does the empty list', said.test(document.getElementById('listView').innerText.replace(/\s+/g, ' ')), true);
  await window.rf.save({ kind: 'event', summary: 'A new start', date: '2030-01-05', time: '10:00', alarm: null });
  await sleep(500);
  const m = await window.rf.meta();
  check('lost: a new reminder is saved', `${m.count} ${m.saveProblem}`, '1 false');
} catch (e) { console.log(`E2E ERROR ${e.message}`); }
