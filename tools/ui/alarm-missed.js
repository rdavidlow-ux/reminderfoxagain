// E2E (alarms missed while the app was closed, tools/break-files.js missed): they ring at the start, however old, and
// the dates of one reminder share one card. Runs in the alarm window.
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const sleep = (t) => new Promise((r) => setTimeout(r, t));
try {
  const cards = () => [...document.querySelectorAll('.card')];
  check('missed: one card for each reminder, the newest first', cards().map((c) => c.querySelector('h2').textContent).join(' | '), 'Take the vitamins | Pay the rent');
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const said = cards()[0].querySelector('.missed'); const words = said ? said.textContent : '';
  check('missed: its earlier dates', `${/^Also missed: /.test(words)} ${[1, 2, 3].every((n) => words.includes(day(n)))} ${/ and 1 more$/.test(words)}`, 'true true true');
  check('missed: none for the other', !!cards()[1].querySelector('.missed'), false);
  check('missed: nothing sticks out of the window', document.documentElement.scrollWidth <= innerWidth, true);
  // dismissing the card answers all of them
  cards()[0].querySelector('[data-act="dismiss"]').click();
  await sleep(1200);
  check('missed: dismissed together', cards().map((c) => c.querySelector('h2').textContent).join(' | '), 'Pay the rent');
} catch (e) { console.log(`E2E ERROR ${e.message}`); }
