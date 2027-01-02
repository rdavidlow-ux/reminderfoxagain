# ReminderFoxAgain 0.9.10 — Developer's Guide

Jan 1, 2027 · David

This guide is the reference for working on the ReminderFoxAgain 0.9.10 code. ReminderFoxAgain ships as a Thunderbird add-on (the main platform) and as an Electron desktop app; both run the same pages in `src/ui` and the same modules in `src/core`. This guide covers the add-on's host, the Store's data API, the desktop main process, every `window.rf` call, the renderer components and the test tools. The Technical System Design document explains why things are built this way; this guide says how to change them.

## 1. Setup and layout

You need Node.js 22. The runtime dependency is `ical.js` 2.2.1; the dev dependencies are Electron 44.13.3 and `@electron/packager` 20.3.1. The UI checks need Xvfb, and the installer tests need PowerShell 7 (`pwsh`).

```
npm ci
npm test                       # unit tests (node:test)
RF_DATA_DIR=/tmp/rf npm start  # run with a throw-away data folder
node tools/sample-data.js /tmp/rf basic   # or: bills
./build.sh                     # Windows x64 release in dist/release/
./build-thunderbird.sh         # the add-on: dist/release-thunderbird/ReminderFoxAgain-<ver>-thunderbird.xpi
```

### The Thunderbird add-on

| Path | What it is |
| --- | --- |
| `src/host/core.js` | The host core: data, backups, settings, alarms, quick alarms, suspend, pop-up data, import and export, subscriptions, and every `window.rf` channel. It takes an adapter ({storage, timers, windows, notify, files, fetch, …}) and has no Electron or Node imports. |
| `src/host/maildate.js` | Finds the date, time and place in an email (tested in `test/maildate.test.js`). |
| `src/host/invites.js`, `src/host/bookings.js` | Calendar files and booking details (schema.org) that come with an email (0.9.9, tested in `test/mailcal.test.js`). |
| `src/host/suggest.js` | What a new email suggests (`suggestionOf`), by rules and with the words of every language (`WORDS`), and whether an email is the answer that is waited for (`isAnswer`) (0.9.10, tested in `test/suggest.test.js` and `test/mail-suggest.test.js`). |
| `src/host/datafile.js`, `src/core/merge.js` | Desktop only: the reminders file while other programs may change it (0.9.9, tested in `test/outside.test.js`). |
| `thunderbird/background.js` | The adapter: runs the core in the background page and wires Thunderbird's APIs (storage.local, tabs, windows, browserAction, menus, notifications, commands, permissions, messages, compose, addressBooks, accounts). |
| `thunderbird/bridge.js` | `window.rf` in each page, as runtime messages to the background page; file pickers and downloads run in the page. |
| `thunderbird/tb.js`, `tb.css` | The add-on's overlay on the shared pages: hidden desktop settings, the welcome page's ReminderFox import instructions, Settings → General's tags, suggestions and birthdays, the Invite people dialog, the suggestion cards (0.9.10). |
| `thunderbird/shortcuts.json` | The Alt+Shift commands and the key each presses in the page. |
| `thunderbird/build.js` | Bundles `host.js`, copies `src/ui` with the bridge, writes `manifest.json` (author David Low, permissions, optional_permissions `*://*/*` for subscriptions and .ics links, commands, compose_action) and zips a deterministic .xpi. |

To try a change without installing: build, then in Thunderbird Tools → Developer Tools → Debug Add-ons → Load Temporary Add-on… → `dist/thunderbird/manifest.json`. A new `window.rf` call is added in three places: the desktop `src/main.js` (ipcMain.handle) and `src/preload.js`, and the host core's channel table; `bridge.js` forwards every channel by name. Desktop-only settings are hidden in the add-on by `tb.css`; a feature that needs email is shown only when the host says it is Thunderbird (`document.documentElement.dataset.host`).

Shared modules used by both hosts:

- `src/core/store.js`: the reminders and lists (section 2).
- `src/core/zones.js` (0.9.7): time zones by name, for files that name a zone without describing it. `zoneName(id)` gives the usual name (or null), `namedZone(id)` an `ICAL.Timezone` that takes its clock changes from `Intl`, and `zoneText(id, name, fromYear)` the VTIMEZONE for files that other programs read.
- `src/core/alarmlist.js`: what is ringing now (`dueAlarms`), answering it (`dismissAlarm`, `snoozeAlarm`), the Alarms view (`listAlarms`) and the alarm keys (`alarmKey`, `keyParts`, `upgradeKeys`, `keepDismissed`).
- `src/core/startup.js` (0.9.6): opening the files at the start, damaged ones included (`openFiles`), and what the person is told about them (`noteTexts`).
- `src/core/subscriptions.js`: `createSubscriptions`, `subscriptionChannels`, `guardReadOnly`, `isSubUid`, `cleanSubscription`.
- `src/core/undo.js` (0.9.8): `createUndo({getStore, getState, titleOf})` gives `run(channel, args, fn)`, `undo(id)`, `newest(now)`, `drop(uids)` and `clear()` (section 3, Undo).
- `src/core/settingsfile.js` (0.9.8): the settings in a backup, `addSettings(store, state, defaults)` and `readSettings(store, defaults)`. A new setting goes into backups by itself, as its default says what kind it is; one that belongs to a single computer goes into `STAYS_HERE`, and a list or an object needs a check in `LISTS`.

`src/host/diskfiles.js` (0.9.6) is the desktop app's own: `writeAtomic`, `readOrNull` and `folderFiles`, the data folder as `openFiles` wants it. A new shared module also has to be named in `thunderbird/build.js` (`MODULES`), which bundles `host.js`.

### macOS and Linux builds (0.9.0)

Both build on Linux and give the same SHA-256 hashes on every run.

```sh
./build-linux.sh   # dist/release-linux/: .tar.gz and .deb for x64 and arm64 (ARCHS=x64 for one)
./build-macos.sh   # dist/release-macos/: one universal .zip (Apple silicon + Intel)
tools/test-linux-install.sh dist/release-linux/ReminderFoxAgain-0.9.10-linux-x64.tar.gz
python3 tools/check-macos-app.py dist/macos/universal/ReminderFoxAgain.app 0.9.10
```

- **Linux:** `build/linux/` holds `install.sh`, `uninstall.sh`, the menu entry, the icons and the .deb's `postinst`, `postrm` and AppArmor profile. The .deb installs to `/opt/ReminderFoxAgain`, links `/usr/bin/reminderfoxagain` and makes `chrome-sandbox` setuid root. The tarball installs per user under `~/.local`, and its launcher adds `--no-sandbox` only where unprivileged user namespaces are off.
- **macOS:** the packager builds arm64 and x64 apps. `build/macos/universal.mjs` joins them with `@electron/universal`, using `build/macos/lipo`, a small Python stand-in for Apple's `lipo`. `rcodesign` then signs the app ad hoc with `build/macos/entitlements.plist`. It isn't notarized, so users open it once with Open Anyway. `tools/check-macos-app.py` checks the result without a Mac: every Mach-O file is universal, every slice's page hashes match, the CodeResources seal holds, and the Info.plist keys are right.
- **Platform code:** `src/main.js` picks the tray icon (`trayTemplate.png` on macOS), the application menu (macOS only), start at login (Run key, Login Items or `~/.config/autostart`), the badge and alarm attention per system. `src/ui/i18n-dom.js` adapts the Windows wording and turns Ctrl+ into ⌘ on macOS before translating. `RF_FAKE_PLATFORM=darwin|linux|win32`, `RF_PRINT_MENU`, `RF_FAKE_TRAYLESS` and `RF_TEST_AUTOSTART` let `tools/e2e.sh` check all three on Linux.

| Path | What it is |
| --- | --- |
| `src/core/store.js` | Data layer. No Electron, so it is unit-testable in plain Node |
| `src/main.js` | Electron main process |
| `src/preload.js` | The `window.rf` bridge |
| `src/ui/index.html`, `styles.css`, `themes.css` | Main window markup and styles. `styles.css` is the given base; all later CSS goes in `themes.css` |
| `src/ui/common.js` | Shared by every page: `window.RF` (dates, formatting, themes, snooze parsing, sound) |
| `src/ui/app.js` | Main window: tabs, lists, calendar, editor, import and export, keyboard |
| `src/ui/features.js` | Settings sections and feature dialogs (quick alarm, suspend, views, lists, categories, go to date, restore) |
| `src/ui/alarm.html`, `alarm.js` | Alarm window |
| `src/ui/slider.html`, `slider.js` | Reminder pop-up |
| `assets/` | `icon.png`, `icon.ico`, `tray.png` |
| `test/*.test.js`, `test/index.js`, `test/fake-host.js`, `test/reminderfox-addon-sample.ics` | Unit tests, a stand-in for Thunderbird (files in a Map, a clock the test moves) and the real add-on sample |
| `tools/` | Sample data, damaged sample data (`break-files.js`), UI checks (`ui/`), screenshot scripts (`ui/shots/`), installer tests |
| `installer/` | Setup template, `fill-setup.sh`, the .bat |
| `build.sh` | Deterministic release build |
| src/ui/i18n.js | Languages (34, native names, RTL), resolve(), and the translator: t(), plurals, ordinals, pattern and structural fallbacks. Loaded by main.js and every page |
| src/ui/i18n-dom.js | Translates each page as it renders (MutationObserver); sets \<html lang dir> |
| src/ui/locales/\<code>.json | One file per language, generated by tools/i18n/build.js. Don't edit by hand |
| tools/i18n/ | catalog.txt (every English key, numbered), \<code>.txt (the translations, same numbers), build.js |
| test/i18n.test.js | Language choice, complete locale files, placeholders, plurals, composed text |

### Environment variables (test hooks)

| Variable | Effect |
| --- | --- |
| `RF_DATA_DIR` | Data folder instead of `%APPDATA%\ReminderFoxAgain` (also stops `userData` from moving) |
| `RF_SCREENSHOT=<out.png>` | Load, wait, run `RF_SCRIPT`, capture the main window, then the alarm window (`-alarm.png`) and the pop-up (`-popup.png`) if open, then quit |
| `RF_SCRIPT` / `RF_ALARM_SCRIPT` | A JS file run as an async function inside the main or alarm window |
| `RF_WINDOW_SIZE=WxH` | Fixed main-window size, for layout checks |
| `XDG_CONFIG_HOME` | Set to a temp folder by the tools so localStorage never leaks between runs |
| RF\_LANG=\<code> | Force a language (de, fr, ar, ja-JP…), ignoring the setting and the system locale |
| RF\_I18N\_COLLECT=\<file> | Append every text a page shows without a translation (one JSON string per line) |
| LANG / LC\_ALL | The system locale Electron reports on Linux, for the system-language runs (LANG=fr\_FR.UTF-8) |
| `RF_ASK=1,0` | Answers the question asked when the files can't be opened (1 = Try again, 0 = Quit) and prints it as `RF_ASKED […]` |
| `RF_OPEN_WAIT=<ms>` | The wait between the tries to open the files (250) |

## 2. The Store (`src/core/store.js`)

`new Store(text)` parses an iCalendar string (empty text makes an empty calendar) and indexes items by UID as `{master, exceptions[]}`. It exports `{ Store, DEFAULT_LIST, describeRecur, dayKey, timeKey, parseCalendars, expandAges, … }`.

The rule that matters most: **edit components, never rebuild them.** `upsert()` changes only the properties the editor owns and leaves the rest of the component alone, so imported and add-on properties survive. All times in and out are epoch ms or local `YYYY-MM-DD` / `HH:MM` keys. For tests, set `store.clock = () => <ms or Date>`; every “now” inside the store (LAST-MODIFIED, completion, archive stamps, remind-until-completed) goes through `_now()`.

**An edit keeps what it doesn't change (0.9.6).** `upsert()` compares the DTO with what `get()` gives for the item. An unchanged start, end, repeat or priority stays exactly as the file has it, time zone included; code that writes another date property has to compare first in the same way. `timeLike(like, day, time)` makes a new time in the zone the item had, and `_followStart()` takes the dates deleted, listed or changed one by one (`EXDATE`, `RDATE`, `RECURRENCE-ID`) along when the series moves.

**What is remembered per item (0.9.6).** An item keeps its dates, its ticks and its repeat text, because working them out with ical.js took most of the time of every list and alarm check. `_forget(it)` drops them: **call it in every method that changes a date, repeat or tick property**, before anything in that method asks for dates again. `_iter(it, fn)` goes over the dates (`OneDate`: `startMs`, `endMs`, `allDay`, and `startT` / `endT` when ical.js needs them). The hosts call `checkZone()` with every alarm check; it forgets all dates when the computer has moved to another time zone. `test/remember.test.js` makes 640 random changes and compares every answer with a fresh reading of the file, which finds a forgotten `_forget`.

**The dates of an item (0.9.7).** All of them come from `datesOf(comp, start)`: what the rule gives, and the dates listed one by one (`RDATE`; beside those the start counts too), without the deleted ones (`EXDATE`). Don't use ical.js's `RecurExpansion` or `ICAL.Event.iterator()` for this: they leave out the first of dates that are only listed, and bring a deleted date back when one before it doesn't fit the rule. A list item from another program can have a start and a due date. `startOf(c)` is the date it shows on (the due date), `anchorOf(c)` the one that its repeat and its deleted dates count from (the start), and `startAndDue(c)` gives both, or null when there is only one. A rule that ends on a day includes that day (`lastOf()`).

**One date of a series (0.9.8).** `get(uid, occMs)` gives one date, by its start. `upsertOne(dto, occMs)` changes only that date (a component with its own `RECURRENCE-ID`), and `upsertAll(dto, occMs)` changes them all from what was changed on it. The dates come from `_walk()` in the order they are now, so one that was moved is at its new place. Look a date up with `_startsAt(it, ms)` or `_dateAt(it, ms)`, never in `it.exceptions` directly: two dates can be at the same moment, and in some files a change counts for a date and all later ones (`isRange(ex)`). After a change to the series, `_tellDates(it, was)` hands it on to the dates that were changed on their own.

**Time zones in files (0.9.7).** `nameZones()` registers the zones that a file names but doesn't describe when it is read. Text that leaves the app goes through `_asFile(comps, method)`, which describes every zone the items use; `export()` and `invite()` both use it.

### The item DTO (`get(uid, occ?)`, `list()`, `upsert(dto)`)

| Field | Type | Notes |
| --- | --- | --- |
| `uid` | string | Omit in `upsert` to create; new UIDs are `<uuid>@reminderfoxagain` |
| `kind` | `'event'` \| `'todo'` | VEVENT / VTODO; changing it converts the component |
| `summary`, `notes`, `location`, `url` | string | `display` = summary with `<1960>` ages expanded for the current year (read-only) |
| `categories` | string\[\] |  |
| `important` | boolean | PRIORITY 1; a file's own level (2–9) stays unless the star is changed (0.9.6) |
| `allDay`, `date`, `time` | bool, `YYYY-MM-DD` \| null, `HH:MM` \| null | `date: null` = undated to-do. A to-do with a start and a due date gives the due date (0.9.7) |
| `endDate`, `endTime` | key \| null | Events only; all-day ends are inclusive in the DTO, exclusive in the file |
| remind | object \| null | To-dos (0.4.0): {start: 'before'\|'date', days, date, at: 'HH:MM', every: 'once'\|'day'\|'2days'\|'week'\|'2weeks'\|'month', afterDue}. When set, alarm is null; stored as X-REMINDERFOXAGAIN-REMIND plus a standard VALARM for other apps. date on a to-do is its due-by date. |
| `repeat` | object \| null | `{freq: 'DAILY'\|'WEEKLY'\|'MONTHLY'\|'YEARLY', interval, byday[], mode: 'date'\|'weekday'\|'lastday' (the last day of the month, 0.9.8), nth, wd, end: 'never'\|'until'\|'count', until, count}`, or `{custom: true}` for rules the editor can't show (kept as is) |
| `repeatText` | string | Read-only, e.g. “Every 2 weeks on Thu” |
| `repeating` | boolean | Read-only: it has more dates than one, by a rule or listed one by one (0.9.8) |
| `repeatAfter`, `lastDone` | object \| null, key \| null | `{freq, interval}`: the next date is so long after the day it is done. `repeat` is null then, and `repeating` false. `lastDone` is read-only. `upsert` keeps it when the DTO doesn't name it (0.9.10) |
| `waiting` | object \| null | `{to: [addresses], since: ms, subject}`: it waits for an answer to the email in `messageId` (0.9.10) |
| `occ` | object \| absent | Read-only, only from `get(uid, occ)`: `{start, changed}`, the date these fields are about, and whether it was changed on its own (0.9.8) |
| `alarms` | object\[\] | All alarms, each as in `alarm` below; one with `at` (ms) rings once, at that moment. `upsert` writes this list (0.9.8) |
| `alarm` | object \| null | The first of `alarms`, for code that knows only one: changing it alone changes the first. `{minutes}`: minutes before the start (negative = after; all-day −540 = 9:00 on the day, 900 = 9:00 the day before), or `{keep: true}` to leave an alarm the editor can't show |
| `completed`, `completedDate`, `doneLog` | bool, key, `{date: ms}` | Events: per-occurrence log; to-dos: STATUS:COMPLETED |
| `list` | string \| null | To-dos; `"To-Do's"` = main list |
| `untilDone`, `showInTooltip` | boolean | Add-on flags |
| `order` | number \| null | X-APPLE-SORT-ORDER |
| `archivedAt`, `archiveReason` | ms \| null, string | Set only in the archive store |
| `timezone` | string \| null | TZID of an imported start (read-only); an edit keeps it (0.9.6) |

**To-do reminder plans (0.4.0).** The helpers are `normRemind(r)` (validate), `readRemind(c)` / `writeRemind(c, r)`, `remindFirst(r, dueKey)` and `remindAt(first, k, step)` (the k-th fire on the local clock), and `writeRemindAlarm(c, r, dueKey, summary)` (the interoperable VALARM). `Store._remindFires(it, r, from, to)` returns the latest fire in a window, and `alarms()` emits it with key `uid|due|fireAt` and `remind: true`. Converting a to-do to a reminder is `upsert({...dto, kind: 'event', date, time, allDay, alarm, remind: null, list: null})`.

In the renderer, the editor's `#edRemindBox` replaces `#edAlarmRow` for to-dos. The functions are `legacyRemind()` (an old single alarm → “once, N days before”), `renderRemind()`, `readRemindUI()`, `remindSummary()` and `showRemindParts()`. `buildEditorDto()` is shared by Save and **Schedule as a reminder…** (`__rfx.askSchedule(dto)`, which resolves to true when converted). The list shows the plan with `remindShort()` and `remindTitle()`.

### Occurrence rows

`occurrences()`, `nextOccurrences()` and `completedHistory()` return **rows**, one per occurrence:

`{uid, kind, summary (ages expanded for that year), start, end, date, time, allDay, repeating, repeatText, important, categories, hasAlarm, completed, completedAt, notes, location, list, untilDone, showInTooltip}`

They may also carry `past`, `history`, `carried`, `overdueSince` and `occStart`. A carried row (remind until completed) is drawn on today, but `occStart` is the occurrence it acts on.

### Methods

| Method | Returns | Purpose |
| --- | --- | --- |
| `get(uid, occ?)` / `list()` / `count()` | DTO / DTO\[\] / n | Read; with `occ` one date of a series (0.9.8) |
| `upsert(dto)` | uid | Create or update; sets LAST-MODIFIED and DTSTAMP |
| `upsertOne(dto, occ)` / `upsertAll(dto, occ)` | uid | Save one date of a series: for that date only, or for all of them (0.9.8) |
| `seriesWith(dto, occ)` | DTO | The whole reminder with what was changed on one date, not saved (0.9.8) |
| `copyOf(uid)` / `zones()` / `putBack(entries, zones)` | data | An item as it is, and putting items back as they were; Undo uses these (0.9.8) |
| `setCompleted(uid, done, occStart?)` | true \| `'advanced'` | Tick one occurrence; a repeating to-do, or an item that repeats after it's done (0.9.10), advances to its next date |
| `remove(uid, occStart?)` | true \| `'occurrence'` \| false | Delete an item, or one occurrence of a repeating one (EXDATE). The item goes with its last date (0.9.7) |
| `occurrences(from, to, {includeTodos=true, now})` | rows | Everything overlapping \[from, to), with carried rows on today |
| `nextOccurrences(from, {count=1, now})` | rows | The next `count` occurrences per item that start before `until` (default 366 days ahead; the next one is always kept), plus past one-offs marked `past` |
| `completedHistory(before)` | rows | Past occurrences of repeating reminders. `completedHistory(before)`: up to the last ticked one (views). `completedHistory(before, {since})`: every occurrence from `since` (null = series start), ticked or not, plus older ticked ones (All and Past, 0.3.1) |
| `alarms(from, to, {now, uids})` | alarm rows | `{key: 'uid\|start\|at', uid, start, at, summary, …}` for alarms firing in \[from, to); `uids` (a Set) looks only at those items |
| `has(uid)` / `isDone(uid, occStart)` | boolean | Whether the item exists; whether that occurrence is ticked (0.9.6) |
| `alarmKeyOf(uid, start, at)` | key \| null | The key `alarms()` gives an item's alarm at these times (0.9.6) |
| `checkZone()` | boolean | True, and all dates are worked out again, when the computer has moved to another time zone (0.9.6) |
| `syncUntilDone(now)` | boolean | Keep the RUC flag at 1 or 2; true if something changed |
| `tooltipTodos(now)` | DTO\[\] | Open “show in tooltip” to-dos, undated or due within 15 days |
| `categories()` / `todoLists()` | string\[\] | In use; lists start with the main list |
| `categoryCounts()` / `listCounts()` | `{name: n}` | For the managers |
| `renameCategory(from, to)` | n | Rename or merge; `to = ''` removes |
| `renameList(from, to)` / `moveToList(uid, list)` | n / uid | Lists; moving an event makes it a to-do, moving a to-do changes only its list |
| `duplicate(uid, {list, suffix})` / `removeListItems(name)` | new uid / n | An exact copy (master + exceptions) under a new UID, not completed; on another list with list, right after the original in My order without it. removeListItems deletes a list's to-dos |
| `setOrder(uids)` | n | Numbers the given to-dos 1, 2, 3… (only changed ones are touched) |
| `extract(uid)` / `insert(data, {archived, reason})` | data / uid | Move an item whole (components as jCal, plus the time zones it uses) between stores |
| `finishedBefore(cutoff)` | DTO\[\] | Candidates for “Archive finished items” |
| `import(text)` | `{added, updated, skipped}` | Merge by UID; replace only when the incoming copy is newer |
| `export({kinds, uids})` / `toString()` | string | iCalendar text, CRLF line ends. `export()` describes every time zone it uses (0.9.7) |
| `invite(uid, organizer, emails)` | `{text, attendees}` | An invitation (METHOD:REQUEST) for Thunderbird to send. A repeating meeting is in this computer's time zone, with the dates that were deleted, listed or changed one by one; a single one is in UTC (0.9.7) |
| `applyReply(text)` | `[{uid, summary, email, name, status}]` \| null | Notes the answers of an invitation reply on the item |
| `waiting(uid?)` / `answered(uid)` | `[{uid, messageId, to, since, subject}]` / boolean | The open items that wait for an answer to their email / the answer is there: the item is done and waits no more (0.9.10) |

*Example — a repeating reminder in a test:*

```
const { Store } = require('../src/core/store');
const s = new Store('');
s.clock = () => new Date(2026, 9, 1, 8, 0);
const uid = s.upsert({ kind: 'event', summary: 'Team stand-up', date: '2026-10-05', time: '09:30', allDay: false,
  repeat: { freq: 'WEEKLY', byday: ['MO', 'WE', 'FR'], end: 'never' }, alarm: { minutes: 5 }, categories: ['Work'] });
const week = s.occurrences(new Date(2026, 9, 5), new Date(2026, 9, 12));
// week.length === 3, week[0].time === '09:30', s.get(uid).repeatText === 'Weekly on Mon, Wed, Fri'
```

## 3. The main process (`src/main.js`)

The main process owns two Store instances, `store` (lists) and `archive` (only what earlier versions left; archiveToList() empties it on start), plus the `state` object saved as `state.json`. Every handler that changes data ends in `changed()`, which saves, broadcasts `data:changed`, refreshes the tray and runs `checkAlarms()`. A write that fails doesn't fail the change (0.9.6): `saved(what, err)` notes it, tells the windows (`save:state`), and `saveAgain()` writes it with the next alarm check.

### Start-up order

`openData()` → `archiveToList()` → `applyNativeTheme()` → `setupIpc()` → `applyLoginItem()` → `buildAppMenu()` (macOS) → `createTray()` → `createMain(!--hidden)` → `checkAlarms()` (then every 15 s) → `armSlider()`, with the pop-up 8 s later. Then `powerMonitor` resume and unlock hooks. `RF_SCREENSHOT` switches to `screenshotMode()`.

`openData()` (0.9.6) reads `state.json`, `reminders.ics` and `archive.ics` through `openFiles()`, before anything is decided or written:

- **A damaged file** is kept as `<file>.unreadable`, and the newest good copy in `backups/` is used. The notes become `meta().loadError`, which the window shows in a dialog.
- **A file that can't be read just now** (another program has it open) makes `openFiles()` reject. The desktop app waits, tries again and then asks (Try again / Quit). The add-on's host keeps trying every 15 s; meanwhile `closed` is set, and `call()` refuses every channel that isn't in `WHILE_CLOSED`.
- `upgradeState()` brings an older `state.json` up to date, and `upgradeKeys()` its alarm keys.

### Settings (`state.settings`)

Defaults live in `DEFAULT_SETTINGS`. `upgradeState()` merges saved values over them and upgrades old shapes. `settings:set` merges a patch, saves, applies side effects, and broadcasts `settings:changed` to every window.

| Key | Default | Used by |
| --- | --- | --- |
| `startWithWindows`, `closeToTray` | true, true | Login item, window close |
| `weekStart` | 0 (Sunday) | Calendars |
| `theme` | `''` (Default) | All windows; `fox`, `light`, `dark`, `ocean`, `contrast` |
| `defaultAlarm` | null | Editor, for new reminders |
| `snoozeAmount`, `snoozeUnit` | 10, `minutes` | Alarm window |
| `alarmSound`, `soundFile`, `soundName`, `resoundMinutes`, alarmTone | true, null, `''`, 0 (−1 = continuously), 'chime' (or bell, marimba, beeps, clock, file) | Alarm sound |
| `sliderEnabled`, `sliderShow`, `sliderEvery`, `sliderKeep`, `sliderCorner`, `sliderSound` | false, `both`, 60, 15, `br`, false | Reminder pop-up |
| `upcomingDays` | 15 | Pop-up, tooltip, badge |
| `badge` | `today` | `off` \| `today` \| `upcoming` |
| `textSize` | 100 | `setZoomFactor` on every window |
| `dateFormat`, `timeFormat` | `''`, `''` | `RF.setFormats`; tray times |
| `sidePanel`, `miniMonths`, `mapService` | true, 1, `google` | Main window |
| `todayLabel`, `upcomingLabel`, `tooltipUpcoming` | `[time]  [reminderDesc]`, `[shortMonth] [date]  [reminderDesc]`, true | Tray tooltip |
| `lists`, `categories`, `views` | \[\], \[\], \[\] | Lists, categories and views made in the app (lists in dropdown order; the add-on's are added on import) |
| `repeatAhead`, `hideRepeating`, `hideCompleted` (the Reminders toolbar's Show completed, inverted), `todoSort` (manual, date, time, summary, important, completed, repeat, category, alarm) | m12, false, false, `date` | Reminders and To-do tabs; plus pastRepeatDays (default all; or 730, 365, 90): how far back All and Past list past occurrences of repeating reminders |
| remColumnsHidden, todoColumnsHidden (0.8.0), customThemes (0.8.1) | \[\], \[\], \[\] | Your own themes ({id, name, bg, surface, ink, accent, star}; theme 'custom:\<id>'); the columns hidden in the Reminders tab and in the lists (ids chk, imp, date, day, time, repeat, cat, alarm) |
| `welcomeDone`, `trayHintShown`, `themeVersion` | — | One-time flags |

### Main functions

| Area | Functions |
| --- | --- |
| Files | `openData`, `askStart(message, detail)`, `upgradeState(s)`, `saveData`, `saveArchive`, `saveState(now)`, `saved(what, err)`, `saveAgain`, `backupIfNeeded(file, prefix, ext)`; `writeAtomic` is in `src/host/diskfiles.js` |
| Archive | `archiveToList()` → n: moves anything in `archive.ics` into the “Terminated or Suspended” list (a copy in backups first, the lists written first); runs on start and after every restore |
| Lists and categories | `orderedLists()` (main list, then `settings.lists`, then others A–Z), `allCategories()`, `meta()` |
| Windows | `createMain`, `showMain`, `createAlarmWin`, `showSlider(force)`, `armSlider`, `applyZoom`, `applyNativeTheme`, `secure(win)`, `webPrefs()` |
| Tray | `createTray`, `trayMenu`, `trayTooltip`, `label(template, row)`, `todayAndUpcoming()`, `updateTray`, `refreshTrayMenu` |
| Alarms | `checkAlarms`, `snooze(key, seconds)`, `dismiss(key)`, `quickRow`, `removeQuick`, `armQuickTimer`, `armSnoozeTimer`, `suspendedUntil`, `setSuspend(until)`, `armResume` |
| Sound | `soundData()` reads `sounds/alarm-sound.*` as a cached data URL; `SOUND_TYPES` maps extensions to MIME types |
| Backups | `backupNow()`, `describeBackup(file)`, `listBackups()`, `restoreBackup(file, {settings})`, `combinedText()` (lists + archive in one calendar, with the settings) |
| Quitting (0.9.8) | `quit()`: asks the page about typed text first, then `reallyQuit()`. Use it for every way out of the app, never `app.quit()` |
| Messaging | `send(win, ch, payload)` (waits for load), `broadcast(ch, payload)` |
| Test hooks | `runScript`, `screenshotMode` |

### Undo (0.9.8)

`handle()` in `main.js` and `call()` in the host core run every channel through `history.run(channel, args, fn)`. A channel that is in `STEPS` of `src/core/undo.js` becomes a step when it changed something. **A new call that changes items for the person needs a line there**: what was done (a word the pages have, so that it is translated), to what, and which items it may change (`uids`; `null` = any, which is slower with thousands of items). Code that changes an item without the person, such as a reply to an invitation, calls `history.drop([uid])`. The Undo tests in `test/changes.test.js` take each kind of step back and compare the items with what they were.

### The data file and other programs (0.9.9)

Write `reminders.ics` only through `writeData()`. It uses `dataFile` (`src/host/datafile.js`), which first looks whether another program has changed the file, and takes that in.

- `opened(text)` says what the store was read from; until then `look()` does nothing.
- `look(mine)` returns null, or `{uids, came, went, changed, twice, damaged}` after putting a new store in place. `mine` is true when the store has changes that aren't in the file yet. Because the store can be replaced, don't keep a reference to `store` across calls.
- `write()` looks first, then writes.
- `takeOutside()` in `src/main.js` runs before every `handle()` call, on the window's focus and with every alarm check. It tells the pages with `data:changed` and `data:outside`.

### Alarm keys and state

- Calendar alarm key: `uid|occurrenceStart|fireAt`. A time that follows the clock on the wall is written as that (`20261020T090000`), one that belongs to a time zone in epoch ms (0.9.6), so an answered alarm stays answered when the computer changes time zone. `state.keyFormat` says how the kept keys are written, and `upgradeKeys()` rewrites older ones once: raise `KEY_FORMAT` when a change makes `alarms()` write some key another way. Take a key apart with `keyParts(key)`, never with `split('|')`. Quick alarm key: `quick|<id>|<atMs>`.
- `state.waiting[key] = 1`: it rang, or was missed, and isn't answered yet. It stays until it is, however long that takes (0.9.6).
- `state.lastCheck`: when alarms were last looked at (kept to the hour). What fell due since then rings at the next start (0.9.6).
- `state.dismissed[key] = ms`, pruned after 7 days, or later while the alarm could still count as new.
- `state.snoozed[key] = {until, alarm}`. The copy of the alarm row lets a snoozed alarm come back even if the item's alarm changed. `under` names the card an alarm was folded into.
- One reminder is one card: `dueAlarms()` folds dates of it that are over into its newest card. `earlier` holds their starts (“Also missed: …”), `folded` their keys, which `dismissAlarm()` and `snoozeAlarm()` answer together with it.
- `shownKeys` (memory only) stops the same alarm re-opening the window on every 15-second check.

## 4. The IPC interface (`window.rf`)

Every method returns a Promise. The preload calls `ipcRenderer.invoke(channel, …args)`, and each main-side handler is wrapped by `handle()` so that it returns `{ok: true, value}` or `{ok: false, error}`. The preload unwraps that: you get the value, or an `Error` with a readable message. In the renderer, wrap calls in `guard(p)` to show errors in a dialog.

Calls that take a file path (`importPath`, `importPaths`, `previewImport`, `backupDescribe`, `backupRestore`) accept only a file the person picked in one of the app's file dialogs, an old ReminderFox file found by `findOld()`, or a file inside the data folder; `offer()` records the picked files and `chosen()` refuses any other path ("That file was not picked in ReminderFoxAgain, so it was not opened."). After a data change (`refresh()` renders with the reason `'changed'`), the Reminders list goes back to the row the person left at the top (`place`, noted on scroll while no dialog is open, else `anchorOf()`), right away and again a moment later; a list at its very top stays at the top. Subscription downloads are read in parts and stopped at 10 MB (`readCapped`), and the windows' browser permission requests are all refused. See `docs/security-audit.md`.

### Data

| Method | Channel | Arguments → returns |
| --- | --- | --- |
| `range(from, to, opts)` | `data:range` | ms, ms, `{includeTodos}` → rows |
| `next(from, opts)` | `data:next` | ms, `{count, until}` → rows; app.js passes `repeatOpts()` from `settings.repeatAhead` |
| `history(before)` | `data:history` | ms, `{tickedOnly}` → past rows of repeating reminders; main applies `settings.pastRepeatDays` unless `tickedOnly` |
| `all()` / `get(uid, occ?)` | `data:all` / `data:get` | → DTO\[\] / DTO \| null; `occ` = the start of one date of a series (0.9.8) |
| `save(dto, {occ, only})` | `data:save` | DTO → uid. `occ`: the date that was edited; `only: true` changes just that one, else all (0.9.8) |
| `series(dto, occ)` | `data:series` | → the whole reminder with what was changed on that date, not saved (0.9.8) |
| `undoable(now)` / `undo(id?)` | `undo:get` / `undo:run` | → `{id, what, title}` \| null: the newest step (`now`: only if it was the last thing done) / takes it back, → `{what, title}` \| null (0.9.8) |
| `remove(uid, occ?)` | `data:delete` | → boolean |
| `complete(uid, done, occ?)` | `data:complete` | → true \| `'advanced'` |
| `moveToList(uid, list)` | `data:moveToList` | → uid |
| `duplicate(uid, opts)` | `data:duplicate` | → new uid; opts {list, suffix}; a new list name is added to settings.lists |
| `setOrder(uids)` | `data:order` | uid\[\] in display order → true |
| `meta()` | `data:meta` | → `{categories, todoLists, settings, suspend, listCounts, categoryCounts, dataFile, count, archiveCount, archiveFile, loadError, loadFiles, closed, saveProblem, version, archiveMoved, undo}`. `loadFiles`: which files `loadError` is about; `closed`: they can't be opened yet; `saveProblem`: the last changes aren't saved (0.9.6) |

### Lists, categories

| Method | Channel | Arguments → returns |
| --- | --- | --- |
| `renameList(from, to)` / `removeList(name, {deleteItems})` | `lists:rename` / `lists:remove` | → items changed; also updates `settings.lists` and the archive; with deleteItems the list's to-dos are deleted (archived ones move) |
| `renameCategory(from, to)` | `categories:rename` | `to = ''` deletes → items changed |

### Settings, files, import and export

| Method | Channel | Arguments → returns |
| --- | --- | --- |
| `setSettings(patch)` | `settings:set` | partial settings → full settings |
| `importIcs()` / `importPath(p)` | `ics:import` / `ics:importPath` | file dialog or path → `{added, updated, skipped}` \| null |
| `exportIcs({kind})` | `ics:export` | `all` \| `event` \| `todo` → saved path \| null |
| `printPaper()` / `printPdf(name)` | `print:paper` / `print:pdf` | Prints the part of the page made for paper, or asks where to save it as a PDF → path \| null (0.9.9). The add-on has only `printPaper()`, which opens Thunderbird's print window |
| `findOld()` / `pickOld()` | `rf:findOld` / `rf:pickFile` | → `[{path, modified}]` / import result |
| `openDataFolder()` / `openUrl(u)` | `data:openFolder` / `open:url` | http(s) and mailto only |
| `chooseSound()` / `soundData()` | `sound:choose` / `sound:data` | → settings / data URL \| null |
| `backupNow(choose)` | `backup:now` | true also asks where to save a copy → path |
| `backupList()` / `backupDescribe(file)` / `backupChoose()` | `backup:*` | → `{name, path, modified, size, items, archived, kind, error}` (list, one, or picked) |
| `backupRestore(file, {settings})` | `backup:restore` | → `{items, moved, list, safety}` (moved = archived items put on the list). `settings: true` brings back the settings in it too; `backupDescribe` says whether it has any (0.9.8) |
| `openBackups()` | `backup:openFolder` |  |
| `typed(on)` / `leave(answer)` | `app:typed` / `app:leave` | Desktop only (0.9.8): something typed isn't saved yet, or no longer / the answer to `ui:leave`: `'asking'`, then `'yes'` when the app may quit |
| pickIcs(kind) | ics:pick | 'any' (one or more files) \| 'old' (one reminderfox.ics) → paths \| null |
| previewImport(files) | ics:preview | paths → {files, events, todos, existing, duplicates, current} |
| importPaths(files, opts) | ics:importPaths | paths, {mode: 'add'\|'replace', duplicates: 'skip'\|'import', category} → {added, updated, skipped, duplicates, lists, replaced: {count, safety} \| null} |
| i18n (property) / i18nMissing(text) | i18n:get (sync) / i18n:missing | {lang, dict, dateLocale, collect, systemLang}, read once at page load / records untranslated text in collect mode |

### Alarms, quick alarms, suspend, pop-up, badge

| Method | Channel | Arguments → returns |
| --- | --- | --- |
| `alarmState()` | `alarm:state` | → `{alarms, settings}` (no alarms while suspended) |
| `snooze(key, seconds)` | `alarm:snooze` | whole seconds, 1 to 999 h → boolean |
| `dismiss(key)` / `dismissAll()` / `completeAlarm(key)` | `alarm:*` |  |
| `openAlarm(key)` / `hideAlarm()` | `alarm:open` / `alarm:hide` |  |
| `quickList()` / `quickAdd({text, notes, at})` / `quickRemove(id)` | `quick:*` | `at` must be in the future → list / item / true |
| `suspend(until)` / `suspended()` | `suspend:set` / `suspend:get` | `null` = until resumed, ms = until then, `0` = resume → `{since, until}` \| null |
| `sliderState()` / `showSlider()` / `closeSlider()` / `openFromSlider(uid, start)` | `slider:*` | → `{today, upcoming, settings}` |
| `setBadge(trayUrl, overlayUrl, text, count)` | `badge:set` | PNG data URLs or null |

### Alarms view and calendar subscriptions (0.9.3)

| Method | Channel | Arguments → returns |
| --- | --- | --- |
| `alarmsList(days)` | `alarms:list` | 1 \| 7 \| 30 \| 365 → `[{key, uid, summary, when, status: ringing\|snoozed\|upcoming\|skipped, until?, quick?}]` |
| `unskipAlarm(key)` | `alarm:unskip` | an alarm key skipped ahead of time → true |
| `subsList()` | `subs:list` | → `[{id, url, name, color, refreshHours, showList, showMonth, updated, error, count, tried, fails, alarm, alarmSince}]`; after a failure it is tried again in 1, 5, 15, then every 30 minutes (`RETRY`, 0.9.6) |
| `subsAdd({url})` | `subs:add` | an https://, http:// or webcal:// address → the new subscription (fetched once) |
| `subsUpdate(id, patch)` / `subsRemove(id)` / `subsRefresh(id)` | `subs:update` / `subs:remove` / `subs:refresh` | name, color, refreshHours, showList, showMonth, autoDone, alarm (null, `'own'` or minutes before, 0.9.8); refresh with no id refreshes all |
| `subsRange(from, to, view)` / `subsNext(from, opts, view)` | `subs:range` / `subs:next` | as `range`/`next`, for `'list'` or `'month'`: the subscribed occurrences shown there, uids `sub:<id>:<uid>`, `readOnly: true` |
| `subsCopy(uid)` | `subs:copy` | a subscribed item → the uid of your own copy |

Every write channel calls `guardReadOnly(uid)` first, so a subscribed item can't be changed or deleted. Ticking is the exception (0.9.5): `data:complete` with a subscribed uid calls `subs.markDone(uid, done, occ)`, which keeps the tick in `state.subsDone` (not in the calendar's copy, which each refresh replaces) and lays it over the rows; a refresh drops ticks of items the calendar no longer has. A subscription's `autoDone` (set with `subsUpdate`) makes occurrences that are over count as completed; an explicit untick is stored as `0`.

### Suggestions and answers (add-on, 0.9.10)

| Method | Channel | Arguments → returns |
| --- | --- | --- |
| `suggestions()` | `sug:list` | → `[{id, kind, summary, date, time, endDate, endTime, location, notes, url, quote, alarms, untilDone, from, messageId}]`; kind is pay, deadline, renew, meet, booking or invite |
| `takeSuggestion(id, {summary})` | `sug:take` | Adds it as it is → uid; one step of Undo |
| `dropSuggestions(ids)` / `backSuggestion(id)` | `sug:drop` / `sug:back` | Puts suggestions away / brings one back that was added or put away since the start |

The background page calls these channels itself: `mail:suggest` (what a new email suggests), `mail:waitFor` and `mail:wait` (a reminder that waits for an answer, made at once or for the editor), `mail:waiting` and `mail:answer`. A DTO with `suggestion: id` takes that suggestion away when it is saved. The adapter's optional `findReply(waiting)` searches for an answer before such a reminder rings. Whatever reads emails in place of the rules has to return what `suggestionOf()` does, with words that are in the email; the date is worked out by the app.

### Events (main → windows)

`window.rf.on(channel, fn)` returns an unsubscribe function. Only these channels are allowed:

| Channel | Payload | Sent when |
| --- | --- | --- |
| `data:changed` | — | Any data change |
| `settings:changed` | settings | Settings, suspend or sound changed |
| `alarms:update` | `{alarms, settings}` | Every alarm check (alarm window) |
| `alarms:ring` | — | A new alarm joins an open alarm window |
| `ui:new` | `{kind}` | Tray → Add reminder or to-do |
| `ui:edit` | `{uid, start}` | Alarm Open, or a pop-up item clicked |
| `ui:quick` / `ui:suspend` | — | Tray menu items, or Open on a quick alarm |
| `slider:update` | `{today, upcoming, settings}` | The pop-up is shown again |
| `save:state` | true \| false | A change couldn't be written to the disk (the `#notSaved` bar shows) / everything is saved again (0.9.6) |
| `ui:leave` | — | Desktop: about to quit while something typed isn't saved. The page answers with `leave()` (0.9.8) |
| `data:outside` | `{uids, twice, unusable, damaged}` | Desktop: another program changed the reminders file; `twice` and `damaged` name the copy kept in the backups folder (0.9.9) |
| `ui:found` | `{kind, date, prefill, ask: {token, from, events}}` | Add-on: an email brought an invitation or several bookings. The page answers with `takeFound(token, uids)` (0.9.9) |
| `sug:changed` / `ui:suggestions` | n / — | Add-on: how many suggestions there are now / show them (the fox button's menu) (0.9.10) |

### Adding a call

1. Add `handle('area:verb', (e, …args) => …)` inside `setupIpc()` in `main.js`. Validate the arguments there, and call `changed()` if data changed. If it changes items, add it to `STEPS` in `src/core/undo.js` too.
2. Add `verb: (…args) => call('area:verb', …args)` to the object in `preload.js`. For a new event, add its name to `CHANNELS` there and in `thunderbird/bridge.js`. A call that only looks, and changes nothing, may also go in the host core's `WHILE_CLOSED`.
3. Call it from the page as `await guard(window.rf.verb(…))`.

## 5. Renderer components

The pages are plain HTML, CSS and JavaScript, with no framework or bundler. Each script is an IIFE in strict mode, loaded in order by the page: `common.js`, then `app.js`, then `features.js`. Markup lives in `index.html`; dialogs that are built on demand (in `features.js`) create their own `<dialog>` elements.

### `common.js` → `window.RF`

| Export | What it does |
| --- | --- |
| `pad`, `dayKey`, `parseKey`, `startOfDay`, `addDays` | Local date helpers; keys are `YYYY-MM-DD` |
| `fmt` | `time`, `date`, `weekday`, `weekdayLong`, `narrow`, `month`, `monthName`, `long`, `dateTime`, `relDay` (“Today”, “Tomorrow”, “Fri, Oct 16”), `rel`; all honour `setFormats` |
| `setFormats(settings)`, `DATE_FORMATS` | The date (`''`, `dmy-text`, `iso`, `mdy`, `dmy`, `dmy-dot`) and time (`''`, `12`, `24`) formats |
| `esc(s)` | HTML-escape; use it for every user string put into HTML |
| `setHTML(el, html)`, `addHTML(el, where, html)` | Put HTML into the page without `innerHTML` (0.9.4): parsed off the page by `DOMParser`, cleaned (no `script`, `iframe`, `object`, SVG animation and the like, no `on…` attributes, only safe links), then moved in; table rows and options are parsed inside a table or select. Never assign `innerHTML` or call `insertAdjacentHTML`: Mozilla's checker flags it, `tools/ui/safe-html.js` checks the cleaning, and `tools/ui/injection.js` checks that markup in the data stays text in every view and dialog. |
| `THEMES`, `applyTheme(id)` | Theme list with swatches; sets `data-theme` on `<html>` |
| `snooze` | `seconds(amount, unit)`, `untilSeconds(text, now)`, `label`, `fromSettings`, `UNITS`, `MAX` |
| `TONES`, `playTone(id)`, `chime()`, `playSound(url, tone)`, `stopSound()` | The built-in sounds; playSound(url, tone) plays a data URL or, without one, the built-in tone, and resolves when it ends or is stopped; stopSound() stops it; TONES lists the five sounds (id, label, dur, draw(ctx, out, t0)) |
| `expandAges(summary, year)` | `<1960>` → “66th”, `<1960#>` → “66” |
| T(text, vars) | Translate composed text: T('{n} reminders', {n: 3}), T('Due by {date}', {date}). Plain text in the markup needs nothing: i18n-dom.js translates it |
| LOCALE | The date locale from i18n.dateLocale (validated), used by every formatter |

### `app.js`: the main window

The state object `S` holds `tab` (`reminders`, `todos` for the List dropdown, `month`), `filter`, `cat`, `todoList` (the list shown, `''` = All lists, remembered in localStorage), `todoCat`, `selDay`, `calMonth`, `monthView`, `meta`, `settings`, `rows`, `todos`, `selKey` and `search`.

| Part | Key functions |
| --- | --- |
| Utilities | `toast(msg, ms, …actions)`, `toastUndo(msg, …actions)` (with an Undo button when what was just done can be taken back, 0.9.8), `say(msg, own)` (said by a screen reader, not shown; `own`: the person's words, never translated, 0.9.8), `guard(p)`, `confirmDlg(title, html, buttons)` (resolves with the clicked button's value), `message(title, html)`, `listName(l)` (a list's name as it is shown), `keepTyped(d, {save, label, more})` (0.9.7): asks before something typed in the window `d` is lost. Call `start()` once it is filled in, and `await leave()` before you close it or fill it with something else. Each such window is in `guards`; `unsaved()` and `leaveAll()` go over all of them when the app quits or the tab closes (0.9.8) |
| Meta | `loadMeta()` → `renderFilterOptions()` (built-in filters + the “Saved filters” optgroup + “Manage reminders…”), applyColumns() (hide-\<id> classes on #listView), `renderListPicker(open)` (the List dropdown with open counts; `markPickedList()` puts “List: ” before the chosen entry, from each option's data-label), `renderAlarmState()` |
| Counts and badge | `updateCounts()`, `updateBadge()` (canvas → `rf.setBadge` when the count changes) |
| Tabs | `setTab(tab)`, `renderMain(reason)`; `todoTab()`, `curList()`, showList(name), pickList(value); selectTr() calls updateTodoActs(), which enables the Duplicate / Move to / Copy to / Delete row; #todoList sits in the tab bar as the Lists tab, and mousedown or Enter/Space/arrow keys on it switch to that tab |
| Reminders | `reminderRows()` (filter, view, category, repeat count, hide options; month separators carry a per-month count), `rowHtml(r, opts)`, `renderReminders`, `position` (first-visit scroll to today) |
| To-dos | `renderTodos`, `todoSorter()`, `reorder(uid, target, after)`, `moveSelected(dir)`, drag-and-drop handlers |
| Views | `viewOf`, `viewRange`, `viewMatches` |
| Calendar | `renderCal` (`applyCalMode`, then `renderMonth` or `renderDays` for the Day and Week views, 0.9.5), `moveCal`, `renderMonth`, `renderSide` (1–3 months via `monthHtml`, overdue marks), `renderAgenda`, `selectDay`, `goToDate`, `toggleSide` |
| Interaction | `showCtx` (context menu), `selectTr`, keyboard handler, `openMap`, `mapUrl` |
| Editor | `openEditor({uid, start} \| {kind, date})`, `fillEditor`, `renderRepeat`, `readRepeat`, `renderAlarms(list)` and `currentAlarms()` (a row for each alarm, 0.9.8), `saveEditor`. A date of a series opens as that date: its repeat is one line with **Edit…**, and Save asks which dates are meant (`askWhich(dto)`, 0.9.8). Repeat (0.9.5.2): `#edFreq` holds the original ReminderFox's choices (`YEARLY YEARLY_DAY MONTHLY MONTHLY_DAY MONTHLY_LAST WEEKLY BIWEEKLY DAILY`, `MORE` = More repeat options…, `AFTER` = After it's done, read by `readAfter()` (0.9.10), hidden `CUSTOM`); `presetLabels()` names each one's day, `dayNth()` gives the week (−1 = last for a 5th), `repFreq()` the real frequency, `presetFor(rp, d)` the choice an item opens on (exact match, else `MORE`) |
| Settings | `openSettings` (General controls), `setSetting(patch)`, then `FX('fillSettings')` |
| Refresh | `refresh()` coalesces: `loadMeta` + `renderMain` + `renderSide` + `updateCounts`; it runs on `data:changed` and `settings:changed` |
| Files (0.9.6) | `renderSaveState()` (the `#notSaved` bar with **Save a copy…**), `tellAboutFiles()` (the message about damaged or closed files, with **Restore from a backup…** when the reminders were lost) |

`window.__rf` exposes `S, openEditor, setTab, selectDay, refresh, renderMain, renderSide, applyColumns, toast, confirmDlg, message, guard, setSetting, goToDate, curList, showList, listName, keepTyped, closes, unsaved, say, undo, toastUndo, scrollToDay, fillThemes, applyTheme, anchorOf, duplicate, reorder, moveSelected, mapUrl, openMap, renderAlarmState, updateBadge, DEFAULT_LIST, plural, todoTab, TIMED_ALARMS`. `features.js` and the test scripts use these.

### `features.js`: settings sections and feature dialogs

`features.js` uses `window.__rf` and registers `window.__rfx`. `app.js` calls it through `FX(name, …args)`, which does nothing if a name is missing, so the two files stay loosely coupled. `dlg(id, {title, body, foot, cls, ask})` makes a new `<dialog>` with that id, unless it is open; `[data-x]` buttons close it. With `ask: true` it asks before something typed in it is lost; call `d.typed.start()` once it is filled in (0.9.7).

| `__rfx` member | Opens or does |
| --- | --- |
| `fillSettings()`, `showPanel(name)` | Fills the Alarms, Display and Lists controls; switches section (`general`, `alarms`, `display`, `lists`, `data`) |
| `openQuick()` | Quick-alarm dialog (`#quickDlg`): text, In N unit / At time and date, preview line, waiting list with Cancel |
| `openSuspend()` | `#suspendDlg`: until resumed / for N / until a time; Resume when already suspended |
| `openViews()`, `editView(i)`, `showView(i)`, `describeView(v)` | Views list (`#viewsDlg`) and editor (`#viewEdDlg`); `saveViews` keeps the shown view selected when indexes shift |
| `openLists()` | `#listsDlg`: add, rename or merge, reorder, remove |
| `openCategories()`, `pickCategories(cur)` | `#catsDlg`; the editor's tick-list picker (`#catPickDlg`) resolves to an array or null |
| `askMoveToList(dto, {copy})` | `#moveListDlg`: Move to list / Make it a to-do; with copy: Copy to list / Copy to a list (window.rf.duplicate with list) |
| `askNewList()` / `addList(name)` | ＋ New list… asks for a name; addList adds an empty list to settings.lists (or finds one that differs only in letter case) and resolves to its name |
| `askText(title, html, value)` | One-line prompt, resolves to text or null |
| `openGoTo()` | `#gotoDlg` with quick jumps |
| `openRestore()`, `backupNow(choose)` | `#restoreDlg` backup table, Choose another file, confirm, result |

### `alarm.js`: alarm window

`update(payload, ring)` renders one `card(a)` per due alarm. Each card has a snooze amount, a unit (`seconds`, `minutes`, `hours`, `until`), Snooze, Open, Done and Dismiss. `missedText(a)` writes “Also missed: …” from `a.earlier` (0.9.6). `validate(card)` enables Snooze; `secondsFor(card)` turns the input into seconds (`untilSeconds` for a time). `ring()` plays the chosen built-in sound or the user's file, and `armResound()` repeats it every `resoundMinutes`; with −1 it loops (play, 1.2 s pause, play) until `silence()`, which every card action, Snooze all, Dismiss all, – and Esc call, and which also runs when the list empties. `window.__rfAlarm = {ring, silence}` and `window.__rfRinging` are there for the UI checks. The footer has Snooze all and Dismiss all, and – hides the window.

### `slider.js`: reminder pop-up

`render(payload)` lists today's and upcoming rows and applies the theme and formats. It rings at most once per 3 s (the first load and the first update arrive together), and auto-closes after `sliderKeep` seconds unless the pointer is over it. Clicking an item calls `openFromSlider`.

### CSS and themes

- `styles.css` is the base design (tokens such as `--fox`, `--ink`, `--surface`, `--line`) and is not edited.
- `themes.css` holds the theme blocks (`:root[data-theme=…]`), the starred colour tokens `--imp`, `--imp-ink` and `--imp-soft`, and all CSS added since 0.2.4: flags, settings sections (`.st-panel`, `.st-l`, `.st-h`), `.mini-list`, `.mini-row`, the Lists item row (.toolbar.sub, .sel-acts, .btn.sm), the List dropdown tab (.tab.tab-list, .tab-select), drag markers, `body.no-side`, `.mday.overdue` and multi-month panels.
- Use tokens, never fixed colours, so all six themes work. Add a High-contrast override when a new element needs a visible border.

### Translations (0.7.0)

The UI speaks the original add-on's 34 languages. English text is the key everywhere, so you write English and the translator finds it.

**Writing UI text.**

- Plain text in the markup, and text a script sets with `textContent` or `RF.setHTML`, is translated as it appears by `i18n-dom.js`. Nothing to do, as long as the exact text is in the catalog.
- Text put together from parts goes through `RF.T()` with placeholders, never string concatenation: `T('{n} reminders', {n})`, `T('Due by {date}', {date: fmt.date(d)})`. Names starting with `n` (`{n}`, `{n2}`) match numbers; others match any text, which is translated in turn.
- The person's own words inside a message go in quotation marks: `T('List “{s}” added', {s: name})`. A name in quotation marks isn't translated in turn (0.9.7); without them, a list called “Ocean” would get the name of the theme.
- Plurals: one key per form you'd write in English (`'{n} reminder'` / `'{n} reminders'`); the values carry each language's forms, `one=… | few=… | other=…`.
- User text must not be translated: give its element `translate="no"` or one of the skipped classes (`.t`, `.chip`, `.notes`, `span.sub`). When only its `aria-label` or tooltip has the person's words in it, give the element `data-own` (0.9.8).
- Main-process text (tray, tooltip, dialog titles, file filters) goes through `tr()`; the Store's repeat descriptions through `setPhrases()`.

**Adding or changing a string.**

1. Add the English line at the end of `tools/i18n/catalog.txt`; its position among the keys is its number (adding at the end keeps every other number). Aliases with the same translation share a line, joined with `||`.
2. Add the same numbered line to every `tools/i18n/<code>.txt` (`-` keeps English, for example for a product name).
3. `node tools/i18n/build.js` checks each file (missing or unknown placeholders, stray braces, line numbers) and writes `src/ui/locales/<code>.json`.
4. Find what is still English: `node tools/i18n/build.js --pseudo de` writes a pseudo-translation (⟦…⟧) as de.json; run `RF_LANG=de RF_I18N_COLLECT=/tmp/missing.txt tools/e2e.sh` (or `tools/shots.sh`) and every text that came out untranslated is listed. Put the real file back with `node tools/i18n/build.js` afterwards.
5. `npm test` (test 2 fails if a locale misses a key or a placeholder) and the language runs in `tools/e2e.sh`.

**Example — a new toast “{n} items moved”.** Write `A.toast(RF.T('{n} items moved', {n}))`, add `{n} items moved` to the catalog, add the German line `Nr| {n} Einträge verschoben` (with the catalog's number) and the other 32, build, and check it with `RF_LANG=de`.

**Right to left.** Arabic and Hebrew set `dir="rtl"` on `<html>`. Prefer logical CSS (`margin-inline-start`, `inset-inline-end`) for new rules; the RTL overrides at the end of `styles.css` cover the older ones.

**Adding a language.** Add it to `LANGUAGES` in `i18n.js` (code and native name; to `RTL` if needed), add its Chromium locale to `CHROMIUM_LOCALES` in `main.js`, write `tools/i18n/<code>.txt`, and build.

### Columns, Order and sounds (0.8.0)

**A new column.** Give its cells a `c-<id>` class in `HEAD_REM` / `HEAD_TODO` and `rowHtml()`, add the id to `COLUMNS` in `app.js` and to `COL_SETS` / `COL_NAMES` in `features.js`, and add `.listwrap.hide-<id> .c-<id>` to the hiding rule in `themes.css`. Then add it to `SORTS` (and the `#todoSort` options) if the lists should order by it.

**A new built-in sound.** Add an entry to `TONES` in `common.js`: `{ id, label, dur, draw(c, out, t0) }`, where `draw` schedules oscillators on `out` from `t0` with the `note()` helper and `dur` is its length in seconds (the continuous loop and the UI check rely on it). Add the label to the i18n catalog and every language file, run `node tools/sounds.js <dir>` to write its .wav for the mobile builds, and update the check in `view-options.js`, which lists the ids.

*Example — a soft “ping”:* `{ id: 'ping', label: 'Ping', dur: 1.2, draw(c, out, t0) { note(c, out, t0, 1568, { peak: 0.3, decay: 1.1 }); } }`.

### Keeping your place and themes (0.8.1)

**Re-rendering without losing the place.** Pass the reason `'anchor'` to `renderReminders` / `renderTodos` when rows appear or disappear above what the person is looking at: `anchorOf()` runs before the new HTML goes in and `restoreAnchor()` after. `scrollToDay(k)` scrolls the Reminders list to the first row on or after a day. Both work on `tr[data-key]` and `data-sort` (the start in ms), so new row types need those attributes.

**Themes.** A built-in theme is CSS under `:root[data-theme="…"]` in `themes.css`; your own are five colours run through `RF.themeVars()`. A new CSS token must be added to `themeVars()` too (derived from the five), or custom themes fall back to the stylesheet's value. `RF.applyTheme(id, customThemes, preview)` is the only way pages apply a theme; `RF.THEME_COLORS` gives the editor a built-in theme's five colours.

*Example — a new token `--warn` (amber notes):* add it to the `:root` blocks of each built-in theme, and in `themeVars()` return `'--warn': dark ? '#ffb74d' : '#b26a00'`.

## 6. Testing

| Suite | Command | Passes when |
| --- | --- | --- |
| Add-on UI | `thunderbird/test/e2e.sh` (options for `run.js`: `--sample empty\|bills`, `--break`, `--lang`, `--size`) | Last line `0 problem(s)` (about 1,335 checks in 0.9.10) |
| Add-on lint | `web-ext lint -s dist/thunderbird` | 0 errors (the warnings are Thunderbird-only APIs) |
| Unit | `for tz in America/Toronto UTC America/Los_Angeles Asia/Kolkata Australia/Sydney Pacific/Auckland Pacific/Honolulu; do TZ=$tz npm test; done` | 186/186 in every zone (`build.sh` runs this too) |
| UI | `tools/e2e.sh` | Last line `== done: 0 problem(s)` (about 1,200 checks in 0.9.10) |
| Screens | `tools/shots.sh <outDir>` | 84 PNGs; compare by eye |
| Installer | `tools/test-setup.sh [pwsh]` | 22/22 |

### Unit tests

`test/store.test.js` uses `node:test` and `assert/strict`, and `test/index.js` loads it (Node 22's `node --test test/` needs that). Most tests load `test/reminderfox-addon-sample.ics`, a real add-on file, and set `store.clock` so results don't depend on today. Run them in all seven zones: zones with half-hour offsets and the date line catch all-day and DST bugs.

`test/reliability.test.js` has a test for each fault fixed in 0.9.6 (alarms, damaged and locked files, failed writes, time zones). Tests of the host core use `fakeThunderbird()` from `test/fake-host.js`, whose clock, files and refusals the test controls. `test/remember.test.js` prints the seed of its random changes when it fails; the same seed makes the same changes again.

`test/other-programs.test.js` has one for each fault fixed in 0.9.7: files from other programs (dates, time zones, list items with a start and a due date), repeats and invitations. It checks the description of every time zone there is against `Intl`, and counts many made-up repeats a second way.

`test/changes.test.js` covers what came with 0.9.8: the last day of the month, one date of a series, several alarms, Undo, settings in backups and the alarms of subscriptions. One test changes, moves and deletes dates of many made-up series at random, and counts them a second way.

`test/outside.test.js` and `test/mailcal.test.js` cover what came with 0.9.9: another program changing the reminders file, and calendar files and booking details in emails, all made up.

What came with 0.9.10 is in `test/after-done.test.js` (repeats counted from the day it's done), `test/suggest.test.js` (made-up emails and what they suggest, in 13 languages, and which email is an answer) and `test/mail-suggest.test.js` (both in the host core, across restarts and with the clock moved). When an email is read wrongly, add it there first, with made-up names.

### UI checks

`tools/e2e.sh` runs each script in `tools/ui/` against fresh sample data (`basic` or `bills`) in the real app under Xvfb. Each script runs as an async function inside the page, drives the UI through the DOM, `window.__rf` and `window.__rfx`, and prints one line per check:

```
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
```

| Script | Covers |
| --- | --- |
| `editor-and-todos.js`, `history.js`, `positions.js` | Editor, to-dos, completed history, scroll positions |
| `snooze.js`, `alarm-snooze.js` (runs in the alarm window) | Snooze settings, snooze controls, “until”, one-row layout |
| `themes.js` | Contrast and starred colours in every theme |
| `addon-compat.js` | Remind until completed, ages, tooltip flags |
| `archive-to-list.js` | An earlier version's archive.ics moved into the “Terminated or Suspended” list on start (backup kept, toast with Show), no Archive tab or archive commands, the List dropdown as the tab, ＋ List Item. past-repeats.js: unticked past occurrences in All and Past, ticking from Past, the 3-month limit. upcoming-import.js: projected repeats in Upcoming, All, search and views against rf.range, month counts, the Future dates setting, Import and Export in Settings. todo-remind.js: Due by, the reminder plan in the editor, list flag, plan firing, old alarms, Schedule as a reminder from the menu and the editor |
| `lists-views.js` | Views, the Lists dropdown, move to list, lists manager, my order, categories, picker, go to date, side panel, overdue marks, formats |
| `lists.js` | Importing the add-on's lists from a profile's prefs.js, an empty list, ＋ List Item on a list, duplicate (item row, Alt+Shift+D, menu), delete, copy and move between lists, copying a reminder to a list, a new list from the dropdown, removing a list with its to-dos |
| `alarms-data.js` | Settings sections, pop-up data, badge, quick alarms, suspend, backup and restore with undo |
| `layout.js` | No overflow at 820, 990 and 1180 px wide, with both sample sets (and at 820 px in German and Ukrainian, 981 px in Ukrainian): the page never scrolls sideways, and nothing in the header or tab bar is cut off, with or without the calendar panel |
| i18n.js, i18n-pick.js | Per language (run with RF\_LANG=de, LANG=fr\_FR.UTF-8, RF\_LANG=ar, and after picking ja-JP in Settings): lang and dir, tab names, plurals, month names, repeat summary, buttons, the Language list (35 options, names untranslated), the note |
| import-month.js | The Import dialog: preview counts, skip duplicates, a category on every imported item, Replace everything with its backup; completed list items absent from Month, mini calendar and agenda |
| view-options.js (0.8.0) | Show completed in Reminders (every Show choice) and Month (off at first), the View section and its button order, column ticks and hidden cells per tab, the Saved filters wording (no “view” in the dialog), Order by every column and its place before Show completed, the five sounds and Continuously until cleared |
| alarm-continuous.js (0.8.0, alarm window) | The continuous sound keeps ringing after a sound ends, stops on Open and on hiding the window, not on an invalid snooze, restarts on a new alarm, runs once at a time, and does not loop for “every 2 minutes” |
| place-themes.js (0.8.1, bills sample) | Show completed keeps the top row (and replaces a hidden one with the next, not a year away); a mini-calendar day starts Upcoming there, shows the end of Past, still lists just the day in Selected day; your own theme: new, live preview, colours worked out, contrast warning, bad code ignored, name rules, saved under Your themes, Edit then Cancel restores, built-in again, Delete |
| `alarms-view.js`, `shortcuts.js`, `subscriptions.js`, `month-scroll.js`, `item-colours.js` (0.9.3) | The Alarms view, the Alt+Shift shortcuts, calendar subscriptions (a made-up calendar served by `tools/sample-calendar.js`), the scrollable Month view, item colours |
| `safe-html.js`, `injection.js`, `keep-place.js`, `day-week.js`, `archive-list.js`, `repeat-choices.js` (0.9.4 to 0.9.5.2) | Cleaned HTML, markup in the data stays text, the Reminders list keeps your place, the Day and Week views, the “Terminated or Suspended” list, the repeat menu |
| `files-damaged.js`, `files-lost.js`, `files-refused.js` (0.9.6) | A damaged file with and without a backup, and changes that can't be written. `BREAK=damaged` (`--break damaged` for the add-on) damages the sample data first; a page that logs `FILES block` or `FILES free` makes its runner refuse writes, or allow them again |
| `alarm-missed.js` (0.9.6, alarm window) | Alarms missed while the app was closed: one card for each reminder, “Also missed: …” |
| `files-closed.js`, `files-opened.js` (0.9.6, add-on) | Storage that can't be read at the start: it is said, nothing can be changed, and the page loads afresh when it works. The desktop app's side is `files-locked` in `tools/e2e.sh` |
| `typed-text.js`, `long-events.js`, `own-names.js` (run in German) (0.9.7) | The question before something typed is lost, in every window that has one; an event of many months shows on each of its days; lists, places, saved filters and other own words that the app uses too stay as they were typed |
| `one-date.js`, `several-alarms.js`, `undo.js`, `restore-settings.js` (0.9.8) | One date of a series in the editor and the question which ones are meant; a row for each alarm; Undo beside the message, in the status bar and with the keys; a backup with settings, restored with and without them |
| `sub-alarms.js`, then `alarm-sub.js` in the alarm window (0.9.8) | The alarms of a calendar you subscribe to, and their card |
| `names.js` (0.9.8) | Every control in every view and window has a name for a screen reader, and what changes is said |
| `quit-typed.js` (desktop), `thunderbird/test/tb-close.js` (add-on) (0.9.8) | The question before the app quits, or the tab closes, with something typed |
| `print.js`, `menu-keys.js` (0.9.9) | What is printed, for every choice, and the right-click menu by keyboard. `SAVE list.pdf` answers the next save window |
| `outside.js` (desktop), `tb-mail.js` with `thunderbird/test/mail-checks.js` (add-on) (0.9.9) | Another program changing the file (`OUTSIDE {from, to}` or `OUTSIDE remove`), and emails with invitations, bookings or a wrong weekday |
| `after-done.js`, `tb-suggest.js` with `thunderbird/test/suggest-checks.js` (add-on) (0.9.10) | The choice After it's done, ticked and undone; new emails that give suggestions and those that don't, the cards, the compose button's menu, and answers that arrive or are found before the alarm |
| `no-connections` in `tools/e2e.sh` (0.9.6) | The app contacts no address by itself (from Chromium's network log) |

To run one script, comment out the other `run` lines in `tools/e2e.sh`, or copy its `run()` function. It starts Electron through `tools/console-wrapper.js`, which is what copies the page's `console.log` lines to the output. Rules that keep scripts reliable: wait (`await sleep(300)`) after actions that re-render; look rows up by title, never by position; look a dialog up again each time it opens, because `dlg()` makes a new one; and accept a minute of rounding for times.

A page that logs `KEY Escape` makes its runner press that key for real (0.9.7). In the desktop app, `QUIT window` closes the window as its ✕ does, and `QUIT app` asks the app to quit as the system does (0.9.8). Thunderbird has Firefox's engine, so run the add-on's checks there too: `RF_FIREFOX=/path/to/firefox thunderbird/test/e2e.sh` (needs `puppeteer-core`).

### Worked example: adding a feature end to end

Suppose you add **“Duplicate to tomorrow”** to the context menu.

1. **Store (if needed).** `Store.duplicate()` already makes the exact copy, and moving its date is an ordinary upsert, so no store change is needed. If one were, add a method and a unit test with `store.clock` set.
2. **IPC (if needed).** None here: `window.rf.duplicate`, `window.rf.get` and `window.rf.save` exist.
3. **UI.** In `app.js` → `showCtx`, add `<button data-ctx="dupTomorrow">Duplicate to tomorrow</button>`. In the ctx click handler:

```
else if (a === 'dupTomorrow') {
  const copy = { ...dto, summary: dto.summary, completed: false, doneLog: {}, date: dayKey(addDays(todayStart(), 1)) };
  delete copy.uid;
  if (await guard(window.rf.save(copy))) toast('Copied to tomorrow');
}
```

4. **Expose for tests** if a script needs it: add it to `window.__rf`.
5. **E2E check.** In a `tools/ui/*.js` script: right-click a row, click `#ctx button[data-ctx=dupTomorrow]`, then `check('copy on tomorrow', (await window.rf.all()).filter(d => d.summary === 'Car service').length, 2)`.
6. **Screenshot** if it is visible: add a script in `tools/ui/shots/` and a line in `tools/shots.sh`. Don't end a shot name with `-alarm`, because `shots.sh` deletes those files.
7. **README.** Add a line under “New in …”, then run every suite and build twice.

## 7. Build, release, conventions and troubleshooting

### Release checklist

1. Bump `version` in `package.json` and `package-lock.json` (two places). The app reads its version from `package.json`.
2. Update `CHANGELOG.md` and `README.md` (What's new, and the release file names). After any change to UI text, run `node tools/i18n/build.js` and a collect run (see Translations in section 5).
3. Run every suite: unit tests in 7 zones, `tools/e2e.sh`, `thunderbird/test/e2e.sh`, web-ext lint, `tools/test-setup.sh` and `tools/shots.sh`.
4. Commit, then run `tools/release.sh` twice and compare the hashes; every one must match. It runs `./build.sh`, `./build-linux.sh`, `./build-macos.sh`, `./build-thunderbird.sh` and `tools/build-prompt-pack.sh`, and puts all 17 files, with `SHA256SUMS.txt`, in `dist/all/`.
5. Publish them as a GitHub release: the tag `v<version>` on `main`, every file of `dist/all/`, and notes that say what is new and which files each system needs.

A change to the Electron version is a full release: the installer reuses an installed runtime only when its version matches, so users then need the runtime parts. 0.9.6 (44.10.2 → 44.13.3) was one; 0.9.7 to 0.9.10 have the same Electron, so an update from 0.9.6 or later needs only the .bat, the .ps1 and the .asar.

### Conventions

- **Data compatibility first.** Never drop or rewrite properties you don't own. App-only data goes in `state.json`, or in `X-REMINDERFOXAGAIN-*` properties (such as the to-do reminder plan).
- **Time.** Store code takes “now” from `_now()`, and a method that changes dates calls `_forget(it)`. Main-process alarm code passes `now` down. Use local `dayKey` / `timeKey` strings for dates, never `toISOString()` (it's UTC).
- **Safety.** Write files with `writeAtomic`, and report a failed write with `saved()` instead of throwing the change away. Never treat a file that can't be read as an empty one. Write the receiving file first when moving items. Every IPC handler validates its input.
- **UI.** Escape user text with `esc()`, and put HTML into the page with `RF.setHTML` / `RF.addHTML`, never `innerHTML`. Call IPC through `guard()`. Use theme tokens instead of fixed colours. Make every control keyboard-reachable, with a name in words: a label or an `aria-label`, as a `title` alone is only a hint (`tools/ui/names.js` finds one without). Keep messages short and in plain words.
- **Style.** `'use strict'`, IIFEs, 2-space indent, single quotes, no build step. Comments explain why, not what.
- **Tests.** Every behaviour change gets a unit test or an E2E line. Expected values are written out, never computed the same way as the code under test.

### Troubleshooting development

| Symptom | Cause and fix |
| --- | --- |
| `E2E ERROR no output from <name>` | The page threw before the first check. Run the script through the console wrapper and look for `RF_SCRIPT failed` or an `Uncaught` line |
| A check passes alone but fails in the suite | A previous run's localStorage leaked; the tools set `XDG_CONFIG_HOME` per run, so do the same |
| Unit test fails in only one zone | A date was built with UTC (`toISOString`, `Date.UTC`) or across a DST change; use local keys |
| A shot is missing from the screenshot folder | Its name ends in `-alarm.png`, which `shots.sh` deletes |
| `npm test` finds no tests on Node 22 | `node --test test/` needs `test/index.js` to require the test file |
| Two builds give different hashes | A file's time or order changed; keep `SOURCE_DATE_EPOCH`, the `touch` step and the sorted `zip -X -D` |
| A change in `styles.css` breaks a theme | Put new rules in `themes.css`, after the base, and use tokens |
| One Escape closes two windows in a UI check | Chromium closes windows together when they opened without a real key or click in between. Log `KEY F8` (the app doesn't use it) before the next one opens |
| A list or an alarm shows a date from before a change | The method that changed it doesn't call `_forget(it)`; `test/remember.test.js` finds which one |
