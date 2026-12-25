// E2E (0.9.7): what the person typed is never translated. An item, a list, a category, a place, a saved filter and a
// quick alarm are named with words the app itself uses ("Ocean" is also a theme); in German, every view, dialog, menu,
// tooltip and message that shows them has to show them as typed. Run with RF_LANG=de (the add-on's suite: --lang de).
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx; const T = RF.T;
const N = { title: 'Ocean', todo: 'Dark', list: 'Bell', cat: 'Light', place: 'Alarm clock', notes: 'High contrast', filter: 'Digital beeps', quick: 'Chime' };
const own = Object.values(N);
// two more the app has a pattern for: "{name}'s birthday" and "{name}: {detail}"
const MORE = [["Sarah's birthday", RF.i18n.translate("Sarah's birthday")], ['Fox: Ocean', RF.i18n.translate('Fox: Ocean')]];
const forms = [...own.map((n) => [n, T(n)]), ...MORE];
const wrong = []; let where = ''; const counts = {};
function scan(name) {
  where = name || where; let seen = 0;
  const look = (text, el, attr) => {
    if (!text) return;
    if (own.some((n) => text.includes(n))) seen++;
    for (const [n, de] of forms) if (de && text.includes(de)) wrong.push(`${where}: "${n}" as "${de}" in ${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.split(' ')[0]}` : ''}${attr ? ` (${attr})` : ''}`);
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.nodeType === 3 ? n.parentElement : n;
    if (el.closest('#settingsDlg, script, style')) continue; // the settings offer a theme and sounds of these names
    if (n.nodeType === 3) look(n.nodeValue, el); else for (const a of ['title', 'placeholder', 'aria-label', 'label', 'alt']) look(el.getAttribute(a), el, a);
  }
  counts[where] = (counts[where] || 0) + seen;
}
const closeAll = () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); };
const look = async (name, fn, wait = 500) => { where = name; try { await Promise.race([fn(), sleep(1500)]); } catch (e) { wrong.push(`${name}: ${e.message}`); } await sleep(wait); scan(name); };
const press = (label) => { const b = [...document.querySelectorAll('#cfFoot button')].find((x) => x.textContent.includes(T(label)) || x.textContent.includes(label)); if (b) b.click(); else wrong.push(`${where}: no button "${label}"`); };
try {
  check('the names are words with a German form', forms.every(([n, de]) => de && de !== n), true);
  const now = new Date(); const today = RF.dayKey(now); const past = RF.dayKey(new Date(now.getTime() - 3 * 864e5));
  await R.setSetting({ lists: [...(R.S.settings.lists || []), N.list], categories: [...(R.S.settings.categories || []), N.cat],
    views: [{ name: N.filter, criteria: [{ field: 'categories', value: N.cat }, { field: 'any', value: N.title }], date: null, includeTodos: true }] });
  const ev = await window.rf.save({ kind: 'event', summary: N.title, date: today, allDay: false, time: '10:00', endTime: '12:00', location: N.place, notes: N.notes, categories: [N.cat], alarm: { minutes: 0 }, repeat: { freq: 'WEEKLY', interval: 1, end: 'never' } });
  await window.rf.save({ kind: 'event', summary: N.title, date: today, allDay: true, location: `${N.list} · ${N.cat}`, alarm: null, important: true });
  await window.rf.save({ kind: 'event', summary: N.title, date: past, allDay: false, time: '09:00', location: N.place, untilDone: true, alarm: null });
  for (const [s] of MORE) await window.rf.save({ kind: 'event', summary: s, date: today, allDay: true, alarm: null });
  const td = await window.rf.save({ kind: 'todo', summary: N.todo, date: today, allDay: true, list: N.list, categories: [N.cat], location: N.place, notes: N.notes });
  await window.rf.quickAdd({ text: N.quick, notes: N.notes, at: Date.now() + 36e5 });
  await R.refresh(); await sleep(600);
  for (const f of ['upcoming', 'today', 'all', 'view:0']) await look(`Reminders (${f})`, async () => { await R.setTab('reminders'); $('remFilter').value = f; $('remFilter').dispatchEvent(new Event('change', { bubbles: true })); }, 600);
  await look('search', async () => { $('search').value = 'o'; $('search').dispatchEvent(new Event('input', { bubbles: true })); });
  $('search').value = ''; $('search').dispatchEvent(new Event('input', { bubbles: true })); await sleep(400);
  await look('the own list', () => R.showList(N.list));
  await look('all lists', () => R.showList(''));
  for (const m of ['month', 'week', 'day']) await look(`calendar: ${m}`, async () => { await R.setTab('month'); await R.selectDay(today); const b = document.querySelector(`#calMode [data-cmode="${m}"]`); if (b) b.click(); }, 700);
  await look('calendar panel', () => R.renderSide());
  await R.setTab('reminders');
  for (const [name, o] of [['editor, reminder', { uid: ev }], ['editor, list item', { uid: td }]]) { await look(name, () => R.openEditor(o)); $('edCatPick').click(); await look(`${name}: categories`, async () => {}); closeAll(); }
  const evDto = await window.rf.get(ev); const tdDto = await window.rf.get(td);
  for (const [name, fn] of [['saved filters', () => X.openViews()], ['lists', () => X.openLists()], ['categories', () => X.openCategories()], ['alarms', () => X.openAlarms()], ['quick alarms', () => X.openQuick()],
    ['move to a list', () => X.askMoveToList(tdDto)], ['make it a to-do', () => X.askMoveToList(evDto)], ['schedule', () => { X.askSchedule(tdDto); }]]) { await look(name, async () => { fn(); }); closeAll(); await sleep(100); }
  // the messages
  await look('duplicated', () => R.duplicate(evDto));
  await look('copied to a list', async () => { X.askMoveToList(tdDto, { copy: true }); await sleep(200); $('mlSel').value = N.list; $('mlGo').click(); }, 700);
  await look('a list that exists', async () => { X.askNewList(); await sleep(200); $('atVal').value = N.list; $('atOk').click(); });
  await look('a category that exists', async () => { X.openCategories(); await sleep(200); document.querySelector(`#ctList [data-c="${N.cat}"] [data-a="del"]`).click(); }); press('Cancel'); closeAll(); await sleep(150);
  await look('renaming a category to one that exists', async () => { await R.setSetting({ categories: [...R.S.settings.categories, N.title] }); await R.refresh(); X.openCategories(); await sleep(200); document.querySelector(`#ctList [data-c="${N.title}"] [data-a="ren"]`).click(); await sleep(200); scan(); $('atVal').value = N.cat; $('atOk').click(); }); press('Cancel'); closeAll(); await sleep(150);
  await look('removing a list', async () => { X.openLists(); await sleep(200); document.querySelector(`#lsList [data-l="${N.list}"] [data-a="del"]`).click(); }); press('Cancel'); closeAll(); await sleep(150);
  await look('removing an empty list', async () => { await R.setSetting({ lists: [...R.S.settings.lists, N.cat] }); await R.refresh(); X.openLists(); await sleep(300); document.querySelector(`#lsList [data-l="${N.cat}"] [data-a="del"]`).click(); }); press('Cancel'); closeAll(); await sleep(150);
  await look('merging lists', async () => { X.openLists(); await sleep(200); document.querySelector(`#lsList [data-l="${N.cat}"] [data-a="ren"]`).click(); await sleep(200); scan(); $('atVal').value = N.list; $('atOk').click(); }); press('Cancel'); closeAll(); await sleep(150);
  await look('deleting a saved filter', async () => { X.openViews(); await sleep(200); document.querySelector('#vwList [data-a="del"]').click(); }); press('Cancel'); closeAll(); await sleep(150);
  const row = async (tab, text) => { if (tab === 'todos') await R.showList(N.list); else { await R.setTab('reminders'); $('remFilter').value = 'all'; $('remFilter').dispatchEvent(new Event('change', { bubbles: true })); } await sleep(600); return [...document.querySelectorAll('#listView tbody tr[data-key]')].find((tr) => tr.querySelector('.t').textContent === text); };
  for (const [name, tab, text] of [['a repeating reminder', 'reminders', N.title], ['a list item', 'todos', N.todo]]) {
    const tr = await row(tab, text); if (!tr) { wrong.push(`${name}: no row`); continue; }
    await look(`menu of ${name}`, async () => { tr.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); });
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await look(`deleting ${name}`, async () => { tr.click(); await sleep(100); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })); }); press('Cancel'); await sleep(200);
  }
  const none = Object.entries(counts).filter(([, n]) => !n).map(([k]) => k);
  check('every place shows some of them', none.join(', ') || 'yes', 'yes');
  check('as typed, nowhere translated', [...new Set(wrong)].join('; ') || 'yes', 'yes');
  // the app's own words around them, and its own list, are still German
  check('the app\'s own list is still translated in the list menu', [...$('todoList').options].some((o) => o.textContent.includes(T("To-Do's")) && T("To-Do's") !== "To-Do's"), true);
  const tip = document.querySelector(`#mcal .mday[data-day="${today}"]`).title;
  check('a day\'s tooltip: the app\'s words in German, the title as typed', tip.includes(`${T('All day {s}', { s: N.title })}`), true);
  check('a message around a name is German', RF.i18n.translate(`Moved to “${N.list}”`), T('Moved to “{s}”', { s: N.list }));
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
