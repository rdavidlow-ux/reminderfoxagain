// E2E (0.9.9): Print and Save as PDF: the list as shown, the selected item, an agenda, the calendar; places and notes or not.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf;
const TB = document.documentElement.dataset.host === 'thunderbird';
const page = $('printDoc');
const day = (n) => RF.dayKey(new Date(Date.now() + n * 864e5));
const row = (t) => [...document.querySelectorAll('#listView tbody tr[data-key]')].find((x) => x.querySelector('.t') && x.querySelector('.t').textContent === t);
const pick = async (v) => { const r = document.querySelector(`#printDlg input[value=${v}]`); if (!r) { check(`choice ${v}`, 'missing', 'there'); return; } r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); await sleep(100); };
const rows = () => [...page.querySelectorAll('.pd-what > span:first-child')].map((x) => x.textContent);
const lineOf = (t) => { const x = [...page.querySelectorAll('tr')].find((tr) => tr.querySelector('.pd-what > span') && tr.querySelector('.pd-what > span').textContent === t); return x ? [...x.children].map((c) => c.innerText || c.textContent).join('|') : 'missing'; };
try {
  // the printer: Thunderbird's window.print, or the desktop's save window (tools/console-wrapper.js answers it)
  let printed = 0; window.print = () => { printed++; };
  await window.rf.save({ kind: 'event', summary: 'Piano tuner', date: day(1), time: '14:00', endTime: '15:00', allDay: false, location: 'At home', notes: 'Front door code: ask Ana\n<b>not bold</b>' });
  await window.rf.save({ kind: 'event', summary: 'Trip to the lake', date: day(2), endDate: day(4), allDay: true });
  await window.rf.save({ kind: 'todo', summary: 'Buy stamps', date: day(1), time: null, allDay: true });
  await R.setTab('reminders'); $('remFilter').value = 'upcoming'; $('remFilter').dispatchEvent(new Event('change')); await sleep(700);
  for (const tr of document.querySelectorAll('#listView tr.selected')) tr.classList.remove('selected'); R.S.selKey = null;
  const pageHidden = getComputedStyle(page).display;
  check('the page for the printer is not on the screen', pageHidden, 'none');
  $('printLink').click(); await sleep(400);
  check('Print at the bottom of the window opens it', $('printDlg').open, true);
  check('nothing selected: two choices', [...$('printDlg').querySelectorAll('input[name=prWhat]')].map((x) => x.value).join(), 'shown,agenda');
  check('Save as PDF is a button of the desktop app', !!$('prPdf'), !TB);
  check('the agenda\'s days wait for the agenda', $('prFrom').disabled, true);
  // as shown
  if (TB) { $('prGo').click(); await sleep(700); check('it goes to the print window', printed, 1); }
  else { console.log('SAVE list.pdf'); $('prPdf').click(); await sleep(2500); check('a PDF is written', (document.querySelector('.toast:not(.hidden)') || {}).textContent.endsWith('list.pdf'), true); }
  check('the window is closed', $('printDlg').open, false);
  check('the list: its name', page.querySelector('h1').textContent, `Reminders: ${$('remFilter').selectedOptions[0].textContent}`);
  check('the list: every row of the screen, in its order', rows().join('|').replace(/★ /g, '') === [...document.querySelectorAll('#listView tbody tr[data-key] .t')].map((x) => x.textContent).join('|'), true);
  check('a row: box, day, time, title, place and notes', lineOf('Piano tuner').replace(/\s*\n\s*/g, '/'), `|${RF.fmt.weekday(RF.parseKey(day(1)))}, ${RF.fmt.date(RF.parseKey(day(1)))}|${RF.fmt.time(RF.parseKey(day(1)).getTime() + 14 * 36e5)} – ${RF.fmt.time(RF.parseKey(day(1)).getTime() + 15 * 36e5)}|Piano tunerAt homeFront door code: ask Ana/<b>not bold</b>`);
  check('several days: until when', lineOf('Trip to the lake').includes(`(${RF.fmt.date(RF.parseKey(day(2)))} – ${RF.fmt.date(RF.parseKey(day(4)))})`), true);
  // the selected item, without the notes switch
  row('Piano tuner').querySelector('.c-desc').click(); await sleep(200);
  window.__rfx.openPrint({ one: true }); await sleep(300);
  check('with an item selected: a third choice, picked from its menu', `${$('printDlg').querySelector('input[name=prWhat]:checked').value} ${$('printDlg').querySelector('input[value=one]').parentElement.textContent.trim()}`, 'one The selected item (Piano tuner)');
  $('prGo').click(); await sleep(900);
  check('one item: everything about it', `${page.querySelector('h1').textContent} ${[...page.querySelectorAll('th')].map((x) => x.textContent).join()}`, 'Piano tuner Date,Location,Notes');
  if (!TB) { for (const x of document.querySelectorAll('.toast button')) x.remove(); }
  // an agenda, with the list items, without notes
  await (async () => { for (const x of document.querySelectorAll('dialog[open]')) x.close(); })();
  window.__rfx.openPrint(); await sleep(300); await pick('agenda');
  $('prFrom').value = day(1); $('prTo').value = day(0); $('prGo').click(); await sleep(400);
  check('the last day before the first: said, nothing printed', `${$('printDlg').open} ${document.querySelector('.toast:not(.hidden)').firstChild.nodeValue}`, 'true The last day must be on or after the first.');
  $('prTo').value = day(2); $('prNotes').checked = false; $('prGo').click(); await sleep(900);
  check('agenda: a heading for each day with something on it', [...page.querySelectorAll('h2')].map((x) => x.textContent).slice(0, 2).join(' / '), [1, 2].map((n) => RF.fmt.long(RF.parseKey(day(n)))).join(' / '));
  check('agenda: reminders and list items', `${rows().includes('Piano tuner')} ${rows().includes('Buy stamps')} ${rows().includes('Trip to the lake')}`, 'true true true');
  check('agenda: no notes', page.querySelectorAll('.pd-notes').length, 0);
  for (const x of document.querySelectorAll('dialog[open]')) x.close();
  // a list, and the calendar, by the program's own Print command
  await R.setTab('todos'); await sleep(600);
  dispatchEvent(new Event('beforeprint'));
  check('the program\'s own Print: the list on the screen', rows().join('|').replace(/★ /g, '') === [...document.querySelectorAll('#listView tbody tr[data-key] .t')].map((x) => x.textContent).join('|') && rows().length > 2, true);
  await R.setTab('month'); await sleep(900);
  dispatchEvent(new Event('beforeprint'));
  check('… or the month', page.querySelector('h1').textContent, RF.fmt.month(R.S.monthView));
  // Ctrl+P and Alt+Shift+P
  for (const o of [{ ctrlKey: true }, { altKey: true, shiftKey: true }]) {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', bubbles: true, cancelable: true, ...o })); await sleep(400);
    check(o.ctrlKey ? 'Ctrl+P' : 'Alt+Shift+P', `${$('printDlg').open} ${$('printDlg').querySelector('input[name=prWhat]').parentElement.textContent.trim()}`, `true The calendar as shown (${RF.fmt.month(R.S.monthView)})`); $('printDlg').close();
  }
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
