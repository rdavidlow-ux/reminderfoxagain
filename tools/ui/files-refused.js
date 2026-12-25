// E2E (a save that fails): the change stays, the window says it isn't saved yet, and it is saved as soon as that works.
// "FILES block" and "FILES free" ask the test runner to make the files unwritable and writable again (on the desktop
// tools/console-wrapper.js, for the add-on thunderbird/test/run.js).
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const $ = (id) => document.getElementById(id);
const files = async (what) => { console.log(`FILES ${what}`); await sleep(700); };
const shown = () => !$('notSaved').classList.contains('hidden') && $('notSaved').offsetHeight > 0;
try {
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  const before = (await window.rf.meta()).count;
  check('refused: no message while saving works', shown(), false);
  await files('block');
  await window.rf.save({ kind: 'event', summary: 'Written when the disk was full', date: '2030-01-05', time: '10:00', alarm: null });
  await sleep(1500);
  const m = await window.rf.meta();
  check('refused: the window says so', `${m.saveProblem} ${shown()}`, 'true true');
  check('refused: its words', $('notSaved').innerText.replace(/\s+/g, ' ').trim(), 'Your last changes are not saved yet. ReminderFoxAgain keeps trying, so please leave it open. Save a copy…');
  check('refused: the change is still there', m.count, before + 1);
  const box = $('notSaved').getBoundingClientRect(); const list = $('listView').getBoundingClientRect();
  check('refused: the message has a row of its own', box.width > innerWidth - 4 && box.bottom <= list.top && list.height > 200, true);
  check('refused: nothing sticks out of the window', document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight, true);
  await files('free');
  for (let i = 0; i < 40 && shown(); i++) await sleep(500);
  check('refused: gone once it is saved', `${(await window.rf.meta()).saveProblem} ${shown()}`, 'false false');
} catch (e) { console.log(`E2E ERROR ${e.message}`); }
