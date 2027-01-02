'use strict';
// ReminderFoxAgain host core: the platform-neutral half of src/main.js (data file, backups, state, settings, alarm
// engine, quick alarms, suspend, the pop-up data, import/export and every window.rf call), with no Electron or Node
// imports. A platform gives it an adapter (below) and gets back `call(channel, args)`, which answers the same
// channels the desktop preload uses (data:range, data:save, alarm:snooze…), with the same results.
//
// Used by the Thunderbird add-on (thunderbird/background.js). The desktop app still runs on src/main.js.
//
// adapter = {
//   platform,                 // meta().platform, e.g. 'thunderbird'
//   os,                       // 'windows' | 'macos' | 'linux' (the wording the pages use)
//   version,                  // the app version
//   appName,                  // what to restart when the storage can't be opened (default: Thunderbird in the add-on)
//   dataLabel,                // what meta().dataFile shows (there is no file path in an add-on)
//   files: {                  // names like 'reminders.ics', 'state.json', 'backups/reminders-2026-10-31.ics'
//     read(name) → Promise<string|null>, write(name, text) → Promise, remove(name) → Promise,
//     list() → Promise<[{name, size, mtime}]>,
//   },                        // each rejects when the storage can't do it: a write is then tried again and the window
//                             // says so; at the start nothing is changed until the files can be read
//   emit(channel, payload, target),   // to the pages; target 'main' | 'alarm' | 'slider' | undefined (all)
//   windows: { showMain() → Promise, alarm: { show(), raise(), close(), hide() }, slider: { show(corner), close() } },
//   notify(title, body),      // a desktop notification for new alarms
//   badge(n), tooltip(text), menu(items),   // the toolbar button: count, tooltip and its menu
//   openUrl(url), systemLocale() → 'en-CA', loadDict(lang) → Promise<object>, languageChanged(info),
//   findReply(waiting) → Promise<[emails]>   // what may be the answer that a reminder waits for (Thunderbird; 0.9.10)
//   now() → ms (optional, for tests), setTimeout / clearTimeout / setInterval / clearInterval (optional)
// }
const { Store, dayKey, timeKey, setPhrases } = require('../core/store');
const I18N = require('../ui/i18n.js');
const { reminderFromEmail } = require('./maildate');
const { readInvitation, applyInvitation } = require('./invites');
const { bookingsOf } = require('./bookings');
const { suggestionOf, isBulk, isAuto, answers, isAnswer, alarmsFor } = require('./suggest');
const { listAlarms, dueAlarms, dismissAlarm, snoozeAlarm, upgradeKeys, keyParts } = require('../core/alarmlist');
const { openFiles, noteTexts } = require('../core/startup');
const { alarmSource, createSubscriptions, subscriptionChannels, guardReadOnly, isSubUid } = require('../core/subscriptions');
const { addSettings, readSettings } = require('../core/settingsfile');
const { createUndo } = require('../core/undo');

const APP_NAME = 'ReminderFoxAgain';
const HOUR = 3600000;
const DAY = 24 * HOUR;
const DATA_FILE = 'reminders.ics';
const STATE_FILE = 'state.json';
const ARCHIVE_FILE = 'archive.ics';
const BACKUP_DIR = 'backups/';
const SOUND_FILE = 'sounds/alarm-sound';
const OPEN_WAITS = [300, 700, 1500, 3000, 5000]; // between the tries to open the files at the start
const TRY_AGAIN = 15000;                          // and after those, until it works
// what a page may ask while the files can't be opened: looking, nothing that would change or save anything
const WHILE_CLOSED = new Set(['data:range', 'data:next', 'data:history', 'data:all', 'data:get', 'data:meta', 'subs:list', 'subs:range', 'subs:next', 'alarms:list', 'alarm:state',
  'undo:get', 'slider:state', 'slider:close', 'quick:list', 'suspend:get', 'sound:data', 'rf:findOld', 'badge:set', 'open:url', 'host:t', 'host:i18n', 'menu:click', 'alarm:closed', 'alarm:hide']);
const ARCHIVE_LIST = 'Terminated or Suspended';
const SOUND_TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' };

const DEFAULT_SETTINGS = {
  startWithWindows: true, closeToTray: true, weekStart: 0, defaultAlarm: null,
  snoozeAmount: 10, snoozeUnit: 'minutes', alarmSound: true, theme: '',
  soundFile: null, soundName: '', resoundMinutes: 0, alarmTone: 'chime',
  sliderEnabled: false, sliderShow: 'both', sliderEvery: 60, sliderKeep: 15, sliderCorner: 'br', sliderSound: false,
  upcomingDays: 15, badge: 'today',
  textSize: 100, dateFormat: '', timeFormat: '', sidePanel: true, miniMonths: 1, mapService: 'google',
  remColumnsHidden: [], todoColumnsHidden: [],
  todayLabel: '[time]  [reminderDesc]', upcomingLabel: '[shortMonth] [date]  [reminderDesc]', tooltipUpcoming: true,
  language: '', listTabs: true, lists: [], categories: [], views: [], repeatAhead: 'm12', pastRepeatDays: 'all', hideRepeating: false, hideCompleted: false, todoSort: 'date',
  customThemes: [],
  subscriptions: [],
};

function createHost(ad) {
  const now = () => (ad.now ? ad.now() : Date.now());
  // (called as plain functions: a browser's setTimeout refuses to run as a method of another object)
  const T = {
    set: (fn, ms) => (ad.setTimeout ? ad.setTimeout(fn, ms) : setTimeout(fn, ms)),
    clear: (id) => (ad.clearTimeout ? ad.clearTimeout(id) : clearTimeout(id)),
    every: (fn, ms) => (ad.setInterval ? ad.setInterval(fn, ms) : setInterval(fn, ms)),
    stop: (id) => (ad.clearInterval ? ad.clearInterval(id) : clearInterval(id)),
  };
  const today = () => dayKey(new Date(now()));
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = () => { const d = new Date(now()); return `${today()}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };

  let store = new Store('');
  let archive = new Store('');
  let state = { settings: { ...DEFAULT_SETTINGS }, dismissed: {}, snoozed: {}, quickAlarms: [], suspend: null, suggestions: [], suggested: [] };
  let loadError = null;   // what the person should know about the files read at the start
  let loadFiles = [];     // which ones it is about: 'reminders', 'settings', 'archive'
  let closed = 'starting'; // why the files can't be opened yet: until they are, nothing is changed or saved
  let archiveBroken = false;
  let archiveMoved = 0;
  let currentAlarms = [];
  let shownKeys = new Set();
  let alarmOpen = false;
  const looked = new Map(); // alarms of reminders that wait for an answer: false while it is looked for, true after
  const timers = { snooze: null, quick: null, resume: null, slider: null, check: null, state: null };

  // ------------------------------------------------------------ calendar subscriptions (src/core/subscriptions.js)
  // fetched by the platform (ad.fetchText); their copies are files like any other (subscriptions/<id>.ics)
  const subs = createSubscriptions({
    Store, newId: () => newId(), now: () => now(),
    fetchText: (url) => { if (!ad.fetchText) throw new Error('Calendar subscriptions are not available here.'); return ad.fetchText(url); },
    getList: () => state.settings.subscriptions || [],
    // quietly: only noted, nothing to show
    setList: (l, quietly) => { state.settings.subscriptions = l; saveState(true); if (!quietly) broadcast('settings:changed', state.settings); },
    // ticks on items from subscriptions, kept in state.json (not in the calendars, which each refresh replaces)
    getDone: () => state.subsDone || {},
    setDone: (m) => { state.subsDone = m; saveState(true); },
    read: (n) => read(n), write: (n, text) => put(n, text), remove: async (n) => drop(n),
    setTimer: (fn, ms) => T.set(fn, ms), clearTimer: (id) => T.clear(id),
    onChange: () => broadcast('data:changed'),
  });

  const ringing = alarmSource(() => store, subs);
  // the last changes, to be taken back (src/core/undo.js)
  const history = createUndo({ getStore: () => store, getState: () => state, titleOf: (uid) => { const d = isSubUid(uid) ? subs.get(uid) : store.get(uid); return d && (d.display || d.summary); } });

  // ------------------------------------------------------------ files: an in-memory copy, written in order
  // disk[name] = the text last written (null = no such file); index = the backups and other files we know of
  const disk = {};
  const index = new Map(); // name → {size, mtime}
  let queue = Promise.resolve();
  const exists = (name) => (name in disk ? disk[name] != null : index.has(name));
  function put(name, text) {
    if (closed) return queue;
    disk[name] = text;
    index.set(name, { size: text.length, mtime: now() });
    queue = queue.then(() => ad.files.write(name, text)).then(() => written(name), (e) => notWritten(name, e));
    return queue;
  }
  // A write the storage refused: what was to be saved is still in memory (disk), it is tried again with every alarm
  // check, and the window says that the last changes aren't saved yet.
  const unsaved = new Set();
  let saveProblem = false;
  function setSaveProblem(on) { if (on !== saveProblem) { saveProblem = on; broadcast('save:state', on); } }
  function written(name) { if (unsaved.delete(name) && !unsaved.size) setSaveProblem(false); }
  function notWritten(name, e) { console.error('write', name, e && e.message); unsaved.add(name); setSaveProblem(true); }
  function writeAgain() { for (const name of [...unsaved]) { if (disk[name] != null) put(name, disk[name]); else written(name); } }
  function drop(name) {
    delete disk[name];
    index.delete(name);
    written(name);
    queue = queue.then(() => ad.files.remove(name)).catch(() => {});
  }
  async function read(name) {
    if (name in disk) return disk[name];
    await queue;
    return ad.files.read(name);
  }
  const flush = () => queue;

  // ------------------------------------------------------------ language
  let uiLang = 'en';
  let uiDict = {};
  let L = I18N.create('en', {});
  const tr = (s, vars) => L.t(s, vars);
  function systemLocale() {
    let s = 'en';
    try { s = ad.systemLocale() || 'en'; } catch (e) { /* default */ }
    s = String(s).replace(/[.@].*$/, '').replace(/_/g, '-');
    try { return Intl.getCanonicalLocales(s)[0] || 'en'; } catch (e) { return 'en'; }
  }
  function dateLocale() {
    const sys = systemLocale();
    return sys.split('-')[0].toLowerCase() === uiLang.split('-')[0].toLowerCase() ? sys : uiLang;
  }
  async function loadLanguage() {
    uiLang = I18N.resolve(state.settings.language || '', systemLocale());
    uiDict = {};
    if (uiLang !== 'en') { try { uiDict = (await ad.loadDict(uiLang)) || {}; } catch (e) { console.error('language', uiLang, e && e.message); } }
    L = I18N.create(uiLang, uiDict);
    const loc = dateLocale();
    const WDI = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
    setPhrases(uiLang === 'en' ? null : {
      t: L.t, ordinal: L.ordinal,
      weekday: (code) => new Date(2024, 0, 7 + WDI[code]).toLocaleDateString(loc, { weekday: 'short' }),
      month: (m) => new Date(2024, (m || 1) - 1, 1).toLocaleDateString(loc, { month: 'short' }),
      monthDay: (m, d) => new Date(2024, (m || 1) - 1, d).toLocaleDateString(loc, { month: 'short', day: 'numeric' }),
      date: (key) => { const [y, mo, d] = String(key).split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString(loc, { year: 'numeric', month: 'short', day: 'numeric' }); },
    });
    if (ad.languageChanged) ad.languageChanged(i18nInfo());
  }
  function i18nInfo() {
    return { lang: uiLang, dateLocale: dateLocale(), collect: false, systemLang: I18N.resolve('', systemLocale()), platform: ad.os || 'windows', host: ad.platform };
  }

  // ------------------------------------------------------------ state + data
  function upgradeState(s) {
    state = { ...state, ...(s || {}) };
    const set = { ...(state.settings || {}) };
    if (set.snoozeMinutes != null && set.snoozeAmount == null) {
      const m = Number(set.snoozeMinutes);
      if (m > 0 && m % 60 === 0) { set.snoozeAmount = m / 60; set.snoozeUnit = 'hours'; } else if (m > 0) { set.snoozeAmount = Math.round(m); set.snoozeUnit = 'minutes'; }
    }
    delete set.snoozeMinutes;
    if (!set.themeVersion) { if (set.theme === 'light') set.theme = 'fox'; set.themeVersion = 2; }
    delete set.monthShowDone;
    if (!set.alarmTone) set.alarmTone = set.soundFile ? 'file' : 'chime';
    state.settings = { ...DEFAULT_SETTINGS, ...set };
    state.dismissed = state.dismissed || {};
    state.snoozed = state.snoozed || {};
    state.suggestions = Array.isArray(state.suggestions) ? state.suggestions : []; // from new email (0.9.10)
    state.suggested = Array.isArray(state.suggested) ? state.suggested : [];       // the emails they came from, so none comes twice
    state.quickAlarms = Array.isArray(state.quickAlarms) ? state.quickAlarms : [];
    state.suspend = state.suspend && typeof state.suspend === 'object' ? state.suspend : null;
    for (const k of ['lists', 'categories', 'views', 'remColumnsHidden', 'todoColumnsHidden', 'customThemes']) if (!Array.isArray(state.settings[k])) state.settings[k] = [];
  }
  function saveState(immediately) {
    T.clear(timers.state);
    const write = () => { if (!closed) { backupIfNeeded(STATE_FILE, 'state', '.json'); put(STATE_FILE, JSON.stringify(state, null, 2)); } };
    if (immediately) write(); else timers.state = T.set(write, 300);
  }
  // one copy a day, of the file as it was before the day's first change; the last 30 are kept
  function backupIfNeeded(file = DATA_FILE, prefix = 'reminders', ext = '.ics') {
    if (!exists(file) || disk[file] == null) return;
    const name = `${BACKUP_DIR}${prefix}-${today()}${ext}`;
    if (!exists(name)) put(name, disk[file]);
    const re = new RegExp(`^${BACKUP_DIR}${prefix}-\\d{4}-\\d{2}-\\d{2}\\${ext}$`);
    const daily = [...index.keys()].filter((f) => re.test(f)).sort();
    for (const f of daily.slice(0, Math.max(0, daily.length - 30))) drop(f);
  }
  function saveData() { backupIfNeeded(); put(DATA_FILE, store.toString()); }
  function saveArchive() {
    if (archiveBroken) throw new Error('The archive file could not be read, so it is not changed. It was kept as archive.ics.unreadable.');
    backupIfNeeded(ARCHIVE_FILE, 'archive');
    put(ARCHIVE_FILE, archive.toString());
  }
  function archiveToList() {
    if (archiveBroken || !archive.count()) return 0;
    put(`${BACKUP_DIR}archive-before-list-${stamp()}.ics`, archive.toString());
    let n = 0;
    for (const uid of archive.list().map((d) => d.uid)) {
      const d = archive.extract(uid);
      if (!d || store.get(uid)) continue;
      store.insert(d, { archived: false });
      store.moveToList(uid, ARCHIVE_LIST);
      n++;
    }
    if (n) addLists([ARCHIVE_LIST]);
    saveData();
    put(ARCHIVE_FILE, archive.toString());
    saveState(true);
    return n;
  }
  function changed() {
    saveData();
    broadcast('data:changed');
    updateTray();
    checkAlarms();
  }
  const broadcast = (ch, payload) => ad.emit(ch, payload);
  const send = (target, ch, payload) => ad.emit(ch, payload, target);
  function orderedLists() {
    const fromData = store.todoLists().slice(1);
    const mine = state.settings.lists.filter((l) => l && l !== "To-Do's");
    return ["To-Do's", ...mine, ...fromData.filter((l) => !mine.includes(l)).sort((a, b) => a.localeCompare(b))];
  }
  function allCategories() { return [...new Set([...store.categories(), ...state.settings.categories])].sort((a, b) => a.localeCompare(b)); }
  function meta() {
    return {
      categories: allCategories(), todoLists: orderedLists(), settings: state.settings, suspend: suspendedUntil(),
      listCounts: store.listCounts(), categoryCounts: store.categoryCounts(),
      dataFile: ad.dataLabel || DATA_FILE, count: store.count(), archiveCount: archive.count(), archiveFile: ad.dataLabel || ARCHIVE_FILE,
      loadError: closed || loadError, loadFiles, closed: !!closed, saveProblem, version: ad.version, archiveMoved, platform: ad.platform, trayMissing: false,
      undo: history.newest(),
    };
  }

  // ------------------------------------------------------------ the toolbar button: tooltip, menu
  const fmtTime = (ms) => {
    const tf = state.settings.timeFormat;
    return new Date(ms).toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit', ...(tf === '24' ? { hourCycle: 'h23' } : tf === '12' ? { hour12: true } : {}) });
  };
  function label(template, r, at = now()) {
    const d = new Date(r.start);
    const t0 = new Date(at); t0.setHours(0, 0, 0, 0);
    const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - t0) / DAY);
    const mins = Math.max(0, Math.round((r.start - at) / 60000));
    const until = r.allDay ? (days === 0 ? tr('today') : tr(days === 1 ? '{n} day' : '{n} days', { n: days }))
      : mins < 60 ? tr('{n} min', { n: mins }) : mins < 1440 ? tr('{n} h {n2} min', { n: Math.floor(mins / 60), n2: mins % 60 }) : tr(Math.floor(mins / 1440) === 1 ? '{n} day' : '{n} days', { n: Math.floor(mins / 1440) });
    const loc = dateLocale();
    const v = {
      reminderDesc: r.summary, time: r.allDay ? '' : fmtTime(r.start), timeUntil: until, daysUntil: String(days),
      longDay: d.toLocaleDateString(loc, { weekday: 'long' }), shortDay: d.toLocaleDateString(loc, { weekday: 'short' }),
      longMonth: d.toLocaleDateString(loc, { month: 'long' }), shortMonth: d.toLocaleDateString(loc, { month: 'short' }),
      numMonth: String(d.getMonth() + 1), date: String(d.getDate()), longYear: String(d.getFullYear()), shortYear: String(d.getFullYear()).slice(2),
    };
    return String(template || '[reminderDesc]').replace(/\[(\w+)\]/g, (m, k) => (k in v ? v[k] : m)).replace(/\(\s*\)/g, '').replace(/\s{3,}/g, '  ').trim();
  }
  function todayAndUpcoming(at = now()) {
    const t0 = new Date(at); t0.setHours(0, 0, 0, 0);
    const t1 = new Date(t0); t1.setDate(t1.getDate() + 1);
    const tN = new Date(t0); tN.setDate(tN.getDate() + 1 + Math.max(0, Number(state.settings.upcomingDays) || 0));
    let todayRows = []; let upcoming = [];
    try {
      const rows = store.occurrences(t0, tN, { includeTodos: true, now: at }).filter((r) => !r.completed && (r.kind === 'event' || r.date));
      todayRows = rows.filter((r) => r.date === dayKey(t0));
      upcoming = rows.filter((r) => r.date > dayKey(t0) && r.start >= t1.getTime());
    } catch (e) { /* ignore */ }
    return { today: todayRows, upcoming };
  }
  function trayTooltip() {
    const at = now();
    const { today: rows, upcoming } = todayAndUpcoming(at);
    let todos = [];
    try { todos = store.tooltipTodos(); } catch (e) { /* ignore */ }
    const reminders = rows.filter((r) => r.kind === 'event');
    const lines = reminders.slice(0, 8).map((r) => label(state.settings.todayLabel, r, at));
    if (state.settings.tooltipUpcoming) for (const r of upcoming.filter((x) => x.kind === 'event').slice(0, Math.max(0, 6 - lines.length))) lines.push(label(state.settings.upcomingLabel, r, at));
    for (const d of todos.slice(0, Math.max(0, 8 - lines.length))) lines.push(`${tr('To-do')}  ${d.display}`);
    const sus = suspendedUntil();
    const head = sus ? (sus.until ? tr('{app} — alarms off until {time}', { app: APP_NAME, time: fmtTime(sus.until) }) : tr('{app} — alarms off', { app: APP_NAME })) : APP_NAME;
    if (!lines.length) return sus ? head : tr('{app} — nothing today', { app: APP_NAME });
    return `${head} — ${reminders.length ? tr('today') : tr('coming up')}:\n${lines.join('\n')}`;
  }
  // the tray menu's items, without Quit (Thunderbird itself is quit instead)
  function trayMenu() {
    const sus = suspendedUntil();
    return [
      { id: 'open', title: tr('Open {app}', { app: APP_NAME }) },
      { id: 'new-event', title: tr('Add reminder…') },
      { id: 'new-todo', title: tr('Add list item…') },
      { id: 'quick', title: tr('Quick alarm…') },
      { type: 'separator' },
      sus ? { id: 'resume', title: tr('Resume alarms') } : { id: 'suspend', title: tr('Suspend alarms…') },
      { id: 'slider', title: tr("Show today's reminders") },
      { id: 'alarms', title: tr('Alarms…') },
      ...(suggestions().length ? [{ id: 'suggestions', title: tr('Suggestions from email ({n})', { n: suggestions().length }) }] : []),
      // right-click on an email (the Thunderbird add-on): a new reminder with its subject and the date it mentions
      { id: 'mail-reminder', title: tr('Add reminder…'), contexts: ['message_list'] },
      // … or a list item, the date and time found being its "due by"
      { id: 'mail-todo', title: tr('Add list item…'), contexts: ['message_list'] },
      // … or one that is there if nobody answers it (0.9.10): on an email of the person's own (background.js shows it then)
      { id: 'mail-wait', title: tr('Remind me if nobody replies…'), contexts: ['message_list'], visible: false },
      // in the menu of the compose window's button: after sending. One of them is chosen, for that window
      { id: 'cmp-off', title: tr('No reminder'), contexts: ['compose_action_menu'], type: 'radio' },
      { id: 'cmp-after', title: tr('Add a reminder after sending'), contexts: ['compose_action_menu'], type: 'radio' },
      ...[1, 2, 3, 7, 14].map((n) => ({ id: `cmp-${n}`, title: tr('If nobody replies: {when}', { when: tr(n === 1 ? 'in {n} day' : 'in {n} days', { n }) }), contexts: ['compose_action_menu'], type: 'radio' })),
      // text selected in an email, and an .ics link in an email (or on any page)
      { id: 'sel-reminder', title: tr('Add reminder…'), contexts: ['selection'] },
      { id: 'sel-todo', title: tr('Add list item…'), contexts: ['selection'] },
      { id: 'link-ics', title: tr('Import this calendar…'), contexts: ['link'], targetUrlPatterns: ['*://*/*.ics', '*://*/*.ics?*', '*://*/*.ical', '*://*/*webcal*'] },
    ];
  }
  async function menuClick(id) {
    const ui = async (ch, payload) => { await ad.windows.showMain(); send('main', ch, payload); };
    if (id === 'open') await ad.windows.showMain();
    else if (id === 'new-event') await ui('ui:new', { kind: 'event' });
    else if (id === 'new-todo') await ui('ui:new', { kind: 'todo' });
    else if (id === 'quick') await ui('ui:quick');
    else if (id === 'suspend') await ui('ui:suspend');
    else if (id === 'resume') setSuspend(0);
    else if (id === 'slider') showSlider(true);
    else if (id === 'alarms') await ui('ui:alarms');
    else if (id === 'suggestions') await ui('ui:suggestions');
  }
  let lastTip = '';
  function updateTray() {
    const tip = trayTooltip();
    if (tip !== lastTip) { lastTip = tip; try { ad.tooltip(tip); } catch (e) { /* ignore */ } }
  }
  function refreshTrayMenu() { try { ad.menu(trayMenu()); } catch (e) { /* ignore */ } updateTray(); }

  // ------------------------------------------------------------ alarms
  function checkAlarms() {
    if (closed) return;
    const at = now();
    if (unsaved.size) writeAgain();
    if ([store.checkZone(), subs.checkZone()].includes(true)) broadcast('data:changed'); // travelled to another time zone
    try { if (store.syncUntilDone(at)) { saveData(); broadcast('data:changed'); } } catch (e) { console.error('until-done', e.message); }
    let stateChanged = false;
    try { const r = dueAlarms({ store: ringing, state, at, quickRow }); currentAlarms = r.due.filter((a) => !lookedFor(a)); stateChanged = r.changed; } catch (e) { console.error('alarms', e.message); }
    const due = currentAlarms;
    const seen = new Set(due.map((a) => a.key));
    const sus = suspendedUntil(at);
    const fresh = due.filter((a) => !shownKeys.has(a.key));
    if (sus) {
      if (alarmOpen) { ad.windows.alarm.close(); alarmOpen = false; }
      shownKeys = new Set();
      armResume(at);
    } else if (!due.length) {
      if (alarmOpen) { ad.windows.alarm.close(); alarmOpen = false; }
      shownKeys = new Set();
    } else if (fresh.length) {
      if (!alarmOpen) { ad.windows.alarm.show(); alarmOpen = true; } else { ad.windows.alarm.raise(); send('alarm', 'alarms:ring'); }
      notifyFresh(fresh);
      for (const a of fresh) shownKeys.add(a.key);
    }
    for (const k of [...shownKeys]) if (!seen.has(k)) shownKeys.delete(k);
    send('alarm', 'alarms:update', { alarms: due, settings: state.settings });
    armSnoozeTimer(at);
    armQuickTimer(at);
    updateTray();
    if (stateChanged) saveState(); // (only then: this runs every 15 seconds)
  }
  // A reminder that waits for an answer is about to ring: look first whether the answer is here (0.9.10). It may have been
  // read on another device, or come while Thunderbird was closed. → true while that takes; a minute and a half at most.
  function lookedFor(a) {
    if (!ad.findReply || a.quick || looked.get(a.key)) return false;
    const w = store.waiting(a.uid)[0];
    if (!w) return false;
    if (!looked.has(a.key)) {
      looked.set(a.key, false);
      let limit;
      Promise.race([Promise.resolve().then(() => ad.findReply(w)), new Promise((r) => { limit = T.set(() => r([]), 90000); })]).catch(() => []).then((mails) => {
        T.clear(limit);
        looked.set(a.key, true);
        if ((mails || []).some((m) => isAnswer(w, m))) answered([a.uid]); else checkAlarms();
      });
    }
    return true;
  }
  // the answers are here: these reminders are done
  function answered(uids) {
    const done = uids.filter((u) => store.answered(u));
    if (!done.length) return done;
    history.drop(done); // (not something the person did)
    changed();
    return done;
  }

  // ------------------------------------------------------------ suggestions from new email (0.9.10)
  // Kept in state.json until the person adds or ignores them, or their day is over.
  const suggestions = () => state.suggestions.filter((s) => (s.endDate || s.date) >= today());
  function setSuggestions(list) {
    state.suggestions = list.slice(-30);
    saveState();
    broadcast('sug:changed', suggestions().length);
    refreshTrayMenu();
  }
  const dealtWith = new Map(); // suggestions added or ignored since the start, to take that back
  function takeAway(s) { dealtWith.set(s.id, s); setSuggestions(suggestions().filter((x) => x.id !== s.id)); }
  const usualAlarm = () => { const a = state.settings.defaultAlarm; return a == null || a === '' ? null : Number(a); };
  const sameThing = (title, date) => `${String(title).trim().replace(/\s+/g, ' ').toLowerCase()}|${date || ''}`;
  // what a new email { subject, body, date, from, messageId, calendars, data, headers } suggests
  function suggest(mail) {
    const mid = String(mail.messageId || '').trim().replace(/^<|>$/g, '');
    if (state.settings.tbSuggest === false || !mid || state.suggested.includes(mid)) return [];
    const link = `<${mid}>`;
    const at = now(); const alarm = usualAlarm();
    let found = [];
    const texts = (mail.calendars || []).filter((x) => x.length < 200000);
    if (texts.length) {
      for (const text of texts.slice(0, 5)) {
        for (const e of readInvitation(store, text)) {
          if (e.state !== 'new' || e.double || !(e.start >= at) || found.some((x) => x.uid === e.uid)) continue;
          found.push({ kind: 'invite', summary: e.title || tr('(no description)'), date: dayKey(e.start), time: e.allDay ? null : timeKey(e.start), endDate: e.endDate || null, location: e.location || '', repeatText: e.repeatText || '', uid: e.uid, ics: text });
        }
      }
    } else {
      found = bookingsOf(mail.data || [], { now: at, tr, time: fmtTime }).map(({ start: _s, bill, ...b }) => {
        const kind = bill ? 'pay' : 'booking';
        return { kind, ...b, alarms: alarmsFor(bill ? 'pay' : 'meet', b.date, b.time, { now: at, alarm }), untilDone: !!bill };
      });
      if (!found.length && !isBulk(mail.headers) && !isAuto(mail.headers)) { const s = suggestionOf(mail, { now: at, locale: dateLocale(), alarm }); if (s) found = [s]; }
    }
    if (!found.length) return [];
    const have = new Set([...store.list().map((d) => sameThing(d.summary, d.date)), ...state.suggestions.map((s) => sameThing(s.summary, s.date))]);
    const from = store.list().some((d) => d.messageId === link);
    found = from ? [] : found.slice(0, 6).filter((s) => !have.has(sameThing(s.summary, s.date))).map((s) => ({ id: newId(), ...s, from: String(mail.from || '').slice(0, 200), messageId: link }));
    state.suggested = [...state.suggested, mid].slice(-500);
    if (found.length) setSuggestions([...suggestions(), ...found]);
    return found;
  }

  function notifyFresh(fresh) {
    if (!fresh.length || !ad.notify) return;
    const first = fresh[0];
    try { ad.notify(fresh.length > 1 ? tr('{n} reminders', { n: fresh.length }) : first.summary || APP_NAME, fresh.length > 1 ? fresh.map((a) => a.summary).join(', ') : APP_NAME); } catch (e) { /* optional */ }
  }
  // the alarm window was closed by the user (its own close button): what is due shows again with the next new alarm
  function alarmClosed() { alarmOpen = false; shownKeys = new Set(); }
  function quickRow(q) {
    return { key: `quick|${q.id}|${q.at}`, uid: `quick|${q.id}`, quick: true, kind: 'event', summary: q.text || 'Quick alarm', notes: q.notes || '',
      location: '', start: q.at, end: q.at, at: q.at, date: dayKey(q.at), time: timeKey(q.at), allDay: false, important: false, categories: [] };
  }
  function armQuickTimer(at) {
    T.clear(timers.quick);
    const ahead = state.quickAlarms.map((q) => q.at).filter((t) => t > at);
    if (ahead.length) timers.quick = T.set(checkAlarms, Math.min(Math.min(...ahead) - at + 50, 6 * HOUR));
  }
  function removeQuick(key) {
    const [kind, id] = String(key).split('|');
    if (kind !== 'quick') return false;
    state.quickAlarms = state.quickAlarms.filter((q) => q.id !== id);
    for (const k of Object.keys(state.snoozed)) if (k.startsWith(`quick|${id}|`)) delete state.snoozed[k];
    return true;
  }
  function suspendedUntil(at = now()) {
    const s = state.suspend;
    if (!s) return null;
    if (s.until && s.until <= at) { state.suspend = null; saveState(); return null; }
    return { since: s.since, until: s.until || null };
  }
  function armResume(at) {
    T.clear(timers.resume);
    const s = state.suspend;
    if (s && s.until) timers.resume = T.set(() => { checkAlarms(); refreshTrayMenu(); broadcast('settings:changed', state.settings); }, Math.min(s.until - at + 50, 6 * HOUR));
  }
  function setSuspend(until) {
    if (until === 0) state.suspend = null; else state.suspend = { since: now(), until: until || null };
    saveState(true);
    checkAlarms();
    refreshTrayMenu();
    broadcast('settings:changed', state.settings);
    return suspendedUntil();
  }
  function armSnoozeTimer(at) {
    T.clear(timers.snooze);
    const ahead = Object.values(state.snoozed).map((s) => s.until).filter((u) => u > at);
    if (ahead.length) timers.snooze = T.set(checkAlarms, Math.min(Math.min(...ahead) - at + 50, 6 * HOUR));
  }
  function findAlarm(key) { return currentAlarms.find((a) => a.key === key) || (state.snoozed[key] && state.snoozed[key].alarm) || null; }
  function snooze(key, seconds) {
    if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 1 || seconds > 999 * 3600) return false;
    if (typeof key !== 'string' || !key) return false;
    snoozeAlarm(state, key, findAlarm(key) || { ...keyParts(key), key, summary: '' }, now() + seconds * 1000);
    shownKeys.delete(key);
    saveState(true);
    checkAlarms();
    return true;
  }
  function dismiss(key) {
    if (removeQuick(key)) { saveState(true); checkAlarms(); return true; }
    dismissAlarm(state, key, findAlarm(key), now());
    saveState(true);
    checkAlarms();
    return true;
  }

  // ------------------------------------------------------------ the pop-up (today's and upcoming reminders)
  function sliderData(at = now()) {
    const { today: t, upcoming } = todayAndUpcoming(at);
    const show = state.settings.sliderShow;
    return { today: show === 'upcoming' ? [] : t.slice(0, 30), upcoming: show === 'today' ? [] : upcoming.slice(0, 30), settings: state.settings };
  }
  function showSlider(force) {
    if (!force && (!state.settings.sliderEnabled || suspendedUntil())) return;
    const data = sliderData();
    if (!force && !data.today.length && !data.upcoming.length) return;
    ad.windows.slider.show(state.settings.sliderCorner || 'br');
    send('slider', 'slider:update', data);
  }
  function armSlider() {
    T.stop(timers.slider);
    const every = Number(state.settings.sliderEvery) || 0;
    if (state.settings.sliderEnabled && every > 0) timers.slider = T.every(() => showSlider(false), every * 60000);
  }

  // ------------------------------------------------------------ backups
  // one file with everything: reminders and list items, archived ones with their marks, and the settings (0.9.8)
  function combinedText() {
    const combo = new Store(store.toString());
    if (archive.count()) combo.import(archive.toString());
    addSettings(combo, state, DEFAULT_SETTINGS);
    return combo.toString();
  }
  // The settings from a backup. The language is left to the page, which sets it last: the windows load afresh for it.
  async function takeSettings({ settings, ticks }) {
    const { language, subscriptions, ...rest } = settings;
    if (ticks) state.subsDone = ticks;
    setSettings(rest);
    if (subscriptions) await subs.replaceAll(subscriptions);
    return language != null && language !== (state.settings.language || '') ? language : null;
  }
  function backupNow() {
    const file = `${BACKUP_DIR}manual-${stamp()}.ics`;
    put(file, combinedText());
    return file;
  }
  const baseName = (f) => String(f).replace(/^.*\//, '');
  async function textOf(file) {
    if (uploads.has(file)) return uploads.get(file).text;
    const text = await read(file);
    if (text == null) throw new Error(`${baseName(file)} was not found.`);
    return text;
  }
  async function describeBackup(file) {
    const name = uploads.has(file) ? uploads.get(file).name : baseName(file);
    const text = await textOf(file);
    const st = index.get(file) || { size: text.length, mtime: (uploads.get(file) || {}).mtime || now() };
    let items = 0; let archived = 0; let error = null; let settings = false;
    try { const s = new Store(text); settings = !!readSettings(s, DEFAULT_SETTINGS); for (const d of s.list()) { if (d.archivedAt) archived++; else items++; } } catch (e) { error = e.message; }
    const kind = /^manual-/.test(name) ? 'Backup made by you' : /^before-restore-/.test(name) ? 'Saved before a restore'
      : /^before-import-/.test(name) ? 'Saved before an import replaced everything' : /^archive-before-list-/.test(name) ? 'The archive, before it became a list' : /^archive-/.test(name) ? 'Daily backup of the archive (earlier version)'
        : /^reminders-/.test(name) ? 'Daily backup' : 'Backup';
    return { name, path: file, modified: st.mtime, size: st.size, items, archived, settings, kind, error };
  }
  async function listBackups() {
    const names = [...index.keys()].filter((f) => f.startsWith(BACKUP_DIR) && /\.ics$/i.test(f));
    const out = [];
    for (const n of names) out.push(await describeBackup(n));
    return out.sort((a, b) => b.modified - a.modified);
  }
  // opts.settings: the settings in it too
  async function restoreBackup(file, opts = {}) {
    const text = await textOf(file);
    const incoming = new Store(text);
    const saved = opts.settings ? readSettings(incoming, DEFAULT_SETTINGS) : null;
    const name = uploads.has(file) ? uploads.get(file).name : baseName(file);
    const all = incoming.list();
    const live = all.filter((d) => !d.archivedAt).map((d) => d.uid);
    const arch = all.filter((d) => d.archivedAt).map((d) => d.uid);
    const isArchiveFile = /^archive-/.test(name);
    const replaceMain = !isArchiveFile;
    const replaceArchive = isArchiveFile || arch.length > 0 || /^(manual|before-restore)-/.test(name);
    if (replaceArchive && archiveBroken) throw new Error('The archive file could not be read, so it cannot be replaced.');
    const safety = `${BACKUP_DIR}before-restore-${stamp()}.ics`;
    put(safety, combinedText());
    if (replaceMain) {
      const next = new Store('');
      for (const uid of live) next.insert(incoming.extract(uid), null);
      store = next;
      loadError = null;
      put(DATA_FILE, store.toString());
    }
    if (replaceArchive) {
      const next = new Store('');
      for (const uid of (isArchiveFile ? [...arch, ...live] : arch)) next.insert(incoming.extract(uid), null);
      archive = next;
      put(ARCHIVE_FILE, archive.toString());
    }
    const language = saved ? await takeSettings(saved) : null;
    history.clear(); // the copy saved first is the way back
    const moved = archiveToList();
    if (moved) broadcast('settings:changed', state.settings);
    broadcast('data:changed');
    updateTray();
    checkAlarms();
    return { items: store.count(), moved, list: ARCHIVE_LIST, safety: baseName(safety), language };
  }

  // ------------------------------------------------------------ import: files the page picked, kept here by token
  // A page has no file paths: it reads the files the person picked and hands their text over ('upload'); the token
  // it gets back stands in for a path in ics:preview, ics:importPaths, backup:describe and backup:restore.
  const uploads = new Map(); // token → {name, text, mtime}
  let uploadN = 0;
  function upload(files) {
    if (uploads.size > 50) uploads.clear();
    return [].concat(files || []).map((f) => {
      const token = `upload:${++uploadN}/${baseName(f.name || 'file.ics')}`;
      uploads.set(token, { name: baseName(f.name || 'file.ics'), text: String(f.text || ''), mtime: Number(f.mtime) || now() });
      return token;
    });
  }
  // The add-on kept the names of its custom to-do lists in the profile's prefs.js; a prefs.js picked together with
  // the reminderfox.ics brings them in (on the desktop the file next to the profile folder is read instead).
  const isPrefs = (name) => /(^|\/)prefs\.js$/i.test(name);
  function addonListsFrom(text) {
    const m = /user_pref\(\s*"extensions\.reminderFox\.todoLists"\s*,\s*("(?:[^"\\]|\\.)*")\s*\)/i.exec(String(text || ''));
    if (!m) return [];
    let v = '';
    try { v = JSON.parse(m[1]); } catch (e) { return []; }
    return v.split(',').map((s) => s.trim()).filter((s) => s && !/[:]/.test(s) && s !== "To-Do's");
  }
  function addLists(names) {
    const known = new Set(orderedLists().map((l) => l.toLowerCase()));
    const mine = state.settings.lists.slice();
    const added = [];
    for (const n of names) {
      if (known.has(n.toLowerCase())) { if (!mine.some((l) => l.toLowerCase() === n.toLowerCase())) mine.push(n); continue; }
      known.add(n.toLowerCase()); mine.push(n); added.push(n);
    }
    state.settings.lists = mine;
    return added;
  }
  function uploaded(tokens) {
    const all = [].concat(tokens || []).map((t) => { const u = uploads.get(t); if (!u) throw new Error('That file is no longer available. Please choose it again.'); return u; });
    return { ics: all.filter((u) => !isPrefs(u.name)), prefs: all.filter((u) => isPrefs(u.name)) };
  }
  function importFiles(tokens, opts = {}) {
    const { ics, prefs } = uploaded(tokens);
    const total = { added: 0, updated: 0, skipped: 0, duplicates: 0, lists: [], replaced: null };
    for (const f of ics) new Store(f.text); // every file must be a calendar before anything changes
    if (opts.mode === 'replace') {
      const safety = `${BACKUP_DIR}before-import-${stamp()}.ics`;
      put(safety, combinedText());
      total.replaced = { count: store.count(), safety: baseName(safety) };
      store = new Store('');
      loadError = null;
    }
    for (const f of ics) {
      const r = store.import(f.text, { duplicates: opts.mode === 'replace' ? 'import' : opts.duplicates, category: opts.category });
      total.added += r.added; total.updated += r.updated; total.skipped += r.skipped; total.duplicates += r.duplicates || 0;
    }
    for (const p of prefs) total.lists.push(...addLists(addonListsFrom(p.text)));
    if (total.lists.length) { saveState(true); broadcast('settings:changed', state.settings); }
    if (opts.category && !state.settings.categories.includes(String(opts.category).trim())) { state.settings.categories.push(String(opts.category).trim()); saveState(true); }
    if (total.added || total.updated || total.lists.length || total.replaced) changed(); else broadcast('data:changed');
    return total;
  }
  function previewFiles(tokens) {
    const { ics } = uploaded(tokens);
    const out = { files: ics.map((f) => f.name), events: 0, todos: 0, existing: 0, duplicates: 0, current: store.count() };
    for (const f of ics) {
      const p = store.previewImport(f.text);
      out.events += p.events; out.todos += p.todos; out.existing += p.existing; out.duplicates += p.duplicates;
    }
    return out;
  }

  // ------------------------------------------------------------ settings
  function setSettings(patch) {
    if (patch && 'closeToTray' in patch) patch = { ...patch, closeToTrayChosen: true };
    state.settings = { ...state.settings, ...(patch || {}) };
    delete state.settings.snoozeMinutes;
    saveState(true);
    if (patch && Object.keys(patch).some((k) => k.startsWith('slider'))) armSlider();
    if (patch && Object.keys(patch).some((k) => /Label$|tooltipUpcoming|upcomingDays|timeFormat/.test(k))) updateTray();
    if (patch && 'soundFile' in patch && !patch.soundFile) soundCache = null;
    broadcast('settings:changed', state.settings);
    send('alarm', 'alarms:update', { alarms: currentAlarms, settings: state.settings });
    if (ad.onSettings) { try { ad.onSettings(state.settings, patch || {}); } catch (e) { console.error('settings hook', e); } }
    if (patch && 'language' in patch) {
      T.set(async () => { await loadLanguage(); refreshTrayMenu(); lastTip = ''; updateTray(); broadcast('host:reload'); }, 50);
    }
    return state.settings;
  }
  let soundCache = null;
  async function soundData() {
    const f = state.settings.soundFile;
    if (!f || state.settings.alarmTone !== 'file') return null;
    if (soundCache && soundCache.f === f) return soundCache.url;
    const url = await read(SOUND_FILE);
    if (url) soundCache = { f, url };
    return url || null;
  }
  // a sound the page read from a file the person picked: {name, dataUrl, size}
  function setSound(s) {
    const name = baseName((s && s.name) || '');
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (!SOUND_TYPES[ext]) throw new Error('Please choose a sound file (.mp3, .wav, .ogg, .m4a, .aac, .flac or .webm).');
    if (Number(s.size) > 10 * 1024 * 1024) throw new Error('That sound file is larger than 10 MB. Please choose a shorter one.');
    const url = String(s.dataUrl || '').replace(/^data:[^;,]*/, `data:${SOUND_TYPES[ext]}`);
    put(SOUND_FILE, url);
    soundCache = null;
    state.settings = { ...state.settings, soundFile: `alarm-sound.${ext}`, soundName: name, alarmTone: 'file' };
    saveState(true);
    broadcast('settings:changed', state.settings);
    return state.settings;
  }

  // ------------------------------------------------------------ the channels (as in src/preload.js)
  const exportName = (kind) => `${kind === 'event' ? 'reminders' : kind === 'todo' ? 'todos' : 'reminderfoxagain'}-${today()}.ics`;
  const H = {
    'data:range': (from, to, opts) => store.occurrences(from, to, opts || {}),
    'data:next': (from, opts) => store.nextOccurrences(from, opts || {}),
    'data:history': (before, opts) => {
      if (opts && opts.tickedOnly) return store.completedHistory(before);
      const days = state.settings.pastRepeatDays;
      const since = days === 'all' || days == null ? null : Number(before) - Math.max(1, Number(days) || 365) * DAY;
      return store.completedHistory(before, { since });
    },
    'data:all': () => store.list(),
    'data:get': (uid, occ) => (isSubUid(uid) ? subs.get(uid, occ) : store.get(uid, occ)),
    // opts.occ: it was one date of a repeating reminder that was edited; only: just that one is changed, else all of them
    'data:save': (dto, opts) => {
      if (dto && dto.uid) guardReadOnly(dto.uid);
      const occ = opts && dto && dto.uid ? opts.occ : null;
      const uid = occ == null ? store.upsert(dto) : opts.only ? store.upsertOne(dto, occ) : store.upsertAll(dto, occ);
      if (dto.suggestion) setSuggestions(suggestions().filter((s) => s.id !== dto.suggestion)); // it was edited and saved
      changed();
      return uid;
    },
    // the whole reminder with what was changed on one of its dates, not saved
    'data:series': (dto, occ) => { guardReadOnly(dto.uid); return store.seriesWith(dto, occ); },
    'data:delete': (uid, occ) => { guardReadOnly(uid); const r = store.remove(uid, occ); changed(); return r; },
    'data:complete': (uid, done, occ) => { if (isSubUid(uid)) return subs.markDone(uid, done, occ); const r = store.setCompleted(uid, done, occ); changed(); return r; },
    // calendar subscriptions (read-only calendars from a web address)
    ...subscriptionChannels(subs, () => store, () => changed()),
    'data:meta': () => meta(),
    // the newest change that can be taken back, { id, what, title } (just: if it was the last thing done); and taking it
    // back (id: that one, when it can be)
    'undo:get': (just) => history.newest(!!just),
    'undo:run': (id) => {
      const u = history.undo(id);
      if (!u) return null;
      saveState(true);
      changed();
      if (u.names) broadcast('settings:changed', state.settings);
      return { what: u.what, title: u.title };
    },
    'open:url': (u) => { if (typeof u === 'string' && /^(https?:\/\/|mailto:)/i.test(u)) { ad.openUrl(u); return true; } return false; },
    'settings:set': (patch) => setSettings(patch),
    'rf:findOld': () => [], // an add-on can't look into other programs' profile folders: the person picks the file
    'upload': (files) => upload(files),
    'ics:preview': (files) => previewFiles(files),
    'ics:importPaths': (files, opts) => importFiles(files, opts || {}),
    'ics:importPath': (p) => importFiles([p]),
    // the text to save, for the page to offer as a download
    'ics:exportText': (opts) => {
      const kind = opts && opts.kind;
      return { name: exportName(kind), text: store.export(kind === 'event' || kind === 'todo' ? { kinds: [kind] } : {}) };
    },
    'data:text': () => ({ name: `reminders-${today()}.ics`, text: store.toString() }),
    'alarm:snooze': (key, seconds) => snooze(key, seconds),
    'alarm:dismiss': (key) => dismiss(key),
    'alarm:dismissAll': () => {
      const at = now();
      for (const a of currentAlarms) if (!removeQuick(a.key)) dismissAlarm(state, a.key, a, at);
      saveState(true);
      checkAlarms();
      return true;
    },
    'alarm:complete': (key) => {
      const { uid, start } = keyParts(key);
      if (uid === 'quick' || !(isSubUid(uid) ? subs.get(uid) : store.has(uid))) return dismiss(key);
      dismissAlarm(state, key, findAlarm(key), now());
      if (isSubUid(uid)) { subs.markDone(uid, true, start); saveState(true); checkAlarms(); return true; }
      store.setCompleted(uid, true, start);
      saveState(true);
      changed();
      return true;
    },
    'alarm:open': async (key) => {
      const { uid, start } = keyParts(key);
      await ad.windows.showMain();
      if (uid === 'quick') send('main', 'ui:quick'); else send('main', 'ui:edit', { uid, start: Number.isFinite(start) ? start : null });
      return true;
    },
    'alarm:hide': () => { ad.windows.alarm.hide(); return true; },
    'alarm:closed': () => { alarmClosed(); return true; },
    'alarm:state': () => ({ alarms: suspendedUntil() ? [] : currentAlarms, settings: state.settings }),
    // the Alarms view: ringing, snoozed and coming alarms; skipping one that is to come, and undoing that
    'alarms:list': (days) => ({ ...listAlarms({ store: ringing, state, current: currentAlarms, quickRow, at: now(), days }), suspended: suspendedUntil() }),
    'alarm:unskip': (key) => { delete state.dismissed[String(key)]; saveState(true); checkAlarms(); return true; },
    'quick:list': () => state.quickAlarms.slice().sort((a, b) => a.at - b.at),
    'quick:add': (q) => {
      const at = Number(q && q.at);
      if (!Number.isFinite(at) || at <= now() - 60000) throw new Error('Please choose a time in the future.');
      const item = { id: newId(), text: String((q && q.text) || '').trim() || 'Quick alarm', notes: String((q && q.notes) || ''), at };
      state.quickAlarms.push(item);
      saveState(true);
      checkAlarms();
      return item;
    },
    'quick:remove': (id) => { removeQuick(`quick|${id}`); saveState(true); checkAlarms(); return true; },
    'suspend:set': (until) => setSuspend(until),
    'suspend:get': () => suspendedUntil(),
    'sound:set': (s) => setSound(s),
    'sound:data': () => soundData(),
    'slider:state': () => sliderData(),
    'slider:show': () => { showSlider(true); return true; },
    'slider:close': () => { ad.windows.slider.close(); return true; },
    'slider:open': async (uid, start) => { await ad.windows.showMain(); send('main', 'ui:edit', { uid, start }); ad.windows.slider.close(); return true; },
    'badge:set': (trayUrl, overlayUrl, text, count) => { try { ad.badge(Number(count) || 0, text || ''); } catch (e) { /* optional */ } return true; },
    'data:moveToList': (uid, list) => { guardReadOnly(uid); const r = store.moveToList(uid, list); changed(); return r; },
    'data:duplicate': (uid, opts) => {
      if (isSubUid(uid)) { const u = store.upsert(subs.copyOf(uid)); changed(); return u; } // a subscription's item: your own copy
      const o = opts || {};
      if (o.list != null && /[,:]/.test(String(o.list))) throw new Error('A list name can\'t contain a comma or a colon.');
      const r = store.duplicate(uid, o);
      if (o.list != null) addLists([String(o.list).trim()].filter((l) => l && l !== "To-Do's"));
      changed();
      return r;
    },
    'data:order': (uids) => { store.setOrder(uids || []); changed(); return true; },
    'lists:rename': (from, to) => {
      if (from === ARCHIVE_LIST) throw new Error('The “Terminated or Suspended” list keeps archived items and can\'t be renamed.');
      to = String(to || '').trim();
      if (!to || /[,:]/.test(to)) throw new Error('A list name can\'t be empty or contain a comma or a colon.');
      const n = store.renameList(from, to) + archive.renameList(from, to);
      state.settings.lists = state.settings.lists.map((l) => (l === from ? to : l)).filter((l, i, a) => l !== "To-Do's" && a.indexOf(l) === i);
      saveState(true);
      try { saveArchive(); } catch (err) { /* archive unchanged */ }
      changed();
      broadcast('settings:changed', state.settings);
      return n;
    },
    'lists:remove': (name, opts) => {
      if (name === ARCHIVE_LIST) throw new Error('The “Terminated or Suspended” list keeps archived items and can\'t be removed.');
      const n = (opts && opts.deleteItems ? store.removeListItems(name) : store.renameList(name, "To-Do's")) + archive.renameList(name, "To-Do's");
      state.settings.lists = state.settings.lists.filter((l) => l !== name);
      saveState(true);
      try { saveArchive(); } catch (err) { /* archive unchanged */ }
      changed();
      broadcast('settings:changed', state.settings);
      return n;
    },
    'categories:rename': (from, to) => {
      to = String(to || '').trim();
      const n = store.renameCategory(from, to) + archive.renameCategory(from, to);
      state.settings.categories = [...new Set(state.settings.categories.map((c) => (c === from ? to : c)).filter(Boolean))];
      saveState(true);
      try { saveArchive(); } catch (err) { /* archive unchanged */ }
      changed();
      broadcast('settings:changed', state.settings);
      return n;
    },
    'backup:now': () => backupNow(),
    'backup:text': async (file) => ({ name: `ReminderFoxAgain-backup-${today()}.ics`, text: await textOf(file) }),
    'backup:list': () => listBackups(),
    'backup:describe': (file) => describeBackup(file),
    'backup:restore': (file, opts) => restoreBackup(file, opts || {}),
    'menu:click': (id) => menuClick(id),
    'host:t': (text, vars) => tr(String(text || ''), vars || {}),
    // ---- Thunderbird: emails, address books, invitations
    // an item as an email: subject, a plain-text body and the item as .ics
    'mail:item': (uid) => {
      const d = store.get(uid);
      if (!d) throw new Error('That item no longer exists.');
      return { subject: d.summary, body: itemText(d), ics: store.export({ uids: [d.uid] }), file: `${fileName(d.summary)}.ics` };
    },
    // an invitation to `emails` from `organizer` {email, name}: the item records them; the email is for the person to send
    'mail:invite': (uid, organizer, emails) => {
      if (!organizer || !organizer.email) throw new Error('Thunderbird has no email account to send the invitation from.');
      const r = store.invite(uid, organizer, emails);
      history.drop([uid]);
      changed();
      const d = store.get(uid);
      return { to: r.attendees, subject: tr('Invitation: {title}', { title: d.summary }), body: itemText(d), ics: r.text, file: 'invite.ics' };
    },
    // a reply to an invitation (the .ics of an incoming email): the answer is recorded and shown as a notification
    'mail:reply': (text) => {
      const r = store.applyReply(text);
      if (!r) return null;
      history.drop(r.map((x) => x.uid));
      changed();
      const word = { accepted: 'accepted', declined: 'declined', tentative: 'maybe' };
      for (const x of r) { try { ad.notify(`${x.name}: ${tr(word[x.status] || x.status)}`, x.summary); } catch (e) { /* optional */ } }
      return r;
    },
    // the emails that items came from: open ones (to tag) and done ones (to untag)
    'mail:linked': () => {
      const open = new Set(); const done = new Set();
      for (const d of store.list()) if (d.messageId) (d.completed ? done : open).add(d.messageId);
      for (const m of open) done.delete(m);
      return { open: [...open], done: [...done] };
    },
    // birthdays from address-book contacts [{id, vcard}]: one yearly reminder per contact with a birthday, kept in step;
    // with `all`, reminders of contacts no longer there (or without a birthday) are removed
    'contacts:sync': (contacts, all) => syncBirthdays(contacts || [], !!all),
    // an email {subject, date (ms), body, calendars, data}: what the editor opens with (ui:new): its subject, date, time
    // and place. When it brings calendar files, or booking details for programs (0.9.9), those say it exactly: one
    // booking fills the editor in; an invitation, or several bookings, are asked about first (`found`, ui:found).
    'mail:reminder': (mail, kind) => {
      const r = reminderFromEmail(mail, { now: now(), locale: dateLocale() });
      // the email's Message-ID, kept as ReminderFox kept it ("<…>"), so the item can open its email later
      const mid = String((mail && mail.messageId) || '').trim().replace(/^<|>$/g, '');
      const fromText = { kind: kind === 'todo' ? 'todo' : 'event', date: r.date, prefill: { summary: r.summary, time: r.time, location: r.location, ...(r.weekday ? { weekday: r.weekday } : {}), ...(mid ? { messageId: `<${mid}>` } : {}) }, found: r.found };
      const link = mid ? { messageId: `<${mid}>` } : {};
      const events = invitations((mail && mail.calendars) || []);
      const booked = events.length ? [] : bookingsOf((mail && mail.data) || [], { now: now(), tr, time: fmtTime });
      const asForm = (b) => ({ kind: fromText.kind, date: b.date, prefill: { summary: b.summary, time: b.time, location: b.location, endDate: b.endDate, endTime: b.endTime, notes: b.notes, url: b.url, ...link }, found: b.summary });
      if (kind === 'todo') { // an item in the list being shown: filled in from the first of them
        const e = events.find((x) => ['new', 'changed', 'same'].includes(x.state));
        if (e) return asForm({ summary: e.title, date: dayKey(e.start || now()), time: e.allDay || !e.start ? null : timeKey(e.start), location: e.location });
        return booked.length ? asForm(booked[0]) : fromText;
      }
      if (events.length) return { ...fromText, ask: keepFound({ calendars: mail.calendars, ...link }, 'calendar', events) };
      if (booked.length === 1) return asForm(booked[0]);
      if (booked.length) return { ...fromText, ask: keepFound({ booked, ...link }, 'bookings', booked.map((b, i) => ({ uid: String(i), title: b.summary, state: 'new', start: b.start, end: null, allDay: !b.time, endDate: b.endDate, repeatText: '', location: b.location, organizer: '' }))) };
      return fromText;
    },
    // ---- suggestions from new email (0.9.10)
    'mail:suggest': (mail) => suggest(mail || {}).length,
    'sug:list': () => suggestions().map(({ ics: _ics, ...s }) => s),
    // added as it is → its uid (s: what the page showed, for Undo's title)
    'sug:take': (id) => {
      const s = suggestions().find((x) => x.id === String(id));
      if (!s) throw new Error('This is no longer available. Open it from the email again.');
      let uid;
      if (s.ics) uid = [].concat(...Object.values(applyInvitation(store, s.ics, [s.uid], { alarmMinutes: usualAlarm(), messageId: s.messageId })))[0];
      else {
        uid = store.upsert({ kind: 'event', summary: s.summary, date: s.date, time: s.time, allDay: !s.time, endDate: s.endDate || null, endTime: s.endTime || null, location: s.location || '', notes: s.notes || '', url: s.url || '',
          alarms: s.alarms || [], untilDone: !!s.untilDone, messageId: s.messageId });
      }
      takeAway(s);
      changed();
      return uid;
    },
    'sug:drop': (ids) => { for (const id of [].concat(ids || []).map(String)) { const s = suggestions().find((x) => x.id === id); if (s) takeAway(s); } return true; },
    'sug:back': (id) => { const s = dealtWith.get(String(id)); if (s && dealtWith.delete(s.id)) setSuggestions([...suggestions(), s]); return !!s; },
    // ---- "Remind me if nobody replies" (0.9.10). mail: { subject, to: [addresses], names, date, messageId }
    // after sending: the reminder is made at once, for so many days from now
    'mail:waitFor': (mail, days) => {
      const p = waitFor(mail, days);
      const uid = store.upsert({ kind: 'event', allDay: true, date: p.date, ...p.prefill });
      changed();
      const [y, m, d] = p.date.split('-').map(Number);
      try { ad.notify(tr('You will be reminded on {date} if nobody replies.', { date: new Date(y, m - 1, d).toLocaleDateString(dateLocale(), { weekday: 'long', month: 'long', day: 'numeric' }) }), mail.subject || ''); } catch (e) { /* optional */ }
      return uid;
    },
    // for one sent before: what the editor opens with
    'mail:wait': (mail) => waitFor(mail, 3),
    'mail:waiting': () => store.waiting(),
    // new email: is it an answer that is waited for? → the reminders that are done with it
    'mail:answer': (m) => answered(store.waiting().filter((w) => isAnswer(w, m)).map((w) => w.uid)),
    // what was picked of it (uids): → { added, changed, removed } (uids)
    'mail:take': (token, uids) => {
      const f = foundInMail.get(String(token));
      if (!f) throw new Error('This is no longer available. Open it from the email again.');
      const want = new Set((uids || []).map(String));
      const alarmMinutes = state.settings.defaultAlarm == null || state.settings.defaultAlarm === '' ? null : Number(state.settings.defaultAlarm);
      const out = { added: [], changed: [], removed: [] };
      for (const text of f.calendars || []) { const r = applyInvitation(store, text, [...want], { alarmMinutes, messageId: f.messageId }); for (const k of Object.keys(out)) out[k].push(...r[k]); }
      for (const [i, b] of (f.booked || []).entries()) {
        if (!want.has(String(i))) continue;
        out.added.push(store.upsert({ kind: 'event', summary: b.summary, date: b.date, time: b.time, allDay: !b.time, endDate: b.endDate, endTime: b.endTime, location: b.location, notes: b.notes, url: b.url,
          alarms: alarmMinutes == null ? [] : [{ minutes: b.time ? alarmMinutes : -540 }], ...(f.messageId ? { messageId: f.messageId } : {}) }));
      }
      foundInMail.delete(String(token));
      if (out.added.length || out.changed.length || out.removed.length) changed();
      return out;
    },
    // new mail with a calendar file: is it about something that is here, changed or cancelled by its organizer? → the
    // notification { title, body }, or null (a new invitation is Thunderbird's to show, and yours to add)
    'mail:incoming': (texts) => {
      const e = invitations(texts || []).find((x) => ['changed', 'cancel', 'cancelDate'].includes(x.state));
      if (!e) return null;
      const s = store.get(e.uid);
      return { title: tr(e.state === 'changed' ? 'Changed by its organizer: {title}' : 'Cancelled by its organizer: {title}', { title: (s && s.summary) || e.title }), body: tr('Click here to see it and update your reminders.') };
    },
    'mail:invitation': (texts, messageId) => { const events = invitations(texts || []); return events.length ? { kind: 'event', prefill: null, ask: keepFound({ calendars: texts, messageId: messageId || '' }, 'calendar', events) } : null; },
    // open the email an item came from (its Message-ID), where the host can
    'mail:open': async (messageId) => {
      const mid = String(messageId || '').trim();
      if (!mid || !ad.openEmail) throw new Error('This item has no email to open.');
      await ad.openEmail(mid);
      return true;
    },
    'host:i18n': () => i18nInfo(),
  };
  // ------------------------------------------------------------ helpers for the Thunderbird channels
  // the events of an email's calendar files; the same file is often there twice
  function invitations(texts) {
    const out = new Map();
    for (const x of texts.slice(0, 10)) for (const e of readInvitation(store, x)) if (!out.has(e.uid)) out.set(e.uid, e);
    return [...out.values()];
  }
  function waitFor(mail, days) {
    const mid = String((mail && mail.messageId) || '').trim().replace(/^<|>$/g, '');
    const sent = Number(mail && mail.date) || now();
    const [y, m, d] = dayKey(sent).split('-').map(Number);
    let date = dayKey(new Date(y, m - 1, d + days));
    if (date <= today()) { const t = new Date(now()); date = dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)); }
    const names = [].concat((mail && (mail.names || mail.to)) || []).slice(0, 5).join(', ');
    const subject = String((mail && mail.subject) || '').trim();
    return { kind: 'event', date, prefill: { summary: tr('Waiting for a reply: {subject}', { subject: subject || tr('(no description)') }), notes: names ? tr('Sent to {names}', { names }) : '', alarms: [{ minutes: -540 }],
      ...(mid ? { messageId: `<${mid}>` } : {}), waiting: { to: (mail && mail.to) || [], since: sent, subject } } };
  }
  // what an email brought, until the person has picked from it (the last few)
  const foundInMail = new Map(); let foundNo = 0;
  function keepFound(what, from, events) {
    const token = String(++foundNo);
    foundInMail.set(token, what);
    if (foundInMail.size > 5) foundInMail.delete(foundInMail.keys().next().value);
    return { token, from, events };
  }
  function itemText(d) {
    const loc = dateLocale();
    const lines = [d.summary];
    if (d.date) {
      const [y, m, dd] = d.date.split('-').map(Number);
      const [hh, mi] = (d.time || '0:0').split(':').map(Number);
      const when = new Date(y, m - 1, dd, hh, mi);
      lines.push(d.time && !d.allDay ? when.toLocaleString(loc, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
        : when.toLocaleDateString(loc, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }));
    }
    if (d.repeatText) lines.push(d.repeatText);
    if (d.location) lines.push(d.location);
    if (d.notes) lines.push('', d.notes);
    return lines.join('\n');
  }
  const fileName = (s) => (String(s || 'reminder').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 60) || 'reminder');
  // a contact's name and birthday from its vCard (FN, else N; BDAY as 19600315, 1960-03-15, --0315 or --03-15)
  function birthdayOf(vcard) {
    const text = String(vcard || '').replace(/\r?\n[ \t]/g, '');
    const val = (name) => { const m = new RegExp(`^${name}(?:;[^:\\r\\n]*)?:(.*)$`, 'im').exec(text); return m ? m[1].trim() : ''; };
    const un = (v) => v.replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim();
    let name = un(val('FN'));
    if (!name) { const n = val('N').split(';').map(un); name = [n[1], n[0]].filter(Boolean).join(' '); }
    const b = val('BDAY');
    let m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(b);
    let y = null; let mo; let d;
    if (m) { y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]); } else if ((m = /^--(\d{2})-?(\d{2})/.exec(b))) { mo = Number(m[1]); d = Number(m[2]); } else return null;
    if (!name || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    if (y && (y < 1800 || y > new Date(now()).getFullYear())) y = null;
    return { name, year: y, date: `${y || 2000}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
  }
  const contactUid = (id) => `contact-${String(id).replace(/[^\w.-]/g, '_')}@reminderfoxagain`;
  function syncBirthdays(contacts, all) {
    const out = { added: 0, updated: 0, removed: 0 };
    const seen = new Set(); const other = [];
    for (const c of contacts) {
      const b = birthdayOf(c.vcard);
      if (!b) continue;
      const uid = contactUid(c.id);
      seen.add(uid);
      // the age shows in the title, as ReminderFox did: "Olivia Martin's birthday <1990>"
      const summary = tr("{name}'s birthday", { name: b.name }) + (b.year ? ` <${b.year}>` : '');
      const old = store.get(uid);
      if (old && old.summary === summary && old.date === b.date) continue;
      store.upsert({ ...(old || {}), uid, kind: 'event', summary, date: b.date, allDay: true, time: null, endDate: null, endTime: null,
        repeat: { freq: 'YEARLY', interval: 1, end: 'never' }, categories: old ? old.categories : [tr('Birthday')], alarm: old ? old.alarm : null });
      if (old) out.updated++; else out.added++;
      other.push(uid);
    }
    // (address books without a single contact are ones that weren't read: nothing is removed for that)
    if (all && contacts.length) for (const d of store.list()) if (/^contact-.*@reminderfoxagain$/.test(d.uid) && !seen.has(d.uid)) { store.remove(d.uid); out.removed++; other.push(d.uid); }
    history.drop(other);
    if (out.added || out.updated || out.removed) changed();
    return out;
  }
  function newId() {
    const c = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Math.random().toString(16).slice(2)}0000000`;
    return c.replace(/-/g, '').slice(0, 8);
  }
  async function call(ch, args) {
    const fn = H[ch];
    if (!fn) throw new Error(`Unknown channel ${ch}`);
    if (closed && !WHILE_CLOSED.has(ch)) throw new Error(closed);
    return history.run(ch, args || [], () => fn(...(args || [])));
  }

  // ------------------------------------------------------------ start
  const MAIN_FILES = [STATE_FILE, DATA_FILE, ARCHIVE_FILE];
  // reads the files and starts from them; rejects, with nothing changed, when the storage can't be read just now
  async function openAll() {
    const list = await ad.files.list();
    const texts = {};
    const copied = [];
    const got = await openFiles({
      Store,
      files: {
        list: async () => list,
        read: async (n) => { const t = await ad.files.read(n); if (MAIN_FILES.includes(n)) texts[n] = t; return t; },
        copy: async (from, to) => { copied.push([to, texts[from]]); },
      },
    });
    index.clear();
    for (const f of list) index.set(f.name, { size: f.size, mtime: f.mtime });
    Object.assign(disk, texts);
    closed = null;
    for (const [name, text] of copied) put(name, text);
    // a damaged file isn't worth a daily copy
    if (got.stateBad) disk[STATE_FILE] = null;
    if (got.storeBad) disk[DATA_FILE] = null;
    upgradeState(got.state);
    await loadLanguage();
    store = got.store; archive = got.archive; archiveBroken = got.archiveBroken;
    const when = (ms) => `${new Date(ms).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })}, ${fmtTime(ms)}`;
    loadError = got.notes.length ? noteTexts(got.notes, tr, when).join('\n\n') : null;
    loadFiles = got.notes.map((n) => n.file);
    if (got.recovered.store) put(DATA_FILE, store.toString());
    if (upgradeKeys(state, store) || got.stateBad) saveState(true);
    try { archiveMoved = archiveToList(); } catch (e) { console.error('archive to list', e.message); }
    await subs.load();
    subs.refresh().catch((e) => console.error('subscriptions', e && e.message));
    refreshTrayMenu();
    checkAlarms();
    if (ad.onSettings) { try { ad.onSettings(state.settings, null); } catch (e) { console.error('settings hook', e); } }
    armSlider();
    T.set(() => showSlider(false), 8000);
    if (loadError) { // not only in a window that may not be open
      try { ad.notify(APP_NAME, loadError.replace(/\s+/g, ' ')); } catch (e) { /* optional */ }
      Promise.resolve(ad.windows.showMain()).catch(() => { /* shown when the window is opened */ });
    }
  }
  async function start() {
    timers.check = T.every(checkAlarms, 15000);
    for (let i = 0; ; i++) {
      try { await openAll(); return; } catch (e) {
        console.error('open', e && e.message);
        if (i < OPEN_WAITS.length) { await new Promise((r) => T.set(r, OPEN_WAITS[i])); continue; }
      }
      break;
    }
    // Still not: the window says so, nothing can be changed (an empty list saved now would replace the real one), and it
    // is tried again until it works; then the pages load afresh.
    closed = 'closed';
    upgradeState(null);
    await loadLanguage();
    closed = tr('Your reminders could not be opened just now. ReminderFoxAgain keeps trying, and nothing has been changed. If this message stays, restart {app}.', { app: ad.appName || (ad.platform === 'thunderbird' ? 'Thunderbird' : APP_NAME) });
    refreshTrayMenu();
    const again = () => { openAll().then(() => broadcast('host:reload'), (e) => { console.error('open', e && e.message); T.set(again, TRY_AGAIN); }); };
    T.set(again, TRY_AGAIN);
  }

  return {
    start, call, i18nInfo, checkAlarms, alarmClosed, flush, menuClick,
    // for tests
    _state: () => state, _store: () => store,
  };
}

module.exports = { createHost, DEFAULT_SETTINGS, mail: { answers, isAuto } };
