// E2E (0.9.8): screen readers. Every control in every view and window has a name (words, not only a sign such as "‹"),
// every window says what it is, and what changes without the cursor going there is said aloud.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx; const TB = !!window.RFTB;
const words = (s) => /[\p{L}\p{N}]/u.test(s || '') && /\p{L}{2}|\p{N}/u.test(s || '');
// the name a screen reader says, by the rules browsers follow (aria-labelledby, aria-label, a label, the content, the title)
const textOf = (el) => [...el.childNodes].map((n) => (n.nodeType === 3 ? n.nodeValue : n.nodeType === 1 && n.getAttribute('aria-hidden') !== 'true' && !n.classList.contains('hidden') ? n.getAttribute('aria-label') || textOf(n) : '')).join(' ').replace(/\s+/g, ' ').trim();
function nameOf(el) {
  const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => { const x = $(id); return x ? x.getAttribute('aria-label') || textOf(x) : ''; }).join(' ').trim();
  if (by) return by;
  if ((el.getAttribute('aria-label') || '').trim()) return el.getAttribute('aria-label').trim();
  if (el.labels && el.labels.length) { const t = [...el.labels].map(textOf).join(' ').trim(); if (t) return t; }
  if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) { const t = textOf(el); if (t) return t; }
  return ''; // (a title alone is only a hint, and a placeholder goes away)
}
const CONTROLS = 'input:not([type=hidden]),select,textarea,button,a,[role=button],[role=tab],[role=checkbox],[role=menuitem],[tabindex]:not([tabindex="-1"]),[contenteditable]';
const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const where = (el) => el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}${el.dataset ? Object.entries(el.dataset).slice(0, 2).map(([k, v]) => `[${k}=${v}]`).join('') : ''}`;
const seen = new Map();
function look(name, root) {
  const bad = [];
  for (const el of (root || document).querySelectorAll(CONTROLS)) {
    if (!shown(el)) continue;
    const n = nameOf(el);
    if (!words(n)) bad.push(where(el));
    else if (el.tagName === 'A' && !el.hasAttribute('href') && el.getAttribute('role') !== 'button') bad.push(`${where(el)} can't be reached with the keyboard`);
  }
  // clicked with the mouse only: it has to be a button to the others too
  for (const el of (root || document).querySelectorAll('.agenda .item, .welcome .opt, .it')) if (shown(el) && !(el.matches('button,[role=button]') && el.tabIndex >= 0)) bad.push(`${where(el)} only for the mouse`);
  for (const el of (root || document).querySelectorAll('*')) if (shown(el) && /^[^\p{L}\p{N}\s]{1,2}$/u.test(textOf(el)) && el.title && !el.children.length && !el.getAttribute('aria-label') && !el.matches(CONTROLS)) bad.push(`${where(el)} is a sign without words`);
  seen.set(name, [...new Set(bad)]);
  check(`${name}: controls without a name`, [...new Set(bad)].slice(0, 12).join(' ') || 'none', 'none');
}
const dialog = async (name, open, id) => {
  await open(); await sleep(450);
  const d = $(id) || document.querySelector('dialog[open]:last-of-type');
  if (!d || !d.open) { console.log(`E2E ${name}: did not open WRONG`); return null; }
  check(`${name}: the window says what it is`, words(nameOf({ getAttribute: (k) => (k === 'aria-label' ? d.getAttribute(k) : d.getAttribute(k)), tagName: 'INPUT' })), true);
  look(name, d);
  return d;
};
const shut = async () => { for (const d of [...document.querySelectorAll('dialog[open]')].reverse()) d.close(); await sleep(150); };
try {
  const day = (n) => RF.dayKey(new Date(Date.now() + n * 864e5));
  const own = await window.rf.save({ kind: 'event', summary: 'Names: weekly', date: day(-14), time: '09:00', allDay: false, repeat: { freq: 'WEEKLY', interval: 1, end: 'never' }, alarms: [{ minutes: 10 }, { minutes: 60 }], location: 'Room 4' });
  const list = await window.rf.save({ kind: 'todo', summary: 'Names: a list item', date: day(3), allDay: true, list: 'Errands', remind: { start: 'before', days: 2, at: '08:00', every: 'day', afterDue: true } });
  await window.rf.quickAdd({ text: 'Names: quick', at: Date.now() + 5 * 3600000 });
  await R.setSetting({ views: [{ name: 'Names: a', criteria: [{ field: 'categories', value: 'Work' }], date: null, includeTodos: false }, { name: 'Names: b', criteria: [], date: null, includeTodos: false }], miniMonths: 2 });
  await R.refresh(); await sleep(600);

  await R.setTab('reminders'); await R.selectDay(day(0)); await sleep(500); look('Reminders');
  await R.setTab('todos'); await sleep(500); document.querySelector('#listView tbody tr[data-key]').click(); await sleep(300); look('Lists');
  await R.setTab('month');
  for (const m of ['month', 'week', 'day']) { document.querySelector(`#calMode [data-cmode=${m}]`).click(); await sleep(600); look(`Calendar, ${m}`); }
  document.querySelector('#calMode [data-cmode=month]').click(); await R.setTab('reminders'); await sleep(500);

  // the editor in its forms
  await dialog('A new reminder', () => R.openEditor({ kind: 'event' }), 'editor');
  $('edFreq').value = 'MORE'; $('edFreq').dispatchEvent(new Event('change', { bubbles: true }));
  for (const [f, e] of [['WEEKLY', 'until'], ['MONTHLY', 'count']]) { $('edUnitSel').value = f; $('edUnitSel').dispatchEvent(new Event('change', { bubbles: true })); $('edEnds').value = e; $('edEnds').dispatchEvent(new Event('change', { bubbles: true })); await sleep(150); look(`… with ${f} ${e}`, $('editor')); }
  if ($('edAllDay').checked) $('edAllDay').click();
  $('edAlarm').value = 'custom'; $('edAlarm').dispatchEvent(new Event('change', { bubbles: true })); await sleep(100); look('… with an alarm of its own', $('editor'));
  await shut();
  await dialog('One date of a repeating reminder', () => R.openEditor({ uid: own, start: new Date(`${day(0)}T09:00`).getTime() }), 'editor'); await shut();
  await dialog('All of a repeating reminder', () => R.openEditor({ uid: own }), 'editor'); await shut();
  await dialog('A list item', () => R.openEditor({ uid: list }), 'editor'); await shut();

  // the settings, page by page
  await dialog('Settings', () => $('settingsBtn').click(), 'settingsDlg');
  for (const p of ['general', 'alarms', 'display', 'lists', 'data']) { X.showPanel(p); await sleep(200); look(`Settings, ${p}`, $('settingsDlg')); }
  await shut();

  // the other windows
  await dialog('Quick alarm', () => X.openQuick(), 'quickDlg'); await shut();
  await dialog('Suspend alarms', () => X.openSuspend(), 'suspendDlg'); await shut();
  await dialog('Alarms', () => X.openAlarms(), 'alarmsDlg'); await shut();
  await dialog('Saved filters', () => X.openViews(), 'viewsDlg');
  await dialog('A saved filter', () => { document.querySelector('#vwList [data-a=edit]').click(); }, 'viewEdDlg'); await shut();
  await dialog('Lists window', () => X.openLists(), 'listsDlg'); await shut();
  await dialog('Categories', () => X.openCategories(), 'catsDlg'); await shut();
  await dialog('Pick categories', () => { X.pickCategories(['Work']); }, 'catPickDlg'); await shut();
  const dto = await window.rf.get(list);
  await dialog('Move to list', () => X.askMoveToList(dto), 'moveListDlg'); $('mlSel').value = '__new'; $('mlSel').dispatchEvent(new Event('change')); look('… a new one', $('moveListDlg')); await shut();
  await dialog('Schedule as a reminder', () => { X.askSchedule(dto); }, 'scheduleDlg'); await shut();
  await dialog('Go to date', () => X.openGoTo(), 'gotoDlg'); await shut();
  await dialog('Export', () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'X', code: 'KeyX', altKey: true, shiftKey: true, bubbles: true })); }, 'exportDlg'); await shut();
  await window.rf.backupNow(false);
  await dialog('Restore', () => X.openRestore(), 'restoreDlg'); await shut();
  await dialog('A theme', () => { X.editTheme(null); }, 'themeDlg'); await shut();
  await dialog('Text question', () => { X.askText('Rename list', 'New name for “x”:', 'x'); }, 'askTextDlg'); await shut();
  await R.setSetting({ subscriptions: [{ id: 'names1', url: 'https://cal.example.com/a.ics', name: 'Club', color: '#2e7d32', refreshHours: 24, showList: true, showMonth: true, autoDone: false, alarm: null, updated: Date.now(), error: '', count: 3 }] });
  await dialog('Calendar subscriptions', () => { X.openSubscriptions(); }, 'subsDlg'); await shut();
  await R.setTab('reminders'); await sleep(300); document.querySelector('[data-calview=list]').click(); await sleep(200); look('Calendars menu', $('calPop')); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  await R.setSetting({ subscriptions: [] });
  const fileImport = window.rf.previewImport; void fileImport;
  await dialog('A question', () => { R.confirmDlg('Delete reminder?', '<div>x</div>', [{ label: 'Cancel', value: false }, { label: 'Delete', cls: 'danger', value: true }]); }, 'confirm');
  check('a question is read with its text', !!($('confirm').getAttribute('aria-describedby') && $($('confirm').getAttribute('aria-describedby')) === $('cfBody')), true); await shut();
  if (TB) { await dialog('Invite people', () => window.RFTB.openInvite(own), 'tbInvite'); await shut(); }

  // the menu of a row
  const tr = [...document.querySelectorAll('#listView tbody tr[data-key]')].find((x) => x.dataset.uid === own);
  tr.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 })); await sleep(400);
  look('The menu of a reminder', $('ctx')); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  const boxes = [...document.querySelectorAll('#listView tbody input[data-act=done]')].slice(0, 5).map((b) => nameOf(b));
  check('the box in each row says which reminder it is', boxes.every((b, i) => b.includes([...document.querySelectorAll('#listView tbody tr[data-key] .t')][i].textContent)), true);

  // said aloud: messages, how many reminders a choice shows, the row the arrow keys go to
  const live = () => [...document.querySelectorAll('[aria-live],[role=status],[role=alert]')].filter((el) => !el.closest('.hidden')).map((el) => el.textContent.trim()).filter(Boolean).join(' | ');
  await R.openEditor({ kind: 'event' }); await sleep(400); R.toast('Names: and then it closed'); $('editor').close(); await sleep(600);
  check('a message is heard although its window closes', live().includes('Names: and then it closed') && [...document.querySelectorAll('[role=status]')].some((el) => el.textContent.includes('and then it closed') && el.getClientRects().length > 0), true);
  R.toast('Names: said aloud'); await sleep(500);
  check('a message is said aloud', live().includes('Names: said aloud'), true);
  await R.openEditor({ kind: 'event' }); await sleep(400); $('edSummary').value = 'x'; $('edDate').value = ''; $('edSave').click(); await sleep(500);
  const inside = [...$('editor').querySelectorAll('[aria-live],[role=status]')].map((el) => el.textContent.trim()).filter(Boolean).join(' | ');
  check('… also inside an open window, where only that is read', inside.includes(RF.T('Please choose a date.')), true); await shut();
  $('remFilter').value = 'today'; $('remFilter').dispatchEvent(new Event('change')); await sleep(600);
  check('how many a choice shows', live().includes($('remHint').textContent.trim()), true);
  document.body.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await sleep(500);
  const row = document.querySelector('#listView tr.selected .t');
  check('the row the arrow keys go to', !!row && live().includes(row.textContent), true);
  for (const it of await window.rf.all()) if (/^Names:/.test(it.summary)) await window.rf.remove(it.uid);
  for (const q of await window.rf.quickList()) if (/^Names:/.test(q.text)) await window.rf.quickRemove(q.id);
  await R.setSetting({ views: [], miniMonths: 1 });
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
