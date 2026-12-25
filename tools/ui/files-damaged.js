// E2E (damaged files): the reminders and the settings files are cut off (tools/break-files.js damaged). The backups are
// used, the person is told which and since when, and the app works on. In the desktop app and the Thunderbird add-on.
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const $ = (id) => document.getElementById(id);
try {
  const open = () => [...document.querySelectorAll('dialog[open]')];
  for (let i = 0; i < 50 && !open().length; i++) await sleep(100);
  const dlg = open()[0];
  const text = dlg ? dlg.innerText.replace(/\s+/g, ' ') : '';
  check('damaged: a dialog says so', /Could not read your reminders file/.test(text), true);
  check('damaged: which backup is used, and its items', /using the backup from [A-Z][a-z]+ \d+, .*\(17 items\)/.test(text), true);
  check('damaged: and the settings', /Your settings file was damaged.*using its copy from [A-Z][a-z]+ \d+/.test(text), true);
  check('damaged: the files are kept', `${/kept as reminders\.ics\.unreadable/.test(text)} ${/kept as state\.json\.unreadable/.test(text)}`, 'true true');
  check('damaged: its buttons', [...dlg.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean).join(' | '), 'Restore from a backup… | OK');
  const m = await window.rf.meta();
  check('damaged: the backup\'s items', m.count, 17);
  check('damaged: the copy\'s settings and lists', `${m.settings.theme} ${m.todoLists.includes('Films to see')}`, 'ocean true');
  check('damaged: the list is there', document.querySelectorAll('#listView tbody tr[data-key]').length > 100, true);
  check('damaged: no "not saved" message', $('notSaved').classList.contains('hidden'), true);
  [...dlg.querySelectorAll('button')].find((b) => /Restore/.test(b.textContent)).click();
  await sleep(1200);
  const restore = open().map((d) => d.innerText.replace(/\s+/g, ' ')).join(' ');
  check('damaged: "Restore from a backup…" lists the backups', /Daily backup/.test(restore), true);
  check('damaged: (the settings copies are not among them)', /state-/.test(restore), false);
  for (const d of open()) d.close();
  await window.rf.save({ kind: 'event', summary: 'After the damage', date: '2030-01-05', time: '10:00', alarm: null });
  await sleep(500);
  const after = await window.rf.meta();
  check('damaged: a new reminder is saved as usual', `${after.count} ${after.saveProblem}`, '18 false');
} catch (e) { console.log(`E2E ERROR ${e.message}`); }
