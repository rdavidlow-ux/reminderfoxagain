// E2E (0.9.8): alarms for a calendar you subscribe to. Off at first; on, they ring as the calendar says or a time before
// every event, and only from then on. alarm-sub.js looks at the card in the alarm window.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx;
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(250); } return false; };
const hm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
try {
  const base = document.documentElement.dataset.host === 'thunderbird' ? location.origin : 'http://127.0.0.1:8765';
  X.openSubscriptions(); await sleep(500);
  $('subUrl').value = `${base}/_cal/club.ics`; $('subAdd').click();
  await until(() => /Subscribed/.test($('subMsg').textContent) && $('subList').querySelector('.sub-row'));
  const pick = () => $('subList').querySelector('[data-f=alarm]');
  check('alarms are off at first', `${pick().selectedOptions[0].textContent} | ${[...pick().options].slice(0, 4).map((o) => o.textContent).join(', ')}`, 'None | None, As in the calendar, At the time, 5 minutes before');
  check('… and the time of day for the ones that last all day is said', pick().closest('label').title.replace(/\s/g, ' '), `Events that last all day ring at ${RF.fmt.time(new Date(2026, 0, 1, 9)).replace(/\s/g, ' ')}`);
  const coming = async () => (await window.rf.alarmsList(7)).alarms.filter((a) => a.sub).map((a) => `${a.summary.replace(' (sample)', '')} ${a.when > Date.now() + 120000 ? hm(a.when) : 'soon'}`).join(', ');
  const choose = async (v) => { pick().value = v; pick().dispatchEvent(new Event('change', { bubbles: true })); await sleep(700); };
  check('… so none of its events has one', await coming(), '');
  await choose('30');
  check('30 minutes before: all of them, and nine o\'clock for a whole day', await coming(), 'Training 18:00, Club dinner 18:30, Club day 09:00');
  await choose('own');
  check('as in the calendar: only the ones that have an alarm', await coming(), 'Warm-up soon, Training 17:45');
  $('subsDlg').close(); await sleep(200);
  // the Alarms view says which calendar
  await X.openAlarms(); await sleep(500); $('alSpan').value = '7'; $('alSpan').dispatchEvent(new Event('change')); await sleep(700);
  const row = [...$('alarmsDlg').querySelectorAll('.al-row')].find((r) => r.textContent.includes('Training (sample)'));
  check('in the Alarms view, with the calendar\'s name', !!row && row.textContent.includes('Sample club'), true);
  check('… it can be skipped', row ? [...row.querySelectorAll('button[data-al]')].map((b) => b.textContent).join('/') : 'none', 'Skip/Open');
  row.querySelector('[data-al=dismiss]').click(); await sleep(700);
  check('… skipped', (await window.rf.alarmsList(7)).alarms.some((a) => a.sub && a.status === 'skipped' && a.summary === 'Training (sample)'), true);
  $('alarmsDlg').close();
  // the warm-up rings
  check('its alarm rings', await until(async () => (await window.rf.alarmState()).alarms.some((a) => a.summary === 'Warm-up (sample)'), 50000), true);
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
