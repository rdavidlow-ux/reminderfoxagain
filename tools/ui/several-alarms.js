// E2E (0.9.8): several alarms for one reminder: a row for each in the editor
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf;
const rows = () => [...document.querySelectorAll('#edAlarmRow .alarm')];
const part = (r, n) => r.querySelector(`[data-a="${n}"]`);
const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
const said = () => rows().map((r) => { const k = part(r, 'kind'); const t = k.selectedOptions[0].textContent; return k.value === 'custom' ? `${part(r, 'n').value} ${part(r, 'unit').selectedOptions[0].textContent} before` : k.value === 'remind' ? `${part(r, 'day').selectedOptions[0].textContent} at ${part(r, 'at').value}` : t; }).join(' | ');
const adds = () => $('edAlarmAdd').offsetParent !== null;
const alarms = async (uid) => (await window.rf.get(uid)).alarms.map((a) => (a.keep ? 'keep' : a.minutes)).join(' ');
const day = RF.dayKey(new Date(Date.now() + 5 * 864e5));
try {
  await R.openEditor({ kind: 'event', date: day, prefill: { summary: 'Flight', time: '14:00' } }); await sleep(400);
  check('no alarm: one row, nothing to add', `${said()} ${adds()}`, 'None false');
  set($('edAlarm'), '30');
  check('an alarm: another one can be added', `${said()} ${adds()}`, '30 minutes before true');
  $('edAlarmAdd').click(); $('edAlarmAdd').click(); await sleep(100);
  check('two more, at other times', said(), '30 minutes before | 1 day before | 1 hour before');
  check('the cursor is in the new one', document.activeElement === part(rows()[2], 'kind'), true);
  set(part(rows()[2], 'kind'), 'custom'); set(part(rows()[2], 'n'), '3'); set(part(rows()[2], 'unit'), '60');
  $('edSave').click(); await sleep(700);
  const uid = (await window.rf.all()).find((d) => d.summary === 'Flight').uid;
  check('saved', await alarms(uid), '30 1440 180');
  await R.openEditor({ uid }); await sleep(400);
  check('opened again', said(), '30 minutes before | 1 day before | 3 hours before');
  part(rows()[1], 'less').click(); await sleep(100);
  check('one taken away', said(), '30 minutes before | 3 hours before');
  // all day: nine o'clock, on the day or as many days before
  $('edAlarmAdd').click(); set(part(rows()[2], 'kind'), '2880'); $('edAllDay').click(); await sleep(200);
  check('all day: on the day, and two days before', said(), 'on the day at 09:00 | 2 days before at 09:00');
  $('edAlarmAdd').click(); await sleep(100);
  check('one more', said(), 'on the day at 09:00 | 2 days before at 09:00 | 1 day before at 09:00');
  $('edSave').click(); await sleep(700);
  check('saved as all-day alarms', await alarms(uid), '-540 2340 900');
  await R.openEditor({ uid }); await sleep(400); $('edAllDay').click(); await sleep(200);
  check('at a time again: the usual one, and the days before', said(), '15 minutes before | 2 days before | 1 day before');
  set($('edAlarm'), ''); 
  check('the first one None: the others stay', `${said()} ${adds()}`, 'None | 2 days before | 1 day before false');
  $('edTime').value = '10:00'; $('edSave').click(); await sleep(700);
  check('saved', await alarms(uid), '2880 1440');
  // no more than ten
  await R.openEditor({ uid }); await sleep(400);
  for (let i = 0; i < 20 && adds(); i++) $('edAlarmAdd').click();
  check('no more than ten', rows().length, 10); $('edCancel').click(); await sleep(200);
  // the plan of a list item is as it was
  await R.openEditor({ uid }); await sleep(400); document.querySelector('#editor .seg button[data-kind=todo]').click(); await sleep(200);
  check('a list item has its plan instead', `${$('edAlarmRow').offsetParent === null} ${$('edRmStart').value}`, 'true b2');
  $('edCancel').click(); await sleep(200);
  // they are in the Alarms view, one line each, and the list has one bell
  await R.setTab('reminders'); $('remFilter').value = 'upcoming'; $('remFilter').dispatchEvent(new Event('change')); await sleep(600);
  const tr = [...document.querySelectorAll('#listView tbody tr[data-key]')].find((x) => x.dataset.uid === uid);
  check('one bell in the list', tr.querySelectorAll('.bell').length, 1);
  await window.__rfx.openAlarms(); await sleep(700);
  check('one line each in the Alarms view', [...document.querySelectorAll('#alList .al-row')].filter((x) => x.textContent.includes('Flight')).length, 2);
  $('alarmsDlg').close(); await window.rf.remove(uid);
  // (0.9.9) a time that comes with a new reminder (an hour picked in the Day view, an email): your usual alarm is before
  // that time, not at 9 hours after it, which is where a whole day's alarm is
  const usual = window.__rf.S.settings.defaultAlarm;
  await window.__rf.setSetting({ defaultAlarm: 15 });
  await window.__rf.openEditor({ kind: 'event', prefill: { summary: 'With an hour', time: '14:00' } }); await sleep(400);
  $('edSave').click(); await sleep(800);
  const hour = (await window.rf.range(Date.now() - 2 * 864e5, Date.now() + 2 * 864e5, {})).find((r) => r.summary === 'With an hour');
  check('a new reminder with an hour: the usual alarm', (await window.rf.get(hour.uid)).alarms.map((a) => a.minutes).join(), '15');
  await window.__rf.setSetting({ defaultAlarm: usual });
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
