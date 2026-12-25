// E2E (0.9.7): an event that lasts for months shows on every one of its days, in the Month view, the calendar panel and
// its list of the day; and "Go to date" moves by one week, however often it was opened before.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx;
try {
  const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return RF.dayKey(d); };
  await R.setTab('month'); await sleep(500);
  document.querySelector('#calMode [data-cmode="month"]').click(); await sleep(300);
  await window.rf.save({ kind: 'event', summary: 'Kitchen works', date: day(-70), endDate: day(50), allDay: true, alarm: null });
  await window.rf.save({ kind: 'event', summary: 'Exchange year', date: day(-300), endDate: day(200), allDay: false, time: '09:00', endTime: '17:00', alarm: null });
  await R.refresh(); await sleep(700);
  const cells = [...document.querySelectorAll('#monthGrid .cell')];
  const shown = (name, from, to) => { const has = cells.filter((c) => c.dataset.day >= from && c.dataset.day <= to); return `${has.filter((c) => [...c.querySelectorAll('.ev')].some((e) => e.textContent.includes(name)) || c.querySelector('.more')).length} of ${has.length}`; };
  const n = cells.filter((c) => c.dataset.day >= day(-20) && c.dataset.day <= day(50)).length;
  check('Month: the all-day event of 4 months, on the days from 20 before today to its last', shown('Kitchen works', day(-20), day(50)), `${n} of ${n}`);
  check('Month: the timed event of 16 months, on the same days', shown('Exchange year', day(-20), day(50)), `${n} of ${n}`);
  check('Month: not on the day after its last', cells.filter((c) => c.dataset.day === day(51)).some((c) => c.textContent.includes('Kitchen works')), false);
  for (const k of [day(0), day(40)]) {
    await R.selectDay(k); await sleep(300);
    const m = document.querySelector(`#mcal .mday[data-day="${k}"]`);
    check('calendar panel: the day says so', !!m && m.classList.contains('has') && m.title.includes('Kitchen works'), true);
    check('calendar panel: the list of the day has both', ['Kitchen works', 'Exchange year'].filter((s) => $('agenda').textContent.includes(s)).length, 2);
  }
  document.querySelector('#calMode [data-cmode="week"]').click(); await sleep(400);
  check('Week: on all seven days', [...document.querySelectorAll('#calDays .tg-ac')].filter((c) => c.textContent.includes('Kitchen works')).length, 7);
  document.querySelector('#calMode [data-cmode="month"]').click(); await sleep(300);
  // Go to date
  const jump = async (what) => { X.openGoTo(); await sleep(150); const d = $('gotoDlg'); $('gtDate').value = '2026-10-05'; d.querySelector(`[data-jump="${what}"]`).click(); const v = $('gtDate').value; d.querySelector('[data-x]').click(); await sleep(100); return v; };
  check('Go to date, +1 week', await jump('7'), '2026-10-12');
  check('Go to date, opened a second time', await jump('7'), '2026-10-12');
  check('Go to date, opened a third time, +1 month', await jump('m1'), '2026-11-05');
  check('one Go to date window in the page', document.querySelectorAll('#gotoDlg').length, 1);
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
