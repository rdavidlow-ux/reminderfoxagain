'use strict';
/* global RF */
// ReminderFoxAgain main window.
(function () {
  const { dayKey, parseKey, startOfDay, addDays, fmt, esc } = RF;
  const $ = (id) => document.getElementById(id);
  const DEFAULT_LIST = "To-Do's";
  // archived items (from earlier versions, or moved there): kept on their list, out of the Reminders and calendar views
  const ARCHIVE_LIST = 'Terminated or Suspended';
  const notArchived = (r) => !(r.kind === 'todo' && r.list === ARCHIVE_LIST);
  // a list's name as it is shown: the app's own two in the app's language, the person's as typed
  const listName = (l) => (l === DEFAULT_LIST || l === ARCHIVE_LIST ? RF.T(l) : l);
  const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const T = window.RF.T;
  const I18 = window.RF.i18n || { lang: 'en' };
  // weekday names in the app language (2024-01-07 is a Sunday)
  const wdName = (i, style) => new Date(2024, 0, 7 + i).toLocaleDateString(window.RF.LOCALE, { weekday: style });
  // the day buttons use the locale file's two-letter names; full names come from Intl in the app language
  const WD_LABEL = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((s) => T(s));
  const WD_LONG = I18.lang === 'en' ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : [0, 1, 2, 3, 4, 5, 6].map((i) => wdName(i, 'long'));
  const monthDay = (d) => d.toLocaleDateString(window.RF.LOCALE, { month: 'long', day: 'numeric' });
  const ORD = (n) => (n === -1 ? T('last') : I18.ordinal ? I18.ordinal(n) : n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'));

  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } },
  };

  const S = {
    tab: 'reminders',
    filter: ls.get('remFilter', 'upcoming'),
    cat: '', todoList: ls.get('todoList', DEFAULT_LIST), todoCat: '',
    showDone: ls.get('showDone', '1') === '1',
    mTodos: true,
    calMode: ['day', 'week', 'month'].includes(ls.get('calMode', 'month')) ? ls.get('calMode', 'month') : 'month',
    mShowDone: true, // the Month toolbar's Show completed: ticked at every start (0.8.1)
    today: dayKey(new Date()),
    selDay: dayKey(new Date()),
    calMonth: startOfDay(new Date()),
    monthView: startOfDay(new Date()),
    meta: { categories: [], todoLists: [DEFAULT_LIST], settings: {}, count: 0 },
    settings: {},
    rows: [], todos: [], selKey: null,
    search: '',
    visited: new Set(), scroll: {}, pendingStart: false,
    welcome: false, oldFiles: [],
  };
  S.calMonth.setDate(1);
  S.monthView.setDate(1);
  const BASE_FILTERS = $('remFilter').innerHTML;
  if (!/^view:\d+$/.test(S.filter) && ![...$('remFilter').options].some((o) => o.value === S.filter)) S.filter = 'upcoming';
  // features.js (settings panels and the feature dialogs) registers itself here
  const FX = (name, ...a) => (window.__rfx && typeof window.__rfx[name] === 'function' ? window.__rfx[name](...a) : undefined);
  const todoTab = (t = S.tab) => t === 'todos';
  // the list the Lists tab shows, picked in its dropdown ('' = every list)
  function curList() { return S.todoList; }
  const manualOrder = () => S.settings.todoSort === 'manual';
  const TODO_SORTS = ['manual', 'date', 'time', 'summary', 'important', 'completed', 'repeat', 'category', 'alarm'];
  const sortKey = () => (TODO_SORTS.includes(S.settings.todoSort) ? S.settings.todoSort : 'date');
  // the columns you can hide in Settings → Display (the description always shows)
  const COLUMNS = { reminders: ['chk', 'imp', 'date', 'day', 'time', 'repeat', 'cat', 'alarm'], todos: ['chk', 'imp', 'date', 'time', 'repeat', 'cat', 'alarm'] };
  function applyColumns() {
    const hidden = new Set(S.tab === 'reminders' ? S.settings.remColumnsHidden || [] : todoTab() ? S.settings.todoColumnsHidden || [] : []);
    for (const c of COLUMNS.reminders) listView.classList.toggle(`hide-${c}`, hidden.has(c));
  }

  // ---------------------------------------------------------------- utilities
  const toastEl = document.createElement('div');
  toastEl.className = 'toast hidden';
  document.body.appendChild(toastEl);
  let toastTimer = null;
  // actions: {label, fn}, a button each
  function toast(msg, ms = 3200, ...actions) {
    toastEl.textContent = msg;
    for (const action of actions) {
      if (!action) continue;
      const b = document.createElement('button');
      b.className = 'toast-act';
      b.textContent = action.label;
      b.addEventListener('click', () => { toastEl.classList.add('hidden'); action.fn(); });
      toastEl.appendChild(b);
    }
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
    say(msg);
  }
  // Said aloud by a screen reader (0.9.8): messages, and what changes without the cursor going there. While a window is
  // open only what is inside it is read, so the words are put there (or in the page, when it has closed meanwhile); a
  // moment later, so they count as a change.
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('role', 'status');
  document.body.appendChild(live);
  let sayTimer = null;
  function say(msg, own) { // own: the person's words, which are never translated
    const moved = () => {
      const at = document.activeElement && document.activeElement.closest('dialog[open]');
      const host = at || [...document.querySelectorAll('dialog[open]')].pop() || document.body;
      if (live.parentNode === host) return false;
      host.appendChild(live);
      return true;
    };
    moved();
    live.textContent = '';
    live.translate = !own;
    clearTimeout(sayTimer);
    const speak = () => { if (moved()) sayTimer = setTimeout(speak, 120); else live.textContent = msg; };
    sayTimer = setTimeout(speak, 120);
  }
  // Undo (0.9.8): a message about something that was done has it beside it; so has the status bar, as long as there is
  // something to take back, and Alt+Shift+Z does it too. Each time it goes one step further back.
  async function undo(id) {
    const r = await guard(window.rf.undo(id));
    if (r !== undefined) toast(r ? T(r.title ? 'Undone: {what} “{s}”' : 'Undone: {what}', { what: T(r.what), s: r.title }) : 'Nothing to undo.');
  }
  async function undoButton() { // (only when what was just done changed something)
    const u = await window.rf.undoable(true).catch(() => null);
    return u && { label: 'Undo', fn: () => undo(u.id) };
  }
  async function toastUndo(msg, ...actions) { toast(msg, 8000, ...actions, await undoButton()); }
  function renderUndo() {
    const u = S.meta.undo;
    $('undoLink').classList.toggle('hidden', !u);
    $('undoLink').title = u ? RF.platformKeys(T(u.title ? 'Undo: {what} “{s}” (Alt+Shift+Z)' : 'Undo: {what} (Alt+Shift+Z)', { what: T(u.what), s: u.title })) : '';
  }
  $('undoLink').addEventListener('click', () => undo());
  async function guard(p) {
    try { return await p; } catch (e) { await message('Something went wrong', esc(e.message || e)); return undefined; }
  }
  const anyDialogOpen = () => !!document.querySelector('dialog[open]');
  const todayStart = () => startOfDay(new Date());

  // confirm/message dialog
  const cf = $('confirm');
  let cfResolve = null;
  function confirmDlg(title, bodyHtml, buttons) {
    return new Promise((resolve) => {
      if (cfResolve) cfResolve(null);
      cfResolve = resolve;
      $('cfTitle').textContent = title;
      RF.setHTML($('cfBody'), bodyHtml);
      const foot = $('cfFoot');
      RF.setHTML(foot, '<span class="spacer"></span>');
      let focus = null;
      for (const b of buttons) {
        const el = document.createElement('button');
        el.className = `btn ${b.cls || ''}`.trim();
        el.textContent = b.label;
        el.addEventListener('click', () => done(b.value));
        foot.appendChild(el);
        if (b.focus || (b.cls && /primary|danger/.test(b.cls) && !buttons.some((x) => x.focus))) focus = el;
      }
      function done(v) { const r = cfResolve; cfResolve = null; if (cf.open) cf.close(); if (r) r(v); }
      // the close event of a previous dialog arrives late; ignore it once this one is showing
      cf.onclose = () => { if (cf.open) return; if (cfResolve) { const r = cfResolve; cfResolve = null; r(null); } };
      if (!cf.open) cf.showModal();
      (focus || foot.lastElementChild).focus();
    });
  }
  const message = (title, html) => confirmDlg(title, html, [{ label: 'OK', cls: 'primary', value: true }]);
  // Escape on a question closes the question alone. (Chromium closes windows opened without a key or a click in between
  // all at once, and a question about what was typed must not take the window it is typed in with it.)
  cf.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); cf.close(); } });

  // What was typed isn't lost (0.9.7). Escape closes a window at once, unless something in it was changed and isn't saved
  // yet: then it asks first. The window's Cancel button still closes it at once. For the window d: save() does what its
  // main button (label) does, and says whether it is done; more() is what was chosen besides the fields.
  const guards = []; // the windows that hold typed text, the one opened last at the end
  function keepTyped(d, { save, label = 'Save', more }) {
    const now = () => JSON.stringify([[...d.querySelectorAll('input,select,textarea')].filter((el) => el.type !== 'radio').map((el) => (el.type === 'checkbox' ? el.checked : el.value)), more ? more() : null]);
    let was = null; let asking = null;
    const g = {
      d,
      // call it when the window is filled in
      start() {
        was = now();
        for (let i = guards.length - 1; i >= 0; i--) if (guards[i] === g || !guards[i].d.isConnected) guards.splice(i, 1);
        guards.push(g);
      },
      changed: () => d.open && was != null && now() !== was,
      // → true when the window may be closed, or filled in with something else
      leave() {
        if (!g.changed()) return Promise.resolve(true);
        if (!asking) {
          asking = confirmDlg('Save your changes?', '<div>What you entered here isn\'t saved yet.</div>',
            [{ label: 'Keep editing', value: 'keep' }, { label: "Don't save", value: 'drop' }, { label, cls: 'primary', value: 'save' }])
            .finally(() => { asking = null; }).then((v) => (v === 'save' ? save() : v === 'drop'));
        }
        return asking;
      },
    };
    const esc = async (e) => { if (!g.changed()) return; e.preventDefault(); if (await g.leave() && d.open) d.close(); };
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) esc(e); });
    d.addEventListener('cancel', (e) => { if (e.target === d) esc(e); });
    return g;
  }
  // a window whose main button was pressed closes by itself once that is done: → true, or false when it stays open
  const closes = (d) => new Promise((resolve) => {
    if (!d.open) { resolve(true); return; }
    const t = setTimeout(() => resolve(!d.open), 3000);
    d.addEventListener('close', () => { clearTimeout(t); resolve(true); }, { once: true });
  });
  // The whole window goes (0.9.8): the app quits, or the Thunderbird tab is closed. unsaved(): is something typed that
  // isn't saved yet? leaveAll() asks about each such window, the one in front first: → true when nothing is left to lose.
  const unsaved = () => guards.some((g) => g.changed());
  async function leaveAll() {
    for (const g of [...guards].reverse()) {
      if (!g.changed()) continue;
      if (!(await g.leave())) return false;
      if (g.d.open) g.d.close();
    }
    return true;
  }
  // The desktop app is told when there is something, and when there no longer is; about to quit, it has the window ask.
  // (In Thunderbird the tab itself asks: thunderbird/tb.js.)
  if (window.rf.leave) {
    let told = null; let due = 0;
    const tell = () => { due = 0; const t = unsaved(); if (t !== told) { told = t; window.rf.typed(t); } };
    for (const ev of ['input', 'change', 'click', 'close']) document.addEventListener(ev, () => { if (!due) due = setTimeout(tell, 50); }, true);
    window.rf.on('ui:leave', async () => { window.rf.leave('asking'); if (await leaveAll()) window.rf.leave('yes'); });
  }

  function matches(r, q) {
    if (!q) return true;
    const hay = [r.summary, r.notes, r.location, ...(r.categories || [])].join('\n').toLowerCase();
    return hay.includes(q);
  }
  // a carried "remind until completed" row is shown on today but acts on its original occurrence
  const occOf = (r) => (r.occStart != null ? r.occStart : r.start);
  const keyOf = (r) => `${r.uid}|${occOf(r) == null ? '' : occOf(r)}`;
  // completed list items (to-dos) stay in their list but leave the Month view, the mini calendar and the agenda
  const notDoneItem = (r) => !(r.kind === 'todo' && r.completed);
  const plural = (n, one, many) => T(`{n} ${n === 1 ? one : many}`, { n });

  // ---------------------------------------------------------------- meta, theme
  function applyTheme() { RF.applyTheme(S.settings.theme || '', S.settings.customThemes); }
  async function loadMeta() {
    S.meta = await window.rf.meta();
    S.settings = S.meta.settings || {};
    applyTheme();
    RF.setFormats(S.settings);
    document.body.classList.toggle('no-side', S.settings.sidePanel === false);
    renderFilterOptions();
    renderAlarmState();
    $('todoSort').value = sortKey();
    $('remDone').checked = !S.settings.hideCompleted;
    $('mDone').checked = S.mShowDone;
    applyColumns();
    $('statusCount').textContent = plural(S.meta.count, 'item', 'items');
    $('statusVersion').textContent = `ReminderFoxAgain ${S.meta.version}`;
    $('openFolder').title = S.meta.dataFile;
    renderSaveState();
    renderUndo();
    fillSelect($('remCat'), [['', T('All')], ...S.meta.categories.map((c) => [c, c])], S.cat);
    fillSelect($('todoCat'), [['', T('All')], ...S.meta.categories.map((c) => [c, c])], S.todoCat);
    renderListPicker();
    S.cat = $('remCat').value; S.todoCat = $('todoCat').value;
    RF.setHTML($('catList'), S.meta.categories.map((c) => `<option value="${esc(c)}">`).join(''));
    RF.setHTML($('listList'), S.meta.todoLists.map((c) => `<option value="${esc(c)}">`).join(''));
  }
  // the last changes are not on the disk yet (the host tries again until they are)
  function renderSaveState() { $('notSaved').classList.toggle('hidden', !S.meta.saveProblem); }
  $('notSavedCopy').addEventListener('click', async () => { const p = await guard(window.rf.exportIcs({ kind: 'all' })); if (p) toast(`Exported to ${p}`, 4500); });
  // Something about the files the app started from: a damaged one and what is used instead, or (S.meta.closed) that they
  // can't be opened yet. Told in a dialog, and in the list as long as it is empty because of it.
  async function tellAboutFiles() {
    const lost = (S.meta.loadFiles || []).includes('reminders');
    const go = await confirmDlg(lost || S.meta.closed ? 'Could not read your reminders file' : 'Could not read one of your files', `<div class="lines">${esc(S.meta.loadError)}</div>`,
      [...(lost ? [{ label: 'Restore from a backup…', value: 'restore' }] : []), { label: 'OK', cls: 'primary', value: true }]);
    if (go === 'restore') await FX('openRestore');
  }
  function renderFilterOptions() {
    const sel = $('remFilter');
    const views = S.settings.views || [];
    RF.setHTML(sel, BASE_FILTERS + (views.length ? `<optgroup label="Saved filters">${views.map((v, i) => `<option value="view:${i}" translate="no">${esc(v.name)}</option>`).join('')}</optgroup>` : '') +
      '<option value="manage">Manage reminders…</option>');
    if (![...sel.options].some((o) => o.value === S.filter) || S.filter === 'manage') S.filter = 'upcoming';
    sel.value = S.filter;
  }
  // The Lists tab's dropdown: "To-Do's" and every custom list with its open count, then "All lists" and the list
  // actions. Picking an action runs it and puts the dropdown back on the list being shown.
  function renderListPicker(open) {
    const sel = $('todoList');
    const lists = S.meta.todoLists;
    if (S.todoList && !lists.includes(S.todoList)) S.todoList = DEFAULT_LIST;
    const n = (l) => (open ? ` (${open[l] || 0})` : '');
    const total = open ? ` (${Object.values(open).reduce((a, b) => a + b, 0)})` : '';
    const opt = (v, label) => `<option value="${esc(v)}" data-label="${esc(label)}" translate="no">${esc(label)}</option>`;
    RF.setHTML(sel, `<optgroup label="Lists">${lists.map((l) => opt(l, listName(l) + n(l))).join('')}</optgroup>` + opt('', T('All lists') + total) +
      '<option disabled>──────────</option><option value="__new">＋ New list…</option><option value="__manage">Manage lists…</option>');
    sel.value = S.todoList;
    sel.title = 'Choose which list to show';
    markPickedList();
  }
  // The closed dropdown shows "List: Errands (2)", a hint that there are other lists in it: only the chosen option
  // carries the prefix, so the open dropdown lists the plain names (the chosen one reads "List: …").
  function markPickedList() {
    for (const o of $('todoList').options) if (o.dataset.label != null) o.textContent = o.selected ? T('List: {s}', { s: o.dataset.label }) : o.dataset.label;
  }
  async function pickList(value) {
    if (value === '__new' || value === '__manage') {
      $('todoList').value = S.todoList;
      markPickedList();
      if (value === '__new') { const l = await FX('askNewList'); if (l) await showList(l); }
      else FX('openLists');
      return;
    }
    await showList(value);
  }
  async function showList(l) {
    S.todoList = l;
    ls.set('todoList', l);
    $('todoList').value = l;
    markPickedList();
    if (S.tab !== 'todos') await setTab('todos'); else await renderTodos();
  }
  function renderAlarmState() {
    const sp = S.meta.suspend;
    const el = $('alarmState');
    el.classList.toggle('off', !!sp);
    if (!sp) { el.textContent = '🔔 Alarms on'; el.title = 'Suspend alarms for a while'; return; }
    el.textContent = sp.until ? `🔕 Alarms suspended until ${fmt.date(sp.until) === fmt.date(Date.now()) ? '' : `${fmt.date(sp.until)} `}${fmt.time(sp.until)} · Resume` : '🔕 Alarms suspended · Resume';
    el.title = 'Click to turn alarms back on';
  }
  // (the choices are shown as given: the person's own categories, and texts translated already)
  function fillSelect(sel, opts, value) {
    RF.setHTML(sel, opts.map(([v, l]) => `<option value="${esc(v)}" translate="no">${esc(l)}</option>`).join(''));
    sel.value = opts.some(([v]) => v === value) ? value : opts[0][0];
  }

  // ---------------------------------------------------------------- counts
  async function updateCounts() {
    const [next, all] = await Promise.all([window.rf.next(todayStart().getTime()), window.rf.all()]);
    const rem = next.filter((r) => r.kind === 'event' && !r.past && !r.completed).length;
    const openTodos = all.filter((d) => d.kind === 'todo' && !d.completed);
    const open = {};
    for (const d of openTodos) open[d.list] = (open[d.list] || 0) + 1;
    renderListPicker(open);
    $('cntRem').textContent = rem ? ` ${rem}` : '';
    await updateBadge();
  }

  // ---------------------------------------------------------------- count on the tray and taskbar icons
  let badgeKey = null;
  let baseIcon = null;
  function loadIcon() {
    if (baseIcon) return baseIcon;
    baseIcon = new Promise((resolve) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = '../../assets/icon.png'; });
    return baseIcon;
  }
  function drawBadge(ctx, n, size, x, y, r) {
    const text = n > 99 ? '99+' : String(n);
    ctx.fillStyle = '#d93025';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = Math.max(1, size / 16); ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(r * (text.length > 2 ? 0.95 : text.length > 1 ? 1.15 : 1.45))}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + r * 0.08);
  }
  async function badgeCount() {
    const t0 = todayStart();
    const days = S.settings.badge === 'upcoming' ? 1 + (Number(S.settings.upcomingDays) || 15) : 1;
    const rows = await window.rf.range(t0.getTime(), addDays(t0, days).getTime(), { includeTodos: true });
    const keys = new Set(rows.filter((r) => !r.completed).map(keyOf));
    return keys.size;
  }
  async function updateBadge() {
    const mode = S.settings.badge || 'today';
    const n = mode === 'off' ? 0 : await badgeCount();
    const key = `${mode}|${n}`;
    if (key === badgeKey) return;
    badgeKey = key;
    S.badge = n;
    if (!n) { await guard(window.rf.setBadge(null, null, '', 0)); return; }
    const icon = await loadIcon();
    const tc = document.createElement('canvas'); tc.width = 32; tc.height = 32;
    const t = tc.getContext('2d');
    if (icon) t.drawImage(icon, 0, 0, 32, 32);
    drawBadge(t, n, 32, 21, 21, 11);
    const oc = document.createElement('canvas'); oc.width = 16; oc.height = 16;
    drawBadge(oc.getContext('2d'), n, 16, 8, 8, 7.5);
    await guard(window.rf.setBadge(tc.toDataURL('image/png'), oc.toDataURL('image/png'), `${n} today`, n));
  }

  // ---------------------------------------------------------------- tabs
  const listView = $('listView');
  function saveScroll() {
    if (S.tab === 'reminders' && !S.search && !S.welcome && S.visited.has(S.filter)) S.scroll[S.filter] = listView.scrollTop;
  }
  async function setTab(tab) {
    saveScroll();
    S.tab = tab;
    for (const b of document.querySelectorAll('.tab')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    $('tbReminders').classList.toggle('hidden', tab !== 'reminders');
    $('tbTodos').classList.toggle('hidden', !todoTab(tab));
    $('tbTodoActs').classList.toggle('hidden', !todoTab(tab));
    $('tbMonth').classList.toggle('hidden', tab !== 'month');
    updateTodoActs();
    listView.classList.toggle('hidden', tab === 'month');
    $('monthView').classList.toggle('hidden', tab !== 'month');
    S.selKey = null;
    applyColumns();
    await renderMain('enter');
  }
  async function renderMain(reason) {
    // 'changed': the data changed (the Reminders list keeps to the same rows); the others treat it as a refresh
    if (S.tab === 'reminders') await renderReminders(reason);
    else if (todoTab()) await renderTodos(reason === 'changed' ? 'refresh' : reason);
    else await renderCal({ jump: reason === 'enter' && !MV.from });
  }

  // ---------------------------------------------------------------- reminders list
  const HEAD_REM = '<thead><tr><th class="c-chk" title="Completed" aria-label="Completed">✓</th><th class="c-imp" title="Important" aria-label="Important">★</th><th class="c-date">Date</th><th class="c-day">Day</th><th class="c-time">Time</th><th class="c-desc">Description</th><th class="c-repeat">Repeat</th><th class="c-cat">Category</th><th class="c-alarm" title="Alarm" aria-label="Alarm">🔔</th></tr></thead>';
  const HEAD_TODO = '<thead><tr><th class="c-chk" title="Completed" aria-label="Completed">✓</th><th class="c-imp" title="Important" aria-label="Important">★</th><th class="c-date">Due by</th><th class="c-time">Time</th><th class="c-desc">Description</th><th class="c-repeat">Repeat</th><th class="c-cat">Category</th><th class="c-alarm" title="Alarm" aria-label="Alarm">🔔</th></tr></thead>';

  // ---------------------------------------------------------------- views (saved filters, like the add-on's)
  // A view: { name, criteria: [{ field: 'summary'|'categories'|'notes'|'location'|'any', value: 'a, b' }],
  //           date: { from: {n, unit}, to: {n, unit} } | null, includeTodos }
  // Commas inside one criterion mean "any of these"; separate criteria must all match (as in the add-on).
  const viewOf = (f) => (String(f).startsWith('view:') ? (S.settings.views || [])[Number(String(f).slice(5))] || null : null);
  function addSpan(d, n, unit) {
    const x = new Date(d);
    if (unit === 'W') x.setDate(x.getDate() + 7 * n); else if (unit === 'M') x.setMonth(x.getMonth() + n);
    else if (unit === 'Y') x.setFullYear(x.getFullYear() + n); else x.setDate(x.getDate() + n);
    return x;
  }
  function viewRange(v) {
    if (!v || !v.date) return null;
    const t0 = todayStart();
    let a = addSpan(t0, Number(v.date.from.n) || 0, v.date.from.unit);
    let b = addSpan(t0, (Number(v.date.to.n) || 0) + (v.date.to.unit === 'D' ? 1 : 0), v.date.to.unit);
    if (v.date.to.unit !== 'D') b = addDays(b, 1);
    if (b < a) [a, b] = [b, a];
    return [a, b];
  }
  function viewMatches(v, r) {
    return (v.criteria || []).every((c) => {
      const terms = String(c.value || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      if (!terms.length) return true;
      const fields = { summary: r.summary, notes: r.notes, location: r.location, categories: (r.categories || []).join('\n') };
      const hay = String(c.field === 'any' ? Object.values(fields).join('\n') : fields[c.field] || '').toLowerCase();
      if (c.field === 'categories') return terms.some((t) => (r.categories || []).some((x) => x.toLowerCase() === t));
      return terms.some((t) => hay.includes(t));
    });
  }
  // how many upcoming occurrences of a repeating reminder to list (Settings → View)
  // how far ahead repeating reminders are projected in Upcoming, All, Important, search and date-less views
  // (Settings → View): 'n3' = the next 3 occurrences, 'm12' = every occurrence in the next 12 months
  function repeatOpts() {
    const v = String(S.settings.repeatAhead || 'm12');
    const n = Math.max(1, parseInt(v.slice(1), 10) || 1);
    if (v[0] === 'n') return { count: n };
    const until = todayStart(); until.setMonth(until.getMonth() + n);
    return { count: Infinity, until: until.getTime() };
  }

  // ---------------------------------------------------------------- calendar subscriptions in the views
  // A view ('list' = the Reminders tab, 'month' = the Month tab and the calendar panel) shows the subscriptions ticked
  // for it under 📅 Calendars; their items are read-only and marked with the subscription's colour.
  const subsFor = (view) => (S.settings.subscriptions || []).filter((x) => (view === 'month' ? x.showMonth : x.showList) !== false);
  async function rangeWithSubs(a, b, opts, view) {
    const own = (await window.rf.range(a, b, opts)).filter(notArchived);
    if (!window.rf.subsRange || !subsFor(view).length) return own;
    const more = (await window.rf.subsRange(a, b, view).catch(() => [])) || [];
    return more.length ? [...own, ...more].sort((x, y) => x.start - y.start) : own;
  }
  async function nextWithSubs(from, opts, view) {
    const own = (await window.rf.next(from, opts)).filter(notArchived);
    if (!window.rf.subsNext || !subsFor(view).length) return own;
    const more = (await window.rf.subsNext(from, opts, view).catch(() => [])) || [];
    return more.length ? [...own, ...more] : own;
  }
  const subAttrs = (r) => (r.sub ? ` style="--sub-c:${esc(r.subColor || '#888888')}"` : '');
  // the 📅 Calendars button of a toolbar: tick which subscriptions that view shows
  const calPop = $('calPop');
  let calView = 'list';
  function showCalPop(btn) {
    calView = btn.dataset.calview;
    const list = S.settings.subscriptions || [];
    const key = calView === 'month' ? 'showMonth' : 'showList';
    RF.setHTML(calPop, `<div class="cal-pop-h">${esc(T(calView === 'month' ? 'Calendars in the Month view' : 'Calendars in the Reminders view'))}</div>` +
      '<label class="inline-chk cal-mine"><input type="checkbox" class="chk" checked disabled> <span class="dot mine"></span> My reminders</label>' +
      (list.length ? list.map((x) => `<label class="inline-chk"${x.error ? ` title="${esc(x.error)}"` : ''}><input type="checkbox" class="chk" data-sub="${esc(x.id)}"${x[key] !== false ? ' checked' : ''}> <span class="dot" style="background:${esc(x.color)}"></span> <span translate="no">${esc(x.name)}</span>${x.error ? ' <span class="warn-dot" aria-label="Could not be updated">!</span>' : ''}</label>`).join('')
        : '<div class="note">No calendar subscriptions yet.</div>') +
      '<hr><button type="button" data-calact="add">Subscribe to a calendar…</button>' + (list.length ? '<button type="button" data-calact="manage">Manage subscriptions…</button>' : ''));
    calPop.classList.remove('hidden');
    const r = btn.getBoundingClientRect();
    calPop.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - calPop.offsetWidth - 4))}px`;
    calPop.style.top = `${Math.min(r.bottom + 4, window.innerHeight - calPop.offsetHeight - 4)}px`;
  }
  for (const b of document.querySelectorAll('[data-calview]')) b.addEventListener('click', (e) => { e.stopPropagation(); if (calPop.classList.contains('hidden') || calView !== b.dataset.calview) showCalPop(b); else calPop.classList.add('hidden'); });
  document.addEventListener('mousedown', (e) => { if (!calPop.contains(e.target) && !(e.target.closest && e.target.closest('[data-calview]'))) calPop.classList.add('hidden'); });
  calPop.addEventListener('change', async (e) => {
    const id = e.target.dataset.sub;
    if (!id) return;
    await guard(window.rf.subsUpdate(id, { [calView === 'month' ? 'showMonth' : 'showList']: e.target.checked }));
  });
  calPop.addEventListener('click', (e) => {
    const b = e.target.closest('[data-calact]');
    if (!b) return;
    calPop.classList.add('hidden');
    FX('openSubscriptions', { add: b.dataset.calact === 'add' });
  });
  function updateCalButtons() {
    const list = S.settings.subscriptions || [];
    for (const b of document.querySelectorAll('[data-calview]')) {
      const key = b.dataset.calview === 'month' ? 'showMonth' : 'showList';
      const shown = list.filter((x) => x[key] !== false).length;
      b.classList.toggle('has-hidden', shown < list.length);
      b.title = list.length ? T('{shown} of {all} calendar subscriptions shown here', { shown, all: list.length }) : T('Subscribe to calendars from the web (holidays, sports, a team)');
    }
  }

  async function reminderRows() {
    const t0 = todayStart();
    const q = S.search.trim().toLowerCase();
    let rows;
    // upcoming rows, past one-offs, and past occurrences of repeating reminders (ticked or not; tickedOnly: as before 0.3.1)
    const allRows = async (kinds = ['event'], tickedOnly = false) => {
      const [next, hist] = await Promise.all([nextWithSubs(t0.getTime(), repeatOpts(), 'list'), window.rf.history(t0.getTime(), { tickedOnly })]);
      const ev = next.filter((r) => kinds.includes(r.kind) && (r.kind === 'event' || r.start != null));
      const have = new Set(ev.map(keyOf));
      for (const h of hist) if (!have.has(keyOf(h))) { ev.push(h); have.add(keyOf(h)); }
      return ev;
    };
    if (q) rows = (await allRows()).filter((r) => matches(r, q));
    else {
      const f = S.filter;
      const range = async (a, b) => rangeWithSubs(a.getTime(), b.getTime(), { includeTodos: false }, 'list');
      if (f === 'today') rows = await range(t0, addDays(t0, 1));
      else if (f === 'week') rows = await range(t0, addDays(t0, 7));
      else if (f === 'day') { const d = parseKey(S.selDay); rows = await range(d, addDays(d, 1)); }
      else if (f === 'month') { const d = parseKey(S.selDay); d.setDate(1); const e = new Date(d); e.setMonth(e.getMonth() + 1); rows = await range(d, e); }
      else if (f === 'all') rows = await allRows();
      else if (viewOf(f)) {
        const v = viewOf(f);
        const kinds = v.includeTodos ? ['event', 'todo'] : ['event'];
        const span = viewRange(v);
        rows = span ? (await rangeWithSubs(span[0].getTime(), span[1].getTime(), { includeTodos: !!v.includeTodos }, 'list')) : await allRows(kinds, true);
        rows = rows.filter((r) => kinds.includes(r.kind) && viewMatches(v, r));
      } else {
        const next = (await nextWithSubs(t0.getTime(), repeatOpts(), 'list')).filter((r) => r.kind === 'event');
        // past one-offs, and every past occurrence of repeating reminders, ticked or not
        if (f === 'past') rows = (await allRows()).filter((r) => r.past);
        else if (f === 'important') rows = next.filter((r) => r.important);
        else rows = next.filter((r) => !r.past);
      }
      if (S.cat) rows = rows.filter((r) => (r.categories || []).includes(S.cat));
      if (S.settings.hideRepeating && f !== 'day') rows = rows.filter((r) => !r.repeating);
    }
    // Show completed (the Reminders toolbar): ticked reminders are hidden everywhere when it is off
    if (S.settings.hideCompleted) rows = rows.filter((r) => !r.completed);
    rows.sort((a, b) => (a.start - b.start) || String(a.summary).localeCompare(String(b.summary)));
    return rows;
  }

  function hintFor(n) {
    const c = plural(n, 'reminder', 'reminders');
    if (S.search.trim()) return `Searching all reminders · ${c}`;
    const t0 = todayStart();
    if (S.filter === 'day') return `${fmt.long(parseKey(S.selDay))} · ${c}`;
    if (S.filter === 'today') return `${fmt.long(t0)} · ${c}`;
    if (S.filter === 'week') return `${fmt.date(t0)} – ${fmt.date(addDays(t0, 6))} · ${c}`;
    if (S.filter === 'month') return `${fmt.month(parseKey(S.selDay))} · ${c}`;
    const v = viewOf(S.filter);
    if (v) return T('Saved filter “{s}” · {c}', { s: v.name, c });
    return c;
  }

  function isPast(r) {
    const t0 = todayStart().getTime();
    return !!r.past || (r.end != null && (r.end > r.start ? r.end <= t0 : r.start < t0));
  }

  function rowHtml(r, opts) {
    const cls = [];
    if (r.date === S.today) cls.push('today');
    if (r.start != null && isPast(r)) cls.push('past');
    if (r.completed) cls.push('done');
    if (r.important) cls.push('important');
    if (r.sub) cls.push('subcal');
    const key = keyOf(r);
    if (key === S.selKey) cls.push('selected');
    const sub = (r.location ? `<span class="sub">· ${esc(r.location)}</span>` : '') + (r.sub ? `<span class="subcal-name" translate="no" title="${esc(T('From the calendar you subscribe to: {name}', { name: r.subName }))}">${esc(r.subName)}</span>` : '');
    const flags = (r.carried ? `<span class="flag overdue" title="Missed on ${esc(fmt.long(r.overdueSince))}; it reminds you every day until you tick it">Overdue since ${esc(fmt.date(r.overdueSince))}</span>`
      : r.untilDone && !r.completed ? '<span class="flag" title="Remind daily until completed">Until done</span>' : '') +
      (r.showInTooltip ? '<span class="flag" title="Shown in the tray tooltip">Tooltip</span>' : '') +
      (opts.todo && r.remind && !r.completed ? `<span class="flag remind" title="${esc(remindTitle(r))}">🔔 ${esc(remindShort(r))}</span>` : '');
    const listSub = opts.listName ? `<span class="sub">· ${esc(listName(opts.listName))}</span>` : '';
    const doneAt = r.completedAt ? `<span class="done-at" title="Completed ${esc(fmt.long(r.completedAt))}, ${esc(fmt.time(r.completedAt))}">✓ Completed ${esc(fmt.dateTime(r.completedAt))}</span>` : '';
    const rep = r.repeatText ? `<span title="${esc(r.repeatText)}">↻ ${esc(r.repeatText)}</span>` : '';
    const cats = (r.categories || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('');
    let dateCells;
    if (opts.todo) {
      if (r.date) {
        const overdue = !r.completed && r.date < S.today;
        dateCells = `<td class="c-date"${overdue ? ' style="color:var(--danger);font-weight:600"' : ''}>${esc(fmt.relDay(r.date))}</td><td class="c-time">${r.time ? esc(fmt.time(parseKey(r.date).getTime() + toMin(r.time) * 60000)) : ''}</td>`;
      } else dateCells = '<td class="c-date" style="color:var(--ink-3)">—</td><td class="c-time"></td>';
    } else {
      dateCells = `<td class="c-date">${esc(fmt.date(r.start))}</td><td class="c-day">${esc(fmt.weekday(r.start))}</td><td class="c-time">${r.allDay ? '' : esc(fmt.time(r.start))}</td>`;
    }
    if (r.carried) cls.push('carried');
    return `<tr class="${cls.join(' ')}" data-key="${esc(key)}" data-uid="${esc(r.uid)}" data-start="${occOf(r) == null ? '' : occOf(r)}" data-sort="${r.start == null ? '' : r.start}"${subAttrs(r)}>` +
      `<td class="c-chk"><input type="checkbox" class="chk" data-act="done"${r.completed ? ' checked' : ''} data-own aria-label="${esc(`${T('Completed')}: ${r.summary || T('(no description)')}`)}"></td>` +
      `<td class="c-imp">${r.important ? '<span class="imp" title="Important" role="img" aria-label="Important">★</span>' : ''}</td>` +
      dateCells +
      `<td class="c-desc"><span class="t">${esc(r.summary || T('(no description)'))}</span>${sub}${listSub}${flags}${doneAt}</td>` +
      `<td class="c-repeat">${rep}</td><td class="c-cat">${cats}</td>` +
      `<td class="c-alarm">${r.hasAlarm ? '<span class="bell" title="Alarm" role="img" aria-label="Alarm">🔔</span>' : ''}</td></tr>`;
  }
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  // a to-do's reminder plan in a few words, for the list
  function remindShort(r) {
    const p = r.remind;
    const every = { once: '', day: T('daily'), '2days': T('every {n} days', { n: 2 }), week: T('weekly'), '2weeks': T('every {n} weeks', { n: 2 }), month: T('monthly') }[p.every] || '';
    const from = p.start === 'date' ? fmt.date(parseKey(p.date)) : p.days ? T('{n} d before', { n: p.days }) : T('on the day');
    return every ? T('{every} from {from}', { every, from }) : from;
  }
  function remindTitle(r) {
    const p = r.remind;
    const from = p.start === 'date' ? fmt.long(parseKey(p.date)) : p.days ? T(p.days === 1 ? '{n} day before the due date' : '{n} days before the due date', { n: p.days }) : T('on the due date');
    const every = { once: T('once'), day: T('every day'), '2days': T('every {n} days', { n: 2 }), week: T('every week'), '2weeks': T('every {n} weeks', { n: 2 }), month: T('every month') }[p.every];
    const time = fmt.time(parseKey(S.today).getTime() + toMin(p.at) * 60000);
    const key = p.every === 'once' ? 'Reminds you {every}, from {from}, at {time}' : r.date && p.afterDue ? "Reminds you {every}, from {from}, at {time}, until it's done (also after the due date)" : "Reminds you {every}, from {from}, at {time}, until it's done";
    return T(key, { every, from, time });
  }

  async function renderReminders(reason, useAnchor) {
    if (S.welcome) { renderWelcome(); return; }
    const keep = listView.scrollTop;
    // after a change (an item added or deleted, a calendar subscribed…) the list comes back to the rows the person was
    // looking at, not to the same number of pixels: rows may have come or gone above them
    // (a list at its very top stays there, so a new item at the top shows)
    let anchor = useAnchor || (reason === 'anchor' ? anchorOf() : reason === 'changed' && !S.search.trim() ? place || anchorOf() : null);
    if (reason === 'changed' && anchor && anchor.top) { anchor = null; listView.scrollTop = 0; }
    building++;
    try { await buildReminders(); } catch (e) { building--; throw e; }
    if (!(anchor && restoreAnchor(anchor))) position(reason === 'anchor' || reason === 'changed' ? 'refresh' : reason, reason === 'changed' && !anchor && !S.search.trim() ? 0 : keep);
    // once more when the browser has laid the list out (Thunderbird can move it a moment later, as a dialog closes)
    requestAnimationFrame(() => setTimeout(() => {
      if (anchor && building === 1) restoreAnchor(anchor);
      building--;
      if (!building) notePlace();
    }, 60));
  }
  // The place the person left the Reminders list at: noted as they scroll (not while the list is being rebuilt or a
  // dialog is open), so a change made in a dialog finds the same rows even if the list moved meanwhile.
  let place = null; let building = 0; let placeTick = 0;
  function notePlace() { if (!building && !anyDialogOpen() && S.tab === 'reminders' && !S.search.trim()) place = anchorOf(); }
  listView.addEventListener('scroll', () => {
    if (building || placeTick) return;
    placeTick = requestAnimationFrame(() => { placeTick = 0; notePlace(); });
  }, { passive: true });
  async function buildReminders() {
    const rows = await reminderRows();
    S.rows = rows;
    $('remHint').textContent = hintFor(rows.length);
    if (!rows.length) {
      RF.setHTML(listView, S.search.trim()
        ? '<div class="empty"><h3>Nothing matches your search</h3><div>Try different words.</div></div>'
        : S.meta.loadError && !S.meta.count ? `<div class="empty"><h3>No reminders here</h3><div class="bad-text lines">${esc(S.meta.loadError)}</div></div>`
          : '<div class="empty"><h3>No reminders here</h3><div>Click ＋ Reminder to add one, or choose a different view.</div></div>');
    } else {
      const sep = S.filter !== 'day' || S.search.trim();
      let html = `<table class="list">${HEAD_REM}<tbody>`;
      let lastMonth = '';
      // each month heading says how many reminders fall in it, so busy months stand out
      const perMonth = new Map();
      for (const r of rows) { const mk = fmt.month(r.start); perMonth.set(mk, (perMonth.get(mk) || 0) + 1); }
      for (const r of rows) {
        const mk = fmt.month(r.start);
        if (sep && mk !== lastMonth) {
          const extra = `<span class="sep-count">${esc(plural(perMonth.get(mk), 'reminder', 'reminders'))}</span>`;
          html += `<tr class="sep"><td colspan="9">${esc(mk)}${extra}</td></tr>`; lastMonth = mk;
        }
        html += rowHtml(r, {});
      }
      RF.setHTML(listView, html + '</tbody></table>');
    }
  }

  // ---------------------------------------------------------------- keeping your place
  // The row at the top of the list (the first one at least half below the column headings), with the keys of the rows
  // after it and its date, so the same place can be found again after rows were added or removed around it.
  const headH = () => { const th = listView.querySelector('thead th'); return th ? th.getBoundingClientRect().height : 0; };
  const rowTop = (tr) => tr.getBoundingClientRect().top - listView.getBoundingClientRect().top + listView.scrollTop;
  function anchorOf() {
    const trs = [...listView.querySelectorAll('tbody tr[data-key]')];
    const top = listView.scrollTop + headH();
    const i = trs.findIndex((tr) => rowTop(tr) + tr.offsetHeight / 2 > top);
    if (i < 0) return null;
    const sort = trs[i].dataset.sort;
    return { top: listView.scrollTop === 0, keys: trs.slice(i).map((t) => t.dataset.key), before: trs.slice(0, i).reverse().map((t) => t.dataset.key), sort: sort === '' ? null : Number(sort), off: rowTop(trs[i]) - listView.scrollTop };
  }
  // the same row again, else the next one still shown, else the first one on or after its date, else the one shown
  // just before it; it goes back to where it was on the screen
  function restoreAnchor(a) {
    const trs = [...listView.querySelectorAll('tbody tr[data-key]')];
    if (!trs.length) return false;
    const byKey = new Map(trs.map((t) => [t.dataset.key, t]));
    let tr = null;
    for (const k of a.keys) if (byKey.has(k)) { tr = byKey.get(k); break; }
    if (!tr && a.sort != null) tr = trs.find((t) => t.dataset.sort !== '' && Number(t.dataset.sort) >= a.sort) || null;
    if (!tr) for (const k of a.before) if (byKey.has(k)) { tr = byKey.get(k); break; }
    if (!tr) return false;
    listView.scrollTop = Math.max(0, rowTop(tr) - a.off);
    if (S.tab === 'reminders' && !S.search) S.scroll[S.filter] = listView.scrollTop;
    return true;
  }
  // Puts the first row on or after day k at the top of the Reminders list (with its month heading), as far as the
  // list allows: a day before the first row shows the top, a day after the last row shows the end.
  function scrollToDay(k) {
    const t = parseKey(k).getTime();
    const trs = [...listView.querySelectorAll('tbody tr[data-key]')].filter((tr) => tr.dataset.sort !== '');
    if (!trs.length) return false;
    const tr = trs.find((x) => startOfDay(Number(x.dataset.sort)).getTime() >= t);
    if (!tr) { listView.scrollTop = listView.scrollHeight; }
    else {
      const prev = tr.previousElementSibling;
      const target = prev && prev.classList.contains('sep') ? prev : tr;
      listView.scrollTop = Math.max(0, rowTop(target) - headH());
    }
    if (!S.search) { S.visited.add(S.filter); S.scroll[S.filter] = listView.scrollTop; }
    return true;
  }

  function position(reason, keep) {
    if (S.search.trim()) { if (reason !== 'refresh') listView.scrollTop = 0; else listView.scrollTop = keep; return; }
    if (reason === 'refresh') { listView.scrollTop = keep; return; }
    if (!S.visited.has(S.filter)) {
      if (!listView.clientHeight) { S.pendingStart = true; return; }
      startPosition();
      S.visited.add(S.filter);
    } else listView.scrollTop = S.scroll[S.filter] || 0;
  }
  function startPosition() {
    S.pendingStart = false;
    if (S.filter === 'past') { listView.scrollTop = listView.scrollHeight; return; }
    const trs = [...listView.querySelectorAll('tbody tr[data-start]')];
    if (!trs.length) { listView.scrollTop = 0; return; }
    const t0 = todayStart().getTime();
    let best = null; let bestD = Infinity;
    for (const tr of trs) {
      const st = startOfDay(Number(tr.dataset.sort || tr.dataset.start)).getTime();
      const d = Math.abs(st - t0);
      if (d < bestD || (d === bestD && st >= t0 && best && startOfDay(Number(best.dataset.sort || best.dataset.start)).getTime() < t0)) { best = tr; bestD = d; }
    }
    let target = best;
    const prev = best.previousElementSibling;
    if (prev && prev.classList.contains('sep')) target = prev;
    const th = listView.querySelector('thead th');
    const head = th ? th.getBoundingClientRect().height : 0;
    const top = target.getBoundingClientRect().top - listView.getBoundingClientRect().top + listView.scrollTop;
    listView.scrollTop = Math.max(0, top - head);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.pendingStart && S.tab === 'reminders') {
      requestAnimationFrame(() => { if (listView.clientHeight) { startPosition(); S.visited.add(S.filter); } });
    }
  });

  // ---------------------------------------------------------------- to-do list
  async function renderTodos(reason, useAnchor) {
    const keep = listView.scrollTop;
    const anchor = useAnchor || (reason === 'anchor' ? anchorOf() : null);
    const all = (await window.rf.all()).filter((d) => d.kind === 'todo');
    const q = S.search.trim().toLowerCase();
    const list = curList();
    let items = all.filter((d) => (!list || d.list === list) && (!S.todoCat || d.categories.includes(S.todoCat)) && matches(d, q));
    const open = items.filter((d) => !d.completed).length;
    const done = items.length - open;
    $('todoHint').textContent = `${open} open · ${done} done`;
    if (!S.showDone) items = items.filter((d) => !d.completed);
    items.sort(todoSorter());
    const multi = S.meta.todoLists.length > 1;
    S.todos = items;
    if (!items.length) {
      RF.setHTML(listView, q ? '<div class="empty"><h3>Nothing matches your search</h3><div>Try different words.</div></div>'
        : `<div class="empty"><h3>${list ? `“${esc(list)}” is empty` : 'Nothing to do'}</h3><div>Click ＋ List Item to add one${list ? ' to this list' : ''}.</div></div>`);
    } else {
      let html = `<table class="list">${HEAD_TODO}<tbody>`;
      for (const d of items) {
        const start = d.date ? parseKey(d.date).getTime() + (d.time ? toMin(d.time) * 60000 : 0) : null;
        const r = { ...d, summary: d.display || d.summary, start, end: start, hasAlarm: !!d.alarm, completedAt: null };
        html += rowHtml(r, { todo: true, listName: !list && multi && d.list !== DEFAULT_LIST ? d.list : '' });
      }
      RF.setHTML(listView, html + '</tbody></table>');
      if (manualOrder() && !q) for (const tr of listView.querySelectorAll('tbody tr[data-uid]')) { tr.draggable = true; tr.classList.add('drag'); }
      for (const tr of listView.querySelectorAll('tr.past')) tr.classList.remove('past');
    }
    if (anchor) restoreAnchor(anchor); else listView.scrollTop = reason === 'refresh' || reason === 'anchor' ? keep : 0;
    updateTodoActs();
  }

  const byDate = (a, b) => ((!a.date) - (!b.date)) ||
    String(a.date || '').localeCompare(String(b.date || '')) || String(a.time || '').localeCompare(String(b.time || '')) ||
    (b.important - a.important) || String(a.summary).localeCompare(String(b.summary));
  const orderOf = (d) => (d.order == null ? 1e9 : d.order);
  // Order (the Lists toolbar): My order, or by any column. Completed items stay at the bottom, except when ordering
  // by Completed, which puts them first, the most recently completed at the top.
  const text = (x) => String(x || '');
  const cmpText = (a, b) => text(a).localeCompare(text(b), RF.LOCALE, { sensitivity: 'base', numeric: true });
  const firstCat = (d) => [...(d.categories || [])].sort(cmpText)[0] || '';
  const SORTS = {
    manual: (a, b) => (orderOf(a) - orderOf(b)) || byDate(a, b),
    date: byDate,
    time: (a, b) => ((!a.time) - (!b.time)) || text(a.time).localeCompare(text(b.time)) || byDate(a, b),
    summary: (a, b) => cmpText(a.display || a.summary, b.display || b.summary) || byDate(a, b),
    important: (a, b) => (!!b.important - !!a.important) || byDate(a, b),
    repeat: (a, b) => (!!b.repeat - !!a.repeat) || cmpText(a.repeatText, b.repeatText) || byDate(a, b),
    category: (a, b) => ((!firstCat(a)) - (!firstCat(b))) || cmpText(firstCat(a), firstCat(b)) || byDate(a, b),
    alarm: (a, b) => (!!(b.alarm || b.remind) - !!(a.alarm || a.remind)) || byDate(a, b),
  };
  function todoSorter() {
    const k = sortKey();
    if (k === 'completed') return (a, b) => (b.completed - a.completed) || text(b.completedDate).localeCompare(text(a.completedDate)) || byDate(a, b);
    return (a, b) => (a.completed - b.completed) || SORTS[k](a, b);
  }
  // My order: put `uid` just before (or after) `target` and number the whole list 1, 2, 3…
  async function reorder(uid, target, after) {
    if (!uid || !target || uid === target) return;
    const list = curList();
    const all = (await window.rf.all()).filter((d) => d.kind === 'todo' && (!list || d.list === list));
    all.sort(todoSorter());
    const ids = all.map((d) => d.uid).filter((x) => x !== uid);
    let i = ids.indexOf(target);
    if (i < 0) return;
    if (after) i++;
    ids.splice(i, 0, uid);
    await guard(window.rf.setOrder(ids));
  }
  async function moveSelected(dir) {
    const trs = [...listView.querySelectorAll('tbody tr[data-uid]')];
    const i = trs.findIndex((t) => t.dataset.key === S.selKey);
    if (i < 0) return;
    const j = i + dir;
    if (j < 0 || j >= trs.length) return;
    if (!manualOrder()) { await setSetting({ todoSort: 'manual' }); $('todoSort').value = 'manual'; }
    await reorder(trs[i].dataset.uid, trs[j].dataset.uid, dir > 0);
  }
  let dragUid = null;
  listView.addEventListener('dragstart', (e) => {
    const tr = e.target.closest && e.target.closest('tr.drag');
    if (!tr) return;
    dragUid = tr.dataset.uid;
    tr.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', dragUid); } catch (err) { /* ignore */ }
  });
  const clearDrop = () => { for (const x of listView.querySelectorAll('.drop-before,.drop-after,.dragging')) x.classList.remove('drop-before', 'drop-after', 'dragging'); };
  listView.addEventListener('dragover', (e) => {
    if (!dragUid) return;
    const tr = e.target.closest('tr.drag');
    if (!tr) return;
    e.preventDefault();
    const after = e.clientY > tr.getBoundingClientRect().top + tr.offsetHeight / 2;
    for (const x of listView.querySelectorAll('.drop-before,.drop-after')) if (x !== tr) x.classList.remove('drop-before', 'drop-after');
    tr.classList.toggle('drop-after', after);
    tr.classList.toggle('drop-before', !after);
  });
  listView.addEventListener('drop', async (e) => {
    if (!dragUid) return;
    const tr = e.target.closest('tr.drag');
    e.preventDefault();
    const uid = dragUid; dragUid = null;
    const after = tr && tr.classList.contains('drop-after');
    clearDrop();
    if (tr) await reorder(uid, tr.dataset.uid, after);
  });
  listView.addEventListener('dragend', () => { dragUid = null; clearDrop(); });

  // ---------------------------------------------------------------- month grid
  function gridStart(monthFirst) {
    const ws = Number(S.settings.weekStart) || 0;
    const off = (monthFirst.getDay() - ws + 7) % 7;
    return addDays(monthFirst, -off);
  }
  function spreadByDay(rows, from, to) {
    const map = new Map();
    for (const r of rows) {
      // (an event can last for months: only its days within from … to are gone through)
      const last = Math.min(r.end > r.start ? r.end - 1 : r.start, to.getTime() - 1);
      for (let d = startOfDay(Math.max(r.start, from.getTime())); d.getTime() <= last; d = addDays(d, 1)) {
        const k = dayKey(d);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(r);
      }
    }
    for (const list of map.values()) list.sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start) || String(a.summary).localeCompare(String(b.summary)));
    return map;
  }
  // an item of a calendar in words: what its look and place say to the eye
  const spoken = (r) => [r.kind === 'todo' ? T('To-do') : r.allDay ? T('All day') : fmt.time(r.start), r.summary || T('(no description)'), r.location, r.important ? T('Important') : '', r.completed ? T('Completed') : '',
    r.carried ? T('Overdue since {date}', { date: fmt.date(r.overdueSince) }) : '', r.sub ? r.subName : ''].filter(Boolean).join(', ');
  function chipHtml(r) {
    const cls = ['ev'];
    if (r.allDay) cls.push('allday');
    if (r.kind === 'todo') cls.push('todo');
    if (r.completed) cls.push('done');
    if (r.important) cls.push('important');
    if (r.carried) cls.push('carried');
    if (r.date === S.today) cls.push('today'); else if (r.start != null && isPast(r)) cls.push('past');
    if (r.sub) cls.push('subcal');
    const pre = (r.kind === 'todo' ? '☐ ' : '') + (r.important ? '★ ' : '');
    const tm = r.allDay ? '' : `<span class="tm">${esc(fmt.time(r.start))}</span>`;
    return `<div class="${cls.join(' ')}" translate="no" role="button" aria-label="${esc(spoken(r))}"${subAttrs(r)} data-uid="${esc(r.uid)}" data-start="${occOf(r)}" title="${esc((r.allDay ? '' : fmt.time(r.start) + ' ') + r.summary + (r.carried ? ` (${T('overdue since {date}', { date: fmt.date(r.overdueSince) })})` : ''))}">${tm}${esc(pre + r.summary)}</div>`;
  }
  // The Month view scrolls: weeks run on above and below the month in focus, so past and coming months are a scroll
  // away. A month's worth of weeks fills the view, the month in focus is the one in the title (the others are dimmed),
  // more weeks load as you near either end, and ‹ › Today, Go to… and Page Up / Page Down move a month at a time.
  const DAY = 864e5;
  const MV = { from: null, weeks: 0, step: 0, lockUntil: 0, busy: false, focus: '' };
  const monthAdd = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
  const monKey = (d) => dayKey(d).slice(0, 7);
  const fMon = () => new Intl.DateTimeFormat(RF.LOCALE, { month: 'short' });
  const MAX_WEEKS = 160; // about three years at once; the far end is dropped as more loads
  // opts.jump: show S.monthView at the top (smoothly when it is already there); opts.extend: 'up' | 'down'
  async function renderMonth(opts = {}) {
    const grid = $('monthGrid');
    const focus = new Date(S.monthView);
    const gs0 = gridStart(focus);
    RF.setHTML($('monthHead'), Array.from({ length: 7 }, (_, i) => `<div>${esc(fmt.weekday(addDays(gs0, i)))}</div>`).join(''));
    const rowH = Math.max(76, Math.floor((grid.clientHeight - 5) / 6) - 1);
    const step = rowH + 1;
    const oldFrom = MV.from; const oldStep = MV.step;
    // what is at the top now, to keep it there when weeks are added or the data changes
    const anchor = oldFrom && oldStep && !opts.jump ? { day: addDays(oldFrom, Math.floor(grid.scrollTop / oldStep) * 7), off: grid.scrollTop % oldStep } : null;
    let from = MV.from; let weeks = MV.weeks;
    const covers = (d) => from && d >= from && d < addDays(from, (weeks - 6) * 7);
    if (opts.extend === 'up') { from = gridStart(monthAdd(from, -3)); weeks += Math.round((oldFrom - from) / (7 * DAY)); }
    else if (opts.extend === 'down') weeks += 13;
    else if (!from || (opts.jump && !covers(gs0)) || Number(S.settings.weekStart || 0) !== from.getDay()) { from = gridStart(monthAdd(focus, -3)); weeks = Math.round((gridStart(monthAdd(focus, 5)) - from) / (7 * DAY)); }
    if (weeks > MAX_WEEKS) {
      if (opts.extend === 'up') weeks = MAX_WEEKS;
      else { const cut = weeks - MAX_WEEKS; from = addDays(from, cut * 7); weeks = MAX_WEEKS; }
    }
    const to = addDays(from, weeks * 7);
    const q = S.search.trim().toLowerCase();
    // Show completed (the Month toolbar, off at first): ticked reminders and list items
    const rows = (await rangeWithSubs(from.getTime(), to.getTime(), { includeTodos: S.mTodos }, 'month')).filter((r) => (S.mShowDone || !r.completed) && matches(r, q));
    S.calRows = rows;
    const map = spreadByDay(rows, from, to);
    // how many lines fit in a day: its number (about 20 px with the padding), then 19 px a line plus a 2 px gap
    const fit = Math.max(1, Math.floor((rowH - 28) / 21));
    const mon = fMon();
    const fk = monKey(focus);
    let html = '';
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(from, i);
      const k = dayKey(d);
      const cls = ['cell'];
      if (k.slice(0, 7) !== fk) cls.push('out');
      if (d.getDate() === 1) cls.push('m1');
      if (k === S.today) cls.push('today');
      if (k === S.selDay) cls.push('picked');
      const list = map.get(k) || [];
      let shown = list; let more = 0;
      if (list.length > fit) { shown = list.slice(0, Math.max(0, fit - 1)); more = list.length - shown.length; }
      const num = d.getDate() === 1 ? `${esc(mon.format(d).replace(/\.$/, ''))} 1` : d.getDate();
      html += `<div class="${cls.join(' ')}" data-day="${k}"><span class="num" aria-label="${esc(fmt.long(d))}" role="heading" aria-level="3">${num}</span>${shown.map(chipHtml).join('')}${more ? `<div class="more" role="button" data-day="${k}">${esc(T('+{n} more', { n: more }))}</div>` : ''}</div>`;
    }
    grid.style.setProperty('--wk-h', `${rowH}px`);
    RF.setHTML(grid, html);
    MV.from = from; MV.weeks = weeks; MV.step = step; MV.focus = fk;
    $('mTitle').textContent = fmt.month(focus);
    const rowOf = (d) => Math.round((startOfDay(d) - from) / (7 * DAY));
    const target = rowOf(gs0) * step;
    if (opts.jump) {
      // smoothly only within the weeks already shown (a new stretch of weeks is jumped to)
      const smooth = opts.smooth && oldFrom && from.getTime() === oldFrom.getTime() && Math.abs(grid.scrollTop - target) < step * 30;
      MV.lockUntil = Date.now() + (smooth ? 900 : 200);
      grid.scrollTo({ top: target, behavior: smooth ? 'smooth' : 'auto' });
    } else if (anchor) grid.scrollTop = rowOf(anchor.day) * step + Math.min(anchor.off, step - 1);
    else { MV.lockUntil = Date.now() + 200; grid.scrollTop = target; }
  }
  // which month is in focus: the one of the second week from the top (with a month at the top, all of it is that month)
  function monthFocus() {
    const grid = $('monthGrid');
    if (!MV.from || !MV.step || S.tab !== 'month') return;
    const row = Math.floor((grid.scrollTop + MV.step * 1.5) / MV.step);
    const d = addDays(MV.from, row * 7);
    if (Date.now() >= MV.lockUntil && monKey(d) !== MV.focus) {
      S.monthView = new Date(d.getFullYear(), d.getMonth(), 1);
      MV.focus = monKey(d);
      $('mTitle').textContent = fmt.month(S.monthView);
      for (const c of grid.children) c.classList.toggle('out', c.dataset.day.slice(0, 7) !== MV.focus);
    }
    // near either end: load three more months there
    if (MV.busy || Date.now() < MV.lockUntil) return;
    const ext = grid.scrollTop < MV.step * 4 ? 'up' : grid.scrollTop + grid.clientHeight > grid.scrollHeight - MV.step * 4 ? 'down' : null;
    if (ext) { MV.busy = true; renderMonth({ extend: ext }).finally(() => { MV.busy = false; }); }
  }
  let monthTick = 0;
  $('monthGrid').addEventListener('scroll', () => { if (!monthTick) monthTick = requestAnimationFrame(() => { monthTick = 0; monthFocus(); }); }, { passive: true });
  $('monthGrid').addEventListener('scrollend', () => { MV.lockUntil = 0; monthFocus(); });
  function moveMonth(n) { S.monthView = monthAdd(S.monthView, n); return renderMonth({ jump: true, smooth: true }); }

  // The Day and Week views (the same tab as Month; the switch in its toolbar, remembered): the picked day, or the week
  // it is in, with everything on each day in full (no "+n more"). ‹ › and Page Up / Page Down move a day or a week.
  const CAL_TITLES = { day: ['Previous day', 'Next day'], week: ['Previous week', 'Next week'], month: ['Previous month', 'Next month'] };
  // The names of the views have keys of their own: in some languages "Day" (the list's column) is the day of the week
  const VIEW_EN = { day: 'Day', week: 'Week', month: 'Month' };
  const viewName = (m) => {
    const i = RF.i18n;
    if (!i || i.lang === 'en' || !i.translate) return VIEW_EN[m];
    return i.translate(`${VIEW_EN[m]} (calendar view)`) || i.translate(VIEW_EN[m]) || VIEW_EN[m];
  };
  function applyCalMode() {
    const m = S.calMode;
    for (const b of document.querySelectorAll('#calMode [data-cmode]')) b.setAttribute('aria-pressed', String(b.dataset.cmode === m));
    $('monthView').classList.toggle('days', m !== 'month');
    $('monthHead').classList.toggle('hidden', m !== 'month');
    $('monthGrid').classList.toggle('hidden', m !== 'month');
    $('calDays').classList.toggle('hidden', m === 'month');
    for (const [id, name] of [['mPrev', CAL_TITLES[m][0]], ['mNext', CAL_TITLES[m][1]]]) { $(id).title = name; $(id).setAttribute('aria-label', name); }
    const tab = document.querySelector('.tab[data-tab="month"]');
    if (tab) tab.textContent = viewName(m);
    for (const b of document.querySelectorAll('#calMode [data-cmode]')) b.textContent = viewName(b.dataset.cmode);
  }
  function renderCal(opts = {}) {
    applyCalMode();
    return S.calMode === 'month' ? renderMonth(opts) : renderDays();
  }
  // The Day and Week views are a time grid: a row for all-day items and list items at the top, then the 24 hours of
  // each day in a column that scrolls, with every timed item placed at its start and as tall as it lasts (at least a
  // line). Items at the same time sit side by side. A red line marks the time now on today.
  const HOUR_PX = 48;
  const TG = { scroll: null, nowTimer: 0 };
  // when on the day k an item starts and ends, in minutes from midnight; null = it goes in the all-day row
  function minutesOn(r, k) {
    if (r.allDay || r.carried || r.start == null) return null;
    const d0 = parseKey(k).getTime();
    const d1 = addDays(parseKey(k), 1).getTime();
    const end = r.end != null && r.end > r.start ? r.end : r.start + 30 * 6e4;
    const a = Math.max(r.start, d0); const b = Math.min(end, d1);
    if (a >= d1 || b <= d0) return null;
    // minutes on the clock (a day with a daylight-saving change is 23 or 25 hours long)
    const at = (t) => { const x = new Date(t); return t >= d1 ? 1440 : x.getHours() * 60 + x.getMinutes(); };
    return { from: at(a), to: Math.max(at(b), at(a) + 1) };
  }
  // side by side: items that overlap share the column's width
  function layoutDay(list) {
    list.sort((x, y) => (x.from - y.from) || (y.to - x.to));
    let group = []; let end = -1;
    const close = () => { const n = Math.max(...group.map((g) => g.lane)) + 1; for (const g of group) g.lanes = n; group = []; };
    for (const it of list) {
      if (group.length && it.from >= end) close();
      const used = new Set(group.filter((g) => g.to > it.from).map((g) => g.lane));
      let lane = 0; while (used.has(lane)) lane++;
      it.lane = lane; group.push(it); end = Math.max(end, it.to);
    }
    if (group.length) close();
    return list;
  }
  function timedHtml(it, k, wk) {
    const r = it.r;
    const cls = ['ev', 'tev'];
    if (r.kind === 'todo') cls.push('todo');
    if (r.completed) cls.push('done');
    if (r.important) cls.push('important');
    if (k === S.today) cls.push('today'); else if (isPast(r)) cls.push('past');
    if (r.sub) cls.push('subcal');
    const top = it.from / 60 * HOUR_PX;
    const h = Math.max(20, (it.to - it.from) / 60 * HOUR_PX - 2);
    if (h < 36) cls.push('short');
    const w = 100 / it.lanes;
    const pre = (r.kind === 'todo' ? '☐ ' : '') + (r.important ? '★ ' : '');
    const end = r.end != null && r.end > r.start ? ` – ${fmt.time(r.end)}` : '';
    const small = wk ? '' : [r.location, r.repeatText ? `↻ ${r.repeatText}` : '', r.sub ? r.subName : ''].filter(Boolean).map(esc).join(' · ');
    const style = `top:${top.toFixed(1)}px;height:${h.toFixed(1)}px;left:calc(${(it.lane * w).toFixed(3)}% + 2px);width:calc(${w.toFixed(3)}% - 4px);${r.sub ? `--sub-c:${esc(r.subColor || '#888888')}` : ''}`;
    return `<div class="${cls.join(' ')}" translate="no" role="button" aria-label="${esc(spoken(r))}" style="${style}" data-uid="${esc(r.uid)}" data-start="${occOf(r)}" title="${esc(`${fmt.time(r.start)}${end} ${r.summary}${r.location ? ` · ${r.location}` : ''}`)}"><span class="tm">${esc(fmt.time(r.start))}</span><b>${esc(pre + r.summary)}</b>${small ? `<small>${small}</small>` : ''}</div>`;
  }
  function nowTop() { const n = new Date(); return (n.getHours() * 60 + n.getMinutes()) / 60 * HOUR_PX; }
  async function renderDays() {
    const wk = S.calMode === 'week';
    const sel = parseKey(S.selDay);
    const from = wk ? gridStart(sel) : sel;
    const n = wk ? 7 : 1;
    const to = addDays(from, n);
    const q = S.search.trim().toLowerCase();
    const rows = (await rangeWithSubs(from.getTime(), to.getTime(), { includeTodos: S.mTodos }, 'month')).filter((r) => (S.mShowDone || !r.completed) && matches(r, q));
    S.calRows = rows;
    const map = spreadByDay(rows, from, to);
    let head = '<div class="tg-gut"></div>'; let all = `<div class="tg-gut">${esc('All day')}</div>`; let cols = '';
    let first = 24 * 60;
    for (let i = 0; i < n; i++) {
      const d = addDays(from, i);
      const k = dayKey(d);
      const cls = [];
      if (k === S.today) cls.push('today');
      if (wk && k === S.selDay) cls.push('picked');
      if (k < S.today) cls.push('past');
      const c = cls.length ? ` ${cls.join(' ')}` : '';
      const allDay = []; const timed = [];
      for (const r of map.get(k) || []) { const m = minutesOn(r, k); if (m) timed.push({ r, ...m }); else allDay.push(r); }
      for (const t of timed) first = Math.min(first, t.from);
      head += `<div class="dh col${c}" data-day="${k}" role="heading" aria-level="3" aria-label="${esc(fmt.long(d))}"><span class="wd">${esc(wk ? fmt.weekday(d) : fmt.weekdayLong(d))}</span><span class="num">${d.getDate()}</span></div>`;
      all += `<div class="tg-ac col${c}" data-day="${k}">${allDay.map(chipHtml).join('')}</div>`;
      cols += `<div class="tg-col col${c}" data-day="${k}">${k === S.today ? `<div class="tg-now" style="top:${nowTop().toFixed(1)}px"></div>` : ''}${layoutDay(timed).map((t) => timedHtml(t, k, wk)).join('')}</div>`;
    }
    const hours = Array.from({ length: 24 }, (_, h) => `<div class="tg-h"><span>${h ? esc(fmt.time(new Date(2000, 0, 1, h))) : ''}</span></div>`).join('');
    const box = $('calDays');
    const old = box.querySelector('.tg-body');
    const keep = old && TG.scroll != null ? old.scrollTop : null;
    box.classList.toggle('week', wk);
    box.classList.toggle('day', !wk);
    box.style.setProperty('--tg-n', n);
    box.style.setProperty('--tg-hour', `${HOUR_PX}px`);
    RF.setHTML(box, `<div class="tg-row tg-head">${head}</div><div class="tg-row tg-all">${all}</div>` +
      `<div class="tg-body"><div class="tg-row tg-grid"><div class="tg-gut tg-hours">${hours}</div>${cols}</div></div>`);
    const body = box.querySelector('.tg-body');
    // where the hours start: as it was, else 7 AM (or the first item, when earlier); now and then the time line moves
    body.scrollTop = keep != null ? keep : Math.max(0, (Math.min(7 * 60, first) / 60 - 0.25) * HOUR_PX);
    TG.scroll = body.scrollTop;
    body.addEventListener('scroll', () => { TG.scroll = body.scrollTop; }, { passive: true });
    clearInterval(TG.nowTimer);
    TG.nowTimer = setInterval(() => {
      if (S.tab !== 'month' || S.calMode === 'month') { clearInterval(TG.nowTimer); return; }
      const line = box.querySelector('.tg-now');
      if (line) line.style.top = `${nowTop().toFixed(1)}px`;
    }, 60e3);
    $('mTitle').textContent = wk ? `${fmt.date(from)} – ${fmt.date(addDays(from, 6))}` : fmt.long(sel);
  }
  function moveCal(n) {
    if (S.calMode === 'month') return moveMonth(n);
    return selectDay(dayKey(addDays(parseKey(S.selDay), n * (S.calMode === 'week' ? 7 : 1))));
  }

  // ---------------------------------------------------------------- side panel
  function monthHtml(m, rowsMap, first, last) {
    const gs = gridStart(m);
    const nav = (a, t, ch) => `<button class="nav" data-cal="${a}" title="${t}" aria-label="${t}">${ch}</button>`;
    let html = `<div class="mcal-head">${first ? nav('prev', 'Previous month', '‹') : '<span class="nav-sp"></span>'}<span class="ttl" data-cal="today" title="Go to today">${esc(fmt.month(m))}</span>${last ? nav('next', 'Next month', '›') : '<span class="nav-sp"></span>'}</div><div class="mgrid">`;
    for (let i = 0; i < 7; i++) html += `<div class="wd">${esc(fmt.narrow(addDays(gs, i)))}</div>`;
    for (let i = 0; i < 42; i++) {
      const d = addDays(gs, i);
      const k = dayKey(d);
      const out = d.getMonth() !== m.getMonth();
      const list = rowsMap.get(k) || [];
      const openItems = list.filter((r) => !r.completed);
      const cls = ['mday'];
      if (out) cls.push('out');
      if (openItems.length) cls.push('has');
      if (openItems.some((r) => r.important)) cls.push('imp');
      // a day in the past with something still open: a to-do not ticked, or a "remind until completed" reminder
      const overdue = k < S.today && openItems.some((r) => r.kind === 'todo' || r.untilDone);
      if (overdue) cls.push('overdue');
      if (k === S.today) cls.push('today');
      if (k === S.selDay) cls.push('picked');
      const tip = (overdue ? `${T('Not done yet')}\n` : '') + list.slice(0, 6).map((r) => (r.allDay ? T(r.kind === 'todo' ? 'To-do {s}' : 'All day {s}', { s: r.summary }) : `${fmt.time(r.start)} ${r.summary}`)).join('\n');
      const said = [fmt.long(d), openItems.length ? plural(openItems.length, 'item', 'items') : '', overdue ? T('Not done yet') : ''].filter(Boolean).join(', ');
      html += `<button class="${cls.join(' ')}" translate="no" data-day="${k}" aria-label="${esc(said)}" aria-pressed="${k === S.selDay}"${k === S.today ? ' aria-current="date"' : ''}${tip.trim() ? ` title="${esc(tip.trim())}"` : ''}>${d.getDate()}</button>`;
    }
    return `${html}</div>`;
  }
  async function renderSide() {
    const n = Math.min(3, Math.max(1, Number(S.settings.miniMonths) || 1));
    const months = Array.from({ length: n }, (_, i) => new Date(S.calMonth.getFullYear(), S.calMonth.getMonth() + i, 1));
    const gs = gridStart(months[0]);
    const ge = addDays(gridStart(months[n - 1]), 42);
    const rows = (await rangeWithSubs(gs.getTime(), ge.getTime(), { includeTodos: true }, 'month')).filter(notDoneItem);
    const map = spreadByDay(rows, gs, ge);
    let html = months.map((m, i) => `<div class="mcal-month${i ? ' more-month' : ''}">${monthHtml(m, map, i === 0, i === n - 1)}</div>`).join('');
    html += '<div class="mcal-foot"><button class="btn ghost" data-cal="today">Today</button><button class="btn ghost" data-cal="goto" title="Go to a date (Alt+Shift+J)">Go to…</button><button class="btn ghost" data-cal="list">Show day in list</button></div>';
    RF.setHTML($('mcal'), html);
    $('mcal').classList.toggle('multi', n > 1);
    await renderAgenda();
  }
  async function renderAgenda() {
    const d = parseKey(S.selDay);
    const rows = (await rangeWithSubs(d.getTime(), addDays(d, 1).getTime(), { includeTodos: true }, 'month')).filter(notDoneItem)
      .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
    const head = S.selDay === S.today ? `Today · ${fmt.date(d)}` : fmt.long(d);
    let html = `<h3><span>${esc(head)}</span><button class="btn ghost" data-ag="add" title="Add a reminder on this day" aria-label="Add a reminder on this day">＋</button></h3>`;
    if (!rows.length) html += '<div class="none">Nothing on this day.</div>';
    for (const r of rows) {
      const tm = r.kind === 'todo' ? T('To-do') : r.allDay ? T('All day') : fmt.time(r.start);
      const small = [r.carried ? T('Overdue since {date}', { date: fmt.date(r.overdueSince) }) : '', r.location, r.repeatText ? `↻ ${r.repeatText}` : ''].filter(Boolean).map(esc).join(' · ');
      html += `<div role="button" tabindex="0" translate="no" aria-label="${esc(spoken(r))}" class="item${r.completed ? ' done' : ''}${r.important ? ' important' : ''}${r.carried ? ' carried' : ''}${S.selDay === S.today ? ' today' : S.selDay < S.today ? ' past' : ''}${r.sub ? ' subcal' : ''}"${subAttrs(r)} data-uid="${esc(r.uid)}" data-start="${occOf(r)}"><div class="tm">${esc(tm)}</div><div class="tx"><b>${r.important ? '★ ' : ''}${esc(r.summary)}</b>${small ? `<small>${small}</small>` : ''}</div></div>`;
    }
    RF.setHTML($('agenda'), html);
  }
  async function selectDay(k, opts = {}) {
    S.selDay = k;
    const d = parseKey(k);
    const n = Math.min(3, Math.max(1, Number(S.settings.miniMonths) || 1));
    const idx = (d.getFullYear() - S.calMonth.getFullYear()) * 12 + d.getMonth() - S.calMonth.getMonth();
    if (idx < 0 || idx >= n) { S.calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
    await renderSide();
    if (opts.list !== false && S.tab === 'reminders' && (S.filter === 'day' || S.filter === 'month') && !S.search) await renderReminders('refresh');
    // a day picked in the calendar panel starts the Reminders list there, within what the Show choice lists
    else if (opts.scroll && S.tab === 'reminders' && !S.welcome) scrollToDay(k);
    if (S.tab === 'month' && S.calMode !== 'month') await renderDays();
    else if (S.tab === 'month') for (const c of $('monthGrid').children) c.classList.toggle('picked', c.dataset.day === k);
  }
  $('mcal').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cal],[data-day]');
    if (!b) return;
    if (b.dataset.day) { await selectDay(b.dataset.day, { scroll: true }); return; }
    const a = b.dataset.cal;
    if (a === 'prev' || a === 'next') { S.calMonth = new Date(S.calMonth.getFullYear(), S.calMonth.getMonth() + (a === 'prev' ? -1 : 1), 1); await renderSide(); }
    else if (a === 'today') await selectDay(S.today, { scroll: true });
    else if (a === 'list') { await showDayInList(S.selDay); }
    else if (a === 'goto') FX('openGoTo');
  });
  // Go to a date: select it in the calendar; the Month tab moves to it, the lists show that day
  async function goToDate(k) {
    if (!k) return;
    if (S.tab === 'month' && S.calMode !== 'month') await selectDay(k);
    else if (S.tab === 'month') {
      const d = parseKey(k);
      S.monthView = new Date(d.getFullYear(), d.getMonth(), 1);
      await selectDay(k);
      await renderMonth({ jump: true, smooth: true });
    } else { S.calMonth = new Date(parseKey(k).getFullYear(), parseKey(k).getMonth(), 1); await showDayInList(k); }
  }
  async function toggleSide() {
    const on = S.settings.sidePanel === false;
    document.body.classList.toggle('no-side', !on);
    await setSetting({ sidePanel: on });
    if (S.tab === 'month') renderCal();
  }
  $('sideToggle').addEventListener('click', toggleSide);
  $('alarmState').addEventListener('click', async () => {
    if (S.meta.suspend) { S.meta.suspend = await guard(window.rf.suspend(0)); renderAlarmState(); toast('Alarms are on again'); } else FX('openSuspend');
  });
  $('quickBtn').addEventListener('click', () => FX('openQuick'));
  $('mcal').addEventListener('dblclick', (e) => {
    const b = e.target.closest('.mday');
    if (b) openEditor({ kind: 'event', date: b.dataset.day });
  });
  $('agenda').addEventListener('click', (e) => {
    if (e.target.closest('[data-ag=add]')) { openEditor({ kind: 'event', date: S.selDay }); return; }
    const it = e.target.closest('.item');
    if (it) openEditor({ uid: it.dataset.uid, start: Number(it.dataset.start) });
  });
  async function showDayInList(k) {
    S.selDay = k;
    saveScroll();
    S.filter = 'day';
    $('remFilter').value = 'day';
    ls.set('remFilter', 'day');
    if (S.tab !== 'reminders') await setTab('reminders'); else await renderReminders('enter');
    await renderSide();
  }

  // ---------------------------------------------------------------- refresh
  let refreshing = null;
  async function refresh() {
    if (refreshing) { refreshing.again = true; return refreshing.p; }
    const job = { again: false };
    job.p = (async () => {
      do {
        job.again = false;
        await loadMeta();
        updateCalButtons();
        S.welcome = S.meta.count === 0 && !S.meta.archiveCount && !S.settings.welcomeDone && !S.meta.loadError; // (an empty list because of a damaged file isn't a new one)
        await Promise.all([renderMain('changed'), renderSide(), updateCounts()]);
      } while (job.again);
    })().finally(() => { refreshing = null; });
    refreshing = job;
    return job.p;
  }

  // ---------------------------------------------------------------- list interaction
  function rowFromTr(tr) {
    const key = tr.dataset.key;
    const r = (todoTab() ? S.todos.map((d) => ({ ...d, start: tr.dataset.start ? Number(tr.dataset.start) : null })) : S.rows)
      .find((x) => x.uid === tr.dataset.uid && (todoTab() || keyOf(x) === key));
    return r;
  }
  function selectTr(tr, scroll) {
    for (const x of listView.querySelectorAll('tr.selected')) x.classList.remove('selected');
    if (!tr) { S.selKey = null; updateTodoActs(); return; }
    tr.classList.add('selected');
    S.selKey = tr.dataset.key;
    if (scroll) { // (with the keyboard: the cursor doesn't go there, so it is said)
      tr.scrollIntoView({ block: 'nearest' });
      const r = rowFromTr(tr);
      if (r) say([r.summary || T('(no description)'), r.start == null ? '' : fmt.long(r.start), r.start == null || r.allDay ? '' : fmt.time(r.start), r.important ? T('Important') : '', r.completed ? T('Completed') : ''].filter(Boolean).join(', '), true);
    }
    updateTodoActs();
  }
  // the Lists toolbar shows Duplicate / Move / Copy / Delete while an item is selected
  function selectedTr() { return S.selKey ? listView.querySelector(`tbody tr[data-key="${CSS.escape(S.selKey)}"]`) : null; }
  function updateTodoActs() {
    const on = todoTab() && !!selectedTr();
    for (const b of $('todoActs').querySelectorAll('button')) b.disabled = !on;
  }
  $('todoActs').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-ta]');
    const tr = selectedTr();
    if (!b || !tr) return;
    const dto = await guard(window.rf.get(tr.dataset.uid));
    if (!dto) return;
    const a = b.dataset.ta;
    if (a === 'dup') await duplicate(dto);
    else if (a === 'move') await FX('askMoveToList', dto);
    else if (a === 'copy') await FX('askMoveToList', dto, { copy: true });
    else if (a === 'del') await confirmDelete(dto, null);
  });
  listView.addEventListener('click', async (e) => {
    const opt = e.target.closest('.opt');
    if (opt) { welcomeChoice(opt); return; }
    const tr = e.target.closest('tbody tr[data-key]');
    if (!tr) return;
    if (e.target.matches('input[data-act=done]')) {
      const done = e.target.checked;
      const start = tr.dataset.start ? Number(tr.dataset.start) : undefined;
      await tick(tr.dataset.uid, done, start);
      return;
    }
    selectTr(tr);
    const r = rowFromTr(tr);
    if (r && r.date && S.tab === 'reminders') await selectDay(r.date, { list: false });
    else if (r && r.date && todoTab()) await selectDay(r.date, { list: false });
  });
  listView.addEventListener('dblclick', (e) => {
    const tr = e.target.closest('tbody tr[data-key]');
    if (!tr || e.target.matches('input')) return;
    openEditor({ uid: tr.dataset.uid, start: tr.dataset.start ? Number(tr.dataset.start) : null });
  });
  listView.addEventListener('contextmenu', (e) => {
    const tr = e.target.closest('tbody tr[data-key]');
    if (!tr) return;
    e.preventDefault();
    selectTr(tr);
    showCtx(tr, e.clientX, e.clientY);
  });
  // The same menu from the keyboard (0.9.9): the Menu key or Shift+F10, for the selected item. The browser sends its own
  // contextmenu after the key; that one is for the page, not for the item.
  let menuKeyAt = 0;
  function menuByKey() {
    menuKeyAt = Date.now();
    const tr = S.tab !== 'month' && S.selKey ? listView.querySelector(`tbody tr[data-key="${CSS.escape(S.selKey)}"]`) : null;
    if (!tr) return;
    tr.scrollIntoView({ block: 'nearest' });
    const r = tr.querySelector('.c-desc').getBoundingClientRect();
    showCtx(tr, document.dir === 'rtl' ? r.right - 200 : r.left + 24, r.bottom - 4, true);
  }
  document.addEventListener('contextmenu', (e) => { if (Date.now() - menuKeyAt < 1000) { e.preventDefault(); e.stopPropagation(); } }, true);

  async function tick(uid, done, start) {
    const r = await guard(window.rf.complete(uid, done, start));
    if (r !== undefined) await toastUndo(r === 'advanced' ? 'Done — moved to the next date' : done ? 'Completed' : 'Not completed');
  }

  // ---------------------------------------------------------------- context menu
  const ctx = $('ctx');
  let ctxRow = null;
  async function showCtx(tr, x, y, byKey) {
    const dto = await guard(window.rf.get(tr.dataset.uid));
    if (!dto) return;
    const start = tr.dataset.start ? Number(tr.dataset.start) : null;
    const checked = tr.querySelector('input[data-act=done]').checked;
    ctxRow = { uid: dto.uid, start, dto, checked };
    const repeatingEvent = dto.kind === 'event' && dto.repeating;
    if (dto.readOnly) { // from a calendar subscription: look, copy, map
      RF.setHTML(ctx, '<button data-ctx="edit">Open…</button>' +
        `<button data-ctx="toggle">${checked ? 'Mark not completed' : 'Mark completed'}</button>` +
        '<button data-ctx="mine">Copy to my reminders</button>' + (dto.location ? '<button data-ctx="map">Show on a map</button>' : '') + '<button data-ctx="print">Print…</button>');
    } else RF.setHTML(ctx, '<button data-ctx="edit">Edit…</button>' +
      `<button data-ctx="toggle">${checked ? 'Mark not completed' : 'Mark completed'}</button>` +
      (dto.kind === 'event' ? `<button data-ctx="ruc">${dto.untilDone ? '✓ ' : ''}Remind daily until completed</button>` : `<button data-ctx="tip">${dto.showInTooltip ? '✓ ' : ''}Show in the tray tooltip</button>`) +
      (dto.kind === 'todo' ? '<button data-ctx="list">Move to list…</button><button data-ctx="copy">Copy to list…</button><button data-ctx="schedule">Schedule as a reminder…</button>'
        : '<button data-ctx="list">Make it a to-do…</button><button data-ctx="copy">Copy to a list…</button>') +
      (dto.kind === 'todo' && todoTab() && !S.search.trim() ? '<button data-ctx="up">Move up <span class="kbd">Alt+↑</span></button><button data-ctx="down">Move down <span class="kbd">Alt+↓</span></button>' : '') +
      (dto.location ? '<button data-ctx="map">Show on a map</button>' : '') +
      (dto.messageId && window.rf.openEmail ? '<button data-ctx="mail">Open email</button>' : '') +
      (window.rf.sendByEmail ? '<button data-ctx="send">Send by email…</button>' : '') +
      (window.rf.invite && dto.kind === 'event' ? '<button data-ctx="invite">Invite people…</button>' : '') +
      '<button data-ctx="print">Print…</button><button data-ctx="dup">Duplicate <span class="kbd">Alt+Shift+D</span></button><hr>' +
      (repeatingEvent ? '<button data-ctx="delOne">Delete this occurrence</button><button data-ctx="delAll">Delete all occurrences…</button>' : '<button data-ctx="del">Delete…</button>'));
    ctx.classList.remove('hidden');
    const w = ctx.offsetWidth; const h = ctx.offsetHeight;
    ctx.style.left = `${Math.max(4, Math.min(x, window.innerWidth - w - 4))}px`;
    ctx.style.top = `${Math.max(4, Math.min(y, window.innerHeight - h - 4))}px`;
    ctx.setAttribute('aria-label', dto.summary || T('(no description)'));
    for (const b of ctxItems()) { b.setAttribute('role', 'menuitem'); b.tabIndex = -1; }
    if (byKey) { ctxFrom = document.activeElement; ctxItems()[0].focus(); }
  }
  let ctxFrom = null; // where the keyboard was before the menu took it
  const ctxItems = () => [...ctx.querySelectorAll('button[data-ctx]')];
  function hideCtx() {
    if (ctx.classList.contains('hidden')) return;
    const inside = ctx.contains(document.activeElement);
    ctx.classList.add('hidden');
    if (inside) { if (ctxFrom && ctxFrom !== document.body && ctxFrom.isConnected) ctxFrom.focus(); else document.activeElement.blur(); }
    ctxFrom = null;
  }
  // in the menu: the arrow keys, Home and End, a word's first letter, Enter and Space; Escape and Tab leave it
  ctx.addEventListener('keydown', (e) => {
    const all = ctxItems(); const i = all.indexOf(document.activeElement);
    let to = null;
    if (e.key === 'ArrowDown') to = all[(i + 1) % all.length];
    else if (e.key === 'ArrowUp') to = all[(i <= 0 ? all.length : i) - 1];
    else if (e.key === 'Home') [to] = all;
    else if (e.key === 'End') to = all[all.length - 1];
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); hideCtx(); return; }
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const k = e.key.toLocaleLowerCase(); const starts = (b) => b.textContent.replace(/^[^\p{L}]+/u, '').toLocaleLowerCase().startsWith(k);
      to = [...all.slice(i + 1), ...all.slice(0, i + 1)].find(starts) || document.activeElement;
    } else { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); return; } // (the button is pressed by the browser)
    e.preventDefault(); e.stopPropagation();
    to.focus();
  });
  document.addEventListener('mousedown', (e) => { if (!ctx.contains(e.target)) hideCtx(); });
  window.addEventListener('blur', hideCtx);
  ctx.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-ctx]');
    if (!b || !ctxRow) return;
    hideCtx();
    const { uid, start, dto, checked } = ctxRow;
    const a = b.dataset.ctx;
    if (a === 'edit') openEditor({ uid, start });
    else if (a === 'toggle') await tick(uid, !checked, start == null ? undefined : start);
    else if (a === 'dup') await duplicate(dto);
    else if (a === 'mine') await copyToMine(dto);
    else if (a === 'print') FX('openPrint', { one: true });
    else if (a === 'list') await FX('askMoveToList', dto);
    else if (a === 'copy') await FX('askMoveToList', dto, { copy: true });
    else if (a === 'schedule') await FX('askSchedule', dto);
    else if (a === 'up' || a === 'down') { selectTr(listView.querySelector(`tr[data-key="${CSS.escape(tr0Key())}"]`)); await moveSelected(a === 'up' ? -1 : 1); }
    else if (a === 'map') openMap(dto.location);
    else if (a === 'mail') await guard(window.rf.openEmail(dto.messageId));
    else if (a === 'send') await guard(window.rf.sendByEmail(uid));
    else if (a === 'invite') await guard(window.rf.invite(uid));
    else if (a === 'ruc') { if (await guard(window.rf.save({ ...dto, untilDone: !dto.untilDone }))) await toastUndo(dto.untilDone ? 'No longer reminds daily' : 'Reminds daily until completed'); }
    else if (a === 'tip') { if (await guard(window.rf.save({ ...dto, showInTooltip: !dto.showInTooltip }))) await toastUndo(dto.showInTooltip ? 'Removed from the tray tooltip' : 'Shown in the tray tooltip'); }
    else if (a === 'delOne') { if (await guard(window.rf.remove(uid, start))) await toastUndo('Occurrence deleted'); }
    else if (a === 'delAll') {
      const ok = await confirmDlg('Delete all occurrences?', `<div>${esc(T('“{s}” and all its repeats will be deleted.', { s: dto.summary || T('(no description)') }))}</div>`, [{ label: 'Cancel', value: false }, { label: 'Delete all', cls: 'danger', value: true }]);
      if (ok && await guard(window.rf.remove(uid))) await toastUndo('Deleted');
    } else if (a === 'del') await confirmDelete(dto, null);
  });
  const tr0Key = () => S.selKey || '';
  function mapUrl(place) {
    const q = encodeURIComponent(String(place || '').trim());
    const svc = S.settings.mapService;
    if (svc === 'osm') return `https://www.openstreetmap.org/search?query=${q}`;
    if (svc === 'bing') return `https://www.bing.com/maps?q=${q}`;
    return `https://www.google.com/maps/search/?api=1&query=${q}`;
  }
  function openMap(place) {
    if (!String(place || '').trim()) { toast('Enter a location first.'); return; }
    guard(window.rf.openUrl(mapUrl(place)));
  }
  // An exact copy right after the original (same list, same place in "My order"), titled "… (copy)".
  // an item from a calendar subscription, as your own reminder (Alt+Shift+D does the same)
  async function copyToMine(dto) {
    const uid = await guard(window.rf.subsCopy(dto.uid));
    if (uid) await toastUndo(T('“{s}” copied to your reminders', { s: dto.summary }), { label: 'Edit the copy', fn: () => openEditor({ uid }) });
    return uid;
  }
  async function duplicate(dto) {
    if (dto.readOnly) return copyToMine(dto);
    const uid = await guard(window.rf.duplicate(dto.uid, { suffix: ' (copy)' }));
    if (uid) await toastUndo(`Duplicated “${dto.summary}”`, { label: 'Edit the copy', fn: () => openEditor({ uid }) });
    return uid;
  }
  async function confirmDelete(dto, occStart) {
    if (dto.kind === 'event' && dto.repeating && occStart != null) {
      const v = await confirmDlg('Delete repeating reminder',
        `<div>${esc(T('“{s}” repeats ({rule}).', { s: dto.summary || T('(no description)'), rule: dto.repeatText || T('Custom') }))}</div><div>${esc(T('Delete just the one on {date}, or every occurrence?', { date: fmt.long(occStart) }))}</div>`,
        [{ label: 'Cancel', value: null }, { label: 'Only this one', value: 'one' }, { label: 'All occurrences', cls: 'danger', value: 'all' }]);
      if (v === 'one') { if (await guard(window.rf.remove(dto.uid, occStart))) { await toastUndo('Occurrence deleted'); return true; } }
      if (v === 'all') { if (await guard(window.rf.remove(dto.uid))) { await toastUndo('Deleted'); return true; } }
      return false;
    }
    const ok = await confirmDlg(dto.kind === 'todo' ? 'Delete to-do?' : 'Delete reminder?', `<div>${esc(T('“{s}” will be deleted.', { s: dto.summary || T('(no description)') }))}</div>`, [{ label: 'Cancel', value: false }, { label: 'Delete', cls: 'danger', value: true }]);
    if (ok && await guard(window.rf.remove(dto.uid))) { await toastUndo('Deleted'); return true; }
    return false;
  }


  // ---------------------------------------------------------------- editor
  const ed = $('editor');
  // E.occ: the date of a repeating reminder that is shown, by its start; null: the whole item (0.9.8)
  const E = { dto: null, isNew: true, kind: 'event', occ: null, occStart: null, prevDate: null, origRepeat: null };
  const TIMED_ALARMS = [['', 'None'], ['0', 'At the time'], ['5', '5 minutes before'], ['10', '10 minutes before'], ['15', '15 minutes before'], ['30', '30 minutes before'],
    ['60', '1 hour before'], ['120', '2 hours before'], ['1440', '1 day before'], ['2880', '2 days before'], ['10080', '1 week before']];

  function nextHour() { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return `${RF.pad(d.getHours())}:00`; }

  const typedInEditor = keepTyped(ed, { save: () => saveEditor(), more: () => [E.kind, E.mode, [...(E.days || [])].sort(), $('edImportant').getAttribute('aria-pressed')] });
  async function openEditor(opts = {}) {
    hideCtx();
    if (!(await typedInEditor.leave())) return;
    // a window opened from the editor belongs to the item that was in it
    for (const id of ['catPickDlg', 'scheduleDlg']) { const c = $(id); if (c && c.open) c.close(); }
    let dto;
    if (opts.uid) {
      dto = await guard(window.rf.get(opts.uid, opts.start != null && Number.isFinite(Number(opts.start)) ? Number(opts.start) : undefined));
      if (!dto) return;
      E.isNew = false;
    } else {
      const kind = opts.kind || (todoTab() ? 'todo' : 'event');
      const date = opts.date || S.selDay || S.today;
      const cat = kind === 'todo' ? S.todoCat : S.cat;
      const da = S.settings.defaultAlarm;
      dto = {
        kind, summary: '', notes: '', location: '', url: '', categories: cat ? [cat] : [], important: false,
        allDay: true, date, time: null, endDate: null, endTime: null, repeat: null, repeatText: '',
        alarms: da != null && da !== '' ? [{ minutes: -540 }] : [], timezone: null, completed: false,
        list: kind === 'todo' ? (curList() || DEFAULT_LIST) : null,
      };
      // filled in by the host, e.g. the Thunderbird add-on's "Add reminder…" on an email: its subject, the time and the place found in it
      const pf = opts.prefill || {};
      if (typeof pf.summary === 'string') dto.summary = pf.summary;
      if (typeof pf.location === 'string') dto.location = pf.location;
      if (typeof pf.messageId === 'string') dto.messageId = pf.messageId;
      if (typeof pf.time === 'string' && /^\d{2}:\d{2}$/.test(pf.time)) { dto.time = pf.time; dto.allDay = false; if (dto.alarms.length) dto.alarms = [{ minutes: Number(da) }]; }
      for (const k of ['notes', 'url']) if (typeof pf[k] === 'string') dto[k] = pf[k];
      if (kind === 'event' && /^\d{4}-\d{2}-\d{2}$/.test(pf.endDate || '')) dto.endDate = pf.endDate;
      if (kind === 'event' && !dto.allDay && /^\d{2}:\d{2}$/.test(pf.endTime || '')) dto.endTime = pf.endTime;
      // a suggestion from an email, or a reminder that waits for its answer (0.9.10)
      if (Array.isArray(pf.alarms) && kind === 'event') dto.alarms = pf.alarms;
      for (const k of ['untilDone', 'waiting', 'suggestion']) if (pf[k]) dto[k] = pf[k];
      E.isNew = true;
    }
    showWeekdayNote(dto.date, !opts.uid && opts.prefill && opts.prefill.weekday);
    E.dto = dto;
    E.kind = dto.kind;
    E.occStart = opts.start != null && !Number.isNaN(Number(opts.start)) ? Number(opts.start) : null;
    E.origRepeat = dto.repeat;
    E.occ = dto.occ ? dto.occ.start : null;
    fillEditor(dto);
    // from a calendar subscription: shown, not changed (Copy to my reminders makes it yours)
    const ro = !!dto.readOnly;
    ed.querySelector('.dlg-body').inert = ro;
    ed.classList.toggle('readonly', ro);
    $('edReadOnly').classList.toggle('hidden', !ro);
    if (ro) $('edReadOnly').querySelector('span').textContent = T('From “{name}”, a calendar you subscribe to. It can\'t be changed here.', { name: dto.subName || '' });
    for (const id of ['edSave', 'edDelete', 'edSchedule', 'edMail', 'edRepeatEdit']) if (ro) $(id).classList.add('hidden');
    if (!ro) for (const id of ['edSave', 'edRepeatEdit']) $(id).classList.remove('hidden');
    $('edCopyMine').classList.toggle('hidden', !ro);
    if (!ed.open) ed.showModal();
    ed.querySelector('.dlg-body').scrollTop = 0;
    if (ro) $('edCancel').focus(); else { $('edSummary').focus(); $('edSummary').select(); }
    typedInEditor.start();
  }

  // An email's weekday that isn't the one its date has (0.9.9): said, with the nearest date that is on that weekday
  function showWeekdayNote(date, w) {
    const on = !!(w && date && Number.isInteger(w.said) && /^\d{4}-\d{2}-\d{2}$/.test(w.other || ''));
    $('edWkNote').classList.toggle('hidden', !on);
    if (!on) return;
    $('edWkText').textContent = T('The email says {said}, but {date} is a {day}.', { said: fmt.weekdayLong(new Date(2024, 0, 7 + w.said)), date: fmt.monthDayYear(parseKey(date)), day: fmt.weekdayLong(parseKey(date)) });
    $('edWkUse').textContent = T('Use {date}', { date: fmt.long(parseKey(w.other)) });
    $('edWkUse').onclick = () => { $('edDate').value = w.other; $('edDate').dispatchEvent(new Event('input')); $('edDate').dispatchEvent(new Event('change')); $('edDate').focus(); };
  }

  function fillEditor(d) {
    $('edSummary').value = d.summary || '';
    setImportant(!!d.important);
    const dated = !!d.date;
    $('edNoDate').checked = d.kind === 'todo' && !dated;
    $('edDate').value = d.date || S.selDay || S.today;
    $('edAllDay').checked = dated ? !!d.allDay : true;
    $('edTime').value = d.time || (($('edDate').value === S.today) ? nextHour() : '09:00');
    $('edEndDate').value = d.endDate || '';
    $('edEndTime').value = d.endTime || '';
    E.prevDate = $('edDate').value;
    $('edTz').textContent = d.timezone ? `This item keeps the ${d.timezone} time zone. The times shown here are your local time.` : '';
    $('edTz').classList.toggle('hidden', !d.timezone);
    $('edWaitNote').classList.toggle('hidden', !(d.waiting && window.rf.takeSuggestion)); // (only Thunderbird sees the answer)
    // repeat
    const rp = d.repeat;
    const freq = $('edFreq');
    const customOpt = freq.querySelector('option[value=CUSTOM]');
    customOpt.hidden = !(rp && rp.custom);
    if (rp && rp.custom) customOpt.textContent = d.repeatText || 'Custom (imported)';
    const after = d.repeatAfter; // so long after it is done (0.9.10)
    freq.value = after ? 'AFTER' : presetFor(rp, parseKey($('edDate').value || S.today));
    $('edUnitSel').value = after ? after.freq : rp && !rp.custom ? rp.freq : 'WEEKLY';
    $('edInterval').value = after ? after.interval : rp && !rp.custom ? (rp.interval || 1) : 1;
    $('edEnds').value = rp && rp.end ? rp.end : 'never';
    $('edUntil').value = rp && rp.until ? rp.until : '';
    $('edCount').value = rp && rp.count ? rp.count : 10;
    E.days = rp && rp.byday && rp.byday.length ? [...rp.byday] : [WD[parseKey($('edDate').value).getDay()]];
    E.rule = rp && rp.mode === 'weekday' ? { nth: rp.nth, wd: rp.wd } : null;
    E.mode = rp && rp.mode === 'weekday' ? 'rule' : rp && rp.mode === 'lastday' ? 'lastday' : 'date';
    // one date of a repeating reminder: how it repeats is said, not changed here
    $('edRepeatOne').classList.toggle('hidden', E.occ == null);
    $('edFreqRow').classList.toggle('hidden', E.occ != null);
    $('edRepeatRule').textContent = E.occ == null ? '' : `↻ ${d.repeatText || T('Custom')}`;
    // fields
    $('edCats').value = (d.categories || []).join(', ');
    $('edList').value = d.list || DEFAULT_LIST;
    $('edLocation').value = d.location || '';
    $('edUrl').value = d.url || '';
    $('edNotes').value = d.notes || '';
    // the people invited (Thunderbird add-on): names as written, the answer in the person's language
    const att = d.attendees || [];
    $('edAttendeesRow').classList.toggle('hidden', !att.length);
    const ANSWER = { accepted: 'accepted', declined: 'declined', tentative: 'maybe' };
    RF.setHTML($('edAttendees'), att.map((p) => `<span class="att att-${esc(p.status)}"><span translate="no">${esc(p.name || p.email)}</span> (${esc(T(ANSWER[p.status] || 'no answer yet'))})</span>`).join(', '));
    $('edDone').checked = !!d.completed;
    $('edRuc').checked = !!d.untilDone;
    $('edTip').checked = !!d.showInTooltip;
    E.remind = d.kind === 'todo' ? (d.remind || legacyRemind(d.alarm, d.date, d.allDay, d.time)) : null;
    E.keepAlarm = d.kind === 'todo' && !d.remind && d.alarm && d.alarm.keep ? d.alarm : null;
    setKind(d.kind, true);
    updateAgeNote();
    if (rp && rp.mode === 'weekday') E.mode = modeForRule(rp);
    renderRepeat();
    renderAlarms(d.alarms || (d.alarm ? [d.alarm] : []));
    renderRemind();
  }
  // from one date to the whole reminder, with what was typed; to change how it repeats, or all of it (0.9.8)
  $('edRepeatEdit').addEventListener('click', async () => {
    const typed = typedInEditor.changed();
    const dto = buildEditorDto();
    const all = dto && await guard(window.rf.series(dto, E.occ));
    if (!all) return;
    E.dto = all; E.occ = null; E.origRepeat = all.repeat;
    fillEditor(all);
    if (!typed) typedInEditor.start();
    $('edFreq').focus();
  });
  function modeForRule(rp) {
    const d = parseKey($('edDate').value);
    const nth = Math.ceil(d.getDate() / 7);
    const last = addDays(d, 7).getMonth() !== d.getMonth();
    if (WD[d.getDay()] === rp.wd) {
      if (rp.nth === -1 && last) return 'last';
      if (rp.nth === nth && nth <= 4) return 'nth';
    }
    return 'rule';
  }
  function setImportant(on) { $('edImportant').setAttribute('aria-pressed', String(on)); }
  function setKind(kind, initial) {
    E.kind = kind;
    for (const b of ed.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
    const todo = kind === 'todo';
    $('edTitle').textContent = `${E.isNew ? 'New' : 'Edit'} ${todo ? 'list item' : 'reminder'}`;
    $('edSummary').placeholder = todo ? 'What needs doing?' : 'What do you want to be reminded of?';
    $('edNoDateWrap').classList.toggle('hidden', !todo);
    $('edListWrap').classList.toggle('hidden', !todo);
    $('edDoneWrap').classList.toggle('hidden', !todo);
    $('edRucWrap').classList.toggle('hidden', todo);
    $('edTipWrap').classList.toggle('hidden', !todo);
    $('edEndRow').classList.toggle('hidden', todo);
    $('edDelete').classList.toggle('hidden', E.isNew);
    // a to-do's date is when it's due by; its reminders are a plan (start, time, how often) instead of one alarm
    $('edDateLbl').textContent = todo ? 'Due by' : 'Date';
    $('edAllDayTxt').textContent = todo ? 'Any time' : 'All day';
    $('edRemindBox').classList.toggle('hidden', !todo);
    $('edAlarmRow').classList.toggle('hidden', todo);
    $('edSchedule').classList.toggle('hidden', !todo);
    // the email it came from, where the host can open it (the Thunderbird add-on)
    $('edMail').classList.toggle('hidden', !(E.dto && E.dto.messageId && window.rf.openEmail));
    if (!initial && todo && !E.remind) E.remind = legacyRemind(currentAlarms()[0], $('edDate').value, $('edAllDay').checked, $('edTime').value);
    if (!initial) renderRemind();
    if (!todo) $('edNoDate').checked = false;
    if (!initial) { renderRepeat(); renderAlarms(currentAlarms()); }
    updateDateState();
  }
  function updateDateState() {
    const noDate = E.kind === 'todo' && $('edNoDate').checked;
    const allDay = $('edAllDay').checked;
    $('edDate').disabled = noDate;
    $('edTime').disabled = noDate;
    $('edAllDay').disabled = noDate;
    $('edTimeWrap').classList.toggle('hidden', allDay);
    $('edEndTimeWrap').classList.toggle('hidden', allDay);
    for (const el of $('edRepeatBox').querySelectorAll('select,input,button')) el.disabled = noDate;
    $('edRepeatBox').style.opacity = noDate ? '.55' : '';
    for (const el of $('edAlarmRow').querySelectorAll('select,input,button')) el.disabled = noDate;
    const repeating = !E.isNew && E.occ == null && !!E.origRepeat && $('edFreq').value !== '';
    $('edSeriesNote').classList.toggle('hidden', !repeating);
  }

  // repeat UI
  // The Repeat menu has the original ReminderFox's choices: Yearly, Yearly by day, Monthly, Monthly by day, Weekly,
  // Biweekly and Daily, each on the item's date (the 2nd Tuesday, Wednesday…), and More repeat options… for the rest:
  // every n days, weeks, months or years, on chosen week days, by date or by week day, and until a date or n times.
  // Monthly on the last day (0.9.8) is there when the item's date is the last day of its month.
  const PRESETS = { YEARLY: 'YEARLY', YEARLY_DAY: 'YEARLY', MONTHLY: 'MONTHLY', MONTHLY_DAY: 'MONTHLY', MONTHLY_LAST: 'MONTHLY', WEEKLY: 'WEEKLY', BIWEEKLY: 'WEEKLY', DAILY: 'DAILY' };
  const isLastDay = (d) => addDays(d, 1).getDate() === 1;
  // the week of the month a "by day" choice uses: the 1st to 4th, or the last for a 5th
  const dayNth = (d) => { const n = Math.ceil(d.getDate() / 7); return n <= 4 ? n : -1; };
  // the frequency now chosen: DAILY, WEEKLY, MONTHLY or YEARLY ('' = none, 'CUSTOM' = an imported rule kept as it is)
  function repFreq() { const v = $('edFreq').value; return v === 'MORE' ? $('edUnitSel').value : PRESETS[v] || v; }
  // the menu choice for an item's repeat: one of the original's when it is exactly that, else More repeat options…
  function presetFor(rp, d) {
    if (!rp) return '';
    if (rp.custom) return 'CUSTOM';
    const n = rp.interval || 1;
    const forever = !rp.end || rp.end === 'never';
    const wd = WD[d.getDay()];
    if (!forever) return 'MORE';
    if (rp.freq === 'DAILY') return n === 1 ? 'DAILY' : 'MORE';
    if (rp.freq === 'WEEKLY') {
      const days = rp.byday && rp.byday.length ? rp.byday : [wd];
      if (days.length !== 1 || days[0] !== wd) return 'MORE';
      return n === 1 ? 'WEEKLY' : n === 2 ? 'BIWEEKLY' : 'MORE';
    }
    if (n !== 1) return 'MORE';
    if (rp.mode === 'lastday') return isLastDay(d) ? 'MONTHLY_LAST' : 'MORE';
    if (rp.mode !== 'weekday') return rp.freq;
    return rp.wd === wd && rp.nth === dayNth(d) ? `${rp.freq}_DAY` : 'MORE';
  }
  function unitWord(freq, n) {
    const w = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[freq] || 'day';
    return n === 1 ? w : `${w}s`;
  }
  // each choice says which day it means, from the item's date
  function presetLabels() {
    const d = parseKey($('edDate').value || S.today);
    const weekday = WD_LONG[d.getDay()]; const month = fmt.monthName(d); const nth = dayNth(d);
    const detail = {
      YEARLY: T('On {date}', { date: monthDay(d) }),
      YEARLY_DAY: nth > 0 ? T('On the {nth} {weekday} of {month}', { nth: ORD(nth), weekday, month }) : T('On the last {weekday} of {month}', { weekday, month }),
      MONTHLY: T('On day {day}', { day: d.getDate() }),
      MONTHLY_DAY: nth > 0 ? T('On the {nth} {weekday}', { nth: ORD(nth), weekday }) : T('On the last {weekday}', { weekday }),
      MONTHLY_LAST: T('On the last day'),
      WEEKLY: weekday,
      BIWEEKLY: T('Every {n} weeks on {days}', { n: 2, days: weekday }),
    };
    const NAME = { YEARLY: 'Yearly', YEARLY_DAY: 'Yearly by day', MONTHLY: 'Monthly', MONTHLY_DAY: 'Monthly by day', MONTHLY_LAST: 'Monthly', WEEKLY: 'Weekly', BIWEEKLY: 'Biweekly' };
    for (const [v, name] of Object.entries(NAME)) {
      const o = $('edFreq').querySelector(`option[value="${v}"]`);
      if (o) o.textContent = T('{name}: {detail}', { name: T(name), detail: detail[v] });
    }
    const last = $('edFreq').querySelector('option[value=MONTHLY_LAST]');
    last.hidden = last.disabled = !isLastDay(d);
  }
  function renderRepeat() {
    presetLabels();
    if (E.occ != null) { // one date: how it repeats isn't changed here
      for (const id of ['edEveryRow', 'edWeekRow', 'edMonthRow', 'edEndsRow', 'edRepeatSkips', 'edAfterNote']) $(id).classList.add('hidden');
      $('edRepeatSummary').textContent = '';
      updateDateState();
      return;
    }
    const more = $('edFreq').value === 'MORE';
    const after = $('edFreq').value === 'AFTER';
    const f = repFreq();
    const custom = f === 'CUSTOM';
    const n = Math.max(1, parseInt($('edInterval').value, 10) || 1);
    // the units say "day" or "days" as the number asks
    for (const o of $('edUnitSel').options) o.textContent = T(unitWord(o.value, n));
    $('edEveryRow').classList.toggle('hidden', !more && !after);
    $('edEveryWord').classList.toggle('hidden', after);
    $('edAfterNote').classList.toggle('hidden', !after);
    $('edWeekRow').classList.toggle('hidden', !more || f !== 'WEEKLY');
    $('edMonthRow').classList.toggle('hidden', !more || (f !== 'MONTHLY' && f !== 'YEARLY'));
    $('edEndsRow').classList.toggle('hidden', !more);
    $('edUntil').classList.toggle('hidden', $('edEnds').value !== 'until');
    $('edCountWrap').classList.toggle('hidden', $('edEnds').value !== 'count');
    // week days in week-start order
    if (f === 'WEEKLY') {
      const ws = Number(S.settings.weekStart) || 0;
      let h = '';
      for (let i = 0; i < 7; i++) {
        const w = (ws + i) % 7;
        h += `<button type="button" data-wd="${WD[w]}" aria-pressed="${E.days.includes(WD[w])}" title="${WD_LONG[w]}">${WD_LABEL[w]}</button>`;
      }
      RF.setHTML($('edDays'), h);
    }
    if (f === 'MONTHLY' || f === 'YEARLY') {
      const d = parseKey($('edDate').value || S.today);
      const yr = f === 'YEARLY';
      const month = fmt.monthName(d);
      const nth = Math.ceil(d.getDate() / 7);
      const last = addDays(d, 7).getMonth() !== d.getMonth();
      const weekday = WD_LONG[d.getDay()];
      const onNth = (n, wd) => T(yr ? 'On the {nth} {weekday} of {month}' : 'On the {nth} {weekday}', { nth: ORD(n), weekday: wd, month });
      const opts = [['date', yr ? T('On {date}', { date: monthDay(d) }) : T('On day {day}', { day: d.getDate() })]];
      if (nth <= 4) opts.push(['nth', onNth(nth, weekday)]);
      if (last) opts.push(['last', T(yr ? 'On the last {weekday} of {month}' : 'On the last {weekday}', { weekday, month })]);
      if (!yr && isLastDay(d)) opts.push(['lastday', T('On the last day')]);
      if (E.rule && modeForRule({ nth: E.rule.nth, wd: E.rule.wd }) === 'rule') {
        opts.push(['rule', onNth(E.rule.nth, WD_LONG[WD.indexOf(E.rule.wd)])]);
      }
      const sel = $('edMode');
      RF.setHTML(sel, opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join(''));
      sel.value = opts.some(([v]) => v === E.mode) ? E.mode : 'date';
      E.mode = sel.value;
    }
    $('edRepeatSummary').textContent = after ? `↻ ${afterSummary()}` : f ? `↻ ${editorSummary()}` : '';
    // the 29th, 30th or 31st of every month: not every month has one
    const rep = f === 'MONTHLY' ? readRepeat() : null;
    $('edRepeatSkips').classList.toggle('hidden', !(rep && rep.mode === 'date' && parseKey($('edDate').value || S.today).getDate() > 28));
    updateDateState();
  }
  // "After it's done": how long after the day it is ticked
  function readAfter() {
    if (E.occ != null || $('edFreq').value !== 'AFTER') return null;
    return { freq: $('edUnitSel').value, interval: Math.max(1, parseInt($('edInterval').value, 10) || 1) };
  }
  function afterSummary() {
    const a = readAfter(); const w = unitWord(a.freq, a.interval);
    const last = E.dto && E.dto.lastDone ? `  ·  ${T('Last done: {date}', { date: fmt.date(E.dto.lastDone) })}` : '';
    return T("After it's done: {time}", { time: T(`{n} ${w}`, { n: a.interval }) }) + last;
  }
  function readRepeat() {
    if (E.occ != null) return E.dto.repeat;
    const v = $('edFreq').value;
    const f = repFreq();
    if (!f || f === 'AFTER') return null;
    if (f === 'CUSTOM') return E.origRepeat && E.origRepeat.custom ? { custom: true, rrule: E.origRepeat.rrule } : null;
    if (v !== 'MORE') { // one of the original's choices, on the item's date
      const d = parseKey($('edDate').value || S.today);
      const p = { freq: f, interval: v === 'BIWEEKLY' ? 2 : 1, end: 'never' };
      if (f === 'WEEKLY') p.byday = [WD[d.getDay()]];
      if (v === 'YEARLY' || v === 'MONTHLY') p.mode = 'date';
      if (v === 'MONTHLY_LAST') p.mode = 'lastday';
      if (v === 'YEARLY_DAY' || v === 'MONTHLY_DAY') { p.mode = 'weekday'; p.nth = dayNth(d); p.wd = WD[d.getDay()]; }
      return p;
    }
    const rep = { freq: f, interval: Math.max(1, parseInt($('edInterval').value, 10) || 1), end: $('edEnds').value };
    if (rep.end === 'until') rep.until = $('edUntil').value || null;
    if (rep.end === 'count') rep.count = Math.max(1, parseInt($('edCount').value, 10) || 1);
    if (rep.end === 'until' && !rep.until) rep.end = 'never';
    const d = parseKey($('edDate').value || S.today);
    if (f === 'WEEKLY') rep.byday = E.days.length ? [...E.days] : [WD[d.getDay()]];
    if (f === 'MONTHLY' || f === 'YEARLY') {
      const m = $('edMode').value;
      if (m === 'date' || m === 'lastday') rep.mode = m;
      else if (m === 'nth') { rep.mode = 'weekday'; rep.nth = Math.ceil(d.getDate() / 7); rep.wd = WD[d.getDay()]; }
      else if (m === 'last') { rep.mode = 'weekday'; rep.nth = -1; rep.wd = WD[d.getDay()]; }
      else if (m === 'rule' && E.rule) { rep.mode = 'weekday'; rep.nth = E.rule.nth; rep.wd = E.rule.wd; }
      else rep.mode = 'date';
    }
    return rep;
  }
  function editorSummary() {
    const rep = readRepeat();
    if (!rep) return '';
    if (rep.custom) return E.dto.repeatText || T('Custom');
    const n = rep.interval;
    const k = (one, many) => (n === 1 ? one : many);
    const d = parseKey($('edDate').value || S.today);
    let s;
    if (rep.freq === 'DAILY') s = T(k('Every day', 'Every {n} days'), { n });
    else if (rep.freq === 'WEEKLY') {
      const order = [1, 2, 3, 4, 5, 6, 0].filter((i) => rep.byday.includes(WD[i]));
      const days = order.join() === '1,2,3,4,5' ? T('weekdays') : order.map((i) => WD_LONG[i]).join(', ');
      s = T(k('Every week on {days}', 'Every {n} weeks on {days}'), { n, days });
    } else {
      const yr = rep.freq === 'YEARLY';
      const vars = { n, month: fmt.monthName(d), day: d.getDate(), date: monthDay(d) };
      if (rep.mode === 'lastday') s = T(k('Every month on the last day', 'Every {n} months on the last day'), vars);
      else if (rep.mode === 'weekday') {
        Object.assign(vars, { nth: ORD(rep.nth), weekday: WD_LONG[WD.indexOf(rep.wd)] });
        s = T(yr ? k('Every year on the {nth} {weekday} of {month}', 'Every {n} years on the {nth} {weekday} of {month}') : k('Every month on the {nth} {weekday}', 'Every {n} months on the {nth} {weekday}'), vars);
      } else s = T(yr ? k('Every year on {date}', 'Every {n} years on {date}') : k('Every month on day {day}', 'Every {n} months on day {day}'), vars);
    }
    if (rep.end === 'count') s = rep.count === 1 ? T('{rule}, once', { rule: s }) : T('{rule}, {n} times', { rule: s, n: rep.count });
    if (rep.end === 'until' && rep.until) s = T('{rule}, until {date}', { rule: s, date: fmt.date(rep.until) });
    return s;
  }

  // alarm UI: a row for each alarm (0.9.8). The first one is in the page and says None when there is none; the others are
  // copies of it, with a button that takes them away.
  const alarmBox = $('edAlarmRow');
  const firstAlarm = alarmBox.querySelector('.alarm');
  const alarmRows = () => [...alarmBox.querySelectorAll('.alarm')];
  const part = (row, name) => row.querySelector(`[data-a="${name}"]`);
  const MAX_ALARMS = 10;
  function renderAlarms(list) {
    const all = list.filter(Boolean);
    RF.setHTML($('edMoreAlarms'), '');
    fillAlarm(firstAlarm, all[0] || null);
    for (const a of all.slice(1)) addAlarm(a);
    showAlarmParts();
  }
  function addAlarm(alarm) {
    const row = firstAlarm.cloneNode(true);
    for (const el of row.querySelectorAll('[id]')) el.removeAttribute('id');
    const lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.style.width = '60px';
    row.querySelector('label').replaceWith(lbl);
    part(row, 'kind').setAttribute('aria-label', T('Alarm'));
    RF.addHTML(row, 'beforeend', '<button type="button" class="nav" data-a="less" title="Remove this alarm" aria-label="Remove this alarm">✕</button>');
    $('edMoreAlarms').appendChild(row);
    fillAlarm(row, alarm);
    return row;
  }
  function fillAlarm(row, alarm) {
    const allDay = $('edAllDay').checked;
    const sel = part(row, 'kind');
    const none = row === firstAlarm ? [['', 'None']] : [];
    const opts = allDay ? [...none, ['remind', 'Remind me…']] : [...TIMED_ALARMS.filter(([x]) => x !== '' || none.length), ['custom', 'Custom…']];
    row.imported = alarm && alarm.keep ? alarm : null;
    if (row.imported) opts.push(['keep', `Keep imported: ${alarm.text || 'Custom alarm'}`]);
    RF.setHTML(sel, opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join(''));
    let v = '';
    if (row.imported) v = 'keep';
    else if (alarm && alarm.minutes != null) {
      const m = Number(alarm.minutes);
      if (allDay) {
        v = 'remind';
        const days = m > 0 ? Math.ceil(m / 1440) : 0;
        const at = days * 1440 - m;
        const daySel = part(row, 'day');
        if (![...daySel.options].some((o) => Number(o.value) === days)) RF.addHTML(daySel, 'beforeend', `<option value="${days}">${days} days before</option>`);
        daySel.value = String(days);
        part(row, 'at').value = `${RF.pad(Math.floor(at / 60) % 24)}:${RF.pad(at % 60)}`;
      } else if (TIMED_ALARMS.some(([x]) => x !== '' && Number(x) === m)) v = String(m);
      else {
        v = 'custom';
        const unit = [10080, 1440, 60].find((u) => m > 0 && m % u === 0) || 1;
        part(row, 'unit').value = String(unit);
        part(row, 'n').value = String(Math.max(0, m / unit));
      }
    } else if (allDay) { part(row, 'day').value = '0'; part(row, 'at').value = '09:00'; }
    sel.value = v;
  }
  function showAlarmParts() {
    const rows = alarmRows();
    for (const row of rows) {
      const v = part(row, 'kind').value;
      part(row, 'custom').classList.toggle('hidden', v !== 'custom');
      part(row, 'allday').classList.toggle('hidden', v !== 'remind');
    }
    $('edMoreAlarms').classList.toggle('hidden', rows.length < 2);
    $('edAlarmAddRow').classList.toggle('hidden', part(firstAlarm, 'kind').value === '' || rows.length >= MAX_ALARMS);
  }
  function alarmOf(row) {
    const v = part(row, 'kind').value;
    if (v === '') return null;
    if (v === 'keep') return row.imported;
    if (v === 'remind') return { minutes: (Number(part(row, 'day').value) || 0) * 1440 - toMin(part(row, 'at').value || '09:00') };
    if (v === 'custom') return { minutes: Math.max(0, Math.round(Number(part(row, 'n').value) || 0)) * Number(part(row, 'unit').value) };
    return { minutes: Number(v) };
  }
  const currentAlarms = () => alarmRows().map(alarmOf).filter(Boolean);
  // another one starts at a time there is no alarm for yet
  $('edAlarmAdd').addEventListener('click', () => {
    const have = new Set(currentAlarms().map((a) => a.minutes));
    const next = ($('edAllDay').checked ? [900, 9540, -540, 2340] : [1440, 60, 15, 10080, 5, 0]).find((m) => !have.has(m));
    const row = addAlarm({ minutes: next == null ? 30 : next });
    showAlarmParts();
    part(row, 'kind').focus();
  });
  alarmBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a=less]');
    if (!b) return;
    b.closest('.alarm').remove();
    showAlarmParts();
    part(alarmRows().pop(), 'kind').focus();
  });
  alarmBox.addEventListener('change', (e) => {
    if (!e.target.matches('[data-a=kind]')) return;
    const n = part(e.target.closest('.alarm'), 'n');
    if (e.target.value === 'custom' && !n.value) n.value = '15';
    showAlarmParts();
  });

  // "<1960>" in a title shows as an age; preview it under the title
  function updateAgeNote() {
    const raw = $('edSummary').value;
    // a repeating item (a birthday from 1960) shows this year's age; a one-off, or one of its dates, uses its own date
    const year = ($('edDate').value && (!$('edFreq').value || $('edFreq').value === 'AFTER' || E.occ != null) ? parseKey($('edDate').value) : new Date()).getFullYear();
    const shown = RF.expandAges(raw, year);
    const on = shown !== raw;
    $('edAgeNote').textContent = on ? `Shows as: ${shown} (in ${year}). <year> counts the years since then; <year#> shows just the number.` : '';
    $('edAgeNote').classList.toggle('hidden', !on);
  }
  $('edSummary').addEventListener('input', updateAgeNote);
  $('edDate').addEventListener('input', updateAgeNote);
  $('edDate').addEventListener('input', () => showWeekdayNote(null)); // a date of the person's own choice
  $('edFreq').addEventListener('change', updateAgeNote);

  // editor events
  ed.querySelector('.seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-kind]'); if (b) setKind(b.dataset.kind); });
  $('edImportant').addEventListener('click', () => setImportant($('edImportant').getAttribute('aria-pressed') !== 'true'));
  // all day or at a time: an alarm on the day itself is at nine or the usual time before; one so many days before stays that
  $('edAllDay').addEventListener('change', () => {
    const allDay = $('edAllDay').checked;
    const da = S.settings.defaultAlarm;
    const usual = da != null && da !== '' ? Number(da) : 15;
    const next = currentAlarms().map((a) => {
      if (a.keep) return a;
      const days = allDay ? Math.floor(a.minutes / 1440) : a.minutes > 0 ? Math.ceil(a.minutes / 1440) : 0;
      return { minutes: allDay ? days * 1440 - 540 : days ? days * 1440 : usual };
    });
    if (!allDay && !$('edTime').value) $('edTime').value = $('edDate').value === S.today ? nextHour() : '09:00';
    renderAlarms(next.filter((a, i) => a.keep || next.findIndex((b) => b.minutes === a.minutes) === i));
    updateDateState();
  });
  $('edNoDate').addEventListener('change', () => { updateDateState(); E.remind = readRemindUI(); renderRemind(); });

  // ---------------------------------------------------------------- a to-do's reminders
  // An old single alarm (from the add-on, or a reminder made into a to-do) becomes "remind me once, N days before".
  function legacyRemind(alarm, date, allDay, time) {
    if (!alarm || alarm.keep || alarm.minutes == null || !date) return null;
    const m = Number(alarm.minutes);
    const due = parseKey(date).getTime() + (allDay || !time ? 0 : toMin(time) * 60000);
    const fire = new Date(due - m * 60000);
    const days = Math.max(0, Math.round((parseKey(date) - startOfDay(fire)) / 864e5));
    return { start: 'before', days, at: `${RF.pad(fire.getHours())}:${RF.pad(fire.getMinutes())}`, every: 'once', afterDue: false };
  }
  const RM_BEFORE = [[0, 'on the due date'], [1, '1 day before'], [2, '2 days before'], [3, '3 days before'], [7, '1 week before'], [14, '2 weeks before'], [30, '30 days before']];
  const RM_EVERY = { day: 'Every day', '2days': 'Every {n} days', week: 'Every week', '2weeks': 'Every {n} weeks', month: 'Every month' };
  const hasDue = () => !$('edNoDate').checked && !!$('edDate').value;
  function renderRemind() {
    const due = hasDue();
    const r = E.remind;
    const opts = [['none', "Don't remind me"], ...(due ? RM_BEFORE.map(([n, l]) => [`b${n}`, l]) : []), ['date', due ? 'on a date…' : 'starting on…']];
    let v = 'none';
    let date = r && r.date;
    if (r && r.start === 'date') v = 'date';
    else if (r && due) { v = `b${r.days}`; if (!opts.some(([k]) => k === v)) opts.splice(opts.length - 1, 0, [v, `${r.days} days before`]); }
    else if (r) { v = 'date'; date = date || S.today; } // no due date any more: from today
    RF.setHTML($('edRmStart'), opts.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join(''));
    $('edRmStart').value = v;
    $('edRmDate').value = date || '';
    $('edRmAt').value = (r && r.at) || '09:00';
    $('edRmEvery').value = (r && r.every) || 'once';
    $('edRmAfter').checked = !r || r.afterDue !== false;
    showRemindParts();
  }
  function readRemindUI() {
    const v = $('edRmStart').value;
    if (!v || v === 'none') return null;
    const base = { at: $('edRmAt').value || '09:00', every: $('edRmEvery').value || 'once', afterDue: $('edRmAfter').checked };
    if (v === 'date') return $('edRmDate').value ? { ...base, start: 'date', date: $('edRmDate').value } : null;
    return { ...base, start: 'before', days: Number(v.slice(1)) || 0 };
  }
  function remindSummary() {
    const v = $('edRmStart').value;
    if (v === 'none') return hasDue() ? 'No reminders. The to-do shows in red once its due date has passed.' : 'No reminders.';
    const r = readRemindUI();
    if (!r) return 'Choose the date of the first reminder.';
    const dueKey = hasDue() ? $('edDate').value : null;
    const firstKey = r.start === 'date' ? r.date : dayKey(addDays(parseKey(dueKey), -r.days));
    const first = parseKey(firstKey).getTime() + toMin(r.at) * 60000;
    const tv = { date: fmt.long(first), time: fmt.time(first) };
    if (r.every === 'once') return T(first < Date.now() ? 'One reminder, on {date} at {time}. That time has passed — choose a later one, or remind repeatedly.' : 'One reminder, on {date} at {time}.', tv);
    const due = dueKey ? fmt.date(parseKey(dueKey)) : '';
    const end = !dueKey ? T("until it's done") : r.afterDue ? T("until it's done, also after it's due ({due})", { due }) : T("until it's done or due ({due})", { due });
    return T('{every} at {time}, from {date}, {end}.', { ...tv, every: T(RM_EVERY[r.every], { n: 2 }), end });
  }
  function showRemindParts() {
    const v = $('edRmStart').value;
    const on = v !== 'none';
    if (v === 'date' && !$('edRmDate').value) $('edRmDate').value = S.today;
    $('edRmDate').classList.toggle('hidden', v !== 'date');
    $('edRmAtWrap').classList.toggle('hidden', !on);
    $('edRmEveryRow').classList.toggle('hidden', !on);
    const repeat = $('edRmEvery').value !== 'once';
    $('edRmUntil').classList.toggle('hidden', !repeat);
    $('edRmAfterWrap').classList.toggle('hidden', !(repeat && hasDue()));
    $('edRmSummary').textContent = remindSummary();
  }
  for (const id of ['edRmStart', 'edRmDate', 'edRmAt', 'edRmEvery', 'edRmAfter']) {
    $(id).addEventListener('change', () => { showRemindParts(); E.remind = readRemindUI(); });
    $(id).addEventListener('input', () => { showRemindParts(); E.remind = readRemindUI(); });
  }
  for (const id of ['edDate', 'edTime', 'edAllDay']) $(id).addEventListener('change', () => { if (E.kind === 'todo') { E.remind = readRemindUI(); renderRemind(); } });
  $('edCopyMine').addEventListener('click', async () => { if (E.dto && E.dto.readOnly && await copyToMine(E.dto)) ed.close(); });
  $('edMail').addEventListener('click', () => { if (E.dto && E.dto.messageId) guard(window.rf.openEmail(E.dto.messageId)); });
  $('edSchedule').addEventListener('click', async () => {
    const dto = buildEditorDto();
    if (!dto) return;
    if (await FX('askSchedule', dto)) ed.close();
  });
  $('edDate').addEventListener('change', () => {
    const nd = $('edDate').value;
    if (nd && E.prevDate && E.days.length === 1) {
      const od = parseKey(E.prevDate);
      if (E.days[0] === WD[od.getDay()]) E.days = [WD[parseKey(nd).getDay()]];
    }
    if (nd) E.prevDate = nd;
    if (E.mode === 'nth' || E.mode === 'last') {
      const d = parseKey(nd || S.today);
      const last = addDays(d, 7).getMonth() !== d.getMonth();
      if (E.mode === 'last' && !last) E.mode = 'nth';
      if (E.mode === 'nth' && Math.ceil(d.getDate() / 7) > 4) E.mode = last ? 'last' : 'date';
    }
    // the last day of the month, until another day is chosen
    if (nd && !isLastDay(parseKey(nd))) {
      if (E.mode === 'lastday') E.mode = 'date';
      if ($('edFreq').value === 'MONTHLY_LAST') $('edFreq').value = 'MONTHLY';
    }
    renderRepeat();
  });
  // More repeat options… starts from the choice it replaces (Biweekly: every 2 weeks; by day: that week day)
  let lastPreset = '';
  $('edFreq').addEventListener('focus', () => { lastPreset = $('edFreq').value; });
  $('edFreq').addEventListener('change', () => {
    const v = $('edFreq').value;
    const d = parseKey($('edDate').value || S.today);
    if (v === 'MORE' && PRESETS[lastPreset]) {
      $('edUnitSel').value = PRESETS[lastPreset];
      $('edInterval').value = lastPreset === 'BIWEEKLY' ? 2 : 1;
      if (PRESETS[lastPreset] === 'WEEKLY') E.days = [WD[d.getDay()]];
      E.mode = lastPreset === 'MONTHLY_LAST' ? 'lastday' : /_DAY$/.test(lastPreset) ? (dayNth(d) > 0 ? 'nth' : 'last') : 'date';
      $('edEnds').value = 'never';
    }
    if (v === 'AFTER') {
      if (PRESETS[lastPreset]) { $('edUnitSel').value = PRESETS[lastPreset]; $('edInterval').value = lastPreset === 'BIWEEKLY' ? 2 : 1; } else if (!lastPreset) $('edUnitSel').value = 'MONTHLY';
      if (E.kind === 'event') $('edRuc').checked = true; // it waits for its tick: a day missed would be lost in the past
    }
    if (repFreq() === 'WEEKLY' && !E.days.length) E.days = [WD[d.getDay()]];
    lastPreset = v;
    renderRepeat();
  });
  $('edUnitSel').addEventListener('change', () => { if (repFreq() === 'WEEKLY' && !E.days.length) E.days = [WD[parseKey($('edDate').value || S.today).getDay()]]; renderRepeat(); });
  for (const id of ['edInterval', 'edCount', 'edUntil']) $(id).addEventListener('input', renderRepeat);
  $('edEnds').addEventListener('change', () => {
    if ($('edEnds').value === 'until' && !$('edUntil').value) {
      const d = parseKey($('edDate').value || S.today); d.setMonth(d.getMonth() + 3); $('edUntil').value = dayKey(d);
    }
    renderRepeat();
  });
  $('edMode').addEventListener('change', () => { E.mode = $('edMode').value; renderRepeat(); });
  $('edDays').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-wd]');
    if (!b) return;
    const w = b.dataset.wd;
    E.days = E.days.includes(w) ? E.days.filter((x) => x !== w) : [...E.days, w];
    renderRepeat();
  });
  $('edOpenUrl').addEventListener('click', () => {
    let u = $('edUrl').value.trim();
    if (!u) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) { u = `https://${u}`; $('edUrl').value = u; }
    guard(window.rf.openUrl(u));
  });
  $('edCancel').addEventListener('click', () => ed.close());
  $('edMap').addEventListener('click', () => openMap($('edLocation').value));
  $('edCatPick').addEventListener('click', async () => {
    const cur = $('edCats').value.split(',').map((x) => x.trim()).filter(Boolean);
    const next = await FX('pickCategories', cur);
    if (Array.isArray(next)) { $('edCats').value = next.join(', '); }
  });
  $('edDelete').addEventListener('click', async () => {
    const d = E.dto;
    if (await confirmDelete(d, E.occStart)) ed.close();
  });
  $('edForm').addEventListener('submit', (e) => { e.preventDefault(); saveEditor(); });

  // → true when it is saved (and the editor closed)
  async function saveEditor() {
    if (E.dto && E.dto.readOnly) return false;
    const dto = buildEditorDto();
    if (!dto) return false;
    const kind = dto.kind;
    const which = await askWhich(dto);
    if (!which) return false;
    const uid = await guard(window.rf.save(dto, E.occ == null ? undefined : { occ: E.occ, only: which === 'one' }));
    if (!uid) return false;
    ed.close();
    await toastUndo(E.isNew ? (kind === 'todo' ? 'To-do added' : 'Reminder added') : 'Saved');
    return true;
  }
  // One date of a repeating reminder was changed: only this one, or all of them (0.9.8)? Asked when there is something
  // to ask: what belongs to the whole reminder is always for all of them.
  const OF_ONE_DATE = ['summary', 'notes', 'location', 'url', 'categories', 'important', 'allDay', 'date', 'time', 'endDate', 'endTime', 'alarms'];
  async function askWhich(dto) {
    const same = (k) => JSON.stringify(dto[k] == null ? null : dto[k]) === JSON.stringify(E.dto[k] == null ? null : E.dto[k]);
    if (E.occ == null || dto.kind !== E.dto.kind || OF_ONE_DATE.every(same)) return 'all';
    return confirmDlg('Change repeating reminder',
      `<div>${esc(T('“{s}” repeats ({rule}).', { s: E.dto.summary || T('(no description)'), rule: E.dto.repeatText || T('Custom') }))}</div><div>${esc(T('Change just the one on {date}, or every occurrence?', { date: fmt.long(E.occ) }))}</div>`,
      [{ label: 'Cancel', value: null }, { label: 'Only this one', cls: 'primary', value: 'one' }, { label: 'All occurrences', value: 'all' }]);
  }
  // the item as the editor shows it now, or null (with a message) when something is missing
  function buildEditorDto() {
    const summary = $('edSummary').value.trim();
    if (!summary) { toast('Please enter a description.'); $('edSummary').focus(); return null; }
    const kind = E.kind;
    const noDate = kind === 'todo' && $('edNoDate').checked;
    const allDay = $('edAllDay').checked;
    const date = noDate ? null : $('edDate').value;
    if (!noDate && !date) { toast(kind === 'todo' ? 'Please choose the due date, or tick "No date".' : 'Please choose a date.'); $('edDate').focus(); return null; }
    const time = noDate || allDay ? null : $('edTime').value;
    if (!noDate && !allDay && !time) { toast(kind === 'todo' ? 'Please enter the time it\'s due by, or tick "Any time".' : 'Please enter a time, or tick "All day".'); $('edTime').focus(); return null; }
    const remind = kind === 'todo' ? readRemindUI() : null;
    if (kind === 'todo' && $('edRmStart').value === 'date' && !$('edRmDate').value) { toast('Please choose the date of the first reminder.'); $('edRmDate').focus(); return null; }
    let endDate = null; let endTime = null;
    if (kind === 'event' && !noDate) {
      endDate = $('edEndDate').value || null;
      endTime = allDay ? null : ($('edEndTime').value || null);
      if (endDate && endDate < date) { toast('The end date is before the start date.'); $('edEndDate').focus(); return null; }
      if (!allDay && endTime && (!endDate || endDate === date) && toMin(endTime) < toMin(time)) { toast('The end time is before the start time.'); $('edEndTime').focus(); return null; }
      if (endDate === date) endDate = null;
    }
    const alarms = kind === 'event' ? currentAlarms() : [];
    // a text that wasn't touched stays as the file has it, also with a blank at its end
    const plain = (v) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
    const text = (k, v) => (E.dto[k] && plain(E.dto[k]) === plain(v) ? E.dto[k] : v);
    const dto = {
      ...E.dto,
      kind,
      summary: text('summary', summary),
      notes: text('notes', $('edNotes').value),
      location: text('location', $('edLocation').value.trim()),
      url: text('url', $('edUrl').value.trim()),
      categories: $('edCats').value.split(',').map((s) => s.trim()).filter(Boolean),
      important: $('edImportant').getAttribute('aria-pressed') === 'true',
      allDay: !noDate && allDay, date, time, endDate, endTime,
      repeat: noDate ? null : readRepeat(),
      repeatAfter: noDate ? null : readAfter(),
      // (a list item has its plan, or the alarm it came with)
      ...(kind === 'event' ? { alarms, alarm: undefined } : { alarms: undefined, alarm: !remind && E.keepAlarm ? { keep: true } : null }),
      remind,
      list: kind === 'todo' ? ($('edList').value.trim() || DEFAULT_LIST) : null,
      completed: kind === 'todo' ? $('edDone').checked : false,
      untilDone: kind === 'event' && !noDate && $('edRuc').checked,
      showInTooltip: kind === 'todo' && $('edTip').checked,
    };
    if (E.dto && E.dto.messageId) dto.messageId = E.dto.messageId; // the email it came from stays with it
    if (E.isNew) delete dto.uid;
    return dto;
  }

  // ---------------------------------------------------------------- welcome
  async function renderWelcome() {
    $('remHint').textContent = plural(0, 'reminder', 'reminders');
    S.oldFiles = (await guard(window.rf.findOld())) || [];
    const olds = S.oldFiles.map((f, i) => `<div class="opt" role="button" tabindex="0" data-w="old" data-i="${i}"><span style="font-size:22px">🦊</span><div><b>Import from your ReminderFox add-on</b><small>${esc(T('{path} — last changed {date}', { path: f.path, date: fmt.date(f.modified) }))}</small></div></div>`).join('');
    RF.setHTML(listView, `<div class="welcome"><img src="../../assets/icon.png" alt=""><h2>Welcome to ReminderFoxAgain</h2><div>Your reminders, to-dos and alarms as a Windows app — a tribute to the original ReminderFox add-on.</div><div class="opts">${olds}` +
      '<div class="opt" role="button" tabindex="0" data-w="pick"><span style="font-size:22px">📂</span><div><b>Import a reminderfox.ics or other calendar file…</b><small>From the ReminderFox add-on (in your Firefox/Thunderbird profile\'s "reminderfox" folder), Outlook, Google Calendar…</small></div></div>' +
      '<div class="opt" role="button" tabindex="0" data-w="fresh"><span style="font-size:22px">✨</span><div><b>Start with an empty list</b><small>You can import later from Settings → Data.</small></div></div></div></div>');
  }
  async function welcomeChoice(opt) {
    const w = opt.dataset.w;
    let res = null;
    if (w === 'old') { res = await FX('askImport', S.oldFiles[Number(opt.dataset.i)].path); if (!res) return; }
    else if (w === 'pick') { res = await FX('askImport', await guard(window.rf.pickIcs('any'))); if (!res) return; }
    await guard(window.rf.setSettings({ welcomeDone: true }));
    S.welcome = false;
    if (res) toast(res.lists && res.lists.length ? T('Imported {items} and {lists}', { items: plural(res.added + res.updated, 'item', 'items'), lists: plural(res.lists.length, 'list', 'lists') }) : T('Imported {items}', { items: plural(res.added + res.updated, 'item', 'items') }));
    await refresh();
  }

  // ---------------------------------------------------------------- import / export / settings
  function importSummary(r) {
    const parts = [plural(r.added, 'new item', 'new items')];
    if (r.updated) parts.push(T('{n} updated', { n: r.updated }));
    if (r.skipped) parts.push(T('{n} already up to date', { n: r.skipped }));
    if (r.duplicates) parts.push(T(r.duplicates === 1 ? '{n} duplicate skipped' : '{n} duplicates skipped', { n: r.duplicates }));
    if (r.replaced) parts.push(T('replacing {items} (saved as {file})', { items: plural(r.replaced.count, 'item', 'items'), file: r.replaced.safety }));
    if (r.lists && r.lists.length) parts.push(T('{lists} added ({names})', { lists: plural(r.lists.length, 'list', 'lists'), names: r.lists.join(', ') }));
    return `${parts.join(', ')}.`;
  }
  async function tellImport(r) {
    const u = r.added || r.updated || r.replaced ? await undoButton() : null;
    const back = await confirmDlg('Import complete', esc(importSummary(r)), [...(u ? [{ label: u.label, value: 'undo' }] : []), { label: 'OK', cls: 'primary', value: true }]);
    if (back === 'undo') await u.fn();
  }
  async function doImport() {
    const files = await guard(window.rf.pickIcs('any'));
    const r = files && await FX('askImport', files);
    if (r) await tellImport(r);
  }
  function doExport() { $('exportDlg').showModal(); $('expGo').focus(); }
  $('expGo').addEventListener('click', async () => {
    const kind = (document.querySelector('input[name=exp]:checked') || {}).value || 'all';
    $('exportDlg').close();
    const p = await guard(window.rf.exportIcs({ kind }));
    if (p) toast(`Exported to ${p}`, 4500);
  });
  for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());

  const st = $('settingsDlg');
  function openSettings() {
    const s = S.settings;
    $('stStart').checked = !!s.startWithWindows;
    $('stTray').checked = !!s.closeToTray;
    $('stTrayNote').hidden = !(S.meta && S.meta.trayMissing);
    $('stSound').checked = s.alarmSound !== false;
    $('stWeek').value = String(Number(s.weekStart) || 0);
    RF.setHTML($('stAlarm'), TIMED_ALARMS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join(''));
    $('stAlarm').value = s.defaultAlarm == null ? '' : String(s.defaultAlarm);
    const sn = RF.snooze.fromSettings(s);
    $('stSnoozeAmount').value = String(sn.amount);
    $('stSnoozeAmount').classList.remove('bad');
    $('stSnoozeUnit').value = sn.unit;
    fillThemes();
    $('stTheme').value = s.theme || '';
    renderSwatches();
    $('stPath').textContent = `Your reminders are saved in ${S.meta.dataFile} (daily backups are kept in the "backups" folder next to it).`;
    FX('fillSettings');
    st.showModal();
  }
  async function setSetting(patch) {
    const r = await guard(window.rf.setSettings(patch));
    if (r) { S.settings = r; applyTheme(); }
    return r;
  }
  $('stStart').addEventListener('change', () => setSetting({ startWithWindows: $('stStart').checked }));
  $('stTray').addEventListener('change', () => setSetting({ closeToTray: $('stTray').checked }));
  $('stSound').addEventListener('change', () => { if ($('stSound').checked) FX('testSound'); setSetting({ alarmSound: $('stSound').checked }); });
  $('stWeek').addEventListener('change', async () => { await setSetting({ weekStart: Number($('stWeek').value) }); await Promise.all([renderSide(), S.tab === 'month' ? renderCal({ jump: true }) : null]); });
  $('stAlarm').addEventListener('change', () => setSetting({ defaultAlarm: $('stAlarm').value === '' ? null : Number($('stAlarm').value) }));
  // the Theme list and swatches: the six built-in themes, then your own (0.8.1), with New, Edit and Delete beside them
  function fillThemes() {
    const list = RF.themeList(S.settings.customThemes);
    const built = list.filter((t) => !t.custom); const own = list.filter((t) => t.custom);
    const opt = (t) => `<option value="${esc(t.id)}"${t.custom ? ' translate="no"' : ''}>${esc(t.label)}</option>`;
    RF.setHTML($('stTheme'), built.map(opt).join('') + (own.length ? `<optgroup label="${esc(T('Your themes'))}">${own.map(opt).join('')}</optgroup>` : ''));
    const cur = S.settings.theme || '';
    $('stTheme').value = list.some((t) => t.id === cur) ? cur : '';
    renderSwatches();
  }
  function renderSwatches() {
    const cur = $('stTheme').value;
    RF.setHTML($('stThemeSw'), RF.themeList(S.settings.customThemes).map((t) => `<button type="button" data-theme-id="${esc(t.id)}" aria-pressed="${t.id === cur}" title="${esc(t.custom ? t.label : T(RF.platformText(t.label)))}" aria-label="${esc(t.custom ? t.label : T(RF.platformText(t.label)))}"${t.custom ? ' translate="no"' : ''}>` +
      t.sw.map((c) => `<span style="background:${c}"></span>`).join('') + '</button>').join(''));
    const own = cur.startsWith('custom:');
    $('stThemeEdit').disabled = !own; $('stThemeDel').disabled = !own;
  }
  async function chooseTheme(id) {
    $('stTheme').value = id;
    RF.applyTheme(id, S.settings.customThemes);
    renderSwatches();
    await setSetting({ theme: id });
  }
  $('stThemeNew').addEventListener('click', async () => { if (await FX('editTheme', null)) fillThemes(); });
  $('stThemeEdit').addEventListener('click', async () => { if (await FX('editTheme', $('stTheme').value.slice(7))) fillThemes(); });
  $('stThemeDel').addEventListener('click', async () => { if (await FX('deleteTheme', $('stTheme').value.slice(7))) fillThemes(); });
  $('stTheme').addEventListener('change', () => chooseTheme($('stTheme').value));
  $('stThemeSw').addEventListener('click', (e) => { const b = e.target.closest('button[data-theme-id]'); if (b) chooseTheme(b.dataset.themeId); });
  function snoozeSetting() {
    const amt = $('stSnoozeAmount').value;
    const unit = $('stSnoozeUnit').value;
    const ok = RF.snooze.seconds(amt, unit) != null;
    $('stSnoozeAmount').classList.toggle('bad', !ok);
    if (ok) setSetting({ snoozeAmount: Number(amt), snoozeUnit: unit });
  }
  $('stSnoozeAmount').addEventListener('input', snoozeSetting);
  $('stSnoozeUnit').addEventListener('change', snoozeSetting);
  $('stFolder').addEventListener('click', () => guard(window.rf.openDataFolder()));
  $('stRfLink').addEventListener('click', (e) => { e.preventDefault(); guard(window.rf.openUrl('https://github.com/tommut/reminderfox')); });
  $('openFolder').addEventListener('click', () => guard(window.rf.openDataFolder()));
  $('stOldRf').addEventListener('click', async () => {
    const files = (await guard(window.rf.findOld())) || [];
    let r = null;
    if (files.length) {
      const list = files.map((f) => `<div>${esc(f.path)}<br><span class="note">last changed ${esc(fmt.date(f.modified))}, ${esc(fmt.time(f.modified))}</span></div>`).join('');
      const v = await confirmDlg('Import from ReminderFox', `<div>${esc(T('Found {files} from the ReminderFox add-on:', { files: plural(files.length, 'file', 'files') }))}</div>${list}`,
        [{ label: 'Cancel', value: null }, { label: 'Choose another file…', value: 'pick' }, { label: 'Import newest', cls: 'primary', value: 'newest' }]);
      if (v === 'newest') r = await FX('askImport', files[0].path);
      else if (v === 'pick') r = await FX('askImport', await guard(window.rf.pickIcs('old')));
      else return;
    } else r = await FX('askImport', await guard(window.rf.pickIcs('old')));
    if (r) await tellImport(r);
  });

  // ---------------------------------------------------------------- header + toolbar wiring
  $('addReminder').addEventListener('click', () => openEditor({ kind: 'event' }));
  $('addTodo').addEventListener('click', () => openEditor({ kind: 'todo' }));
  $('stImport').addEventListener('click', doImport);
  $('stExport').addEventListener('click', doExport);
  $('settingsBtn').addEventListener('click', openSettings);
  document.querySelector('.tabs').addEventListener('click', (e) => { if (e.target.closest('select')) return; const b = e.target.closest('.tab'); if (b) setTab(b.dataset.tab); });
  // The List dropdown is the Lists tab: opening it (mouse or keyboard) shows the list it is on, picking another shows that one.
  const toLists = () => { if (S.tab !== 'todos') setTab('todos'); };
  $('todoList').addEventListener('mousedown', toLists);
  $('todoList').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key.startsWith('Arrow')) toLists(); });
  $('remFilter').value = S.filter;
  $('remFilter').addEventListener('change', async () => {
    if ($('remFilter').value === 'manage') { $('remFilter').value = S.filter; FX('openViews'); return; }
    saveScroll();
    S.filter = $('remFilter').value;
    ls.set('remFilter', S.filter);
    S.selKey = null;
    await renderReminders('enter');
  });
  $('remCat').addEventListener('change', () => { S.cat = $('remCat').value; renderReminders('refresh'); });

  $('todoList').addEventListener('change', () => pickList($('todoList').value));
  $('todoCat').addEventListener('change', () => { S.todoCat = $('todoCat').value; renderTodos(); });
  $('todoSort').addEventListener('change', async () => { await setSetting({ todoSort: $('todoSort').value }); renderTodos('refresh'); });
  $('showDone').checked = S.showDone;
  // Show completed keeps the rows you were looking at in place (rows come and go above and below them). Ticked back
  // without scrolling in between, it goes back to exactly where it was before, also where the shorter list could not
  // be scrolled that far (near the end of Past, say), so the same stretch of reminders is shown again.
  let doneMemo = null;
  async function toggleShowDone(tag, apply, render) {
    const before = anchorOf();
    const back = doneMemo && doneMemo.tag === tag && doneMemo.scroll === listView.scrollTop ? doneMemo.anchor : null;
    S.quietUntil = Date.now() + 1500; // the settings change this makes needs no second render (it would move the list)
    await apply();
    await render('anchor', back);
    doneMemo = back ? null : { tag, anchor: before, scroll: listView.scrollTop };
  }
  $('showDone').addEventListener('change', () => toggleShowDone(`list:${curList()}:${S.search}`,
    () => { S.showDone = $('showDone').checked; ls.set('showDone', S.showDone ? '1' : '0'); }, renderTodos));
  $('mTodos').addEventListener('change', () => { S.mTodos = $('mTodos').checked; renderCal(); });
  $('mDone').addEventListener('change', () => { S.mShowDone = $('mDone').checked; renderCal(); });
  $('calMode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmode]');
    if (!b || b.dataset.cmode === S.calMode) return;
    S.calMode = b.dataset.cmode;
    ls.set('calMode', S.calMode);
    // the month of the picked day, when going back to Month
    if (S.calMode === 'month') { const d = parseKey(S.selDay); S.monthView = new Date(d.getFullYear(), d.getMonth(), 1); }
    renderCal({ jump: true });
  });
  applyCalMode();
  $('remDone').addEventListener('change', () => toggleShowDone(`rem:${S.filter}:${S.search}`,
    () => setSetting({ hideCompleted: !$('remDone').checked }), renderReminders));
  $('mPrev').addEventListener('click', () => moveCal(-1));
  $('mNext').addEventListener('click', () => moveCal(1));
  $('mToday').addEventListener('click', () => { if (S.calMode !== 'month') { selectDay(S.today); return; } const t = todayStart(); S.monthView = new Date(t.getFullYear(), t.getMonth(), 1); selectDay(S.today); renderMonth({ jump: true, smooth: true }); });
  let searchTimer = null;
  let wasSearching = false;
  $('search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      const q = $('search').value;
      if (!wasSearching && q.trim()) saveScroll();
      S.search = q;
      const ending = wasSearching && !q.trim();
      wasSearching = !!q.trim();
      if (S.tab === 'reminders') await renderReminders(ending ? 'enter' : 'search');
      else await renderMain('search');
    }, 150);
  });
  $('monthGrid').addEventListener('click', (e) => {
    const more = e.target.closest('.more');
    if (more) { showDayInList(more.dataset.day); return; }
    const ev = e.target.closest('.ev');
    if (ev) { openEditor({ uid: ev.dataset.uid, start: Number(ev.dataset.start) }); return; }
    const cell = e.target.closest('.cell');
    if (cell) selectDay(cell.dataset.day);
  });
  $('monthGrid').addEventListener('dblclick', (e) => {
    if (e.target.closest('.ev,.more')) return;
    const cell = e.target.closest('.cell');
    if (cell) openEditor({ kind: 'event', date: cell.dataset.day });
  });
  $('calDays').addEventListener('click', (e) => {
    const it = e.target.closest('.ev');
    if (it) { openEditor({ uid: it.dataset.uid, start: Number(it.dataset.start) }); return; }
    const col = e.target.closest('.col');
    if (col && S.calMode === 'week' && col.dataset.day !== S.selDay) selectDay(col.dataset.day);
  });
  // double-click an empty spot: a new reminder on that day, at that half hour in the hours (all day at the top)
  $('calDays').addEventListener('dblclick', (e) => {
    if (e.target.closest('.ev')) return;
    const col = e.target.closest('.col');
    if (!col) return;
    if (!col.classList.contains('tg-col')) { openEditor({ kind: 'event', date: col.dataset.day }); return; }
    const y = e.clientY - col.getBoundingClientRect().top;
    const m = Math.min(23 * 60 + 30, Math.max(0, Math.floor(y / HOUR_PX * 2) * 30));
    openEditor({ kind: 'event', date: col.dataset.day, prefill: { time: `${RF.pad(Math.floor(m / 60))}:${RF.pad(m % 60)}` } });
  });
  let resizeTimer = null;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (S.tab === 'month' && S.calMode === 'month') renderMonth(); }, 120); });

  // ---------------------------------------------------------------- keyboard
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  document.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') { hideCtx(); return; }
    const ctrl = e.ctrlKey || e.metaKey;
    // the shortcuts: Alt+Shift and a letter, the same as the Thunderbird add-on's (Ctrl+N, Ctrl+T… are Thunderbird's
    // own there). The letter comes from the key's place (e.code), so ⌥⇧ on a Mac, which types other characters, works.
    if (e.altKey && e.shiftKey && !ctrl && /^Key[A-Z]$/.test(e.code || '')) {
      const k = e.code.slice(3).toLowerCase();
      if (k === 's') { if (ed.open && !cf.open) { e.preventDefault(); saveEditor(); } return; }
      if (anyDialogOpen()) return;
      if (k === 'a') { e.preventDefault(); openEditor({ kind: 'event' }); }
      else if (k === 'o') { e.preventDefault(); openEditor({ kind: 'todo' }); }
      else if (k === 'k') { e.preventDefault(); $('search').focus(); $('search').select(); }
      else if (k === 'i') { e.preventDefault(); doImport(); }
      else if (k === 'x') { e.preventDefault(); doExport(); }
      else if (k === 'j') { e.preventDefault(); FX('openGoTo'); }
      else if (k === 'b') { e.preventDefault(); toggleSide(); }
      else if (k === 'q') { e.preventDefault(); FX('openQuick'); }
      else if (k === 'l') { e.preventDefault(); FX('openAlarms'); }
      else if (k === 'z') { e.preventDefault(); undo(); }
      else if (k === 'p') { e.preventDefault(); FX('openPrint'); }
      else if (k === 'd' && !typing(e.target) && S.selKey && (S.tab === 'reminders' || todoTab())) {
        e.preventDefault();
        const tr = listView.querySelector(`tbody tr[data-key="${CSS.escape(S.selKey)}"]`);
        const dto = tr && await guard(window.rf.get(tr.dataset.uid));
        if (dto) await duplicate(dto);
      }
      return;
    }
    // Ctrl+Z (⌘Z on a Mac) too, where it doesn't take back typing
    if (ctrl && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'z' && !anyDialogOpen() && !typing(e.target)) { e.preventDefault(); undo(); return; }
    if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey && !ctrl && !e.altKey)) && !anyDialogOpen() && !typing(e.target)) { e.preventDefault(); menuByKey(); return; }
    // Ctrl+P (⌘P on a Mac): what every program prints with
    if (ctrl && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'p') { e.preventDefault(); if (!anyDialogOpen()) FX('openPrint'); return; }
    // on a button, a link or an item of the calendar panel, Enter and Space press it (and do nothing in the list)
    if ((e.key === 'Enter' || e.key === ' ') && !anyDialogOpen() && e.target.closest) {
      if (e.target.matches('[role=button][tabindex]')) { e.preventDefault(); e.target.click(); return; }
      if (e.target.closest('button,a')) return;
    }
    if (e.altKey && !ctrl && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && todoTab() && !anyDialogOpen() && !typing(e.target) && !S.search.trim()) {
      e.preventDefault();
      await moveSelected(e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    // the Month view: Page Up / Page Down move a month (the arrow keys and the wheel scroll it); a day or a week in the
    // Day and Week views
    if (S.tab === 'month' && !ctrl && !e.altKey && (e.key === 'PageUp' || e.key === 'PageDown') && !anyDialogOpen() && !typing(e.target)) {
      e.preventDefault(); moveCal(e.key === 'PageUp' ? -1 : 1); return;
    }
    if (anyDialogOpen() || typing(e.target) || S.tab === 'month') return;
    const trs = [...listView.querySelectorAll('tbody tr[data-key]')];
    const cur = trs.findIndex((t) => t.dataset.key === S.selKey);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!trs.length) return;
      e.preventDefault();
      const i = cur < 0 ? 0 : Math.max(0, Math.min(trs.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1)));
      selectTr(trs[i], true);
      const r = rowFromTr(trs[i]);
      if (r && r.date) selectDay(r.date, { list: false });
    } else if (e.key === 'Enter' && cur >= 0) {
      e.preventDefault();
      const tr = trs[cur];
      openEditor({ uid: tr.dataset.uid, start: tr.dataset.start ? Number(tr.dataset.start) : null });
    } else if (e.key === 'Delete' && cur >= 0) {
      e.preventDefault();
      const tr = trs[cur];
      const dto = await guard(window.rf.get(tr.dataset.uid));
      if (dto) await confirmDelete(dto, tr.dataset.start ? Number(tr.dataset.start) : null);
    }
  });

  // ---------------------------------------------------------------- events from main
  window.rf.on('data:changed', () => refresh());
  // (desktop) another program changed the reminders file, and its changes were taken in (0.9.9)
  window.rf.on('data:outside', async (p) => {
    const inBackups = (file) => (file ? ` ${T('The other version is in the backups folder as {file}.', { file })}` : '');
    if (p.unusable) { toast(T('Another program changed your reminders file, and it could not be read. Your reminders are kept as they were here.') + inBackups(p.damaged), 15000); return; }
    const mine = ed.open && !E.isNew && E.dto && p.uids.includes(E.dto.uid);
    if (mine && typedInEditor.changed()) { toast('Another program changed this item while you have it open. Saving replaces its changes.', 15000); return; }
    if (mine) { ed.close(); if (await window.rf.get(E.dto.uid).catch(() => null)) await openEditor({ uid: E.dto.uid, start: E.occStart == null ? undefined : E.occStart }); }
    if (p.twice) toast(T('Something was changed here and by another program. The newer change was kept.') + inBackups(p.twice), 15000);
    else toast('Another program changed your reminders file. Its changes are shown here now.', 6000);
  });
  window.rf.on('save:state', (on) => { S.meta.saveProblem = !!on; renderSaveState(); });
  window.rf.on('settings:changed', async (s) => {
    S.settings = s;
    updateCalButtons();
    applyTheme();
    RF.setFormats(s);
    try { S.meta.suspend = await window.rf.suspended(); } catch (e) { /* keep */ }
    renderAlarmState();
    if (Date.now() < (S.quietUntil || 0)) return;
    refresh();
  });
  window.rf.on('ui:quick', () => { if (!anyDialogOpen()) FX('openQuick'); });
  window.rf.on('ui:alarms', () => { if (!anyDialogOpen()) FX('openAlarms'); });
  $('alarmList').addEventListener('click', (e) => { e.preventDefault(); FX('openAlarms'); });
  // the macOS application menu (0.9.0)
  window.rf.on('ui:import', () => { if (!anyDialogOpen()) doImport(); });
  // a calendar file from a link (Thunderbird add-on): the usual import dialog, already holding the file
  window.rf.on('ui:importFiles', async (p) => {
    if (anyDialogOpen() || !p || !p.tokens) return;
    const r = await FX('askImport', p.tokens);
    if (r) await tellImport(r);
  });
  window.rf.on('ui:export', () => { if (!anyDialogOpen()) doExport(); });
  window.rf.on('ui:print', () => { if (!anyDialogOpen()) FX('openPrint'); });
  window.rf.on('ui:settings', (p) => { if (anyDialogOpen()) return; openSettings(); if (p && p.panel) FX('showPanel', p.panel); });
  window.rf.on('ui:goto', () => { if (!anyDialogOpen()) FX('openGoTo'); });
  window.rf.on('ui:side', () => toggleSide());
  window.rf.on('ui:find', () => { if (!anyDialogOpen()) { $('search').focus(); $('search').select(); } });
  window.rf.on('ui:suspend', () => { if (!anyDialogOpen()) FX('openSuspend'); });
  window.rf.on('ui:new', (p) => { openEditor({ kind: (p && p.kind) || 'event', date: (p && /^\d{4}-\d{2}-\d{2}$/.test(p.date || '') && p.date) || undefined, prefill: p && p.prefill }); });
  window.rf.on('ui:edit', (p) => { if (p && p.uid) openEditor({ uid: p.uid, start: p.start }); });

  // midnight
  setInterval(() => {
    const k = dayKey(new Date());
    if (k !== S.today) {
      const wasToday = S.selDay === S.today;
      S.today = k;
      if (wasToday) { S.selDay = k; const t = todayStart(); S.calMonth = new Date(t.getFullYear(), t.getMonth(), 1); }
      refresh();
    }
  }, 60000);

  // ---------------------------------------------------------------- start
  window.__rf = {
    keyOf, rangeWithSubs, S, openEditor, leaveEditor: () => typedInEditor.leave(), setTab, selectDay, refresh, renderMain, renderSide, applyColumns, toast, confirmDlg, message, guard, setSetting, goToDate,
    curList, showList, listName, keepTyped, closes, unsaved, say, undo, toastUndo, scrollToDay, fillThemes, applyTheme, anchorOf, duplicate, reorder, moveSelected, mapUrl, openMap, renderAlarmState, updateBadge, DEFAULT_LIST, plural, todoTab, TIMED_ALARMS,
  };
  (async () => {
    await guard(refresh());
    if (S.tab === 'reminders' && !S.welcome) await renderReminders('enter');
    if (S.meta.archiveMoved) {
      const l = ARCHIVE_LIST;
      toast(T(S.meta.archiveMoved === 1 ? '{n} archived item moved to the “{list}” list' : '{n} archived items moved to the “{list}” list', { n: S.meta.archiveMoved, list: T(l) }), 8000, { label: 'Show', fn: () => showList(l) });
    }
    // back on the Display settings after a language change reloaded the window
    let reopen = '';
    try { reopen = sessionStorage.getItem('rf-reopen') || ''; sessionStorage.removeItem('rf-reopen'); } catch (e) { /* none */ }
    if (reopen) { openSettings(); FX('showPanel', reopen); }
    if (S.meta.loadError) await tellAboutFiles();
  })();
})();
