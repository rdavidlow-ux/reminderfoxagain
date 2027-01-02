# ReminderFoxAgain 0.9.10 — Technical System Design

Jan 1, 2027 · David

ReminderFoxAgain is a single-user reminder app with two hosts: a Thunderbird add-on, the main platform, and an Electron desktop app for computers where Thunderbird isn't available or can't be used. Both run the same pages (src/ui) and the same data layer (src/core). One iCalendar file, kept compatible with the ReminderFox add-on, is the source of truth; every feature reads and edits that file in place.

## 1. Purpose and scope

ReminderFoxAgain is a tribute to the original ReminderFox add-on for Firefox and Thunderbird, created by Tom Mutdosch and Daniel Lee with Guenter Wahl, which served its users for many years. It offers the same reminders, to-dos and alarms inside Thunderbird 128 and later, where the original lived, adds what email makes possible, and keeps ReminderFox's file and data exactly as they are. The desktop app (Windows, macOS, Linux) offers everything except the email features.

### Goals

- Read and write the add-on's reminderfox.ics format, keeping every property the app does not understand.

- Reproduce the add-on's behaviours that live in the data: repeats, remind-until-completed, ages in titles, tooltip flags, to-do lists, quick alarms, views (called saved filters since 0.8.0) and categories.

- Reliable alarms: each one stays until it is answered, through sleep, restarts, days away and a change of time zone, and can be snoozed, suspended and dismissed.

- Never lose data, and never quietly: atomic writes, daily backups, a safety copy before each restore, damaged files kept and replaced by the newest good backup, and a message whenever a file can’t be read or written.

- Per-user install with no administrator rights; updates that ship only the app file.

- Accessible: keyboard use throughout, names and spoken messages for screen readers, six themes including high contrast, and text size up to 150 %.

### Non-goals

- Sync (CalDAV, Google, FTP/WebDAV) and templates for printing. These are tracked in the feature-gap spreadsheet.

- Sharing one data file between the add-on and the desktop app. Each keeps its own; export and import move data between them.

- Acting on incoming mail. New email is read for suggestions, answers and calendar files (0.9.10), but no reminder is made or changed from it until the user says so. The exceptions are small: a reminder that waits for a reply is ticked off when the reply arrives, and a reply to an invitation is noted on it.

- Multi-user or networked data.

- Translating user content. The UI comes in the add-on's 34 languages (section 4, Languages), but titles, notes, categories and list names stay as typed.

### Constraints

| Constraint                                            | Consequence                                                                                                               |
|-------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------|
| Data must still open in the original add-on           | Only standard and X-REMINDERFOX-\* properties in reminders.ics; app-only data (archive, alarm state) lives in other files |
| No admin rights                                       | Installs to %LOCALAPPDATA%\Programs; data in %APPDATA%\ReminderFoxAgain                                                   |
| Release files under about 30 MB each                  | Runtime shipped as a deterministic zip in 28 MiB parts                                                                    |
| Windows PowerShell 5.1 present on every Windows 11 PC | Installer is a .bat + .ps1, no installer framework                                                                        |
| One runtime dependency                                | ical.js 2.2.1; everything else is the Node and Electron standard library                                                  |

## 2. Architecture

### Two hosts, one app

The pages in src/ui and the modules in src/core are shared. Each host supplies window.rf, the one interface the pages use, and does the work behind it.

<img src="media/technical-system-design/image1.png" style="width:6in;height:3.05357in" alt="the add-on&#39;s parts · background page, bridge, three pages" />

| Part                | File                                  | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
|---------------------|---------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Host core           | src/host/core.js                      | The data file, backups, state and settings, the alarm engine, quick alarms, suspend, the pop-up data, import and export, subscriptions and every window.rf call. No Electron or Node imports; it takes an adapter for the platform. The rules for what rings (src/core/alarmlist.js), the opening of the files (src/core/startup.js), Undo (src/core/undo.js) and the settings in a backup (src/core/settingsfile.js) are shared with the desktop app. The phone apps of the build prompt pack use it too. |
| Thunderbird adapter | thunderbird/background.js             | Runs the core in the add-on's background page and connects it to Thunderbird: storage, the tab, popup windows, the toolbar button and its menu, notifications, links, shortcuts, permissions, and the email features (tags, compose, invitations and replies, address books).                                                                                                                                                                                                                              |
| Page bridge         | thunderbird/bridge.js                 | Gives each page the same window.rf as the desktop's src/preload.js; calls go to the background page as messages. Picking and saving files happens in the page, since only a page can show a file dialog.                                                                                                                                                                                                                                                                                                   |
| Overlay             | thunderbird/tb.css, thunderbird/tb.js | Hides desktop-only settings, adds where the data is kept, the Thunderbird settings (tags, birthdays), the Invite people dialog and the welcome page's ReminderFox import with its instructions.                                                                                                                                                                                                                                                                                                            |
| Shortcuts           | thunderbird/shortcuts.json            | The Alt+Shift commands; each presses the same key in the page.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Desktop main        | src/main.js, src/preload.js           | The desktop host: Electron windows, tray, start at login, files in the data folder, and the same core modules.                                                                                                                                                                                                                                                                                                                                                                                             |

| Desktop app                                       | Add-on                                                                                                |
|---------------------------------------------------|-------------------------------------------------------------------------------------------------------|
| Main window                                       | A Thunderbird tab, opened by the toolbar button or Alt+Shift+R                                        |
| Tray icon, its menu and tooltip                   | The toolbar button: tooltip, badge, right-click menu                                                  |
| Alarm window, pop-up                              | Popup windows (500×360 at the bottom right; 360×380 in the chosen corner), plus a notification        |
| Data folder (reminders.ics, state.json, backups/) | storage.local in the profile, one entry per file, same names, same 30 daily backups                   |
| Import from ReminderFox (searches the profiles)   | The welcome page says where the file is; the user picks reminderfox.ics (and prefs.js for list names) |
| Export, backup copy, Data file                    | Saved as a download                                                                                   |
| Start at login, keep running in the tray          | Not needed: Thunderbird starts the add-on                                                             |
| net.fetch for subscriptions                       | fetch, after permissions.request for that one origin (optional permission \*://\*/\*)                 |

### The desktop app

Three sandboxed windows sit on top of one main process, which owns all data, alarms and the tray. The pages never touch the disk: every read and write goes through the preload bridge to the main process, and from there to the Store.

<img src="media/technical-system-design/image2.png" style="width:6.5in;height:5.02976in" alt="architecture · 3 windows, 1 bridge, main process, 4 stores on disk" />

Arrows down are window.rf calls (ipcRenderer.invoke); the main process pushes changes back up as events (data:changed, settings:changed, alarms:update, and others).

### Processes and windows

| Part              | Runs in                        | Responsibility                                                                                                                                                                            |
|-------------------|--------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| src/main.js       | Electron main (Node)           | Loads and saves files, backups, alarm engine, tray, start with Windows, the three windows, every IPC handler, test hooks                                                                  |
| src/core/store.js | Main (plain Node, no Electron) | The calendar model: parsing, occurrences, edits, completion, alarms, import and export. Two instances: the lists, and the archive left by earlier versions (emptied into a list on start) |
| src/preload.js    | Each window, isolated          | Exposes window.rf, with one method per IPC channel and on(channel, fn) for the 19 allowed events                                                                                          |
| Main window       | Renderer                       | common.js (formatting, themes, snooze parsing, sound), app.js (tabs, lists, calendar, editor, keyboard), features.js (settings sections and the feature dialogs)                          |
| Alarm window      | Renderer                       | 500×360, frameless, always on top, bottom-right; one card per due alarm                                                                                                                   |
| Reminder pop-up   | Renderer                       | 360×380, frameless, non-activating, in a chosen corner                                                                                                                                    |

### Security model

- The pages never assign innerHTML (0.9.4). HTML they build, with every value escaped, goes through RF.setHTML / RF.addHTML in common.js: parsed off the page by DOMParser, cleaned of script, iframe, object and similar elements, on… attributes and unsafe links, then moved into the element. Mozilla's add-on checker therefore warns only about Thunderbird-only APIs.

- Every window uses contextIsolation: true, sandbox: true and nodeIntegration: false. The preload is the only code that can reach IPC.

- A Content-Security-Policy allows only the app's own scripts and styles, plus data: images and sounds.

- New windows are refused. Links and will-navigate open in the browser only for http(s): and mailto:.

- The main process validates input. Snooze lengths are whole seconds from 1 to 999 h; quick alarms must be in the future; list names can't contain commas or colons; sound files are checked by extension and must be under 10 MB.

- The app goes online only for what the user asks: a calendar subscription (fetched again on its timer) or an .ics link to import. Responses over 10 MB or that are not iCalendar are refused, and subscribed items are read-only (guardReadOnly in every write path). The add-on asks Thunderbird for each site's permission first, reads emails on the computer only (the ones the user picks, and new ones for suggestions, answers and replies to invitations), and never sends a message itself: every message it prepares opens in a compose window. Map and link buttons open the user's browser.

- A security audit (0.9.5.1, docs/security-audit.md) added: subscription downloads read in parts and stopped at 10 MB; the desktop main process opens only files picked in a dialog, found by it or in the data folder (offer() / chosen()); RF.setHTML also removes SVG animation; the windows refuse every browser permission request; the add-on manifest states script-src 'self'; object-src 'none'; the email subject is cut to 2,000 characters before scanning. Since 0.9.6 the desktop app also cancels the spelling dictionary that Electron otherwise fetches from Google at every start, and a check in tools/e2e.sh fails if the app contacts any address by itself.

- tools/ui/injection.js fills items, lists, categories and saved filters with markup and checks that every view and dialog shows it as text.

## 3. Data design

All data sits in one folder, %APPDATA%\ReminderFoxAgain (or RF_DATA_DIR in tests).

| File                          | Format                                              | Holds                                                                                                                                    | Written by                                                                  |
|-------------------------------|-----------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------|
| reminders.ics                 | iCalendar (VCALENDAR with VEVENT, VTODO, VTIMEZONE) | Every live reminder and to-do                                                                                                            | saveData() after each change                                                |
| archive.ics                   | iCalendar                                           | Earlier versions only: emptied into the “Terminated or Suspended” list on start (0.6.0)                                                  | saveArchive()                                                               |
| state.json                    | JSON                                                | Settings, window bounds, answered, snoozed and unanswered alarms, the last alarm check, quick alarms, suspend, ticks on subscribed items | saveState(), only when something changed (debounced 300 ms, or immediately) |
| subscriptions/\<id\>.ics      | iCalendar                                           | The last good copy of each subscribed calendar                                                                                           | subscriptions.js, after each refresh                                        |
| sounds/alarm-sound.\<ext\>    | Audio                                               | The user's chosen alarm sound (a copy)                                                                                                   | sound:choose                                                                |
| backups/\*.ics                | iCalendar                                           | Daily, manual, before-restore and before-import copies                                                                                   | Backup functions                                                            |
| backups/state-YYYY-MM-DD.json | JSON                                                | A daily copy of state.json (0.9.6)                                                                                                       | backupIfNeeded()                                                            |
| \<file\>.unreadable\[-n\]     | Original bytes                                      | A damaged reminders.ics, state.json or archive.ics, kept untouched                                                                       | openFiles()                                                                 |

### The iCalendar model

The store keeps the parsed **ical.js components** and edits them in place; it never rebuilds an item from a DTO. Properties it does not know (from the add-on, Outlook or Google) survive every edit and export. Each item is indexed by UID as { master, exceptions\[\] }; exceptions are the components with a RECURRENCE-ID.

**An edit keeps what it doesn’t change (0.9.6).** upsert() compares the DTO with what get() gives for the item and leaves an unchanged start, end, repeat or priority as the file has it: DTSTART with its time zone, DTEND or DURATION, EXDATE, RDATE, RECURRENCE-ID and the rule’s WKST. A new time is written in the zone the item had (timeLike()). When the time or the first day changes, \_followStart() takes the dates deleted, listed or changed one by one along: each stays on its day when the series still falls on it, or moves by as many days as the first day did. On reading a file, alignDeleted() repairs deleted dates that are written another way than the start, which is what an edit before 0.9.6 left behind.

| Concept                          | Property                                                       | Notes                                                                                                                                                                                                                                                               |
|----------------------------------|----------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Reminder / to-do                 | VEVENT / VTODO                                                 | A to-do may have no DTSTART or DUE (undated). With both, DUE is its date and its repeat counts from DTSTART (0.9.7)                                                                                                                                                 |
| Title, notes, place, link        | SUMMARY, DESCRIPTION, LOCATION, URL                            | \<1960\> in SUMMARY is expanded only for display                                                                                                                                                                                                                    |
| All-day                          | DTSTART;VALUE=DATE                                             | DTEND is exclusive, as RFC 5545 requires                                                                                                                                                                                                                            |
| Repeat                           | RRULE (+ RDATE, EXDATE, exceptions)                            | The editor's subset: DAILY, WEEKLY+BYDAY, MONTHLY by date, on the last day (BYMONTHDAY=-1, 0.9.8) or nth/last weekday, YEARLY, INTERVAL, UNTIL, COUNT; other rules are kept and shown as “Custom (imported)”. An UNTIL that is only a day includes that day (0.9.7) |
| One date changed on its own      | A component with the same UID and RECURRENCE-ID                | Written by the editor since 0.9.8, and taken out again when that date says the same as the series                                                                                                                                                                   |
| Alarm                            | VALARM with a TRIGGER duration                                 | Relative to the start, or with RELATED=END to the end or due date; all-day alarms are “N days before at HH:MM”. An item can have several (0.9.8); on one date, ACTION:NONE means no alarm for that date                                                             |
| Important                        | PRIORITY 1                                                     | Written as PRIORITY 1; read as PRIORITY 1–4 or X-REMINDERFOX-PRIORITY 1; a file’s own level stays unless the star is changed (0.9.6)                                                                                                                                |
| Categories                       | CATEGORIES                                                     | Also read from X-REMINDERFOX-CATEGORIES                                                                                                                                                                                                                             |
| Event completion                 | X-REMINDERFOX-COMPLETED / X-REMINDERFOX-DONE                   | Per occurrence, the add-on's way                                                                                                                                                                                                                                    |
| To-do completion                 | STATUS:COMPLETED + COMPLETED                                   | Repeating to-dos advance to the next date instead                                                                                                                                                                                                                   |
| To-do list                       | X-REMINDERFOX-LISTID                                           | Absent = the main list “To-Do's”                                                                                                                                                                                                                                    |
| Remind until completed           | X-REMINDERFOX-REMIND-UNTIL-COMPLETED                           | 1 = waiting, 2 = a missed occurrence is being carried                                                                                                                                                                                                               |
| Show in tooltip                  | X-REMINDERFOX-SHOW-IN-TOOLTIP                                  | To-dos                                                                                                                                                                                                                                                              |
| Email link                       | X-REMINDERFOX-MESSAGEID                                        | The email’s Message-ID, for Open email in the add-on; the desktop app only keeps it                                                                                                                                                                                 |
| Repeat after it’s done           | X-REMINDERFOXAGAIN-AFTER-DONE, X-REMINDERFOXAGAIN-LAST-DONE    | freq=MONTHLY;interval=3, and a day, 20270101 (0.9.10). The item has one date and no RRULE, so other programs see the next date                                                                                                                                      |
| Waits for a reply                | X-REMINDERFOXAGAIN-WAITING                                     | JSON: to (addresses), since (ms), subject (0.9.10). Removed when the reply is there. The email itself is in X-REMINDERFOX-MESSAGEID                                                                                                                                 |
| Manual order                     | X-APPLE-SORT-ORDER                                             | 1, 2, 3… within the list                                                                                                                                                                                                                                            |
| Archive marks (archive.ics only) | X-REMINDERFOXAGAIN-ARCHIVED, X-REMINDERFOXAGAIN-ARCHIVE-REASON | UTC time and reason text                                                                                                                                                                                                                                            |
| Change time                      | LAST-MODIFIED, DTSTAMP                                         | Set from the store clock on every edit; used by import and remind-until-completed                                                                                                                                                                                   |
| Settings (backups only)          | X-REMINDERFOXAGAIN-SETTINGS                                    | JSON, a property of the calendar itself (0.9.8); see Backups                                                                                                                                                                                                        |

### state.json

{ "settings": { … see the Developer's Guide … },  
"bounds": { "x", "y", "width", "height" },  
"dismissed": { "\<uid\>\|\<start\>\|\<at\>": \<ms\> }, // answered; pruned after 7 days  
"snoozed": { "\<key\>": { "until": \<ms\>, "alarm": { … } } },  
"waiting": { "\<key\>": 1 }, // rang or was missed, not answered yet (0.9.6)  
"lastCheck": \<ms\>, // when alarms were last looked at, kept to the hour (0.9.6)  
"keyFormat": 3, // how alarm keys are written (0.9.6)  
"quickAlarms": \[ { "id", "text", "notes", "at" } \],  
"suspend": { "since": \<ms\>, "until": \<ms\> \| null } \| null }

Settings that the add-on stored in its preferences (quick alarms, views, lists, categories, labels) live here, so reminders.ics stays clean for the add-on. An alarm key is uid\|occurrenceStart\|fireAt; a quick alarm's is quick\|\<id\>\|\<at\>. A time that follows the clock on the wall is written as that (20261020T143000), so an alarm answered in one time zone stays answered in the next; a time that belongs to a time zone is in epoch ms. upgradeKeys() converts the keys of earlier versions at the first start (0.9.6). Format 3 (0.9.7) does it once more: a time in a zone that the file only names now belongs to that zone.

### Backups

- **Daily:** before the first write of each day, the current file is copied to reminders-YYYY-MM-DD.ics (and archive-YYYY-MM-DD.ics, state-YYYY-MM-DD.json). The newest 30 of each are kept.

- **Manual:** manual-\<stamp\>.ics holds the lists and the archive in one calendar; archived items carry their marks, so a restore can split them again.

- **Before restore:** before-restore-\<stamp\>.ics, in the same combined form. An import that replaces everything first writes the same as before-import-\<stamp\>.ics.

**Settings in a backup (0.9.8).** Manual, before-restore and before-import backups also hold the settings, themes, empty lists and categories, saved filters, calendar subscriptions and the ticks in those, as one property of the calendar that other programs and older versions pass over (addSettings() in src/core/settingsfile.js). What belongs to one computer stays out: starting with the system, the tray, the sound file. The file may come from anywhere, so readSettings() takes only settings the program knows, each of the kind it should be. Restore asks with a ticked box whether to bring them back too. An export and the daily backups never have them (for those there is the daily copy of state.json).

## 4. Core behaviours

### Occurrence expansion

Store.occurrences(from, to) walks each item's dates (see “The dates of an item” below), capped at 20,000 steps per item, and applies RECURRENCE-ID exceptions. It returns flat **rows** (one per occurrence) with start and end in epoch ms, local date and time keys, completion for that occurrence, and display flags. nextOccurrences(from, {count}) returns, for each item, the next count occurrences (Infinity = all within 366 days), plus past one-offs marked past. completedHistory(before, {since}) returns the past occurrences of repeating reminders, ticked or not, from since onward (null = the start of the series, at most 2,000 per item), plus older ticked ones. All and Past combine it with nextOccurrences, so they list the same past dates the calendar shows (0.3.1; Settings → Lists sets pastRepeatDays). Views without a date range keep the older rule: past occurrences only up to the last ticked one. Upcoming, All, Important, search and date-less views (0.3.3) call nextOccurrences with until = today + settings.repeatAhead (12 months by default), so every future date of a repeat is listed and the next one is always kept. This is the same expansion the Month view uses; the separate Plan ahead list of 0.3.2 was removed in 0.3.4 as a duplicate. The Reminders list, Month view, agenda, tray and pop-up are all built from these rows.

**The repeat menu (0.9.5.2).** The editor offers the original ReminderFox's choices: Yearly, Yearly by day, Monthly, Monthly by day, Weekly, Biweekly and Daily, each labelled with the day it means from the item's date (“Yearly by day: On the 2nd Tuesday of November”; a date in a 5th week means the last such day). On the last day of a month there is also “Monthly: On the last day” (0.9.8); with day 29, 30 or 31 the editor notes that months without that day are skipped. Each maps to the same repeat shape as before (readRepeat()), so the stored RRULEs are unchanged. More repeat options… shows every N days, weeks, months or years, the week days, by date or by week day, and the end. An item opens on the choice it matches exactly (presetFor()), else on More repeat options…; a rule the editor can't show stays “Custom (…)” and is written back verbatim.

**Repeats counted from the day it’s done (0.9.10).** An item with X-REMINDERFOXAGAIN-AFTER-DONE has one date and no rule. setCompleted() doesn’t tick it: \_moveAfterDone() moves its start, end, due date, plan and any alarm at a fixed moment by as many days as lie between its date and the day it was done plus the interval, notes the day in X-REMINDERFOXAGAIN-LAST-DONE and returns 'advanced', as for a repeating to-do. A month without the day gives its last one. When the choice is made for an item that is done already, or in place of a rule, upsert() counts from the last day it was done. Such an item is never taken for finished. The editor ticks Remind me daily until completed with it, because an unticked date would otherwise stay behind in the past.

**Remembered dates (0.9.6).** Working out a repeat’s dates with ical.js took most of the time of every list, count and alarm check, although the dates only change with the item. Each item now keeps its dates (OneDate, the times as plain numbers), its ticks and its repeat text until it changes: \_iter() replays the known dates, and the generator \_walk() goes on only when more are asked for. Every method that changes a date, repeat or tick property calls \_forget(it). checkZone(), asked with every alarm check, forgets all of them when the computer has moved to another time zone. With 458 made-up items, the data work of one change fell from 1.9 s to 0.05 s, for about 2 MB more memory.

**The dates of an item (0.9.7).** datesOf(comp, start) gives them in order: what the rule (RRULE) gives from the start, and the dates listed one by one (RDATE; beside those the start counts too), without the deleted ones (EXDATE). ical.js still works out each rule, but its own RecurExpansion is no longer used: it left out the first of dates that are only listed, and brought a deleted date back when one before it didn’t fit the rule. lastOf() reads an UNTIL that is only a day as all of that day, because the original add-on writes it so. A to-do with a start and a due date repeats from its start (anchorOf()) and shows on its due date, always as many days later (startAndDue(), movedAlong()). When the last date of an item is deleted, remove() takes the item out.

**Changing just one date (0.9.8).** get(uid, occMs) gives one date of a series, with occ: {start, changed}, and the editor saves it in one of two ways. upsertOne() writes that date as a component of its own, whose RECURRENCE-ID names the date of the series it stands for, as calendar programs do. When it says the same as the series again, it is taken out. upsertAll() carries what was changed on the date shown over to the series (seriesWith()), and a date on another day moves all of them by as many days. After any change to the series, \_tellDates() gives the dates changed on their own what they had in common with it, and leaves what is their own.

A date that was moved shows in its present place in the order of the dates (\_walk()), and its tick goes along. Of two dates at the same moment, opening, changing and deleting mean the one that was changed on its own (\_startsAt()). A file whose change counts for that date and all later ones (RANGE=THISANDFUTURE) keeps all of its dates; such a date is edited with the whole reminder.

Time zones: an imported VTIMEZONE is registered with ical.js, and times show in local time. An item that belongs to a time zone keeps it when it is edited (0.9.6), and the editor names the zone; your own reminders are floating local time. Node reads the computer’s time zone only at the start, so the desktop app makes it look again with every alarm check.

**Zones that a file only names (0.9.7).** Many programs write TZID=Europe/Paris without the description that iCalendar asks for, and such a time was read as if it were here. src/core/zones.js looks the name up: the usual names (also at the end of a path), the ones Windows and Outlook use, and whole hours from UTC such as GMT+02:00. The clock changes come from the engine’s own table (Intl), so the app has no time zone data of its own to keep up to date. A name that nobody knows still counts as the clock on the wall. A file written for other programs describes every zone it uses (zoneText()): with two yearly rules where the zone keeps to them, else with its clock changes one by one, ten years ahead.

### Remind until completed (the add-on's rule)

1.  A reminder with the flag, whose occurrence passed without being ticked, is **carried**. The list shows a row on today with overdueSince, and an alarm fires on today.

2.  Flag 1 picks up an occurrence missed in the last 90 days. For a repeating reminder, only one missed after its LAST-MODIFIED counts. Flag 2 keeps carrying whatever its age.

3.  syncUntilDone(now) runs on every alarm check and moves the stored value between 1 (waiting) and 2 (carrying), so the original add-on reads the file the same way.

4.  Ticking the carried row completes the **original** occurrence; rows carry occStart for that.

### Alarm engine

checkAlarms() runs at start-up, every 15 s, after each data change, 3 s after resume from sleep and 1 s after unlock. Exact timers are also armed for the next snooze end, quick alarm and suspend end.

1.  dueAlarms() in src/core/alarmlist.js, shared by both hosts, asks store.alarms() for everything that fired since the last check (state.lastCheck), and at least 48 hours back. Further back it looks only at items with an unanswered or snoozed alarm from then. So an alarm missed while the app was closed rings at the next start, however long that was.

2.  Due quick alarms from state.quickAlarms are added.

3.  Alarms in dismissed, and alarms snoozed until later, are dropped. Snoozes that have ended are added back, even if the item's alarm moved; a snooze whose item was ticked or deleted meanwhile goes.

4.  What is left is noted in state.waiting and stays until it is dismissed, snoozed or done, or its item no longer has that alarm. Dates of one reminder that are over share one card: the newest, with the others in earlier (shown as “Also missed: …”) and their keys in folded. Dismiss and Snooze answer all of them; Done ticks the date shown.

5.  If alarms are suspended, the alarm window closes and nothing is shown. Otherwise new keys open, or raise and flash, the alarm window and send alarms:ring.

6.  The due list goes to the alarm window (alarms:update), the tray tooltip is refreshed, and state.json is saved if something changed.

Snooze stores {until, alarm} under the alarm key (1 s to 999 h). “Snooze until a time” is converted to seconds in the renderer (RF.snooze.untilSeconds, with earlier-than-now meaning tomorrow). Dismiss records the time; dismissals are pruned after 7 days, or later while their alarm could still count as new.

**Whose alarm, and from when (0.9.7).** A date that was changed on its own rings its own alarms, for that date only; without any, it rings as the series does. An alarm counts from the start, or with RELATED=END from the end. For a to-do with both dates, that is the day it starts or the day it is due.

**Several alarms (0.9.8).** An item can have up to ten in the editor, one VALARM each (readAlarms(), writeAlarms()); an imported file may have more. The time of an alarm is part of its key, so answering the one a day before doesn’t answer the one two hours before. When a later alarm of the same date rings while the first is unanswered, both are one card.

### To-dos: due by, reminder plans, scheduling (0.4.0)

A reminder fires relative to the moment it happens. A to-do has to be done **by** its date, so it is reminded on a schedule until it's done.

- **Model.** The VTODO's date is the due-by date, which can be undated: DUE (or DTSTART plus DURATION), else DTSTART (0.9.7). The plan is one property: X-REMINDERFOXAGAIN-REMIND:start=before;days=7;at=09:00;every=day;overdue=0, or start=date;date=2026-11-01. The steps are once, day, 2days, week, 2weeks and month. normRemind() validates every plan read or written. “Before” with no due date is stored as “from today”.

- **Fire times.** \_remindFires() computes the k-th time on the local wall clock (remindAt): days are calendar days, and a month step keeps the day or uses the month's last day. Times start at the first reminder and stop at the end of the due date, unless overdue=1. They stop for good when the to-do is completed. However far back the check looks, only the **latest** fire is returned, so a PC that was off shows one card, not one per missed day.

- **Keys.** Each fire has its own key, uid\|dueMs\|fireAt. Dismissing or snoozing one never affects the next, and Done completes the to-do, which ends the plan. A repeating to-do advances its due date on completion, with its start when it has both, and “before” plans follow it.

- **Interoperability.** Beside the plan, writeRemindAlarm() writes a standard VALARM with an absolute first trigger (TRIGGER;VALUE=DATE-TIME). Day and week steps add REPEAT/DURATION up to the due date (30 repeats when open-ended). ReminderFoxAgain ignores this VALARM when a plan exists. To-dos without a plan keep the old single-alarm path, so add-on files behave as before. A one-time “N days before the due date” plan is saved as an ordinary relative VALARM with no plan property (0.4.1), so opening and saving an add-on to-do leaves it in add-on form. Only repeating plans use X-REMINDERFOXAGAIN-REMIND. Unit test 28 and a 0.2.6 comparison on test/reminderfox-addon-full.ics guard this.

- **Scheduling.** “Schedule as a reminder” is an upsert with kind: 'event' on the same UID. The component is converted (VTODO → VEVENT, dropping DUE and completion), the plan property is removed, and an ordinary relative alarm is written. Notes, categories, location, link and priority stay. The reverse is moveToList().

### Lists (0.5.0)

A list is a set of to-dos, as in the add-on. “To-Do's” is the main list; others are the user's own (Groceries, Movies to see…).

- **Model.** A to-do's list is its X-REMINDERFOX-LISTID property (none = “To-Do's”), exactly as the add-on wrote it. List names and their order live in state.json (settings.lists), the way the add-on kept them in its preferences, so an empty list survives without touching reminders.ics. orderedLists() merges those names with any found on items.

- **Viewing.** The List dropdown is itself the tab (0.6.0; in 0.5.0 it sat in a Lists tab's toolbar). Since 0.6.1 it has its own box in the bar, and the chosen entry reads “List: …” (markPickedList() adds the prefix to the selected option only). It replaces the per-list tabs of 0.3.0–0.4.1. It holds every list with its open count, then All lists, ＋ New list… and Manage lists…. The list shown is remembered per viewer in localStorage (todoList).

- **Duplicate and copy.** Store.duplicate(uid, {list, suffix}) deep-copies the master and every exception (jCal), gives them a new UID, clears completion (STATUS/COMPLETED/PERCENT-COMPLETE on to-dos, X-REMINDERFOX-COMPLETED/-DONE on reminders), archive marks and a carried remind-until-completed state, and stamps it as new. Repeats, EXDATEs, alarms, the reminder plan, categories, priority and unknown properties are kept. With list, the copy goes onto that list (a reminder copy becomes a to-do through moveToList). Without it, the copy is placed right after the original in “My order”.

- **Move.** moveToList() now changes only X-REMINDERFOX-LISTID on a to-do (master and exceptions) and drops its place in the old list's order, so nothing else is rewritten. A reminder is still converted to a to-do, as before.

- **Remove a list.** lists:remove(name, {deleteItems}) either moves its to-dos to “To-Do's” (renameList) or deletes them (removeListItems). Archived items always move, so the archive keeps them.

- **Import of the add-on's lists.** importFiles() looks for prefs.js two folders up from each imported file (\<profile\>/reminderfox/reminderfox.ics → \<profile\>/prefs.js). It reads user_pref("extensions.reminderFox.todoLists", "…") (a comma-separated string, decoded as a JSON string) and appends names it doesn't know yet to settings.lists, in the add-on's order. The result's lists array names the ones added, and the summary shows them.

### No Archive tab (0.6.0)

The archive of 0.2.6–0.5.0 was a second file of hidden items. 0.6.0 replaces it with an ordinary list, **Terminated or Suspended**, so those items are visible, searchable and movable like any other list item.

- **UI.** The Archive tab, its toolbar, Move to archive… (menu and editor), Archive finished items… and “The archive” in Export are gone, along with the archive:\* IPC calls and their window.rf methods.

- **archiveToList().** It runs on start-up (after loadArchive()) and after every restore. If archive.ics has items, it first writes a copy to backups/archive-before-list-\<stamp\>.ics (listed as “The archive, before it became a list”). Then, for each item, it calls archive.extract() and store.insert(d, {archived: false}), which drops the archive marks and reason, then store.moveToList(uid, 'Terminated or Suspended'). A reminder becomes a to-do, keeping its repeat, alarm, notes and categories. An item whose UID is already in the lists is only dropped from the archive. The list name is added to settings.lists. reminders.ics is written before archive.ics, so an item is never lost. meta().archiveMoved carries the count for a one-time toast with Show.

- **Kept.** Store.extract/insert, finishedBefore (unit-tested), the archive file plumbing (loadArchive, unreadable-file handling, daily archive- backups when it changes) and the archived count in backup descriptions, so older backups still restore.

### Import choices (0.7.0)

Every import in the UI now goes through askImport(files) in features.js: pickIcs(kind) returns paths, previewImport(files) counts them, the dialog asks, and importPaths(files, {mode, duplicates, category}) does the work.

**Preview.** Store.previewImport(text) parses without changing anything and returns {events, todos, existing, duplicates}: *existing* = same UID as an item you have; *duplicates* = a new UID whose title and start day match one of yours. The key is dupKey(): the SUMMARY trimmed, spaces collapsed and lower-cased, plus dayKey of the start (empty for an undated to-do).

**Import.** Store.import(text, {duplicates, category}) keeps the merge by UID (newer LAST-MODIFIED wins). With duplicates: 'skip' a new UID whose key is already present is counted and left out; keys of items added in the same call join the set, so a file with the same line twice brings it in once. category is added to CATEGORIES of every component that comes in (master and exceptions), added or updated.

**Replace.** importFiles() parses every file first, so a bad file changes nothing. mode: 'replace' then writes backups/before-import-\<stamp\>.ics in the combined lists + archive form (described as “Saved before an import replaced everything”), starts from an empty Store and imports with duplicates allowed. A new category is added to settings.categories.

**Loose dates (0.9.1).** Before ICAL.parse, repairDates() in parseCalendars() unfolds the lines and checks every DATE or DATE-TIME value: by its VALUE= parameter, or by the property's default type in ical.js's design set, plus a repeat rule's UNTIL. A value that isn't iCalendar, such as Tue Oct 20 2026 10:00:00 GMT-0400, Tue, 20 Oct 2026 14:00:00 GMT or 2026-10-20, is read with Date.parse and rewritten as 20261020T140000Z (a date as 20261020); a now-UTC value drops its TZID. A value that can't be read is left out with its line. Without this, ical.js stopped the whole file with "Could not extract integer from "Tue "".

**Short dates, and where a calendar begins (0.9.7).** repairDates() also reads a day without VALUE=DATE, a time without seconds, and a time that is marked as a day. Such a value used to be left out, so the item came in without a date. parseCalendars() looks for BEGIN:VCALENDAR and END:VCALENDAR only where a line begins. The same words in someone’s notes, such as a pasted invitation, used to cut the file there, and none of it could be read.

### Completed list items leave the calendar (0.7.0)

The renderer filters notDoneItem(r) (not a completed VTODO) out of the Month grid, the mini calendar's dots and red marks, and the day agenda. Completed reminder occurrences still show, struck through, and completed to-dos stay in their list behind Show completed. Nothing changes in the Store or the file.

### Languages (0.7.0)

The UI speaks the add-on's 34 languages. The design keeps the English text as the key, so the markup and scripts stay readable and a missing translation shows English instead of a key.

| Part                               | Where                                     | Job                                                                                                                                                                                                        |
|------------------------------------|-------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Language list, resolve(), create() | src/ui/i18n.js (shared by main and pages) | 34 codes with native names, RTL set; system locale → language (exact, then base language with pt/zh/nb rules, else en); t(), plural and ordinal choice, pattern and structural fallbacks                   |
| Locale files                       | src/ui/locales/\<code\>.json              | English text → translation, built by tools/i18n/build.js                                                                                                                                                   |
| DOM translator                     | src/ui/i18n-dom.js                        | MutationObserver over text nodes and title/placeholder/aria-label/label/alt; sets \<html lang dir\>; skips user text (\[translate=no\], .t, chips, notes, textareas)                                       |
| RF.T()                             | src/ui/common.js                          | Composed text in scripts: T('{n} reminders', {n})                                                                                                                                                          |
| Host                               | src/main.js                               | loadLanguage(), tr() for tray, tooltip, dialogs and window titles; setPhrases() for the Store's repeat text; i18n:get (sync) gives the pages {lang, dict, dateLocale}; applyLanguage() reloads the windows |
| Chromium                           | src/main.js, build.sh                     | --lang from chromiumLang() before ready; 30 .pak files kept                                                                                                                                                |

**Keys and values.** Placeholders {n}, {n2} match numbers; other names match any text, which is itself translated. A name in quotation marks (“{s}”) is the person’s own word and stays as it is, except the app’s own list names and “(no description)” (0.9.7). Plural values are one=… \| few=… \| other=…, chosen by Intl.PluralRules; ordinals use the key {n}th with ordinal rules. When nothing matches, the text is split on "\n", " · " and "; ", after a leading symbol and before a trailing " (count)", and the parts are translated.

**Choice.** settings.language ('' = system). The system locale comes from app.getSystemLocale(), sanitised (en-US@posix made the app hang in 0.7.0 testing: toLocaleDateString threw inside createTray) and validated with Intl.getCanonicalLocales. dateLocale() keeps the system locale for dates when its base language matches the UI language. RF_LANG overrides both, for tests.

**RTL.** Arabic and Hebrew set dir=rtl; a block of overrides in styles.css mirrors margins, the side panel and the dialogs, and user text gets unicode-bidi: plaintext.

### Show completed, columns and Order (0.8.0)

All three are renderer-only and live in settings; the Store and the file are unchanged.

| Control                                                     | Setting                                                                                            | Effect                                                                                                                                                                                                          |
|-------------------------------------------------------------|----------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Reminders toolbar: Show completed (#remDone)                | hideCompleted (inverted; default false)                                                            | reminderRows() drops completed rows after every Show choice and in search. The Settings → Lists checkbox of the same setting was removed.                                                                       |
| Month toolbar: Show completed (#mDone)                      | none since 0.8.1: S.mShowDone, true at every start (0.8.0 kept monthShowDone, deleted on load now) | renderMonth() keeps completed rows (reminders and to-dos) only when set. The side panel still uses notDoneItem().                                                                                               |
| Settings → Display → Columns                                | remColumnsHidden, todoColumnsHidden (ids chk imp date day time repeat cat alarm)                   | applyColumns() sets hide-\<id\> classes on \#listView for the tab shown (on load, tab change and setting change); CSS in themes.css hides the cells. Description is fixed.                                      |
| Lists toolbar: Order (#todoSort, now before Show completed) | todoSort: manual date time summary important completed repeat category alarm                       | todoSorter(): completed last, then SORTS\[k\], ties by byDate; completed puts completed first by completedDate (newest first). Text compares with localeCompare(RF.LOCALE, {sensitivity:'base', numeric:true}). |

The settings tab Lists is labelled **View** (data-st="lists" is kept, so code and tests keep their selectors), and its first button is **Manage reminders…** (#stViews).

### Alarm sounds (0.8.0)

**Built-in sounds.** RF.TONES in common.js lists five sounds drawn with Web Audio, so they need no files: chime (2.2 s), bell (struck bell, inharmonic partials 1, 2, 2.76, 5.4; 3.2 s), marimba (rising C-E-G-C; 2 s), beeps (square-wave beeps; 1.7 s) and clock (fast triangle rings; 2.1 s). Each has draw(ctx, out, t0), which works in any AudioContext; tools/sounds.js renders them in Chromium's OfflineAudioContext to .wav files for the mobile builds.

**Choice.** settings.alarmTone is a tone id or file. On load, a missing value becomes file when soundFile is set (0.7.x behaviour), else chime. Choosing a file sets file; sound:data returns the file only when the tone is file, so switching back to a built-in sound keeps the file for later.

**Playing.** RF.playSound(url, tone) plays the file or the tone and returns a Promise that resolves when it ends or is stopped; RF.stopSound() stops either. The alarm window, the pop-up and Settings (▶ Test, and on choosing) all use them.

**Continuously until cleared.** resoundMinutes: -1. In alarm.js, ring() loops: play, wait 1.2 s, play again, while alarms are listed, sound is on and the setting is still -1. silence() ends the loop and stops the sound; it runs on Snooze (only with a valid amount), Open, Done, Dismiss, Snooze all, Dismiss all, – and Esc, and when the list empties. The next alarms:ring from the main process (a new alarm) starts the loop again. Only one loop runs at a time. Tests use window.\_\_rfAlarm and window.\_\_rfRinging.

### Keeping your place (0.8.1)

**Show completed.** Toggling it in the Reminders or Lists toolbar renders with the reason anchor. Before the new rows go in, anchorOf() records the first row at least half below the sticky column headings: its key (uid\|occurrence), the keys after and before it, its start time and its offset from the top of the list. After rendering, restoreAnchor() looks for the same row, else the next recorded key still present, else the first row starting on or after the recorded time, else the nearest earlier key, and sets scrollTop so that row is at the same offset. Before 0.8.1 the list kept its pixel scrollTop, so when dozens of ticked rows appeared or vanished above, the view moved by months.

**Mini calendar.** A click on a day (or the panel's Today) calls selectDay(k, {scroll: true}). In the Reminders tab with any Show choice except Selected day or month (those re-list the day or month, as before), scrollToDay(k) puts the first row whose start day is on or after k at the top under the headings (or its month heading, when it is the first row of the month). With no such row the list scrolls to its end. The position is saved for that Show choice, like a manual scroll.

**After a change (0.9.5.1).** refresh() renders with the reason 'changed': the Reminders list goes back to the row the person left at its top, not to the old scrollTop, so rows added or removed above (a new item, a subscribed calendar) don't move the view. The place is noted on scroll while no dialog is open (place), so a list Thunderbird moved while a dialog was open comes back too; the anchor is applied right away and again a moment later. A list at its very top stays at the top. tools/ui/keep-place.js checks this.

### What was typed (0.9.7)

keepTyped(dialog, {save, label, more}) in app.js remembers what a window holds when it has been filled in (start()). When Escape is pressed, or when another item is about to open in the editor (from an alarm, the pop-up, the tray or an email), leave() compares, and asks “Save your changes?” only if something is different: Keep editing, Don’t save, or the window’s own main button. Cancel closes at once. The editor, quick alarm, saved filters, your own themes and, in the add-on, Invite people use it. A window made with dlg() in features.js gets it with ask: true.

**When the whole window goes (0.9.8).** The page keeps a list of the windows with typed text (guards). In the desktop app it tells the main process as soon as there is some (app:typed). Quitting, from the tray, the menu or the window, then sends ui:leave: the page asks about each window (leaveAll()) and answers app:leave. A page that doesn’t answer within three seconds doesn’t keep the app from quitting. When Windows shuts down or signs out, the app says that it isn’t ready (query-session-end), so Windows waits. In the add-on, Thunderbird’s own question before a page closes does this (beforeunload in tb.js).

### Undo (0.9.8)

Both hosts run the calls of their pages through run() of src/core/undo.js. For each call that changes items (the table STEPS: save, delete, tick, move, copy, order, import, renaming or removing a list or category, and Done in the alarm window), it notes what is different afterwards: whole items as they were, the names of lists and categories, ticks in subscriptions, and what became of the items’ alarms. A call that changed nothing is no step. The last 20 steps are kept in memory only.

Taking a step back puts back just that and leaves alone what changed since; an earlier step can be taken back only when no later one touched the same. What the person didn’t do is no step: a reply to an invitation, or a birthday from the address book, takes its item out of the steps. Settings, saved filters, subscriptions and restores aren’t steps either; a restore has its own backup. The page offers Undo beside the message of what was just done (undoable(true), so a save that changed nothing offers none), in the status bar and with Alt+Shift+Z.

### Your own themes (0.8.1)

**Model.** settings.customThemes = \[{id, name, bg, surface, ink, accent, star}\]; theme: 'custom:\<id\>' picks one. Nothing is stored in the .ics file.

**Tokens.** RF.themeVars(t) turns the five colours into every CSS token the stylesheets use. Lines and secondary surfaces mix the surface toward the text; secondary text mixes the text toward the background; soft tints mix the background toward the accent or starred colour (stronger on dark backgrounds). --on-accent is black or white by WCAG contrast. --fox-ink / --imp-ink fall back to a darker mix when the colour alone is under 4.5:1 on the surface. color-scheme is dark below a background luminance of 0.18.

**Applying.** RF.applyTheme(id, customs, preview) sets data-theme="custom" and the tokens as inline properties on \<html\>. Inline properties beat the stylesheet's prefers-color-scheme rules, so a custom theme looks the same whatever Windows uses. A built-in theme removes them. The main window, the alarm window and the pop-up all pass customThemes. The main process sets nativeTheme.themeSource (dark or light by the background) and the window background colour from the custom theme.

**Editor.** editTheme(id) in features.js previews on the whole window as you change a colour, and computes contrast warnings with RF.contrast (WCAG 2 relative luminance). Close without saving re-applies the saved theme. A small preview, which stays in sight while the colours scroll, shows a past, today’s, a coming, a starred and a completed item (0.9.8). Names must be unique and not a built-in theme's name.

### Quick alarms and suspend

- **Quick alarms** are not calendar items. They live in state.quickAlarms (as the add-on kept them in its preferences) and become alarm rows with key quick\|\<id\>\|\<at\>. Dismiss or Done removes them.

- **Suspend** is state.suspend = {since, until\|null}. suspendedUntil() clears it once until has passed. While suspended, alarms are still computed but not shown; alarm:state returns none, and the pop-up and tray reflect it.

### Reminder pop-up (alert slider)

showSlider(force) opens a 360×380 frameless, always-on-top, non-activating window in the chosen corner. It lists todayAndUpcoming(): open items today, and open items in the next upcomingDays days. It runs 8 s after start-up and every sliderEvery minutes when enabled. It is skipped when suspended, or when there is nothing to show (unless forced). The page closes itself after sliderKeep seconds unless the pointer is over it.

### Tray tooltip and badge

- The tooltip is built from the add-on's label templates (\[reminderDesc\], \[time\], \[timeUntil\], …), with today's reminders first, then upcoming ones, then flagged to-dos. It is cut to Windows' 127-character limit.

- The count badge is drawn by the main window on a canvas (tray 32 px, taskbar overlay 16 px) and sent as data URLs to badge:set. It is redrawn only when the count changes.

### Saved filters (the add-on's views)

Saved filters are evaluated in the renderer. In the code and in state.json they are still views (settings.views, view:\<i\> in the Show list, viewOf()), so files and settings from earlier versions keep working; since 0.8.0 the UI calls them saved filters and opens them from **Manage reminders…**. A saved filter is {name, criteria\[{field, value}\], date{from{n,unit}, to{n,unit}}\|null, includeTodos}. A criterion's comma-separated terms are OR'ed, criteria are AND'ed, and Category matches whole category names (case-insensitive), as in the add-on.

### Narrow windows (0.9.2)

The main window can be as small as 820×540. The .app grid has one column of minmax(0, 1fr), so nothing inside can make the page wider than the window. Below 980 px a media query hides the calendar panel and the name beside the fox icon, and the search box (flex: 0 1 240px, at least 120 px) shrinks. Up to 1100 px the header buttons have less padding and gap, so the longest translations (Ukrainian, German) still fit. tools/ui/layout.js checks this at 820, 981, 990 and 1180 px.

### Keyboard shortcuts (0.9.3)

Thunderbird takes the Ctrl keys before an add-on sees them, and Alt+Shift with the first letter of one of its menus (File, Edit, View, Go, Message, Events and Tasks, Tools, Help) opens that menu. Both hosts therefore use Alt+Shift and a letter: A new reminder, O new list item, Q quick alarm, K search, J go to, B calendar panel, I import, X export, D duplicate, S save, L Alarms view, Z undo (0.9.8; in the desktop app also Ctrl+Z, outside text boxes), and R (add-on) to open the tab. The page matches e.code (KeyA…), so keyboard layouts and the Mac's ⌥ characters don't matter; Mac labels show ⌥⇧. In the add-on, shortcuts.json declares the commands; the adapter brings the tab forward and sends the key to the page. The tooltips read the shortcuts as set (commands.getAll()), so a changed or removed one shows correctly.

### Print and Save as PDF (0.9.9)

src/ui/print.js makes a part of the page for paper, \#printDoc, which only @media print shows, with everything else hidden. The list or calendar as shown is built from what is on the screen, so its order, headings and filters are the same; an agenda and a single item are read through window.rf. The desktop app prints with webContents.print and writes a PDF with printToPDF (page numbers; Letter or A4 by country). The add-on calls window.print(), and Thunderbird’s own print window saves the PDF. The program’s own Print command works too: beforeprint fills the same part in.

### Changes by another program (0.9.9, desktop)

src/host/datafile.js keeps the text of reminders.ics as it was last read or written, with the file’s time and size. It looks at the file before every call of a page, before every save, when the window comes to the front and with every alarm check. When another program has changed it, src/core/merge.js compares three versions item by item: that text, the file, and the store.

- Without unsaved changes here, the file is taken as it is and not written.

- Otherwise the changes made here go on top. For an item changed in both places the newer LAST-MODIFIED is kept, and the other version goes to backups/changed-twice-….ics. A deletion gives way to a change.

- A file that can’t be read is tried again for 3 seconds, because it may be half written. After that a copy goes to backups/changed-outside-….ics.unreadable, and the reminders are written again as they were here.

Polling the file’s time and size, instead of watching the folder, works the same on every system and on network drives.

### Screen readers (0.9.8)

Every control has a name, every dialog is named by its heading, and each tick box in a list says whose it is. say() puts a message into one live region, which moves into the dialog that is open, since a reader passes over what is behind it: messages, and the row the arrow keys moved to. How many reminders a view or a search has is a live region of its own beside the toolbar. A name with the person’s own words in it carries data-own, so the translator leaves it alone. tools/ui/names.js checks all of this in every window.

### Alarms view (0.9.3)

src/core/alarmlist.js lists every alarm for the next 1, 7, 30 or 365 days from the store and the alarm state: ringing, snoozed (with until when), to come, skipped, and pending quick alarms, sorted by when they ring. Both hosts serve it as alarms:list; alarm:unskip removes a skip. A skip of an alarm still to come is kept as a dismissal with its time; keepDismissed() drops a dismissal a week after its time has passed, so a skip far ahead holds.

### Scrolling Month view (0.9.3)

The Month view renders a run of whole weeks (MV.from, MV.weeks) in a scrolling grid whose row height is one sixth of the view. Scrolling snaps to week edges; near either end more weeks are added (up to about three years) and the scroll position is kept. The month with the most days in view is the focus: its name is the title and the other months' days are dimmed. ‹ › and Page Up/Down scroll a month smoothly within the rendered range; Today and Go to re-render around the target, and data changes re-render in place.

### Day and Week views (0.9.5)

The Month tab has three views, S.calMode ('day' \| 'week' \| 'month', in localStorage calMode), chosen with \#calMode. renderCal() runs applyCalMode() (the switch, the tab's name, the ‹ › titles, which container shows) and then renderMonth() or renderDays(). renderDays() fills \#calDays with one column (Day) or seven from gridStart(S.selDay) (Week), from rangeWithSubs(from, to, {includeTodos: S.mTodos}, 'month') filtered like the Month view (Show completed, search) and spread with spreadByDay(), which puts an item on each of its days in view, however long it lasts (0.9.7).

It is a time grid: a heading row, an All day row (all-day, carried and untimed items, as Month chips) and a scrolling body 24 × HOUR_PX (48 px) tall with the hours in a gutter. minutesOn(r, day) clips an item to the day (no end = 30 minutes); layoutDay() puts overlapping items in lanes, side by side; each is placed absolutely (top = start, height = length, at least 20 px). The body opens at 7 AM (or the first item, when earlier) and keeps its scrollTop across renders (TG.scroll); a red line (.tg-now) marks the time now on today and moves every minute. Double-click in a column opens the editor with that day and the half hour under the pointer (prefill.time).

S.selDay is the view's day: moveCal(n) moves it by a day or a week through selectDay(), which re-renders the view, so the calendar panel, Today and Go to all move it too. The views' names are their own catalog strings ("Day (calendar view)", "Week (calendar view)"), since "Day" is the day-of-the-week column in some languages; the tab and the switch are translate="no" and set by viewName().

**Show completed keeps the range (0.9.5).** Toggling Show completed in the Reminders or Lists toolbar used to move the list for good when the shorter list couldn't scroll as far (the Past view, for one): turning it on again anchored on whatever the shorter list had shown. toggleShowDone() now remembers the anchor from before the first toggle and, when the next toggle comes with the list not scrolled in between, renders back to that anchor. The setting's own settings:changed broadcast is ignored for 1.5 s (S.quietUntil) so it doesn't render the list a second time without the anchor.

### The "Terminated or Suspended" list (0.9.5)

ARCHIVE_LIST holds the items of the old archive (0.6.0 and later). Both hosts refuse lists:rename and lists:remove for it, and the Lists dialog shows "archive" (with a tooltip saying why) instead of Rename… and Remove…. The renderer's rangeWithSubs() and nextWithSubs() drop to-dos on that list (notArchived), so its items stay out of the Reminders list, the Month, Week and Day views and the calendar panel; the Lists view still shows them. Alarms, the badge and the tray tooltip are unchanged.

### Calendar subscriptions (0.9.3)

src/core/subscriptions.js holds the subscriptions ({id, url, name, color, refreshHours, showList, showMonth, updated, error, count, tried, fails, alarm, alarmSince}, in settings.subscriptions) and a copy of each calendar as subscriptions/\<id\>.ics next to the reminders. webcal:// is fetched as https://. Each one is refreshed on its own timer (1, 6, 12, 24 or 168 hours); a failure keeps the last good copy, records the error and is tried again after 1, 5 and 15 minutes, then every 30 (0.9.6). The same error again is only noted, so the windows aren’t drawn again for nothing. The views ask for occurrences with their view ('list' or 'month'), and the hosts merge in the subscribed items (rangeWithSubs, nextWithSubs) with uids sub:\<id\>:\<uid\>, which every write path refuses. Copy to my reminders saves a normal item from one. Since 0.9.8 a subscription can ring: its alarm is null (none, as at first), ‘own’ (the alarms its events have) or a number of minutes before every event, with all-day events at 9:00. alarmSince, the time of that choice, keeps everything that was due before from ringing. The alarm window and the Alarms view name the calendar, and Done ticks the event. Since 0.9.5 subscribed items can be ticked: each refresh replaces the calendar's copy, so the ticks are kept apart in state.json (subsDone: {\<id\>: {"\<uid\>\|\<YYYY-MM-DD\>": when}}), laid over the rows as completed and completedAt, and a refresh drops the ticks of items the calendar no longer has; removing a subscription drops all of its ticks. data:complete takes a subscribed uid for this; every other write path still refuses it. With a subscription's autoDone option on, an occurrence whose end (or start) has passed counts as completed without a stored tick; unticking one stores 0, which keeps it open.

### Item colours (0.9.3)

A custom theme has five required colours and seven optional item colours (itOpen, itDone, itImp, itPlain, itPast, itToday, itFuture). They become CSS variables, applied in this order so the most particular wins: time (past, today, coming), then starred or not, then completed. Built-in themes no longer fade past items that are neither completed nor starred.

### Email features (add-on)

The add-on adds what only Thunderbird allows. src/host/maildate.js finds the first date to come, the time and the place in an email's subject and text (quoted replies left out, relative words read from the sent date). The item keeps the email's Message-ID in X-REMINDERFOX-MESSAGEID, as the original did, so Open email works for both. Tags use messages.tags and messages.update; Send by email… and invitations use compose.beginNew with an .ics (METHOD:REQUEST); replies (METHOD:REPLY) in new mail are matched by UID; birthdays come from the address books' vCard BDAY; the compose window's Remind me button is a menu (compose_action of type menu, 0.9.10): Add a reminder after sending opens the editor after onAfterSend.

**Repeating meetings (0.9.7).** The invitation to one is in the computer’s time zone and describes it, so the meeting stays at its time of day after a clock change. The dates that were deleted, listed or changed one by one go along, and the end of the repeat is in UTC, as iCalendar asks. A single meeting is in UTC.

**Invitations from others (0.9.9).** src/host/invites.js reads the calendar files of an email and says for each event, by its UID, what it is to what is here: new, changed, the same, older, cancelled, or cancelled for one date. Nothing is done before the person has seen it. The organizer’s fields are taken over; alarms, categories, the star and ticks stay the person’s. X-REMINDERFOXAGAIN-INVITE keeps the sequence and time stamp of the version taken, so an old email can’t put back an old time, also after an edit here has counted SEQUENCE up. New mail that changes or cancels an item only shows a notification, because anyone can send a calendar file.

**Booking details (0.9.9).** The background page collects schema.org data from the HTML of an email, JSON-LD and microdata, with DOMParser, which runs no scripts and loads nothing. src/host/bookings.js turns it into reminders. The number of bookings, the depth and the length of every text are limited, and only http and https links are kept.

**The weekday of a date (0.9.9).** findDate compares the weekday written with a date with the one the date has. When they differ it also gives the nearest date on that weekday, and the editor offers it.

**Suggestions from new email (0.9.10).** onNewMailReceived gives each new email of the inbox to the host’s mail:suggest, except junk, the user’s own emails and those more than three days old. Calendar files (only events that are new here) and booking details are read exactly, as above. Otherwise src/host/suggest.js reads the text by rules, unless the headers say newsletter, mailing list or automatic answer: datesAhead() gives every date to come, and the sentence around each is searched for words that ask, pay, expire or meet, in English and the app’s language, and for a word such as “by” beside the date. A lone weekday or “tomorrow” needs a time or such a word. The clearest date gives one suggestion: kind, title, date, time, place, the quoted words and the alarms for its kind. Suggestions are kept in state.json (30 at most, until their day is over) with the last 500 Message-IDs, so no email suggests twice, and nothing the user has already is suggested. The page shows them as cards; only Add, or Save in the editor, writes a reminder.

**Remind me if nobody replies (0.9.10).** The reminder keeps what an answer looks like (X-REMINDERFOXAGAIN-WAITING). Each new email in any folder is compared by isAnswer(): its In-Reply-To or References name the email sent; or, when it names none, it has the same subject with “Re:” and comes from someone the email went to. Automatic answers (Auto-Submitted, delivery reports) and the user’s own emails don’t count. The answer completes the item and removes the property. Just before such a reminder rings, the host holds its alarm back and has the background page search the mail since it was sent (findReply, 45 seconds after the start at the earliest, 90 seconds at most), because an answer read on another device brings no new-mail event.

**A local language model later.** docs/local-model-plan.md describes how a model on the user’s own computer could read what the rules don’t understand. It would give the same form as suggestionOf(), and the app would still check the quoted words and work out the date.

## 5. Reliability and data safety

| Risk                                                               | Design response                                                                                                                                                                                                                                                               |
|--------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Crash or power loss mid-write                                      | writeAtomic() in src/host/diskfiles.js: write \<file\>.tmp, put it on the disk (fsync), then rename over the target; the rename is tried again for a moment while another program has the file open                                                                           |
| A write that fails (disk full, file held, storage quota)           | The change stays in memory and is written again with every alarm check. The window shows “Your last changes are not saved yet” with **Save a copy…** until it is saved (save:state, 0.9.6)                                                                                    |
| A file that can’t be read at the start (locked, storage not ready) | It isn’t taken for a missing or damaged one: openFiles() rejects and the host tries again. After a few seconds the desktop app asks (Try again / Quit), and the add-on says so and keeps trying every 15 s. Until the files are open, nothing can be changed or saved (0.9.6) |
| Damaged reminders.ics                                              | The original bytes are kept as reminders.ics.unreadable (numbered if one exists), the newest good copy in backups/ is used, and the window says from when it is and how many items it has. Without one the list is empty and says why (0.9.6)                                 |
| Damaged state.json                                                 | The newest daily copy is used and that is said (0.9.6); without one, defaults. The reminder data is unaffected. Old settings shapes are upgraded (snoozeMinutes → amount + unit; theme “light” → “fox”)                                                                       |
| Damaged archive.ics                                                | Kept as archive.ics.unreadable; archiveBroken blocks every write to the archive (move, rename, restore) with a clear message                                                                                                                                                  |
| Address books that can’t be read                                   | A birthday reminder is removed only when contacts were read: an error, or address books without a single contact, remove none (0.9.6)                                                                                                                                         |
| A bad edit or bad import                                           | Undo, for the last 20 steps (0.9.8); a daily backup before the first write of each day, 30 kept; manual backups; import updates an item only when the incoming LAST-MODIFIED is newer                                                                                         |
| Typed text when a window, the tab or the app closes                | A question first: Keep editing, Don’t save or Save (0.9.7 inside the windows, 0.9.8 for the tab and the app)                                                                                                                                                                  |
| Moving items between files                                         | The receiving file is written first (archive on archive, lists on restore). A crash leaves an item briefly in both, never in neither                                                                                                                                          |
| Restoring the wrong backup                                         | before-restore-\<stamp\>.ics (lists + archive) is written before anything is replaced, and is listed first in the restore dialog                                                                                                                                              |
| Restoring an archive-only backup                                   | Since 0.6.0 an archive-\*.ics backup brings its items into the “Terminated or Suspended” list. A manual or before-restore backup replaces the lists, and any archived items in it go into that list too (archiveToList() runs after every restore).                           |
| Window off-screen after a monitor change                           | Saved bounds are used only if they are on a connected display                                                                                                                                                                                                                 |
| Errors in the UI                                                   | Every IPC call returns {ok, value} or {ok:false, error}; the renderer's guard() shows the message in a dialog instead of failing silently                                                                                                                                     |

Single instance: a second launch focuses the running window (requestSingleInstanceLock). Start with Windows uses the user Run key with --hidden and removes the older apps' entries.

## 6. Build, packaging and installer

build.sh produces dist/release/ (the Windows release), and two builds in a row give the same SHA-256 for every file. build-thunderbird.sh makes the add-on (below).

1.  Run the unit tests in seven time zones (Toronto, UTC, Los Angeles, Kolkata, Sydney, Auckland, Honolulu). Any failure stops the build.

2.  @electron/packager makes a win32-x64 app with an asar. Tests, docs, the installer and unused ical.js files are left out.

3.  The en-US and en-GB Chromium locales are kept, plus the 28 that the app's languages map to (CHROMIUM_LOCALES in src/main.js): 30 .pak files, so date and time pickers follow the chosen language.

4.  The app file is copied as ReminderFoxAgain-app-\<ver\>.asar.

5.  The runtime (everything except the asar) is touched to a fixed time (2026-01-01 UTC), zipped in sorted order with zip -X -D, and split into 28 MiB parts.

6.  fill-setup.sh writes the version, runtime version, part count and hashes into the setup template, and the .bat is written with CRLF line endings.

### Installer

Install or Update ReminderFoxAgain.bat runs ReminderFoxAgain-Setup.ps1 with Windows PowerShell 5.1 (it also runs under PowerShell 7 for the tests). The setup:

1.  Chooses a runtime: the installed one if its Electron version matches, else the parts next to the script (checked against their SHA-256). Otherwise it stops with a message naming the missing parts. From 0.7.0, an installed runtime without locales\de.pak (0.6.x kept only three locales) is replaced when the parts are present; without them it is kept, with a note that date pickers stay in English.

2.  Builds the new program folder beside the old one and swaps it into %LOCALAPPDATA%\Programs\ReminderFoxAgain.

3.  Creates the Start-menu and desktop shortcuts, the Settings → Apps entry (HKCU Uninstall key, with quiet uninstall) and the Run key when Start with Windows is on.

4.  Writes Uninstall ReminderFoxAgain.ps1. It removes the program, the shortcuts and the keys, and removes the data folder only if the user types YES.

An update with the same Electron needs only the .bat, the .ps1 and the .asar (the asar carries the 34 locale files). 0.9.7 to 0.9.10 have the same Electron as 0.9.6 (44.13.3). Coming from 0.9.5.2 or earlier, the runtime parts are needed too; without them the setup says so and changes nothing.

### macOS and Linux (0.9.0)

The same source runs on all three systems; src/main.js branches on process.platform (or RF_FAKE_PLATFORM in tests).

| Concern         | Windows                             | macOS                                          | Linux                                                                |
|-----------------|-------------------------------------|------------------------------------------------|----------------------------------------------------------------------|
| Data folder     | %APPDATA%\ReminderFoxAgain          | ~/Library/Application Support/ReminderFoxAgain | ~/.config/ReminderFoxAgain                                           |
| Tray            | tray.png in the system tray         | trayTemplate.png in the menu bar               | tray.png via StatusNotifier; on GNOME without a watcher, close quits |
| Start at login  | Run key                             | Login Items                                    | ~/.config/autostart/reminderfoxagain.desktop                         |
| Alarm attention | flashFrame                          | Dock bounce + notification                     | flashFrame + notification                                            |
| Badge           | taskbar overlay icon                | Dock badge                                     | setBadgeCount + tray image                                           |
| Menu            | none                                | application menu (appMenuTemplate())           | none                                                                 |
| Release         | .bat + .ps1 + .asar + runtime parts | universal .zip, ad-hoc signed                  | .deb and .tar.gz, x64 and arm64                                      |

build-linux.sh and build-macos.sh build on Linux and are deterministic. The macOS app is joined from arm64 and x64 builds by @electron/universal with a Python stand-in for lipo, then signed ad hoc with rcodesign. The renderer adapts Windows wording and, on macOS, shows the Alt+Shift shortcuts as ⌥⇧ in i18n-dom.js before translation.

### Thunderbird add-on

build-thunderbird.sh runs the unit tests, then thunderbird/build.js bundles the core, the store, ical.js, startup.js, zones.js, undo.js, settingsfile.js, alarmlist.js, subscriptions.js and the translations into host.js, copies src/ui with the bridge added, writes manifest.json (version, author, permissions, optional permissions, commands, compose_action, strict_min_version 128.0) and zips dist/release-thunderbird/ReminderFoxAgain-\<ver\>-thunderbird.xpi with fixed dates and order, so two builds give the same file. Mozilla's web-ext lint gives no errors.

## 7. Testing, risks and limitations

### Test strategy

| Level         | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Size (0.9.10)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Runs                  |
|---------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------|
| Unit          | test/store.test.js against the real add-on sample file: parsing, round trips, repeats, completion, remind-until-completed, ages, archive, order, lists, categories, import options; test/i18n.test.js: language choice, complete locale files, placeholders, plurals, ordinals, composed text; test/host-core.test.js and test/maildate.test.js: the add-on's host core and the email date finder; test/reliability.test.js: the faults fixed in 0.9.6; test/other-programs.test.js: those fixed in 0.9.7 (files from other programs, repeats, invitations); test/changes.test.js: what came with 0.9.8 (one date, several alarms, Undo, settings in backups, alarms of subscriptions); test/outside.test.js: another program changing the reminders file; test/mailcal.test.js: calendar files and booking details in emails; test/after-done.test.js, test/suggest.test.js and test/mail-suggest.test.js: what came with 0.9.10; test/remember.test.js: 640 random changes, every answer compared with a fresh reading of the file; the store clock is injected | 186 tests × 7 time zones                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | npm test; every build |
| UI end-to-end | tools/e2e.sh: the real app under Xvfb runs a script inside the page and prints E2E name: got (expected want) lines; any WRONG or ERROR fails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | About 1,200 checks, including layouts at 820, 990 and 1180 px, runs in German, French (as the system language), Arabic and a language picked in Settings, the 0.8.0 view options and the continuous sound in the alarm window, keeping your place, the mini-calendar start and your own themes, damaged, locked and unwritable files, missed alarms, the question before something typed is lost, own words left untranslated, events of any length, one date changed, several alarms, Undo, settings from a backup, a name for every control, and that the app contacts no address by itself | Before a release      |
| Add-on UI     | thunderbird/test/e2e.sh: the built add-on in Chromium, or with RF_FIREFOX in Firefox, whose engine Thunderbird has, with a mock Thunderbird (mock-browser.js); the desktop's UI scripts run in its tab and windows, plus tb-smoke.js, tb-welcome.js and tb-close.js for what the add-on does its own way                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | About 1,335 checks, in Chromium and in Firefox 153 ESR                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Before a release      |
| Screens       | tools/shots.sh: 84 screenshots of every screen and theme, plus the Import dialog, German, Japanese and Arabic, and the 0.8.0 toolbars, columns, Manage reminders and Order, and the theme editor and a custom theme, compared by eye                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 84 images                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Before a release      |
| Installer     | tools/test-setup.sh with pwsh 7: fresh install, update, reuse of the runtime, replacing a 0.6.x runtime, damaged parts, uninstall with and without YES                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 22 checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Before a release      |
| Build         | Two builds, hashes compared                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 9 files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Before a release      |

### Tried in a real Thunderbird

The add-on was tried by David in Thunderbird 153.6.0esr (64-bit) on Windows 11 between Oct 31 and Nov 1, 2026: installing and running, the welcome page with Import from your ReminderFox add-on, the toolbar button, every Alt+Shift shortcut, the alarm sound and window placement, Export and backups asking where to save, Add reminder… and Add list item… on emails (subject, date, time and place), the author shown as David Low, and the six Thunderbird-only features. He gave the 0.9.6 and 0.9.7 add-on and Windows app quick tests on Dec 25, 2026, and passed the 0.9.8 test builds for release the same day. He tested the 0.9.9 add-on in Thunderbird and the 0.9.9 Windows app, and passed both on Dec 30, 2026. He approved the 0.9.10 test builds for release on Jan 1, 2027. Still to try: whether Thunderbird also asks about typed text when Thunderbird itself quits, and the desktop app when Windows signs out; macOS and Linux, storage size after years of backups, and repeating invitations and replies with Outlook and Gmail.

### Risks

| Risk                                                                                  | Likelihood | Mitigation                                                                                                                                                                    |
|---------------------------------------------------------------------------------------|------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| An add-on file with constructs the editor can't show (complex RRULEs, odd time zones) | Medium     | Kept verbatim, shown as “Custom (imported)”, editable apart from the repeat                                                                                                   |
| Alarms missed while the app isn't running                                             | Low        | Start with Windows on by default; what was missed rings at the next start                                                                                                     |
| The original add-on and the app editing the same file at once                         | Low        | Not supported; the desktop app takes in what another program changed (0.9.9), the original add-on doesn’t. Import merges by LAST-MODIFIED                                     |
| Electron or Windows changes                                                           | Medium     | Pinned Electron 44.13.3 (0.9.6, for the security fixes since November); deterministic builds; the runtime is reused on update, so a runtime bump is a deliberate full release |

### Known limitations

- The add-on and the desktop app keep separate data; export and import move it between them.

- The add-on is not yet signed or listed on addons.thunderbird.net, so it is installed from a file and updated by hand.

- Suggestions from email come from fixed rules: some emails are missed, and some suggestions aren’t needed. An answer that comes as a new email, with another subject or from another address, isn’t recognised as one.

- Lists hold to-dos only, as in the add-on: a reminder moved or copied to a list becomes a to-do there.

- Undo is kept in memory: closing Thunderbird or quitting the app clears it. After that, a backup is the way back.

- Saved filters and the filter logic run in the renderer, so the tray and pop-up don't use them. On Linux test machines without a sound device the Web Audio sounds play silently; the continuous loop is timed from each sound's known length, not from the audio device.

- The translations are machine-written and not yet checked by native speakers. Date and time pickers change language only at the next start (Chromium's --lang is read at start-up). In right-to-left languages, timed chips in the month grid are cut at the start rather than the end. Tooltip text is limited to 127 characters by Windows.

- Taskbar badge on Windows uses the overlay icon; there is no numeric badge API.

### Future work

The feature-gap spreadsheet ranks what is left. The largest items are CalDAV sync, publishing the add-on on addons.thunderbird.net, Manifest V3 when Thunderbird requires it, and an optional local language model for the emails that the rules for suggestions don’t understand.
