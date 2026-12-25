// E2E (files that can't be opened at the start), the Thunderbird add-on: it says so, changes nothing, and opens them as
// soon as it can. The runner starts with unreadable files; "FILES free" makes them readable, and the page loads afresh.
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
try {
  for (let i = 0; i < 50 && !document.querySelector('dialog[open]'); i++) await sleep(100);
  const said = /Your reminders could not be opened just now\. ReminderFoxAgain keeps trying, and nothing has been changed\..*restart Thunderbird/;
  const dlg = document.querySelector('dialog[open]');
  check('closed: a dialog says so', !!dlg && said.test(dlg.innerText.replace(/\s+/g, ' ')), true);
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  await sleep(300);
  check('closed: and so does the empty list', said.test(document.getElementById('listView').innerText.replace(/\s+/g, ' ')), true);
  const err = await window.rf.save({ kind: 'event', summary: 'Too early', date: '2030-01-05', time: '10:00' }).then(() => 'saved', (e) => e.message.split('.')[0]);
  check('closed: nothing can be saved over them', err, 'Your reminders could not be opened just now');
  console.log('FILES free');
} catch (e) { console.log(`E2E ERROR ${e.message}`); }
