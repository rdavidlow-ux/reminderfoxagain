// E2E (0.9.8): the alarm window. A card for an event of a calendar you subscribe to (sub-alarms.js ran before), and a
// name for every control for a screen reader.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
try {
  const cards = () => [...document.querySelectorAll('.card')];
  const mine = () => cards().find((c) => c.querySelector('h2').textContent.includes('Warm-up (sample)'));
  for (let i = 0; i < 20 && !mine(); i++) await sleep(250);
  check('a card for the event of the calendar', !!mine(), true);
  check('… with the calendar\'s name', [...mine().querySelectorAll('.meta')].map((x) => x.textContent).join(' '), '📅 Sample club');
  const words = (s) => /\p{L}{2}/u.test(s || '');
  const bare = [...document.querySelectorAll('button,input,select,a,[role=button]')].filter((el) => el.getClientRects().length && !words(el.getAttribute('aria-label')) && !words(el.textContent) && !(el.labels && [...el.labels].some((l) => words(l.textContent))));
  check('every control has a name', bare.map((el) => el.id || el.dataset.act || el.tagName).join(' ') || 'yes', 'yes');
  check('each card is named by its reminder', cards().every((c) => { const t = document.getElementById(c.getAttribute('aria-labelledby')); return c.getAttribute('role') === 'group' && t && words(t.textContent); }), true);
  check('a new alarm is said aloud', document.getElementById('title').getAttribute('aria-live'), 'assertive');
  mine().querySelector('[data-act=complete]').click(); await sleep(1200);
  const rows = await window.rf.subsRange(Date.now() - 864e5, Date.now() + 864e5, 'list');
  check('Done: ticked in the calendar\'s events, and the card is gone', `${rows.filter((r) => r.summary === 'Warm-up (sample)').map((r) => r.completed).join()} ${!!mine()}`, 'true false');
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
