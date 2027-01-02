# Build ReminderFoxAgain 0.9.10

> **TARGET PLATFORM:** `thunderbird` ← change this word to `thunderbird`, `windows`, `linux`, `macos`, `android` or `ios` before sending.
> If it is missing or unclear, ask the user which one, once, before doing anything else.

Build **ReminderFoxAgain 0.9.10** for the target platform above: a Thunderbird add-on (the main platform) or a desktop or phone app for reminders, to-dos and pop-up alarms that
is a tribute to the original **ReminderFox** add-on for Firefox and Thunderbird (https://github.com/tommut/reminderfox),
created by Tom Mutdosch and Daniel Lee with Guenter Wahl. Honour its work: it must read and write ReminderFox's own
iCalendar file so its users keep everything they built up, refer to it warmly in the UI and docs ("the original
ReminderFox add-on", never "old" or "obsolete"), keep the thanks in Settings → General → About and the README,
and it must offer every feature listed here with the same look, wording and behaviour on every platform.

This file is the platform-neutral specification. After reading it, read **`platforms/<target>.md`**. It says how the
app is hosted, packaged, installed and tested on that platform, and which parts of this file it overrides. Mobile
targets also read `platforms/mobile-common.md`. Where the platform file and this file disagree, the platform file wins.
Where both are silent, the reference source (below) decides.

## 0. What comes with this prompt

| Path | Use |
| --- | --- |
| `reference/source/` | The complete source of ReminderFoxAgain 0.9.10 (the Thunderbird add-on, Windows, macOS and Linux from one source): `src/` (store, time zones by name, alarm list, opening the files, subscriptions, Undo, the settings in a backup, host core, files on disk, main process, preload, UI), `thunderbird/` (the add-on's adapter, bridge, overlay, shortcuts, build and tests), `test/` (186 unit tests: the Store, translations, host core, the email date finder, damaged and locked files, missed alarms, time zones, remembered dates, files from other programs, invitations, one date of a repeating reminder, several alarms, Undo; two add-on fixtures and an add-on profile's `prefs.js`), `tools/` (sample data, UI checks, screenshot scripts, installer tests, and `tools/i18n/`: the string catalog, the 33 translation sources and the locale builder), `installer/`, `build.sh`, `package.json`, `package-lock.json`, `README.md` and `CHANGELOG.md` (every release). **This is the behavioural reference.** Reuse it: the Store (`src/core/store.js`) and the UI (`src/ui/*`) are platform-neutral and must be shared unchanged where possible; the host layer (`src/main.js`, `src/preload.js`) is what changes per platform. |
| `reference/screenshots/*.png` | 84 screenshots of every screen, dialog, theme and the alarm and pop-up windows, made from `tools/sample-data.js` with a 1180×760 main window. The target look on desktop. Mobile layouts follow `platforms/mobile-common.md`. |
| `reference/assets/` | App icon (`icon.png` 256 px, `icon.ico` 16–256 px, `tray.png` 32 px), vector masters (`svg/`), and every platform's icon set already made: `png/` (16–1024 px), `linux/hicolor/…`, `macos/icon.icns` + `trayTemplate.png`/`@2x`, `ios/AppIcon-1024.png` (opaque, full bleed), `android/` (adaptive foreground/background, legacy mipmaps, white notification icons, Play Store 512 px). `sounds/<id>.wav` and `<id>.caf` are the five built-in sounds (chime, bell, marimba, beeps, clock) as files, rendered by `tools/sounds.js` (for notification sounds). |
| `reference/fixtures/` | `reminderfox-addon-sample.ics` and `reminderfox-addon-full.ics`, plus `reminderfox-addon-prefs.js` (the add-on's list names, as its profile's `prefs.js` holds them; the UI checks put it beside a copy of the full file) and `archive-sample.ics` (an archive.ics as 0.2.6–0.5.0 left it, for the archive-to-list check): files written the way the add-on writes `reminderfox.ics`. Unit-test fixtures and the compatibility benchmark. |

If anything in the screenshots and this text disagree, this text wins.

**Work method.** Start by building and running the reference source on Linux (it runs there unchanged: `npm ci && npm
test && tools/e2e.sh`), so you have a working oracle. Then build the target. Keep the Store, the UI and the tests shared.
Port the host. Run the shared tests against your build, and compare its screenshots with the reference. Don't
re-design: same element ids, classes, wording, colours and behaviour.

---

## 1. The product in one page

- **Reminders** happen at a time: a date (and time or all day), an optional end, repeats, up to ten alarms, a category, a
  location, a link and notes. They can be starred (important), marked "remind me daily until completed", and ticked
  per occurrence. One date of a repeating reminder can be changed on its own (0.9.8).
- **Undo** (0.9.8): the last 20 changes can be taken back, beside the message, in the status bar or with Alt+Shift+Z.
- **To-dos** have to be done **by** a date (or have no date). Their reminders are a **plan**: remind me (on the due
  date / N days before / from a date) at a time, then once or every day / 2 days / week / 2 weeks / month, until it's
  done, optionally also after the due date. To-dos live in **lists** ("To-Do's" is the main list, plus the user's own), shown one at a time and picked in the
  **List dropdown**, which is itself a tab. Items in a list can be added, **duplicated**, **moved** or **copied** to another
  list and deleted; to-dos can be put in **my order**, flagged "show in the tray tooltip", and converted to a reminder once their date is known
  (**Schedule as a reminder…**).
- **Lists and saved filters.** Reminders tab: Upcoming, Today, Next 7 days, Selected day, Selected month, All reminders, Past,
  Important, plus **saved filters** (the add-on's views: conditions and a relative date range; "Manage reminders…").
  **Show completed** in the Reminders, Month and Lists toolbars; the columns of the Reminders tab and the lists are
  chosen in Settings → Display (0.8.0). Future lists show **every date
  of repeating reminders** for the next 12 months (setting). All and Past show every past date, ticked or not. Month
  headings show a count. Month tab (calendar grid), calendar panel (1–3 mini months, agenda, overdue marks). There is no Archive tab:
  items kept for reference go on a list ("Terminated or Suspended").
- **Alarms**: an alarm stays until it is answered, also one missed while the app was closed (0.9.6); the alarm window (snooze for N seconds/minutes/hours or until a time, Open, Done, Dismiss, Snooze all,
  Dismiss all), the reminder pop-up ("alert slider"), quick alarms, suspend alarms, five built-in sounds or the user's file, repeated every N minutes or
  continuously until the alarm is dealt with, a
  count on the tray/taskbar icon, a templated tray tooltip.
- **Data**: the add-on's `.ics` format (unknown properties survive), import/export, daily, manual (with the settings,
  0.9.8) and before-restore backups, restore with a safety copy, damaged files kept and replaced by their newest good
  backup.
- **Languages** (0.7.0): the same 34 languages as the original add-on (English plus 33 translations), following the
  system language by default, with a Language setting; Arabic and Hebrew right to left.
- **Look**: six themes (Default, Fox, Light, Dark, Ocean, High contrast), starred colour, text size 90–150 %, date and
  time formats, keyboard shortcuts throughout (Alt+Shift and a letter, 0.9.3).
- **0.9.3**: **calendar subscriptions** (read-only calendars from a web address, refreshed on a timer, shown per view,
  `src/core/subscriptions.js`), the **Alarms view** (every alarm ringing, snoozed or to come, with snooze, dismiss,
  ring now, skip and undo, cancel; `src/core/alarmlist.js`), a **Month view that scrolls** through weeks, seven optional
  **item colours** in custom themes, and the list item editor titled "New list item".
- **0.9.4 (beta)**: HTML goes into the page only through `RF.setHTML(el, html)` / `RF.addHTML(el, where, html)` in `common.js` (DOMParser, then script/iframe/object elements, `on…` attributes and unsafe links removed); never `innerHTML` or `insertAdjacentHTML`, which Mozilla's add-on checker flags.
- **0.9.5**: the add-on asks for a calendar site's permission within the click (`permissions.request` with no await
  before it); **subscribed items can be ticked** (`state.subsDone`, kept across refreshes) and a per-subscription
  **Mark past events completed** (`autoDone`); **Day and Week views** in the Month tab, a 24-hour time grid (§6.6);
  **Show completed** comes back to the same items when turned off and on; the **"Terminated or Suspended"** list
  can't be renamed or removed and its items stay out of the Reminders and calendar views (§6.7).
- **0.9.5.1**: a security audit (`docs/security-audit.md` in the source): Electron 44.10.2; calendar downloads read in
  parts and stopped at 10 MB; the desktop main process opens only files picked in a dialog, found by it, or in the data
  folder (`offer()`/`chosen()`), refusing others with "That file was not picked in ReminderFoxAgain, so it was not
  opened."; `RF.setHTML` also drops SVG animation (`animate`, `set`, …); the desktop windows refuse every browser
  permission request; the add-on manifest's `content_security_policy` is `script-src 'self'; object-src 'none'`; the
  email subject is cut to 2,000 characters before scanning. After a data change the Reminders list comes back to the
  **same row** at its top (not the same pixel offset), also if it moved while a dialog was open; at its very top it
  stays at the top. New UI checks `injection.js` and `keep-place.js`.
- **0.9.5.2**: the original ReminderFox's repeat choices in the editor's Repeat menu (Yearly, Yearly by day, Monthly,
  Monthly by day, Weekly, Biweekly, Daily, each naming its day, and More repeat options… for the rest; §6.4). The
  stored rules are unchanged. New UI check `repeat-choices.js`.
- **0.9.6**: alarms and files to rely on, and speed. An alarm stays until it is answered, and what was missed rings at
  the next start (§4.3); alarm keys follow the clock on the wall (§4.2). A damaged file is replaced by its newest good
  backup; files that can't be opened and changes that can't be saved are said, and nothing is overwritten (§4.1).
  `state.json` has a daily copy and is written only when it changes. An edit writes only what changed (§3.1). The Store
  remembers each item's dates (§3.5). A subscription that fails is tried again after 1, 5 and 15 minutes, then every 30
  (`tried`, `fails`), and the same error again redraws nothing. Birthday reminders are removed only when contacts were
  read. Electron 44.13.3, without its download of a spelling dictionary. New modules `src/core/startup.js` and
  `src/host/diskfiles.js`; new tests `reliability.test.js`, `remember.test.js`, `tools/ui/files-*.js`, `alarm-missed.js`.
- **0.9.7**: what was typed is kept, and files from other programs come in right. Escape, or another item opened from an
  alarm, the pop-up, the tray or an email, asks before something typed is lost (§6.4). Read as they are meant: dates in
  short forms (§6.16), time zones a file only names, notes that hold the text of a calendar file (§3.1), list items with
  a start and a due date, repeats that end on a day (§3.2), dates listed or deleted one by one, and the alarm of one
  changed date (§3.5). Invitations to repeating meetings keep their time of day after a clock change and take the
  deleted and changed dates along (`platforms/thunderbird.md`). The person's own words are never translated, also when
  the app uses the same word (§6.13). Events of any length show on all their days (§6.6). New module
  `src/core/zones.js`; new tests `other-programs.test.js`, `tools/ui/typed-text.js`, `own-names.js`, `long-events.js`.
- **0.9.8**: **Undo** (§4.5); **one date of a repeating reminder** changed on its own, or all of them (§3.6, §6.4);
  **several alarms** for one reminder (§3.2, §6.4); **alarms for subscribed calendars** (§4.6); Monthly "On the last
  day" (`BYMONTHDAY=-1`, §3.2); manual, before-restore and before-import backups also hold the settings (§4.1); the
  question before typed text is lost also when the app quits or the Thunderbird tab closes (§6.4); a name for every
  control and spoken messages for screen readers (§6.17); the theme editor's preview shows the item colours and stays
  in sight (§6.11). New modules `src/core/undo.js` and `src/core/settingsfile.js`; new tests `changes.test.js` and
  `tools/ui/one-date.js`, `several-alarms.js`, `undo.js`, `sub-alarms.js`, `alarm-sub.js`, `restore-settings.js`,
  `names.js`, `quit-typed.js`.
- **0.9.9**: **Print and Save as PDF** (§6.18); **invitations, their changes and cancellations, and booking details** in
  emails read exactly, and an email's **weekday that isn't its date's** said (`platforms/thunderbird.md`); the
  **right-click menu by keyboard** (Menu key, Shift+F10; §6.18); on the desktop, **changes made by another program** to
  reminders.ics while the app is open are taken in (§4.7). A new reminder that opens with a time gets the usual alarm
  before that time. New modules `src/core/merge.js`, `src/host/datafile.js`, `src/host/invites.js`,
  `src/host/bookings.js`, `src/ui/print.js`; new tests `outside.test.js`, `mailcal.test.js`, `tools/ui/print.js`,
  `menu-keys.js`, `outside.js`, `tb-mail.js`.
- **0.9.10**: **repeats counted from the day it's done** (§3.7, §6.4); in Thunderbird **suggestions from new email** as
  cards (Add, Edit…, Ignore) and **Remind me if nobody replies** (`platforms/thunderbird.md`). The date finder reads
  ranges ("from 9:00 am to noon") and dates in tables. New module `src/host/suggest.js`; new tests `after-done.test.js`,
  `suggest.test.js`, `mail-suggest.test.js`, `tools/ui/after-done.js`, `tb-suggest.js`.
- **Email (Thunderbird only)**: reminders and list items from an email (date, time and place found), suggestions from new
  email, Open email, Remind me after sending or if nobody replies, tags, Send by email…, birthdays from address books, selected text and .ics links,
  invitations and replies. See `platforms/thunderbird.md`.

## 2. Architecture (all platforms)

```
UI (src/ui: index.html, alarm.html, slider.html, styles.css, themes.css, common.js, app.js, features.js, alarm.js, slider.js)
   │  window.rf — the bridge contract (§5): promise-returning calls + events
Host (Thunderbird: host core in the background page + adapter + bridge · desktop: Electron main + preload · mobile: host core in the WebView + native plugins)
   │  owns files, settings, alarm engine, notifications, tray/badge, dialogs
Store (src/core/store.js on ical.js 2.2.1) — the calendar model, no platform code
   │
Files: reminders.ics · state.json · subscriptions/ · sounds/ · backups/ (archive.ics only as left by earlier versions)
```

- The **Store** is the only code that touches iCalendar. It has no Electron, DOM or Node-only dependencies except
  `crypto.randomUUID()` and the time zone table of `Intl` (both in Node 22 and every WebView this targets).
- The **UI** talks only to `window.rf` (§5) and must not know which host it runs on, except through `meta().platform`
  (§5.1), which hides desktop-only settings on mobile.
- The **host** implements `window.rf` exactly. On desktop that is the Electron main process plus `src/preload.js`. The
  Thunderbird add-on and the phones run the platform-neutral `src/host/core.js` with an adapter for the platform.
- **Shared by every host**: `src/core/alarmlist.js` (what is ringing, answering it, the Alarms view),
  `src/core/startup.js` (opening the files), `src/core/subscriptions.js`, `src/core/undo.js`,
  `src/core/settingsfile.js` (the settings in a backup), and `src/core/zones.js` (time zones by name, used by the
  Store).

## 3. Data layer: `src/core/store.js`

Exports `{ setPhrases, Store, DEFAULT_LIST, describeRecur, dayKey, timeKey, parseCalendars, expandAges, normRemind, remindFirst,
remindAt, REMIND_STEPS }`. `DEFAULT_LIST` is `"To-Do's"`. Reuse the reference file. If you rewrite it, keep every
behaviour below and pass the 31 tests of `store.test.js`, the 26 of `other-programs.test.js` and the 31 of `changes.test.js` unchanged. `setPhrases({t, weekday, month, monthDay, date})` lets the host give the
Store the current language's text function and date formatters, so `describeRecur` and `repeatText` come out translated
(null members = English).

### 3.1 The file is the source of truth

- `new Store(text)` keeps the parsed **ical.js components** and edits them in place. Properties it doesn't understand
  survive load → edit → save. Never rebuild an item from a DTO.
- Parse tolerantly: strip a BOM, normalise line endings, drop blank lines (a line of only spaces inside a folded text
  belongs to it), ignore text before `BEGIN:VCALENDAR`, merge several VCALENDARs, register every VTIMEZONE (one that
  says nothing about its clocks counts as none). A calendar begins and ends only where a line begins (0.9.7): the same
  words in someone's notes must not cut the file. Non-calendar text throws `Error('This file does not contain any
  iCalendar data (no BEGIN:VCALENDAR).')`.
- Items are indexed by UID: `{master, exceptions[]}` (exceptions = components with RECURRENCE-ID).
- `toString()` writes CRLF. PRODID `-//ReminderFoxAgain//ReminderFoxAgain 0.6//EN`. Every edit sets `DTSTAMP`,
  `LAST-MODIFIED` (from `store.clock` when set, for tests) and increments `SEQUENCE`. New UIDs are
  `<crypto.randomUUID()>@reminderfoxagain`. New items' times are floating local time. Zoned imports show in local time and
  report `timezone`.
- **An edit writes only what changed** (0.9.6). `upsert` compares the DTO with `get(uid)`; an unchanged start, end, repeat
  or priority stays as the file has it (DTSTART with its TZID, DTEND or DURATION, EXDATE, RDATE, RECURRENCE-ID, WKST,
  PRIORITY 2–9). A new time is written in the zone the item had. When a series gets a new time or first day, its EXDATEs,
  RDATEs and RECURRENCE-IDs go along: each stays on its day when the series still falls on it, or moves by as many days
  as the first day did, or goes. On load, EXDATEs written another way than DTSTART (left by an edit before 0.9.6) are
  aligned with it.
- **Time zones** (0.9.7, `src/core/zones.js`): a TZID that the file uses but doesn't describe is looked up by its name:
  the IANA names (also at the end of a path such as `/mozilla.org/20050126_1/Europe/Berlin`, or with spaces for
  underscores), the Windows names that Outlook writes (`Tokyo Standard Time`; Unicode CLDR `windowsZones.xml`), and
  whole hours such as `GMT+02:00` or `UTC-5`. Its clock changes come from `Intl`, so nothing is downloaded or bundled.
  A name that nobody knows counts as floating time. `export` and `invite` describe every zone their items use: with two
  yearly rules where the zone keeps to them, else with its changes one by one, ten years ahead.

### 3.2 Properties

| Concept | iCalendar |
| --- | --- |
| Reminder / to-do | VEVENT / VTODO (a to-do may have no DTSTART/DUE; with both, DUE, or DTSTART+DURATION, is its date and its repeat counts from DTSTART, 0.9.7) |
| Title, notes, location, link | SUMMARY, DESCRIPTION, LOCATION, URL; `<1960>` in SUMMARY shows as "66th", `<1960#>` as "66" (per occurrence year) |
| All-day | VALUE=DATE; DTEND exclusive in the file, inclusive in the DTO |
| Repeat | RRULE (+RDATE, EXDATE, RECURRENCE-ID exceptions). An UNTIL that is only a day includes that day, as the add-on writes it (0.9.7). Editable subset below; anything else is `{custom:true, rrule}`, labelled "Custom (…)", written back verbatim |
| Categories | CATEGORIES (merged with X-REMINDERFOX-CATEGORIES on read; written as one CATEGORIES) |
| Important | written PRIORITY:1; read PRIORITY 1–4 or X-REMINDERFOX-PRIORITY:1; a file's own level stays unless the star is changed |
| Reminder completion | X-REMINDERFOX-COMPLETED:YYYYMMDD ("done through") and X-REMINDERFOX-DONE;X-COMPLETED-AT=<UTC>:YYYYMMDD per occurrence |
| To-do completion | STATUS:COMPLETED + COMPLETED + PERCENT-COMPLETE:100; a repeating to-do advances DTSTART/DUE instead |
| To-do list | X-REMINDERFOX-LISTID (absent = "To-Do's") |
| Remind daily until completed | X-REMINDERFOX-REMIND-UNTIL-COMPLETED: 1 waiting, 2 carrying a missed occurrence |
| Show in tooltip | X-REMINDERFOX-SHOW-IN-TOOLTIP (to-dos) |
| E-mail link | X-REMINDERFOX-MESSAGEID (the email's Message-ID, for Open email in Thunderbird; only kept elsewhere) |
| Manual order | X-APPLE-SORT-ORDER (1, 2, 3…) |
| One date changed on its own | a component with the same UID and a RECURRENCE-ID (§3.6, 0.9.8) |
| Alarms | one VALARM each, up to ten in the editor (0.9.8; `alarms` has them all, `alarm` is the first); on one date, a VALARM with ACTION:NONE = no alarm for that date. Relative TRIGGER → `{minutes}` (minutes before start; all-day "9:00 on the day" = −540, "the day before at 9:00" = 900); RELATED=END or absolute → `{keep:true, text}` (left untouched on save). On a to-do with both dates, always as minutes before it is due (0.9.7) |
| To-do reminder plan | X-REMINDERFOXAGAIN-REMIND:`start=before;days=7;at=09:00;every=day;overdue=0` or `start=date;date=YYYY-MM-DD;…`; steps once, day, 2days, week, 2weeks, month; written only for **repeating** plans, beside a standard VALARM (absolute first trigger, REPEAT/DURATION for day/week steps up to the due date or 30). A one-time "N days before" plan is written as an ordinary relative VALARM with no plan property, so add-on files stay in add-on form |
| Repeat after it's done | X-REMINDERFOXAGAIN-AFTER-DONE:`freq=MONTHLY;interval=3` and X-REMINDERFOXAGAIN-LAST-DONE:`20270101`; no RRULE (§3.7, 0.9.10) |
| Waits for a reply | X-REMINDERFOXAGAIN-WAITING: JSON `{"to":[addresses],"since":ms,"subject":"…"}`; the email's Message-ID is in X-REMINDERFOX-MESSAGEID (0.9.10) |
| Archive marks (archive.ics only) | X-REMINDERFOXAGAIN-ARCHIVED (UTC), X-REMINDERFOXAGAIN-ARCHIVE-REASON |
| Settings (backups only) | X-REMINDERFOXAGAIN-SETTINGS on the calendar: `{"v":1,"settings":{…},"ticks":{…}}` (§4.1, 0.9.8) |

Repeat shape: `{freq:'DAILY'|'WEEKLY'|'MONTHLY'|'YEARLY', interval, byday[], mode:'date'|'weekday'|'lastday', nth:1..4|-1, wd,
end:'never'|'until'|'count', until, count}`. `describeRecur` texts: "Daily", "Every 3 days", "Weekly on Tue, Thu, 8
times", "Every 2 weeks on Thu", "Every weekday", "Monthly on day 14", "Monthly on the last day", "Monthly on the last Tue", "Yearly on Oct 24",
"Yearly on the 2nd Mon of Oct", "Daily, until 2026-12-31".

### 3.3 DTO and rows

DTO: `{uid, kind, summary, notes, location, url, categories[], important, allDay, date, time, endDate, endTime, repeat,
repeatText, repeating, occ, alarms[], alarm, remind, timezone, completed, completedDate, doneLog, list, untilDone, showInTooltip, display,
archivedAt, archiveReason, order}`. On a to-do, `date` is the **due-by** date.
`occ` is there only for one date of a series (`get(uid, occ)`): `{start, changed}`.

Occurrence row: `{uid, kind, summary, start, end, date, time, allDay, repeating, repeatText, important, categories,
hasAlarm, completed, completedAt, notes, location, list, untilDone, showInTooltip}`, plus `past`, `history`, `carried`,
`overdueSince` and `occStart` where they apply.

### 3.4 Methods (all exist in the reference)

`list, get (uid, occ: one date of a series), count, categories, todoLists, upsert, upsertOne, upsertAll, seriesWith (§3.6), copyOf, zones, putBack (for Undo), setCompleted (→ 'advanced' for repeating to-dos), remove (item or one
occurrence via EXDATE), occurrences(from,to,{includeTodos,now}), nextOccurrences(from,{count,until,now}) (the next
count occurrences starting before until, default 366 days, the next one always), completedHistory(before,{since})
(without since: every occurrence up to the last ticked one; with since: every occurrence from since, ticked or not, plus
older ticked ones; at most 2,000 per item), alarms(from,to,{now,uids}) (key 'uid|occStart|fireAt', §4.2; `uids`: a Set of the only
items to look at; to-do plans give only the latest fire in the window, key 'uid|due|fireAt'), has(uid),
isDone(uid,occStart), alarmKeyOf(uid,start,at), checkZone(), syncUntilDone, tooltipTodos, categoryCounts, listCounts,
renameCategory (to '' deletes), renameList, moveToList (a to-do: only X-REMINDERFOX-LISTID changes and it leaves the old
list's order; an event becomes a to-do), duplicate(uid,{list,suffix}) (an exact copy of master and exceptions under a new
UID, completion and archive marks cleared; on `list`, or right after the original in My order), removeListItems(name),
setOrder, extract/insert (move an
item whole with its zones), finishedBefore, import(text,{duplicates,category}) (merge by UID; replace only when the incoming LAST-MODIFIED is newer;
`duplicates:'skip'` leaves out a new UID whose title (trimmed, spaces collapsed, lower case) and start day match an item
you have, or one imported earlier in the same call; `category` adds that category to every added or updated item)
→ {added, updated, skipped, duplicates (only when skipping)}, previewImport(text) → {events, todos, existing (same UID),
duplicates (same title and date, new UID)}, export({kinds, uids}), toString`. The host's import adds `lists` (names added from an
add-on profile's `prefs.js` two folders up from the file: `user_pref("extensions.reminderFox.todoLists", "A,B")`).

### 3.5 Behaviours

- **Completion of reminders**: as the add-on: done-through date plus per-day DONE entries. Un-ticking one day inside the
  through range converts the others to DONE entries first. After any change, recompute the through date.
- **Remind until completed**: a flagged occurrence that passed unticked is carried to today (`carried`,
  `overdueSince`) and alarms daily. Flag 1 picks up a miss in the last 90 days (for repeating reminders only one after
  LAST-MODIFIED). Flag 2 carries whatever its age. `syncUntilDone` keeps 1/2 in step. Ticking the carried row ticks
  the original occurrence.
- **To-do plans**: fire k is computed on the local wall clock (days are calendar days; a month step keeps the day or
  uses the month's last day). Fires run from the first reminder to the end of the due date, or indefinitely with
  `overdue=1`, and stop when the to-do is done. "Before" without a due date becomes "from today".
- **The dates of an item** (0.9.7, `datesOf`): what the RRULE gives from the start, and the RDATEs (beside those the
  start counts too), in order, without the EXDATEs; don't take ical.js's `RecurExpansion`, which gets both lists wrong.
  When the last date of an item is deleted, the item goes. Ticking a repeating to-do moves it on by exactly one date:
  deleted dates behind it count towards COUNT, and listed ones behind it go. A date that was changed on its own rings
  its own alarms, for that date only; without any, it rings as the series does.
- **Remembered dates** (0.9.6): an item keeps its dates (`_iter`, `OneDate`), its ticks and its repeat text until
  `_forget(it)`, which every method that changes one of its date, repeat or tick properties calls. The host asks
  `checkZone()` with every alarm check: when the computer has moved to another time zone it forgets all dates and returns
  true (then broadcast `data:changed`).

### 3.6 One date of a series (0.9.8)

- `get(uid, occ)` gives one date by its start, with that date's own fields, alarms and `completed`.
- `upsertOne(dto, occ)` changes only that date: a component of its own, whose RECURRENCE-ID names the date of the series
  it stands for, without the properties of the whole series (RRULE, EXDATE, RDATE, the completion properties). When it
  says the same as the series again, it is taken out. A date that is moved shows in its new place, its tick goes along,
  and every list has it once.
- `upsertAll(dto, occ)` takes what was changed on the date shown and changes the series with it (`seriesWith`): texts,
  star, alarms, time; a date on another day moves all of them, and a rule by week day or day of the month, by as many
  days. After any change to the series, the dates changed on their own get what they had in common with it, and keep
  what is their own.
- Of two dates at the same moment, opening, changing and deleting mean the one that was changed on its own.
- A file whose change counts for a date and all later ones (RANGE=THISANDFUTURE) keeps every date; such a date is edited
  with the whole reminder.

### 3.7 Repeats counted from the day it's done (0.9.10)

DTO `repeatAfter: {freq, interval} | null` (with it `repeat` is null and `repeating` false) and, read-only, `lastDone`.
`repeatText`: "After it's done: 3 months". The item has one date. `setCompleted(uid, true)` moves it to the day it is
done plus the interval (the last day of a month without that day): start, due date, end, a to-do's plan and alarms at a
fixed moment all go along by the same number of days; it is open again, LAST-DONE is noted, and the call returns
`'advanced'`. Chosen for an item that is done already, or in place of a rule, it counts from the last day it was done. A
DTO without `repeatAfter` leaves it as it is; `repeat` or null removes it. `finishedBefore` never lists such an item; a
copy starts without LAST-DONE and WAITING. `waiting(uid?)` lists the open items that wait for a reply, `answered(uid)`
completes one and removes the property.

## 4. Host responsibilities (platform-neutral; desktop reference: `src/main.js`)

### 4.1 Files

Data folder per platform (see the platform file), overridable with env `RF_DATA_DIR` on desktop. It holds
`reminders.ics`, `archive.ics`, `state.json`, `subscriptions/<id>.ics`, `sounds/alarm-sound.<ext>` and `backups/`. Every
write is atomic: write `<file>.tmp`, sync it to the disk, then rename it, trying again for a moment while another program
has the file open (`src/host/diskfiles.js`). Every data change: back up if needed, save, broadcast `data:changed`, refresh the
tray/badge, re-check alarms.

- **Opening the files** (`openFiles` in `src/core/startup.js`, 0.9.6, every host): read `state.json`, `reminders.ics` and
  `archive.ics` before anything is decided or written.
  - *Damaged* (it can't be parsed, or is empty or only zeros): keep it as `<file>.unreadable[-n]` and use the newest good
    copy in `backups/` (for the reminders one with an item in it, for the settings `state-YYYY-MM-DD.json`). `loadError`
    says so: "Your reminders file was damaged and could not be read. ReminderFoxAgain is using the backup from <date>
    instead (<n> items); changes made after it may be missing. The damaged file was kept as reminders.ics.unreadable."
    The window shows it in a dialog with **Restore from a backup…**. Without a backup the list is empty and says why. An
    unreadable archive is kept the same way and blocks every archive write with a clear message.
  - *Can't be read just now* (another program has it open, the storage isn't ready): `openFiles` rejects, and the host
    tries again instead of starting with an empty list. After a few seconds the desktop app asks "ReminderFoxAgain can't
    open your reminders" (Try again / Quit). The host core says so in the window, refuses every call that would change or
    save something (`WHILE_CLOSED` lists the others) and tries every 15 s.
- **A write that fails** doesn't lose the change: it stays in memory, `meta().saveProblem` is true, `save:state` goes to
  the windows, and it is written again with every alarm check until that works.
- **Backups**: daily `reminders-YYYY-MM-DD.ics`, `archive-YYYY-MM-DD.ics` and `state-YYYY-MM-DD.json` (0.9.6) before the
  first write of a day (keep 30 each); `manual-<stamp>.ics` (lists plus archive in one calendar, archived items keep their marks);
  `before-restore-<stamp>.ics`.
- **Settings in a backup** (0.9.8, `src/core/settingsfile.js`): manual, before-restore and before-import backups also
  hold the settings, themes, empty lists and categories, saved filters, subscriptions and the ticks in those. Left out:
  starting with the system, the tray, the sound file, one-time flags. Read back, only known settings of the right kind
  count. `describeBackup` gives `settings: true`, and Restore then has a ticked box "Bring back its settings, lists,
  saved filters and calendar subscriptions too" (`restore(file, {settings})`). Never in an export or a daily backup.
- **Import** (0.7.0): `previewImport(files)` totals the Store's `previewImport` over the files plus `{files (names),
  current (items you have)}`. `importPaths(files,{mode,duplicates,category})` first parses every file (one bad file
  changes nothing). `mode:'replace'` writes `backups/before-import-<stamp>.ics` (lists plus archive, labelled "Saved
  before an import replaced everything" in Restore), starts from an empty Store and imports with duplicates allowed;
  `mode:'add'` merges. A new category is added to `settings.categories`. Result `{added, updated, skipped, duplicates,
  lists, replaced:{count, safety}|null}`.
- **Restore** a backup: write `before-restore-…` first. `archive-*.ics` replaces only the archive. A backup with archived
  items, or a manual or before-restore one, replaces both. Anything else replaces the lists. Then run `archiveToList()`. Result `{items, moved, list, safety}`.
- **Archive from earlier versions** (`archiveToList()`, on start and after every restore): if `archive.ics` has items,
  copy it to `backups/archive-before-list-<stamp>.ics`, then move each item into the lists (archive marks dropped) and
  onto the "Terminated or Suspended" list (`moveToList`: a reminder becomes a to-do), skipping UIDs already in the
  lists; write `reminders.ics` before `archive.ics`; add the list name to `settings.lists`; report the count as
  `meta().archiveMoved` (toast "N archived items moved to the “Terminated or Suspended” list" + Show).

### 4.2 `state.json`

`{settings, bounds, dismissed:{key:ms}, snoozed:{key:{until, alarm, under?}}, waiting:{key:1}, lastCheck:ms, keyFormat:3,
quickAlarms:[{id,text,notes,at}], suspend:{since,until|null}|null, subsDone}`. It is written only when something changed.
Dismissed keys are pruned after 7 days, or later while the alarm could still count as new.

An alarm's **key** is `uid|occStart|fireAt`. Since 0.9.6 a time that follows the clock on the wall is written as that
(`20261020T090000`), and one that belongs to a time zone in epoch ms, so an answered alarm stays answered when the
computer moves to another time zone. `upgradeKeys()` converts the keys of earlier versions once (`keyFormat`; 3 since 0.9.7, because
a time in a zone that the file only names now belongs to that zone), and a
`state.json` from before 0.9.6 takes the time it was last written as its `lastCheck`.

Settings defaults:

```
startWithWindows:true, closeToTray:true, weekStart:0, defaultAlarm:null, snoozeAmount:10, snoozeUnit:'minutes',
alarmSound:true, theme:'', soundFile:null, soundName:'', resoundMinutes:0, alarmTone:'chime',
sliderEnabled:false, sliderShow:'both', sliderEvery:60, sliderKeep:15, sliderCorner:'br', sliderSound:false,
upcomingDays:15, badge:'today', textSize:100, dateFormat:'', timeFormat:'', sidePanel:true, miniMonths:1,
mapService:'google', todayLabel:'[time]  [reminderDesc]', upcomingLabel:'[shortMonth] [date]  [reminderDesc]',
tooltipUpcoming:true, lists:[], categories:[], views:[], repeatAhead:'m12', pastRepeatDays:'all',
hideRepeating:false, hideCompleted:false, todoSort:'date', language:'',
remColumnsHidden:[], todoColumnsHidden:[], customThemes:[]
```

`language` is `''` (follow the system language) or a code from §6.13. 0.8.0: `alarmTone` is `chime|bell|marimba|beeps|clock`
or `file` (use `soundFile`; on load, a missing `alarmTone` becomes `file` when `soundFile` is set, else `chime`; choosing a
file sets `file`, and `soundData()` returns `null` unless the tone is `file`). `resoundMinutes` `-1` = continuously
(§6.8). `hideCompleted` is the Reminders toolbar's Show completed (inverted). The Month toolbar's Show completed is not a setting (0.8.1: ticked at every start;
a leftover `monthShowDone` from 0.8.0 is deleted on load). `customThemes` (0.8.1) holds your own themes (§6.11).
`remColumnsHidden` / `todoColumnsHidden` list hidden column ids (`chk imp date day time repeat cat alarm`; lists have no
`day`). `todoSort` is `manual|date|time|summary|important|completed|repeat|category|alarm`.

Upgrades on load: `snoozeMinutes` → amount + unit; theme "light" from before 0.2.4 → "fox" (`themeVersion:2`).

### 4.3 Alarm engine

`checkAlarms()` runs at start, every 15 s, after every change, after resume from sleep and after unlock. It also arms
exact timers for the next snooze end, quick alarm and end of suspension.

1. Write again what couldn't be saved, `checkZone()`, `syncUntilDone`.
2. `dueAlarms()` (`src/core/alarmlist.js`, 0.9.6): the Store's alarms since `lastCheck`, and at least the last **48
   hours**, so what was missed while the app was closed rings at the next start, however long that was. Further back only
   for items with an unanswered or snoozed alarm from then. Plus due quick alarms (key `quick|<id>|<at>`).
3. Drop dismissed and still-snoozed keys. Add back snoozes that have ended, even if the item's alarm changed
   (`snoozed[key].alarm` keeps a copy); drop a snooze whose item is ticked or gone.
4. What is left goes into `waiting` and stays until it is dismissed, snoozed or done, or its item no longer has it. The
   newest comes first. Dates of one reminder that are over fold into its newest card: `earlier` holds their starts,
   `folded` their keys, which Dismiss and Snooze answer together with it; Done ticks only the date shown.
5. Suspended → show nothing (what fell due shows after resuming). Otherwise new keys open or raise the alarm surface and
   ring.
6. Push the due list to the alarm surface (`alarms:update`), refresh the tray tooltip and badge, and save `state.json` if
   something changed.

Snooze accepts whole seconds from 1 to 999 × 3600. "Until a time" is converted in the UI (earlier than now = tomorrow).
Done ticks the occurrence or to-do. A quick alarm's Done or Dismiss removes it.

### 4.4 Pop-up, tray tooltip, badge

- **Reminder pop-up** (alert slider): today's and upcoming (next `upcomingDays`) open items, at start (8 s) and every
  `sliderEvery` minutes when enabled, unless suspended or empty (unless forced). It closes after `sliderKeep` seconds
  unless hovered. Clicking an item opens it.
- **Tray tooltip**: today's reminders with `todayLabel`, then upcoming with `upcomingLabel` (if `tooltipUpcoming`),
  then "To-do  …" lines for show-in-tooltip to-dos. "— alarms off until …" when suspended. Cut to 127 characters.
  Variables: `[reminderDesc] [time] [timeUntil] [daysUntil] [longDay] [shortDay] [longMonth] [shortMonth] [numMonth]
  [date] [longYear] [shortYear]`.
- **Badge**: the count of today's (or today's and upcoming) open items. The main window draws it (a 32 px tray image
  and a 16 px overlay) and passes PNG data URLs to `setBadge`. Platforms without overlays use their native badge.

### 4.5 Undo (0.9.8, `src/core/undo.js`)

The host runs every call of its pages through `history.run(channel, args, fn)`. The channels in the table `STEPS` (save,
delete, tick, move, copy, duplicate, order, import, renaming or removing a list or category, Done in the alarm window)
become a step when they changed something: the whole items as they were, the names of lists and categories, ticks in
subscriptions, and what became of the items' alarms. The last 20 steps, in memory only. Taking one back puts back just
that and leaves alone what changed since; an earlier step only when no later one touched the same. What the person
didn't do (replies to invitations, birthdays from the address book) is no step and takes its item out of the steps.
Settings, saved filters, subscriptions and restores are no steps.

### 4.6 Alarms for subscribed calendars (0.9.8)

A subscription has `alarm`: null (none, at first), `'own'` (the alarms its events have) or minutes before every event;
an event that lasts all day rings at 9:00, on the day or as many days before. `alarmSince`, the time of that choice,
keeps everything due before it from ringing. The card and the Alarms view name the calendar; Done ticks the event
(`subsDone`).

### 4.7 Changes by another program (0.9.9, desktop; `src/host/datafile.js`, `src/core/merge.js`)

The app keeps the text of `reminders.ics` as it last read or wrote it, and the file's time and size then. It looks at the
file before every call of its pages, before every save, when the window gets the focus and with every alarm check. When
the text is another one:

- What changed is found item by item (by UID) between that text and the file. Without changes of its own the app takes
  the file as it is and writes nothing. With changes that aren't in the file yet, it puts them on top: of an item changed
  in both places the newer LAST-MODIFIED is kept, and the other goes to `backups/changed-twice-<stamp>.ics`; a deletion
  gives way to a change.
- Before that, today's daily backup is made if there is none yet. Undo steps about those items go.
- A file that can't be read is looked at again for 3 seconds (it may be half written). After that a copy goes to
  `backups/changed-outside-<stamp>.ics.unreadable` and the app writes its own again. The same when the file is gone.
- The pages get `data:changed` and `data:outside {uids, twice, unusable, damaged}`, and say it. An item open in the editor
  is shown afresh, or, with something typed, it is said that saving replaces the other change.

## 5. The bridge contract: `window.rf`

Every call returns a Promise. Errors reject with a readable message, which the UI shows via `guard()`. This is the full
list in `reference/source/src/preload.js`; every host must provide all of them (platform files say which ones are
no-ops or behave differently).

**Data**: `range(from,to,{includeTodos})`, `next(from,{count,until})`, `history(before,{tickedOnly})`, `all()`,
`get(uid,occ?)`, `save(dto,{occ,only})` (0.9.8: `occ` the date edited; `only` just that one, else all), `series(dto,occ)` (the
whole reminder with what was changed on that date, not saved), `undoable(now)`, `undo(id?)`, `remove(uid,occ)`, `complete(uid,done,occ)`, `moveToList(uid,list)`, `duplicate(uid,{list,suffix})`,
`setOrder(uids)`,
`meta()`.
**Lists/categories**: `renameList(from,to)`, `removeList(name,{deleteItems})`, `renameCategory(from,to)`.
**Settings/files**: `setSettings(patch)`, `importIcs()`, `importPath(p)`, `pickIcs(kind)` (`'any'`: one or more files,
`'old'`: one reminderfox.ics → paths or null), `previewImport(files)`, `importPaths(files,opts)` (§4.1), `exportIcs({kind})`, `findOld()`, `pickOld()`,
`printPaper()`, `printPdf(name)` (0.9.9, §6.18; `printPdf` only where the host can write one), `openDataFolder()`, `openUrl(u)`, `chooseSound()`, `soundData()`, `backupNow(choose)`, `backupList()`,
`backupDescribe(file)`, `backupChoose()`, `backupRestore(file,{settings})`, `openBackups()`; desktop only: `typed(on)` and
`leave(answer)` (typed text when the app quits, §6.4).
**Alarms**: `alarmState()`, `snooze(key,seconds)`, `dismiss(key)`, `dismissAll()`, `completeAlarm(key)`, `openAlarm(key)`,
`hideAlarm()`, `quickList()`, `quickAdd({text,notes,at})`, `quickRemove(id)`, `suspend(until|null|0)`, `suspended()`,
`sliderState()`, `showSlider()`, `closeSlider()`, `openFromSlider(uid,start)`, `setBadge(trayUrl,overlayUrl,text,count)`.
**Alarms view, subscriptions** (0.9.3): `alarmsList(days)`, `unskipAlarm(key)`, `subsList()`, `subsAdd({url})`,
`subsUpdate(id,patch)`, `subsRemove(id)`, `subsRefresh(id)`, `subsRange(from,to,view)`, `subsNext(from,opts,view)`,
`subsCopy(uid)`.
**Language** (synchronous, read once at page load): `i18n` = `{lang, dict, dateLocale, collect, systemLang}` and
`i18nMissing(text)` (records untranslated text when `RF_I18N_COLLECT` is set).
**Events** (`on(channel, fn)` → unsubscribe): `data:changed`, `settings:changed`, `alarms:update`, `alarms:ring`,
`ui:new {kind}`, `ui:edit {uid,start}`, `ui:quick`, `ui:suspend`, `ui:alarms`, `slider:update`, `save:state` (true: a
change couldn't be written; false: all is saved again, 0.9.6), `ui:leave` (desktop, about to quit with something typed,
0.9.8), `ui:print`, `data:outside` (desktop, §4.7), `ui:found` (add-on: what an email brought) (0.9.9), `sug:changed {n}` and `ui:suggestions` (add-on, 0.9.10). Only the
add-on's bridge has `suggestions()`, `takeSuggestion(id)`, `dropSuggestions(ids)` and `backSuggestion(id)` (0.9.10).

### 5.1 `meta()`

`{categories, todoLists, settings, suspend, listCounts, categoryCounts, dataFile, count, archiveCount, archiveFile,
loadError, loadFiles, closed, saveProblem, version, archiveMoved, undo, platform}`. `undo` is the newest step that can be
taken back, `{id, what, title}`, or null (0.9.8). Since 0.9.6 `loadFiles` names the files
`loadError` is about (`reminders`, `settings`, `archive`), `closed` is true while they can't be opened, and `saveProblem`
while the last changes aren't saved. **`platform`** is new in the multi-platform build:
`'windows'|'linux'|'macos'|'android'|'ios'`. The UI uses it only to hide or relabel platform-specific controls (§6.12).

## 6. The UI

Reuse `reference/source/src/ui/` (markup, `styles.css` (given, unchanged), `themes.css`, and the scripts). Every
screen in `reference/screenshots/` must look the same on desktop targets. Only the changes listed in §6.12 and the
platform files are allowed. Behaviour summary (the reference source is exact):

### 6.1 Main window

- Top bar: brand "ReminderFox**Again**", **＋ Reminder** (Alt+Shift+A) and **＋ List Item** (Alt+Shift+O, `#addTodo`), both `btn primary` (same orange), **⏰ Quick alarm** (Alt+Shift+Q),
  search (Alt+Shift+K), **⚙ Settings**. (Import and Export are in Settings → Data; Alt+Shift+I and Alt+Shift+X.) The status bar has **⏰ Alarms** (the Alarms view, Alt+Shift+L); the Reminders and Month toolbars have **📅 Calendars** (subscriptions, ticked per view).
- Tabs: Reminders (open count), the **List dropdown** (`div.tab.tab-list[data-tab=todos]` holding `select#todoList`), Month;
  ◧ toggles the calendar panel (Alt+Shift+B).
- Status bar: item count, version, "↶ Undo" (`#undoLink`, only when there is something to take back; its tooltip says
  what: `Undo: {what} “{s}” (Alt+Shift+Z)`, 0.9.8), "🔔 Alarms on" / "🔕 Alarms suspended until … · Resume", "Data file".
- Messages (`toast`) after a delete, a tick, an edit, a new item, a move, a copy or an import have an **Undo** button
  when that changed something, and stay 8 seconds.
- **Not saved** (`#notSaved`, 0.9.6): a bar under the top bar while `meta().saveProblem` is true: "Your last changes are
  not saved yet. ReminderFoxAgain keeps trying, so please leave it open." with **Save a copy…** (an export of everything).
- Calendar panel: 1–3 mini months (prev/next on the outer ones), dots for open items (starred colour for important), a
  red mark under past days with an open to-do or remind-until-completed reminder, Today / Go to… (Alt+Shift+J) / Show day in
  list, and the day agenda.

### 6.2 Reminders tab

Show: Upcoming (default), Today, Next 7 days, Selected day, Selected month, All reminders, Past, Important, an optgroup
"Saved filters" (one option per saved filter, `view:<i>`), and "Manage reminders…" (0.8.0; it opens the saved filters
dialog). Category filter, then **Show completed** (`#remDone`, 0.8.0: ticked at first; toggling it keeps your place, §6.15; unticked hides ticked reminders
in every Show choice and in search, = `hideCompleted:true`; there is no "Hide completed reminders" setting any more).
Upcoming, All, Important, search and date-less saved filters project repeats per
`repeatAhead` (`m1|m3|m6|m12|m24` every date in N months, `n1|n2|n3|n5|n10` next N dates; default m12). All and Past
add past occurrences per `pastRepeatDays` (`all|730|365|90`). Saved filters without a date range use the older
ticked-only history. The hint for a saved filter reads "Saved filter “Name” · N reminders". Rows are oldest first, grouped by month (not in Selected day). **Each month heading shows "N reminders" on the
right.** The hint shows the range and count. On a filter's first visit, the list scrolls to the row nearest today
(Past: bottom). Afterwards it restores its position. Row flags: Overdue since…, Until done, Tooltip, 🔔 plan (to-dos).

### 6.3 Lists (0.5.0; dropdown in the tab bar since 0.6.0)

The **List dropdown** (`#todoList`) is the Lists tab itself: mousedown, or Enter/Space/arrow keys, on it switch to the
Lists view; picking a list shows it. It has its own box in the bar (`.tab-select`: card background, `--line-strong`
border, orange border and text while its list is shown, keeping the tab bar at 48 px). The chosen option reads "List:
Name (n)" (only the selected option carries the prefix; the others show plain names, from each option's `data-label`).
It holds an optgroup "Lists" with "To-Do's" and every
custom list as "Name (open count)", then "All lists (n)", a disabled separator, "＋ New list…" and "Manage lists…" (the
two actions run and put the dropdown back on the list shown). The list shown is remembered (localStorage `todoList`);
＋ List Item adds to it; an empty list says "“Name” is empty". All lists shows a "· Name" sub-label on rows. The toolbar has Category,
**Order** and then Show completed (0.8.0 order; toggling Show completed keeps your place, §6.15). Order (`#todoSort`) offers My order (drag rows or Alt+↑/↓), Due by
(the default), Time, Description, Important, Completed, Repeat, Category and Alarm: every column. Completed items stay
at the bottom, except with Completed, which lists them first (most recently completed on top); ties go by due date.
Time: timed items first, by time. Description: A–Z, locale-aware, numbers in order. Important, Repeat, Alarm: those with
it first (Repeat then by its text). Category: by the first category A–Z, uncategorised last. A second row (`#tbTodoActs`) always shows "Selected
item: Duplicate · Move to… · Copy to… · Delete" (greyed out until a row is selected) and the "n open · n done" hint, so
selecting never shifts the layout. Duplicate (also Alt+Shift+D and the menu) = `duplicate(uid,{suffix:' (copy)'})` with a
toast "Duplicated “…”" + "Edit the copy". Move to… / Copy to… open the list dialog (copy keeps the original; a reminder
can be copied to a list, becoming a to-do there). Removing a list that has to-dos asks "Move to “To-Do's”" (focused) or
"Delete list and to-dos". Import from an add-on profile also adds the lists named in its `prefs.js`
(`extensions.reminderFox.todoLists`), in order, and the import summary names them. There is no per-list tab and no
"Show each to-do list as its own tab" setting any more. Column "Due by". The 🔔 flag describes the plan ("daily from 7 d
before"). Repeating to-dos advance when ticked ("Done — moved to the next date").

### 6.4 Editor

Reminder/To-Do switch, title + ★, Date/Time/All day (to-dos: **Due by**, **Any time**, **No date**), Ends (reminders),
Repeat box with live summary (the menu `#edFreq` has the original ReminderFox's choices, each labelled with the day
it means from the item's date, as "{name}: {detail}": Does not repeat, **Yearly** ("On November 10"), **Yearly by day**
("On the 2nd Tuesday of November"; a 5th week = the last), **Monthly** ("On day 10"; when the date is the last of its month also "On the last
day", 0.9.8; for the 29th, 30th and 31st a note: "Months without that day are skipped."), **Monthly by day** ("On the 2nd
Tuesday"), **Weekly** ("Tuesday"), **Biweekly** ("Every 2 weeks on Tuesday"), **Daily**, **After it's done** (0.9.10), and **More repeat options…**,
which shows every N `#edInterval` with a unit select `#edUnitSel` (days, weeks, months, years), the week days, by date
or by week day, and Ends; it starts from the choice it replaces. An item opens on the choice it is exactly, else on
More repeat options…, or on "Custom (…)" for a kept rule. After it's done shows only the number and the unit, "↻ After
it's done: 3 months · Last done: Jan 1" and "The next date is counted from the day you tick it."; choosing it for a
reminder ticks remind-until-completed), Alarm (reminders; a row for each, with ✕ "Remove this alarm" from the second on, and "＋ Another alarm" up to ten, 0.9.8) or **Remind me** box (to-dos: start choice, date, at, then …, "until
it's done", "also after the due date", a summary line such as "Every day at 9:00 AM, from Tuesday, October 27, 2026,
until it's done or due (Nov 3)."). Then remind-until-completed (reminders) or show-in-tooltip (to-dos), Category (▾
picker), List, Location (🗺 map), Link (↗), Notes. Footer: Delete…, **Schedule as a reminder…**
(to-dos), Completed (to-dos), Cancel, Save (Alt+Shift+S). Age preview for `<1960>`. Validation toasts as in the reference. For an item with a time zone of its own: "This item keeps
the <zone> time zone. The times shown here are your local time." (0.9.6)

**One date of a repeating reminder** (0.9.8). Opened from a list, the calendar or an alarm, the editor shows that date: its
own day, time, texts and alarms. The Repeat box is one line with the repeat in words and **Edit…**, which shows the whole
reminder with what was typed so far. When something of that date was changed, Save asks "Change repeating reminder" / "“X”
repeats (Weekly on Wed). Change just the one on <date>, or every occurrence?" with **Cancel**, **Only this one** and
**All occurrences**.

**What was typed is kept** (0.9.7, `keepTyped` in `app.js`): Escape, or another item to open (from an alarm, the pop-up,
the tray or an email), asks first when something in the editor isn't saved yet: "Save your changes?" / "What you entered
here isn't saved yet." with **Keep editing**, **Don't save** and **Save**; Escape on the question closes only the
question. Unchanged, the editor closes at once, and Cancel always does. Quick alarm, the saved filter editor, the theme
editor and Invite people ask the same way, with their own main button in place of Save. Since 0.9.8 also when the whole
window goes: the desktop app asks before it quits (tray, menu, the window's ✕, the system; a page that doesn't answer
within three seconds doesn't keep it from quitting), and in Thunderbird the page's `beforeunload` makes Thunderbird ask.

### 6.5 Dialogs

Confirm/message (`#confirm`, as wide as its buttons need: look at the three buttons in French); **Import** (`#importDlg`, 0.7.0: every import — welcome page, Settings → Data, Alt+Shift+I,
the old-add-on finder — goes through it: the file names, "N reminders and N list items; N already here (the newer copy
is kept); N look like duplicates (same title and date as an item you have)", **How** = "Add to what I have" (default) or
"Replace everything (your N items are saved as a backup first)" (asks again, Cancel focused), **Duplicates** = "Skip
items with the same title and date as one I have" (default) or "Import them anyway" (disabled with Replace),
**Category** = a text box with the known categories as suggestions, empty = none); Export; Settings (sections General, Alarms, Display, **View** (0.8.0, formerly Lists; `data-st="lists"` kept), Data); Quick
alarm; Suspend; **Manage reminders** (`#viewsDlg`, 0.8.0 wording: title "Manage reminders", "A saved filter shows just the
reminders you want in the Reminders tab…", "＋ New saved filter…", "No saved filters yet…", "Delete saved filter?") and
the saved filter editor (`#viewEdDlg`: "New saved filter" / "Edit saved filter"; no dialog text says "view"); Lists manager; Categories manager and picker; Move to list / Make it a to-do / Copy to list / Copy to a list; New list; **Schedule as
a reminder** (date, time or all day, alarm, keep repeating for repeating to-dos; toast "Now a reminder on …" with Show);
Go to date; Restore from a backup; ask-text. Ids, wording and behaviour are as
in `features.js` and `app.js`.

### 6.6 Month tab

A scrolling run of whole weeks from the week-start day (0.9.3), six to a view, snapping to weeks, extending near either end, the month in focus in the title and the others dimmed; ‹ › and Page Up/Down move a month. The toolbar's **Show completed** (`#mDone`, 0.8.0; since 0.8.1 **ticked at every
start**, and unticking lasts until the app closes; kept in the window's state, not in settings) decides whether completed items show here: unticked, neither ticked reminder occurrences nor
completed list items appear; ticked, both do, struck through. **The calendar panel's mini months (dots, overdue marks)
and day agenda never show completed list items** (0.7.0); they stay in their list (Show completed). Chips: time, ☐ for to-dos, ★ for important, all-day solid, carried with a red
edge. An item shows on each of its days, however long it lasts (0.9.7). As many chips as fit, then "+n more". Clicking edits, double-clicking adds a reminder, "+n more" shows that day
in the list, "Show to-dos" toggles to-dos.

**Day and Week views (0.9.5).** A `.seg` switch `#calMode` (Day | Week | Month, remembered in localStorage `calMode`;
the tab takes the view's name, from the catalog keys "Day (calendar view)" and "Week (calendar view)") picks the view.
Day shows `S.selDay`, Week its week from the week-start day. Both are a time grid in `#calDays`: a heading row, an
**All day** row (all-day, carried and untimed items as chips) and a scrolling body of 24 hours (48 px an hour, hour
labels in a gutter) where each timed item is placed at its start, as tall as it lasts (no end = 30 minutes, at least
20 px), overlapping items side by side in lanes; a red line at the time now on today. It opens at 7 AM (or the first
item, when earlier) and keeps its scroll position. ‹ › and Page Up/Down move a day or a week; Today, Go to… and the
calendar panel move it; clicking an item edits it; double-clicking in the hours adds a reminder at that half hour.

### 6.7 No Archive tab (0.6.0)

There is no Archive tab, no Move to archive… (menu or editor), no Archive finished items… and no "The archive" export
choice. Items kept for reference go on a list; earlier versions' archives are moved there on start (§4.1). Since 0.9.5
the **"Terminated or Suspended"** list can't be renamed or removed (`lists:rename` / `lists:remove` throw; the Lists
dialog shows "archive" instead of Rename… and Remove…), and its to-dos are left out of every Reminders and calendar
view (`rangeWithSubs` / `nextWithSubs` in the renderer); its own list still shows them.

### 6.8 Alarm window (`alarm.html`, `alarm.js`)

One card per reminder with a due alarm, the newest first: ★ + title, the when-line ("**Today, 12:46 PM** · in 4 min"; late:
"**Tue, Dec 22, 5:00 PM** · 2 days ago", the date in red; all-day; quick: "Quick alarm · set for …"; to-dos: "**To-do** · due by Thu, Oct
29" + "· overdue"), then "Also missed: Dec 24, Dec 23, Dec 22 and 1 more" for earlier dates that share the card (0.9.6),
location and notes. Actions:
amount + unit (seconds, minutes, hours, until…) + Snooze, Open, Done, Dismiss. Footer: Snooze all <default>, Dismiss
all; "–" hides the window. The controls fit on one row at 500 px with up to three cards (a scrollbar showing). Sound:
the chosen built-in sound or the user's file, repeated every `resoundMinutes` while alarms are showing. With
`resoundMinutes:-1` ("Continuously until cleared", 0.8.0) it plays again 1.2 s after it ends, until you Snooze (a valid
amount), Open, Done or Dismiss any card, Snooze all, Dismiss all, hide the window ("–" or Esc), the list empties, or the
setting changes; the next alarm that arrives starts it again. `RF.playSound(url, tone)` resolves when the sound ends or
is stopped, `RF.stopSound()` stops it. Tests: `window.__rfAlarm.{ring, silence}` and `window.__rfRinging`.

### 6.9 Pop-up (`slider.html`, `slider.js`)

Title "Today · N reminders" or "Coming up", groups "Today · <date>" and "Next N days", × closes. It rings at most once
per show.

### 6.10 Welcome page

Shown when there are no items, nothing left in an old archive, `welcomeDone` is unset, and `loadError` is empty (a list
that is empty because of a damaged file isn't a new one). Subtitle "Your reminders, to-dos and alarms as a Windows app — a tribute to the
original ReminderFox add-on." Options: one per found add-on file ("Import from your ReminderFox add-on"), "Import a
reminderfox.ics or other calendar file…", "Start with an empty list" ("You can import later from Settings → Data.").

### 6.11 Themes, formats, keyboard

Six themes (`data-theme` on `<html>`), starred colour tokens `--imp*`, High contrast with larger text and heavier
lines, plus **your own themes** (0.8.1): `settings.customThemes` = `[{id, name, bg, surface, ink, accent, star}]` (five
`#rrggbb` colours) and `theme:'custom:<id>'`. `RF.applyTheme(id, customThemes, preview?)` sets `data-theme="custom"` and
writes every token inline on `<html>` from `RF.themeVars(t)`: surface-2/3 and lines are the surface mixed 5/9/11/22 %
toward the text; ink-2/3 the text mixed 28/46 % toward the background; fox-hover 12 % toward white (dark) or black;
fox-ink the accent if its contrast on the surface is ≥ 4.5, else mixed 40 % toward the text; soft tints the background
mixed toward the accent (15/7/22 % light, 28/14/36 % dark); `--on-accent` black or white, whichever contrasts more;
imp-ink and imp-soft likewise from the starred colour; `color-scheme` dark when the background's luminance is < 0.18.
A built-in theme removes the inline tokens. The alarm window and the pop-up pass `customThemes` too; the host sets the
native theme (dark/light) and window background from a custom theme's background. Settings → General: the Theme
select (built-ins, then an optgroup "Your themes"), a swatch per theme, then "＋ New theme…", "Edit…" and "Delete…"
(the last two only for your theme). The editor (`#themeDlg`): Name (required, unique, not a built-in name), "Start
from" (any theme; `RF.THEME_COLORS` for the built-ins, Default = Fox or Dark by the system), five rows of a colour
picker + a `#rrggbb` box (bad codes are marked and ignored) with a hint, a preview card that stays in sight and shows a
past, today's, a coming, a starred and a completed item (0.9.8), and WCAG warnings when text
on the background or lists is < 4.5:1, or the accent or starred colour on the lists is < 3:1. The whole window shows
the theme while editing; Cancel restores it, Save stores and chooses it. Delete asks first (Cancel focused) and falls
back to Default. Text size via zoom factor. Date formats `'' | dmy-text | iso | mdy | dmy | dmy-dot`, time `'' | 12 | 24`. Keys:
Alt+Shift (matched on `e.code`) + A new reminder, O new list item, Q quick alarm, K search, J go to, B panel, I import, X export, D duplicate, S save, L Alarms view, Z undo (0.9.8; also Ctrl+Z outside text boxes, where the host lets the page have it); Enter, Delete, ↑/↓, Alt+↑/↓, Page Up/Down (Month), Esc. Custom themes may add `itOpen, itDone, itImp, itPlain, itPast, itToday, itFuture` (optional `#rrggbb`), applied time → starred/not → completed so the most particular wins; built-in themes don't fade past open items.

### 6.12 Platform-dependent UI (the only allowed differences)

- Hide controls that have no meaning on the platform, using `meta().platform`. Desktop-only: start at login, keep
  running in the tray, pop-up corner, tray tooltip labels, "Open data folder" / "Open backups folder", import from old
  ReminderFox by profile scan. Relabel "Start ReminderFoxAgain when Windows starts" as "…when you log in" on Linux and
  macOS.
- Keyboard: the same Alt+Shift shortcuts everywhere; macOS shows them as ⌥⇧ and the letter (⌘, Settings, ⌘Q quit). In Thunderbird they are declared as commands (`shortcuts.json`) and Alt+Shift+R opens the tab.
- Thunderbird: email features shown only when `document.documentElement.dataset.host === 'thunderbird'`.
- Mobile layout per `platforms/mobile-common.md`.

### 6.13 Languages (0.7.0)

The add-on's 34 languages: en, de, fr, es-ES, it, nl, pt-BR, pt-PT, ca-AD, gl-ES, sv-SE, da, nb-NO, fi, et-EE, hu-HU,
ru-RU, uk-UA, be-BY, pl, cs-CZ, sk-SK, ro-RO, tr, vi, zh-CN, zh-TW, ja-JP, ko-KR, ar, he-IL, mn-MN, ga-IE, fy-NL. Reuse
`src/ui/i18n.js`, `src/ui/i18n-dom.js`, `src/ui/locales/*.json` and `tools/i18n/` unchanged.

- **Choosing**: `resolve(setting, systemLocale)` — the setting if set, else the system locale matched exactly, then by
  base language (pt → pt-BR, zh-HK → zh-TW, nn/no → nb-NO), else English. The host sanitises the system locale first
  (`en-US@posix` → `en-US`, `_` → `-`, `Intl.getCanonicalLocales`, else `en`). Dates use the system locale when its
  base language matches the UI language, else the UI language. Settings → Display → **Language**: "System language
  (<native name>)" then every language under its own name (`translate="no"`), and the note "The translations were
  written for ReminderFoxAgain and have not yet been checked by native speakers." Changing it reloads the windows,
  rebuilds the tray menu and tooltip, and reopens Settings on Display.
- **Keys**: the English text is the key. A value may hold `{name}` placeholders (`{n}`, `{n2}` numbers; others any
  text, translated in turn, except a name in quotation marks (“{s}”): that is the person's own word and stays as typed,
  0.9.7), plural forms `one=… | few=… | other=…` picked with `Intl.PluralRules`, and ordinals under
  the key `{n}th`. Text the app puts together is split on "\n", " · " and "; ", after a leading symbol and before a
  trailing " (count)", and the parts translated.
- **Pages**: `i18n-dom.js` translates text nodes, `title`, `placeholder` and `aria-label` as they appear
  (MutationObserver), sets `<html lang dir>`, and skips user text (`[translate="no"]`, titles, chips, notes, textareas).
  Everything the person named (items, places, categories, lists, saved filters, themes) stays as typed, also when the
  app uses the same word ("Ocean" is a theme): mark it `translate="no"` or compose it with `RF.T`.
  Scripts use `RF.T(text, vars)` for composed text. Arabic and Hebrew get `dir="rtl"` and the RTL rules in `styles.css`.
- **Host**: `tr()` for the tray menu and tooltip, window and dialog titles, file filters and the balloon; `setPhrases`
  for the Store. Desktop sets Chromium's `--lang` from the chosen language before start-up so date and time pickers
  follow it (they change only at the next start); the build keeps the 30 matching locale `.pak` files.
- **Adding or fixing text**: `tools/i18n/catalog.txt` holds every key, numbered; each `<code>.txt` has the same numbered
  lines (`-` = keep English). `node tools/i18n/build.js` checks placeholders and braces and writes the JSON files;
  `--pseudo <code>` writes a pseudo-translation, and running the UI checks with `RF_I18N_COLLECT=<file>` lists any
  text still shown in English.

### 6.14 Columns, sounds (0.8.0)

- **Columns.** Settings → Display → Columns: two rows of ticks, "Reminders" (✓ Completed, ★ Important, Date, Day,
  Time, Description (always ticked, disabled), Repeat, Category, 🔔 Alarm) and "Lists" (the same with Due by and no
  Day). Unticking adds the column id to `remColumnsHidden` / `todoColumnsHidden`; the main window puts `hide-<id>`
  classes on `#listView` for the tab shown, and CSS hides those cells. The description takes the room.
- **Sounds.** `RF.TONES` in `common.js`: `chime` (Chime, 2.2 s, the former built-in), `bell` (Bell: a struck bell with
  inharmonic partials, twice, 3.2 s), `marimba` (Marimba: a rising C-E-G-C run, twice, 2 s), `beeps` (Digital beeps: two
  groups of four square-wave beeps, 1.7 s), `clock` (Alarm clock: fast triangle rings, 2.1 s). Each `draw(ctx, out, t0)`
  works in any AudioContext; `tools/sounds.js` renders them to `reference/assets/sounds/<id>.wav` (and `.caf`) for
  platforms that need sound files. Settings → Alarms → Sound is a select of the five plus "Your file: name" once one
  was chosen, then "Your own file…" and "▶ Test"; picking a sound plays it.

### 6.15 Keeping your place (0.8.1)

- **Show completed** in the Reminders toolbar and the Lists toolbar re-renders with `renderReminders('anchor')` /
  `renderTodos('anchor')`: `anchorOf()` notes the first row at least half below the column headings (its key, the keys
  after and before it, its date and its offset); `restoreAnchor()` scrolls so that row, else the next one still shown,
  else the first on or after its date, else the nearest one before it, sits where it was. Other refreshes keep the
  pixel position as before.
- **A day clicked in the mini calendar** (or its Today button) while the Reminders tab shows anything but Selected day /
  Selected month calls `scrollToDay(k)`: the first row whose day is on or after `k` goes to the top under the headings,
  with its month heading when it is the first of its month; no such row → the end of the list. The day is selected as
  before, and the position is remembered for that Show choice. Selected day / month still re-list that day or month.

### 6.16 Dates other programs write (0.9.1)

Some programs write a DATE or DATE-TIME value the JavaScript or e-mail way (`Tue Oct 20 2026 10:00:00 GMT-0400`,
`Tue, 20 Oct 2026 14:00:00 GMT`) or as `2026-10-20`. ical.js then stops the whole file with
`Could not extract integer from "Tue "`. Before parsing, unfold the lines and check every value whose type (its
`VALUE=` parameter, else the property's default type) is DATE or DATE-TIME, and a repeat rule's `UNTIL`. A value that
isn't iCalendar is read with `Date.parse` and written back as `20261020T140000Z` (a DATE as `20261020`; a value turned
to UTC loses its `TZID`). An unreadable one is left out with its line, so the rest of the file loads. This applies to
imports and to the reminders file itself. Unit test 31 checks it. Since 0.9.7 also: a day without `VALUE=DATE` (the item
is on that day, all day), a time without seconds, and a `VALUE=DATE` with a time (`other-programs.test.js`).

### 6.17 Screen readers (0.9.8)

Every control has a name in words (a label, an `aria-label` or its text; a `title` alone is only a hint), every dialog is
named by its heading, and each tick box in a list says whose it is. `say(msg)` puts a message into one polite live region,
which moves into the dialog that is open: messages, and the row that ↑/↓ moved to. The count beside a toolbar is a live
region too. An element whose label holds the person's own words has `data-own`, and the translator leaves it alone.
Enter and Space on a button press that button only. `tools/ui/names.js` checks it in every window.

### 6.18 Print, and the menu by keyboard (0.9.9)

- **🖨 Print** (`#printLink`) in the status bar, Ctrl+P (⌘P) or Alt+Shift+P opens `#printDlg`: the list or calendar as
  shown, the selected item (only when there is one; also **Print…** in its right-click menu), or an agenda from one day to
  another (at first today and six more), with places and notes or without (remembered). Buttons: Cancel, Save as PDF…
  (desktop), Print….
- What is printed is made in `#printDoc`, hidden on the screen and alone in `@media print`: black on white, a box to tick
  for every item, headings and order as on the screen; an agenda has a heading for each day with something on it. The
  program's own Print command (`beforeprint`) prints the list or calendar as shown.
- Desktop: `webContents.print`, and `printToPDF` with page numbers, Letter paper where that is usual and A4 elsewhere.
  Add-on: `window.print()`; Thunderbird's print window can save a PDF.
- **The Menu key or Shift+F10** opens the right-click menu (`#ctx`, `role=menu`) for the selected row with the focus on its
  first entry: arrow keys, Home, End, a first letter, Enter; Escape or Tab closes it. The `contextmenu` event the browser
  sends after the key is stopped.

## 7. Tests (shared)

- **Unit** (186 tests, `node --test test/`: `store` 31, `changes` 31, `after-done` 6, `suggest` 6, `mail-suggest` 4, `mailcal` 11, `outside` 8, `other-programs` 26, `reliability` 24, `host-core` 20, `maildate` 12, `i18n` 5, `remember` 2), passing in TZ America/Toronto, UTC,
  America/Los_Angeles, Asia/Kolkata, Australia/Sydney, Pacific/Auckland and Pacific/Honolulu: field mapping, repeat
  summaries, Thanksgiving dates, completed-through, alarm timing, edit round trip, exclusive DTEND, advancing to-dos,
  import/export, zones, unknown properties, nextOccurrences, the non-calendar error, history, ages, remind-until-
  completed, tooltip to-dos, extract/insert, finishedBefore, occurrence counts, lists/categories/order, past repeats,
  projecting repeats, to-do plans, the fuller add-on file, duplicate/copy/move between lists, import options (duplicates, category, preview); language choice, complete locale
  files with matching placeholders, plurals and ordinals, composed text, translated repeat summaries. `reliability` has a
  test for each fault fixed in 0.9.6 and `other-programs` for each fixed in 0.9.7; `changes` covers what came with 0.9.8; `remember` makes 640 random changes and compares every answer with a fresh reading
  of the file.
- **Compatibility benchmark**: load both fixtures and confirm that items, occurrences over two years, alarms over 17
  months, import counts, re-import, export and the written file are identical to what `reference/source` produces
  (snapshot it first; the reference has `tools/`-style helpers you can copy).
- **UI checks** (`tools/e2e.sh` + `tools/ui/*.js`): scripts run inside the page and print `E2E name: got (expected
  want)`. None may print `WRONG` or `ERROR`. Desktop runs them in Electron under Xvfb; mobile runs them in Chromium with
  the mock host (see `platforms/mobile-common.md`).
  Desktop test hooks (environment variables read by the host): `RF_DATA_DIR` (data folder), `RF_SCREENSHOT=<out.png>` (save the main window, then quit), `RF_SCRIPT` /
  `RF_ALARM_SCRIPT` (a script run inside the main / alarm window), `RF_WINDOW_SIZE=WxH`, `RF_LANG=<code>` (force a language)
  and `RF_I18N_COLLECT=<file>` (append untranslated text). The language runs use `RF_LANG=de`, `RF_LANG=ar`,
  `LANG=fr_FR.UTF-8` (system language) and a pick in Settings that survives a restart. `tools/ui/view-options.js` checks the 0.8.0 toolbars, columns,
  View section, saved filter wording, Order and sounds; `tools/ui/alarm-continuous.js` (in the alarm window) the
  continuous sound; `tools/ui/place-themes.js` (bills sample, 0.8.1) keeping your place, the mini-calendar start and
  your own themes; `files-damaged.js`, `files-lost.js`, `files-refused.js` and `alarm-missed.js` (0.9.6; `tools/break-files.js`
  damages the sample data first), and `files-locked` and `no-connections` in `tools/e2e.sh` (`RF_ASK=1,0` answers the
  question asked when the files can't be opened); `typed-text.js`, `long-events.js` and, in German, `own-names.js` (0.9.7; a
  page that logs `KEY Escape` makes its runner press that key for real); `one-date.js`, `several-alarms.js`, `undo.js`,
  `restore-settings.js`, `sub-alarms.js` (then `alarm-sub.js` in the alarm window), `names.js` and, on the desktop,
  `quit-typed.js` (0.9.8) and `after-done.js` (0.9.10; `QUIT window` and `QUIT app` make the runner close the window or quit). The reference `main.js`
  shows exactly how each works.
- **Screenshots** (`tools/shots.sh`): compare with `reference/screenshots/` (same layout, colours and wording; dates
  differ).
- **Layout**: no sideways scroll at 820 (the smallest window), 990 and 1180 px, with or without the calendar panel and in
  every language (below 980 px the name beside the fox icon is hidden and the search box shrinks; up to 1100 px the
  header buttons sit a little closer); month cells never clipped; alarm controls on one row at 500 px.

## 8. Done when (all platforms)

- All 186 unit tests pass in the seven time zones. The compatibility benchmark is identical.
- The UI checks print no WRONG or ERROR. Screenshots match. The platform file's own checks pass.
- The platform file's deliverables exist, two builds in a row are identical where the platform file says they can be,
  and a `README.md` for the build says how to install, update and uninstall on that platform.
- Report what was tested where, and anything that could only be checked on the real device or OS (for example macOS
  or iOS runs when you work on Linux).
