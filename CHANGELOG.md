# Changelog

Every ReminderFoxAgain release, newest first. Release files are on the
[Releases](https://github.com/rdavidlow-ux/reminderfoxagain/releases) page.

## 0.9.10 — suggestions from email, reminders for unanswered email, and repeats counted from the day it's done

New, in the add-on and the desktop app:

- **Repeat after it's done.** `After it's done` in the Repeat menu, with a number of days, weeks, months or years: "change the
  filter 3 months after I last did it". When you tick it, it moves on to its next date, counted from that day, and the editor
  says when it was last done. For a reminder, "Remind me daily until completed" is ticked with it, so a day you miss isn't
  lost. Reminders and list items both have it. Other calendar programs see the next date.

New in the Thunderbird add-on:

- **Suggestions from new email.** Email arriving in the inbox is read for bills, deadlines, things that expire, appointments,
  invitations and bookings. A line above the list says how many there are; its click shows them as cards, with the words of
  the email each is from: `Add`, `Edit…` or `Ignore`. Nothing is added until you say so. Newsletters, automatic answers and
  your own emails are left out. The emails are read on your computer only, by fixed rules, in the app's language and English. Settings →
  General turns it off.
- **Remind me if nobody replies.** The `Remind me` button in the compose window is now a menu: after sending, add a reminder
  as before, or be reminded in 1, 2, 3, 7 or 14 days if nobody replies. For an email sent earlier, right-click it. The reminder
  is ticked off by itself when an answer arrives, also one you read on another device; an automatic answer doesn't count.

Changed:

- "Add reminder…" on an email understands times such as "from 9:00 am to noon" and "between 8 and 10 am", and dates in tables.
- The add-on's menus can no longer show an entry twice when two changes come at the same moment.

## 0.9.9 — print and PDF, invitations and bookings read exactly, and changes by other programs

New, in the add-on and the desktop app:

- **Print, or save as PDF.** `🖨 Print` in the status bar, Ctrl+P or Alt+Shift+P: the list or the calendar as it is shown,
  the selected item with everything about it, or an agenda, day by day, for the days you choose; with places and notes or
  without. The desktop app has a button that saves a PDF; in Thunderbird, choose the PDF in place of a printer in its print
  window.
- **The right-click menu by keyboard.** The Menu key or Shift+F10 opens it for the selected item; the arrow keys, Home, End
  or a first letter move in it, Enter chooses, Escape closes it. Copy to a list, Send by email and the rest no longer need
  a mouse.

New in the Thunderbird add-on:

- **Invitations are read exactly.** "Add reminder…" on an email with a calendar file (in it or attached) shows what it says
  — the event, its time in your time zone, place and organizer — and adds it when you say so, repeats included. An email
  that changes or cancels something you have finds that reminder: you see what it was, and Update or Delete does it. Your
  alarms, categories and star stay as you set them. New mail that changes or cancels something you have shows a
  notification; nothing is changed until you say so.
- **Booking emails are read exactly** when the shop, airline or hotel puts the details in them for programs, as many do:
  flights, trains, buses, hotels, restaurants, rental cars, events, deliveries and bills, with place, reservation number
  and end. With several, such as the flights there and back, you pick which ones to add.
- **A weekday that isn't the date's is said.** An email with "Saturday, November 26, 2026", which is a Thursday, opens the
  editor with a note and a button for the Saturday nearest to it.

New in the desktop app:

- **Changes by another program are taken in.** When a calendar program, a text editor or a sync tool changes your
  reminders file while the app is open, the app now shows those changes, within 15 seconds or as soon as you use it. Until
  now its next save wrote over them. When the same item was changed in both places, the newer change is kept and the other
  goes to the backups folder. A file that can't be read is set aside there, and your reminders stay as they were.

Fixes:

- A new reminder that opens with a time (from an email, or an hour picked in the Day view) had its alarm at that time
  instead of your usual alarm before it.
- An email that mentions a day just past without its year ("thanks for coming on Saturday, December 5") no longer gives
  next year's date.

## 0.9.8 — undo, one date of a repeating reminder, and several alarms

New, in the add-on and the desktop app:

- **Undo.** After you delete, tick, change, add, move or copy something, the message has an Undo button. `↶ Undo` in the
  status bar and Alt+Shift+Z do the same (in the desktop app also Ctrl+Z), one step further back each time, up to 20
  steps. It also takes back an import, and a list or category you renamed or removed. The steps are kept until the app
  (or Thunderbird) closes.
- **Change just one date of a repeating reminder.** A date you open shows that date, with its own time, place and notes.
  When you save a change, the app asks: Only this one, or All occurrences. How it repeats is shown on one line; Edit…
  beside it opens the whole reminder, with what you typed so far. A later change to all of them reaches the dates you
  changed on their own too, except in what you changed there. A date you moved is shown on its new day.
- **Several alarms for one reminder,** up to ten: "＋ Another alarm" adds one, ✕ removes it. Reminders from other programs
  show all of their alarms.
- **Alarms for calendars you subscribe to.** Each calendar has its own choice under 📅 Calendars → Manage
  subscriptions…: none (as before), as in the calendar, or a time before every event. Events that last all day ring at
  9:00 AM. Done in the alarm window ticks the event.
- **The theme preview shows the item text colours** (past, today, coming, starred, completed), and stays in sight while
  you choose.

Fixes:

- **Closing with something typed.** The app asks before it quits (from the tray, the window's ✕, the system), and
  Thunderbird asks before the ReminderFoxAgain tab is closed, when something you typed isn't saved yet. 0.9.7 asked only
  for Escape and for another item.
- **Monthly on the 31st** left out the shorter months without saying so. When the date is the last day of its month,
  there is now also "On the last day"; for the 29th, 30th and 31st the editor says that months without that day are
  skipped.
- **Backups you make yourself are complete.** "Back up now", and the copies saved before a restore or before an import
  that replaces everything, now also hold your settings, themes, empty lists, saved filters and calendar subscriptions,
  with what you ticked in them. Restoring asks whether to bring those back too. (So a backup has the web addresses of
  your calendars in it: keep it as private as your reminders. Exports have none of this.)
- **Screen readers.** Every button, box and list has a name, every window says what it is, each tick box says which
  reminder it belongs to, and messages, counts and the row you move to are said aloud.
- With the keyboard, Enter and Space on a button press that button; they used to open the selected reminder as well.
- **A repeating reminder with one date moved far ahead** (by another program) no longer loses the dates behind it.

And:

- Two new modules, shared by the add-on and the desktop app: `src/core/undo.js` and `src/core/settingsfile.js`.
- New tests: 31 in `test/changes.test.js`, and the window checks `one-date`, `several-alarms`, `undo`, `sub-alarms`,
  `restore-settings`, `names` (screen readers) and `quit-typed`.

## 0.9.7 — what you typed is kept, and files from other programs come in right

The rest of the faults that the review of December 2026 confirmed, and a few found while fixing them, in the add-on and
the desktop app:

- **What you typed isn't lost.** Escape, or another item opened from an alarm, the reminder pop-up, the tray or an email,
  used to throw away what was in the editor. When something in it isn't saved yet, the app now asks: Keep editing, Don't
  save, or Save. Without changes the window closes at once, as before, and Cancel still closes it at once. Quick alarm,
  saved filters, themes and (in the add-on) Invite people ask too.
- **Notes with the text of a calendar file** (`BEGIN:VCALENDAR`, such as a pasted invitation) made the whole reminders
  file unreadable at the next start.
- **Files from other programs are read the way they are meant:**
  - a date written without `VALUE=DATE` was dropped; now the item is on that day, all day;
  - a list item with a start and a due date showed on the day it starts; now it shows when it is due;
  - a time in a time zone that the file only names (`Asia/Tokyo`, Outlook's `Tokyo Standard Time`) was taken for your
    local time;
  - a repeat with a time of day that ends on a day (`UNTIL=20261008`) lost that last day. The original ReminderFox add-on
    writes the end of a repeat this way;
  - two calendars in one file with a letter such as ß in it could not be read.

  Reminders you imported earlier come right by themselves; only one that lost its date needs its file imported again.
- **One date of a repeating reminder.** An alarm that belongs to one changed date rang for every date. Of dates listed
  one by one, the first was missing. A deleted date could come back when another deleted date no longer fit the repeat.
  Ticking a repeating list item could add a date, or finish several at once, when dates had been deleted or listed. When
  you delete the last date that is left, the reminder goes too; it used to stay in the file, unseen.
- **Invitations to repeating meetings** keep their time of day after a clock change (they moved by an hour), and take
  along the dates you deleted or changed and the end of the repeat. Exports describe every time zone they use.
- **Your own words stay as you typed them.** In other languages, a title, list, category, place or saved filter that is
  also a word of the app was translated: a reminder called "Ocean" became "Ozean" in the German Month view, because a
  theme has that name.
- **Events longer than 62 days** show on all their days in the calendar, not only on the first 62.
- **Go to date** moves by one week with "+1 week"; before, it moved one week more each time the window had been opened.

And:

- Questions with three buttons are as wide as their buttons need; in French, for example, the last one was cut off.
- A new module, `src/core/zones.js`, knows time zones by their names and describes them for other programs. It uses the
  tables that Thunderbird and Electron have built in, so nothing is downloaded.
- New tests: 26 in `test/other-programs.test.js`, and the window checks `typed-text`, `own-names` (in German) and
  `long-events`, which press the real Escape key. The 640 random changes of `test/remember.test.js` now also cover
  list items with a start and a due date, zones that are only named, and dates listed one by one.
- The add-on's window checks can also run in Firefox (`RF_FIREFOX=/path/to/firefox thunderbird/test/e2e.sh`), which has
  the engine of Thunderbird; until now they ran in Chromium only.

## 0.9.6 — alarms and files you can rely on, and a much faster window

A review of the whole project (December 2026) found nine faults that could lose an alarm or data without saying so. They
are fixed in the add-on and the desktop app:

- **An alarm stays until you answer it.** Before, one nobody answered went away after 48 hours. What fell due while the
  app was closed or the computer off now rings at the next start, however long that was. Missed dates of one reminder
  share one card ("Also missed: Dec 24, Dec 23"), and the newest card comes first. How long ago a reminder started is
  now also translated (a card said "started vor 2 Tagen" in German).
- **Answered alarms stay answered in another time zone.** After travelling, alarms of the last two days could ring again.
  The desktop app also follows a new time zone while it runs; before, it did after a restart.
- **A damaged reminders file is no longer an empty list.** The newest good backup is used, the damaged file is kept
  (`reminders.ics.unreadable`), and the window says what happened, from when the backup is and how many items it has.
- **The same for the settings file** (`state.json`), which now has a daily copy in `backups/` too.
- **A save that fails is said.** The change stays in the window, a message says that it isn't saved yet and offers to save
  a copy, and it is saved as soon as that works. Before, the add-on said nothing, and the change was gone after a restart.
- **Files that can't be opened at the start are left alone.** When another program holds the file for a moment, the app
  waits; when it doesn't let go, the desktop app asks (it used to run on without a window), and the add-on says so,
  changes nothing and keeps trying (it used to start empty and save that over your reminders).
- **Editing an imported reminder changes only what you change.** Before, saving one brought back dates deleted from a
  repeat, dropped its time zone (so it moved by an hour after the clock change), and lost dates listed one by one, the
  first day of its weeks and a priority of 2 to 9. When you give a repeat a new time or day, its deleted and changed
  dates go along. Dates that an earlier version brought back this way are deleted again.
- **A subscribed calendar that can't be reached** is tried again after 1, 5 and 15 minutes, then every half hour. It was
  every 5 seconds, and the windows were drawn again each time.
- **Birthdays from the address books** are no longer removed, with their alarms and notes, when the address books can't
  be read.

And:

- **Much faster with many reminders.** Each item remembers its dates until it changes. Ticking a reminder off takes a
  third to a fifth of the time (about 0.6 seconds instead of 2.3 with 450 items), and the check every 15 seconds almost
  nothing. Nothing is written to the disk while nothing changes; before, the settings were written every 15 seconds.
- **Electron 44.13.3** (was 44.10.2), for the security fixes since November, one of them critical. On Windows this update
  needs the runtime parts too; without them the setup says so and changes nothing. The build tools are updated as well.
- **The desktop app contacts nothing at the start.** Electron's spell checker, which the app doesn't use, fetched a
  dictionary from a Google address at every start on Windows and Linux. A new check watches that the app makes no
  connection by itself.
- `state.json` has three new entries (`keyFormat`, `waiting`, `lastCheck`), and the keys of answered alarms are written
  another way. They are converted at the first start; going back to 0.9.5.2 only means that answered alarms of the last
  two days can ring again.
- New tests: 23 in `test/reliability.test.js`, each of which fails on 0.9.5.2, and `test/remember.test.js`, which makes
  640 random changes and compares every answer with a fresh reading of the file. UI checks `tools/ui/files-*.js` and
  `alarm-missed.js` for damaged, locked and unwritable files. Seventeen strings new or changed in all 33 languages
  (`tools/i18n/add-0.9.6.py`). Three new screenshots (60 to 62).
- `tools/release.sh` builds every release file in one go, with the checksums; `tools/build-prompt-pack.sh` the build prompt
  pack. The four guides, the build prompt pack and `docs/feature-gaps.xlsx` are up to date; the workbook's To do sheet also
  has what the review found and left for later.

## 0.9.5.2 — the original ReminderFox's repeat choices

- **The original ReminderFox's repeat choices are back**, in the add-on and the desktop app: Yearly,
  **Yearly by day**, Monthly, **Monthly by day**, Weekly, **Biweekly** and Daily, each saying the day it means from the
  reminder's date ("Yearly by day: On the 2nd Tuesday of November"; in a 5th week, the last Tuesday). **More repeat
  options…** is the original's custom repeat: every N days, weeks, months or years, the week days, by date or by week
  day, and an end (never, on a date, after N times); it starts from the choice it replaces. An item opens on the choice
  it matches, else on More repeat options…. Nothing about how repeats are stored changes.
- On Windows, updating from 0.9.5.1 needs only the .bat, the .ps1 and the .asar (the runtime is the same).
- Five new strings in all 33 languages (`tools/i18n/add-repeat-choices.py`); UI check `tools/ui/repeat-choices.js`;
  the editor screenshots 06 and 07 and the User's Guide (Word and Markdown) updated.

## 0.9.5.1 — security audit fixes, and the Reminders list keeps your place

Three outside security reviews were checked against the code; `docs/security-audit.md` has every claim and its
verdict. Most claims were about the old ReminderFox add-on's code (XUL, JSM, XML storage) and don't apply. These
were fixed:

- **Electron 44.10.2** (was 44.7.0), for a high-severity advisory about compromised certificates. On Windows this
  update needs the runtime parts too; without them the setup now says so and changes nothing.
- **A calendar subscription stops downloading at 10 MB**, in the add-on and the desktop app. Before, the size was
  checked only after the whole download.
- **The desktop app opens only files picked in it** (or in its data folder) for imports, previews and restores.
- **The HTML clean-up also removes SVG animation**, which could set a link's address after the clean-up.
- **The desktop windows refuse every browser permission request** (camera, microphone, location…). They need none.
- The add-on's manifest states its content security policy: `script-src 'self'; object-src 'none'`.
- New UI check: markup in reminder text, places, notes, lists, categories and saved filters shows as text in every
  view and dialog.
- **The Reminders list keeps your place after a change.** Adding or deleting a reminder, or subscribing to or removing
  a calendar, could move the list in Thunderbird, to the first date or about a year ahead. Before, the list went
  back to the same number of pixels from the top; rows that came or went above that point moved the view. It now
  comes back to the same row, even if the list was moved while a dialog was open. A list scrolled to its very top
  stays at the top, so a new item there shows. New UI check: `tools/ui/keep-place.js`.

## 0.9.5 — calendar subscriptions fixed in Thunderbird and ticked off, Day and Week views, the archive list kept safe

- **Subscribing to a calendar works in the Thunderbird add-on.** Adding a subscription (for example
  https://canada-holidays.ca/ics/ON) stopped with "permissions.request may only be called from a user input handler"
  and added nothing: the add-on checked whether it already had permission for the site before asking, and by then
  Thunderbird no longer counted the request as part of your click. It now asks straight away (Thunderbird doesn't ask
  again for a site already allowed). The same fix applies to Import this calendar… on an .ics link in an email.
- The add-on's UI checks now refuse a permission request made after the click, as Thunderbird does, so this can't
  slip through again; a Month view colour check no longer depends on the day it runs.
- **Items from a calendar subscription can be ticked off**, in the add-on and the desktop app: tick one in the list, or
  Mark completed on its right-click menu. Each date of a repeating event is ticked on its own, Show completed hides or
  shows them, and they stay ticked when the calendar is fetched again and after a restart. The ticks are kept with your
  settings, not in the calendar (which each refresh replaces); a tick goes when the calendar no longer has the item, and
  removing a subscription removes its ticks. The rest of a subscribed item stays read-only.
- **Mark past events completed**, an option for each subscription (Calendar subscriptions…, off at first): its events
  count as completed once they are over (an all-day event after its day, a timed one after it ends), with nothing
  stored for them. You can still untick one, and it stays open.
- **Day and Week views** beside Month: a **Day | Week | Month** switch in the Month tab's toolbar (the tab takes the
  view's name, and the choice is remembered). Day lists the picked day's items with their times, places and repeats;
  Week shows the picked day's week in seven columns. Both show the full 24 hours, scrolling, with each item placed at
  its start time and as tall as it lasts (items at the same time side by side), all-day items in a row at the top, and
  a line at the time now. Double-click in the hours to add a reminder at that time. ‹ › and Page Up / Page Down move a
  day or a week, and Today, Go to… and the calendar panel move them too. New UI check: `tools/ui/day-week.js`.
- **The "Terminated or Suspended" list can't be renamed or removed**, and its items no longer show in the Reminders
  list, the Month, Week and Day views or the calendar panel; they stay on that list. New UI check:
  `tools/ui/archive-list.js`.
- **Show completed keeps the list where it was.** In the Reminders and Lists views, turning Show completed off and on
  again comes back to the same items. Before, when the shorter list couldn't scroll as far (the Past view, for one), the
  list stayed months away after turning it on again.

## 0.9.4 (beta) — safe HTML for the add-on review

- **No more "Unsafe assignment to innerHTML" warnings** from Mozilla's add-on checker on addons.thunderbird.net. The
  windows still build their lists and dialogs as HTML with every value escaped, but now put it into the page through
  one function, `RF.setHTML` (and `RF.addHTML`), instead of `innerHTML`: the HTML is parsed off the page, anything that
  could run code (scripts, frames, embedded objects, event attributes, `javascript:` links) is removed, and only the
  clean result is shown. The same in the desktop app and the add-on; a new UI check (`tools/ui/safe-html.js`) tests it.
- The checker's other warnings name Thunderbird's own email features, which its Firefox rules don't know; they are
  expected for every Thunderbird add-on.
- Released as a beta (a pre-release on GitHub) for the add-on's review.
- The made-up "bills" sample used in screenshots names its credit cards generically ("Credit card 1", "Credit card 2").

## 0.9.3 — the Thunderbird add-on, calendar subscriptions, the Alarms view and a scrolling Month view

ReminderFoxAgain is now first of all a Thunderbird add-on; the desktop app stays for computers without Thunderbird.
The documentation is rewritten that way, with the add-on's own document folded into the User's Guide, the Technical
System Design and the Developer's Guide.

### The Thunderbird add-on

- **The app inside Thunderbird** (128 or later) as an add-on, with the same features as the desktop app: in a
  Thunderbird tab, with the alarm and the pop-up in their own windows, and a toolbar button that shows today's count,
  lists today's reminders in its tooltip and has the tray menu on a right-click. Your reminders and daily backups are
  kept in your Thunderbird profile. Install the .xpi from Add-ons and Themes → ⚙ → Install Add-on From File…; build it with `./build-thunderbird.sh`.
- **Shortcuts:** Thunderbird keeps the Ctrl keys for itself, so the add-on uses Alt+Shift: Alt+Shift+A new reminder,
  Alt+Shift+O new list item, Alt+Shift+Q quick alarm, Alt+Shift+K search, Alt+Shift+J go to a date, Alt+Shift+X
  export, Alt+Shift+B calendar panel, Alt+Shift+I import, Alt+Shift+D duplicate, Alt+Shift+S save, Alt+Shift+L
  alarms, plus Alt+Shift+R to open it. You can change them in Thunderbird's Manage Extension Shortcuts; the tooltips show them as they are set.
- **Reminders and list items from email:** right-click an email → Add reminder… or Add list item…. The editor opens
  with the subject as the description, and the date, time and place the email mentions (for a list item, the date and
  time are its "due by"). Dates such as "Tuesday, Nov 3rd", "3 November", "2026/11/02", "tomorrow" or "next Friday",
  times next to the date or labelled ("Time 11:40 AM"), and places from a "Location:", "Where:" or "Address:" field or
  a street address. Quoted replies are left out.
- **Open the email it came from:** a reminder or list item made from an email keeps a link to it (ReminderFox's own
  `X-REMINDERFOX-MESSAGEID`); ✉ Open email in its editor, or Open email in its right-click menu, opens it in a
  Thunderbird tab. Reminders made from email in the original ReminderFox add-on open the same way.
- **What only Thunderbird makes possible** (from the original ReminderFox add-on):
  - **Remind me after sending (Send++):** the Remind me button in the message you are writing; after the email is
    sent, the editor opens for a reminder linked to it, with its subject and any date it mentions.
  - **Tags on emails:** an email with an open reminder or list item gets the orange ReminderFoxAgain tag, and loses
    it when the item is done or deleted (Settings → General; on at first).
  - **Send by email…** in a reminder's or list item's right-click menu: a new message with it as text and as an .ics
    file, for you to check and send.
  - **Birthdays from your address books** (Settings → General; off at first): a yearly reminder for each contact with
    a birthday ("Ana Lima's birthday <1990>", ReminderFox's way of keeping the year), kept up to date as contacts change.
  - **Selected text and calendar links in an email:** select text in an email and right-click → Add reminder… or Add
    list item… (its first line is the description, its date, time and place are used, and it links to the email);
    right-click a link to an .ics file → Import this calendar… (it asks once to read that site).
  - **Invitations:** Invite people… on a reminder: the addresses you type (suggested from your address books) get an
    invitation from your Thunderbird account, in a new message for you to send. The reminder records who was invited,
    and the replies are read as they arrive: the editor shows who accepted, declined, said maybe or hasn't answered.
- **Import from your ReminderFox add-on, on its own on the welcome page** of a new installation, as on the desktop.
  The add-on can't search the profile folders, so (as in Settings → Data) it says where the file is and you pick it.
- **Import from ReminderFox… is back in Settings → Data.** An add-on can't search the profile folders as the desktop
  app does, so it first says where the original add-on kept `reminderfox.ics` (the `reminderfox` folder of your
  Thunderbird or Firefox profile, opened from Help → Troubleshooting Information → Profile Folder), then you pick it,
  with the profile's `prefs.js` if you want your list names too.
- Tried in Thunderbird 153.6.0esr on Windows 11: it works, the alarm sound plays without a click, and the alarm
  window sits at the bottom right.

### In the add-on and the desktop app

- **The desktop app's shortcuts are now the Thunderbird add-on's**, so both work the same: Alt+Shift+A new reminder,
  Alt+Shift+O new list item, Alt+Shift+Q quick alarm, Alt+Shift+K search, Alt+Shift+J go to a date, Alt+Shift+B
  calendar panel, Alt+Shift+I import, Alt+Shift+X export, Alt+Shift+D duplicate, Alt+Shift+S save, Alt+Shift+L
  alarms (on a Mac ⌥⇧ and the letter, in the menus too; ⌘, Settings and ⌘Q quit as before). The tooltips show them
  in every language. The Ctrl shortcuts are gone.

- **The editor for a list item is titled "New list item" / "Edit list item"** (it said "New to-do"), in the desktop
  app and the add-on.
- The add-on shows its author as David Low in Thunderbird's Add-ons Manager.

- **Calendar subscriptions**, in the desktop app and the Thunderbird add-on: subscribe to any calendar with a web
  address (holidays, sports, a school or team calendar; https://, http:// or webcal://) from 📅 Calendars in the
  Reminders or Month toolbar, or Settings → Data → Calendar subscriptions…. Its events show in the subscription's own
  colour, marked with its name, and are read-only: open one to see it, or Copy to my reminders to make it yours. Each
  subscription is fetched again on its own (every hour to every week; every day at first), keeps its last good copy
  when it can't be reached (and says why), and can be renamed, recoloured, refreshed or removed. The add-on asks
  Thunderbird once for permission to read the calendar's site.
- **Choose which calendars each view shows:** 📅 Calendars in the Reminders toolbar and in the Month toolbar each have
  a tick for every subscription, so a holiday calendar can be in the Month view but not in your list (the calendar
  panel follows the Month view). A dot on the button means some are hidden there.
- **Item colours in your own themes:** a theme of your own can now colour items' text by completed / not completed,
  starred / not starred and past / today / coming (Settings → Display → New theme… or Edit…, "Item text colours").
  The most particular colour wins: completed, then starred or not, then past, today or coming, then not completed;
  colours left unticked follow the theme. They apply in the lists, the Month view and the calendar panel's day list.
- **Past reminders no longer look faded:** in every built-in theme a past reminder that is neither completed nor
  starred now has the same colour as today's and coming ones.

- **The Month view scrolls**, in the desktop app and the Thunderbird add-on: the weeks run on above and below the
  month, so past and coming months are a scroll (or a swipe) away instead of a click per month. A month's worth of
  weeks still fills the view; the month in focus is in the title and the others are dimmed; each month's 1st is
  labelled ("Dec 1"); more weeks load as you near either end. ‹ › and Page Up / Page Down move a month at a time,
  Today and Go to… jump there, and a change to your reminders keeps the view where it is.

- **One place for every alarm**, in the desktop app and the Thunderbird add-on: ⏰ Alarms in the status bar, Alarms…
  in the tray (or toolbar button) menu and the macOS View menu, or Alt+Shift+L.
  It lists what is ringing, what is snoozed and until when, and every alarm still to ring in the next 24 hours, 7 days,
  30 days or 12 months, in the order they ring, with quick alarms among them.
- **What you can do there:** snooze a ringing alarm (for your default snooze time) or dismiss it; make a snoozed one
  ring now; skip one alarm still to come (the others of a repeating reminder still ring) and undo that; cancel a
  quick alarm; open the reminder or list item to change or remove its alarm for good. A skipped alarm stays skipped
  however far ahead it is.

## 0.9.2 — fits the smallest window

- **The window can be made as small as it allows (820 px wide) without anything being cut off.** Before, at that
  width the page scrolled sideways and the search box, Settings and the reminder counts went off the right edge. Now,
  in a narrow window the name beside the fox icon is hidden (the title bar still shows it) and the search box gets
  narrower, so everything fits, in every language.

## 0.9.1 — imports with other programs' dates

- **Importing an .ics file no longer stops with "Could not extract integer from "Tue "".** Some programs write dates
  the JavaScript or e-mail way ("Tue Oct 20 2026 10:00:00 GMT-0400", "Tue, 20 Oct 2026 14:00:00 GMT") or as
  2026-10-20 instead of iCalendar's 20261020T140000Z. Those dates (start, end, due, stamps, excluded dates and a repeat's
  end) are now read and saved the iCalendar way; one that can't be read at all is left out, and the rest of the file
  still comes in. The same goes for the reminders file itself when the app starts.

## 0.9.0 — macOS and Linux

- **macOS** (Apple silicon and Intel, macOS 13 Ventura or later): one universal app. It has the usual menu bar menus
  (ReminderFoxAgain, File, Edit, View, Window) with ⌘ shortcuts — ⌘N new reminder, ⌘T new list item, ⇧⌘A quick alarm
  (⌘Q quits, as on every Mac), ⌘, Settings, ⌘I import, ⌘E export, ⌘F search, ⌘G go to, ⌘B calendar panel — and the
  window shows ⌘ in its tooltips. The fox sits in the menu bar; closing the window keeps the app running (click the
  Dock icon to bring it back); alarms bounce the Dock icon and post a notification; the Dock icon shows the count of
  reminders due today. Start at login uses the Login Items of System Settings.
- **Linux** (x64 and arm64): a `.deb` for Debian, Ubuntu, Mint and the like, and a `.tar.gz` that installs for you
  without root. Alarms post a desktop notification as well as opening the alarm window; start at login writes
  `~/.config/autostart/reminderfoxagain.desktop`. On GNOME, which shows no tray icons without an extension, the app
  notices and closing the window quits instead (Settings says so and names the extension to add).
- **The wording follows the system**: "Start ReminderFoxAgain when you log in", "Default (follows the system)",
  "As in your system", "menu bar" and "Dock" on macOS, in every language.
- **Finding your old ReminderFox file** looks in the Firefox, Thunderbird, SeaMonkey, Waterfox and Pale Moon profiles
  of each system (on Linux also the Snap and Flatpak ones).
- Windows is unchanged apart from the version.

## 0.8.1 — keep your place, your own themes

- **The Month view's Show completed is ticked at every start**, so ticked reminders and completed list items show
  (struck through) until you untick it; unticking lasts until the app is closed.
- **Show completed keeps your place.** Ticking or unticking it in the Reminders tab or a list no longer jumps the list
  by months: the row at the top stays at the top. If that row is hidden, the next one shown takes its place.
- **A day picked in the calendar panel starts the Reminders list there.** Click a day in the mini calendar (or Today
  under it) and the list scrolls so the first reminder on or after that day is at the top, with its month heading,
  within what the Show choice lists. A day before the first row shows the top; a day after the last shows the end.
  Selected day and Selected month still list just that day or month.
- **Your own themes** — Settings → General → **＋ New theme…** makes a theme from five colours: background, lists and
  panels, text, accent and starred items. Start from any theme, pick colours (or type #rrggbb), and the whole window
  shows the result as you go; Cancel puts the old theme back. Every other colour is worked out from the five, light
  or dark follows the background, and text on the accent is black or white, whichever reads better. A warning
  appears when the text, the accent or the starred colour is hard to read (WCAG contrast). Your themes are listed
  under **Your themes** and get a swatch; **Edit…** and **Delete…** change or remove the one chosen. The alarm window
  and the reminder pop-up use it too.

## 0.8.0 — show or hide completed, choose columns, more alarm sounds

- **Show completed** in the **Reminders** and **Month** toolbars, as the lists already had. In Reminders it is ticked at
  first and applies to every Show choice, search included (it replaces Settings → Lists → "Hide completed reminders",
  whose setting it keeps). In Month it is unticked at first (ticked at every start since 0.8.1), so the grid shows only
  what is still to do; ticking it brings back ticked reminders (struck through) and completed list items.
- **Columns** — Settings → Display → **Columns** has a tick for each column of the Reminders tab (✓, ★, Date, Day,
  Time, Repeat, Category, 🔔) and of the lists (✓, ★, Due by, Time, Repeat, Category, 🔔). Untick one to hide it; the
  Description always shows and takes the room.
- **The View section** — Settings → Lists is now Settings → **View**. Its first button is **Manage reminders…**
  (formerly Manage views…), before Manage lists… and Manage categories…. The Show list's entry is renamed the same way.
- **Saved filters** — the Manage reminders dialog, the editor, the Show list ("Saved filters") and the hint
  ("Saved filter “Birthdays” · 3 reminders") call the add-on's views *saved filters*. They work as before.
- **Four more alarm sounds** — Settings → Alarms → **Sound** chooses Chime, **Bell**, **Marimba**, **Digital beeps** or
  **Alarm clock**, or **Your own file…** (which stays in the list once chosen). ▶ Test plays it. The pop-up uses it too.
- **Repeat the sound: Continuously until cleared** — the alarm sound plays again and again until you Snooze, Open, tick
  Done or Dismiss (or Snooze all, Dismiss all, or hide the alarm window). The next alarm starts it again.
- **Order by any column** in the lists — My order, Due by, Time, Description, Important, Completed, Repeat, Category or
  Alarm — and Order now comes before Show completed in the toolbar. Completed items stay at the bottom, except when
  ordering by Completed, which puts the most recently completed first.

## 0.7.0 — languages, import choices, a tidier calendar

- **34 languages** — English and the 33 the original ReminderFox add-on was translated into: العربية, Беларуская,
  Català, Čeština, Dansk, Deutsch, Eesti, Español, Frysk, Français, Gaeilge, Galego, עברית, Italiano, 日本語, 한국어,
  Magyar, Монгол, Nederlands, Norsk bokmål, Polski, Português (Brasil), Português (Portugal), Română, Русский,
  Slovenčina, Suomi, Svenska, Türkçe, Українська, Tiếng Việt, 简体中文 and 繁體中文. By default the app follows the
  system language (fr-CA → Français, pt → Português (Brasil), zh-HK → 繁體中文, no/nn → Norsk bokmål; anything else →
  English). **Settings → Display → Language** picks another one, listed by its own name; the windows reload in it at
  once (the date and time pickers follow at the next start). Arabic and Hebrew lay the window out right to left.
  Everything is translated — menus, buttons, dialogs, messages, the tray menu and tooltip, file dialogs, repeat
  descriptions ("Jede Woche am Dienstag, Donnerstag"), plurals by each language's own rules (1 Eintrag / 5 Einträge,
  1 элемент / 2 элемента / 5 элементов) and ordinals (1er, 2e; 3.) — while your reminders, list and category names
  stay as you wrote them. Dates and times use the language too (in your region's form when the system uses the same
  language). *The translations were written for ReminderFoxAgain and have not yet been checked by native speakers*;
  corrections are welcome in `tools/i18n/<language>.txt`.
- **Import choices** (every import: Settings → Data, Ctrl+I, the welcome page, Import from ReminderFox) — a preview of
  what the file holds and how much of it you already have, then:
  - **Add to what I have** (as before) or **Replace everything** — your current reminders and lists are saved first as a
    "Saved before an import replaced everything" backup (Settings → Data → Restore from a backup… brings them back);
  - **Duplicates**: skip items with the same title and date as one you have (the default), or import them anyway;
  - **Category**: an optional category added to every imported item (for example "Holidays"), so you can filter by it.
- **Completed list items leave the calendar** — once ticked, a dated to-do or list item no longer shows in the Month
  view, the calendar panel's month or its day agenda (it stays in its list; Show completed shows it there).

## 0.6.2 — a tribute to ReminderFox

- The app, the README and the guides now speak of the original ReminderFox add-on as what it is: the work this app is a
  tribute to. The welcome page says so, Settings → General has an **About** note thanking ReminderFox's creators, Tom
  Mutdosch and Daniel Lee, with Guenter Wahl (with a link to the project), and the README ends with a "With thanks"
  section.
- Import wording: **Import from your ReminderFox add-on** (welcome page) and **Import from ReminderFox…** (Settings →
  Data) replace "old ReminderFox".
- The Quick Start's screenshots show the current design.

## 0.6.1 — matching buttons, a clearer List dropdown

- **＋ Reminder** and **＋ List Item** in the top bar now share the same style and colour (both orange).
- **The List dropdown** in the tab bar has a box of its own (the card colour with a border, orange when its list is the
  one shown), so it stands out from the bar.
- The closed dropdown reads **"List: Errands (2)"**, a hint that it holds other lists. Only the chosen entry carries the
  prefix; the other entries show their plain names.

## 0.6.0 — the List dropdown is a tab; no Archive tab

- **＋ List Item** replaces ＋ To-Do in the top bar (Ctrl+T still works). It adds to the list being shown.
- **The List dropdown sits in the tab bar**, in place of the Lists tab: it shows the list being viewed (for example
  "To-Do's (3)"), and picking a list shows it. Opening the dropdown from another tab goes to the list. The toolbar under
  it keeps Category, Show completed, Order and the Selected item row.
- **The Archive tab is gone.** Items you no longer need go on a list instead — "Terminated or Suspended" is the one
  made for them. Move to archive… (menu and editor), Archive finished items… and "The archive" in Export are removed.
  - Anything still in `archive.ics` from an earlier version (or brought back by restoring an older backup) is moved
    into the "Terminated or Suspended" list when the app starts, and a toast says how many, with Show. A copy of the
    archive file is kept first in `backups\archive-before-list-<date-time>.ics`. An archived reminder becomes a list
    item (a to-do) there, keeping its repeat, alarm, notes and categories, as Move to list does; the archive reason
    isn't kept. An item that is already in your lists is left as it is.
  - Older backups that hold archived items still restore: their archived items go into the same list.

## 0.5.0 — Lists

- **One Lists tab with a dropdown.** "To-Do's" and your own lists (Groceries, Movies to see, Gift ideas…) are all in the
  List dropdown on the Lists tab, each with its number of open to-dos, plus **All lists**, **＋ New list…** and
  **Manage lists…**. The list you were looking at is remembered. The separate tab per list (and its setting) is gone.
  ＋ To-Do (Ctrl+T) adds to the list being shown; an empty list says so.
- **Work with the items in a list.** Select an item and use the row under the toolbar — **Duplicate**, **Move to…**,
  **Copy to…**, **Delete** — or the same commands on the right-click menu. Ctrl+D duplicates, Del deletes.
  - Duplicate makes an exact copy right after the original (also in "My order"), titled "… (copy)": repeats and their
    exceptions, alarms, the reminder plan, notes, categories, star and any data the app doesn't know come along; the
    copy starts not completed.
  - Copy to… puts an exact copy on another list and leaves the original where it is. Move to… changes only the list.
    A reminder can be copied to a list too ("Copy to a list…"): the reminder stays and a to-do copy goes on the list.
  - Removing a list now asks whether its to-dos move to "To-Do's" (the safe choice, focused) or are deleted with it.
- **The add-on's lists come across.** Importing a `reminderfox.ics` from an add-on profile (welcome page, Settings →
  Data → Import from ReminderFox…, or Import an .ics file… on a file in a profile's `reminderfox` folder) also
  reads the profile's `prefs.js` for the add-on's list names (`extensions.reminderFox.todoLists`), so empty lists and
  the add-on's list order come along too. The import summary names the lists it added.
- The data file's PRODID now reads `-//ReminderFoxAgain//ReminderFoxAgain 0.5//EN` (it said 0.2); the add-on ignores it.

## 0.4.1 — add-on compatibility kept on save

- A to-do from the add-on with an ordinary alarm (say "7 days before") kept that alarm when opened and saved in 0.4.0,
  but it was rewritten as a fixed date-time alarm with a ReminderFoxAgain plan beside it. Now a one-time "N days before
  the due date" reminder is always saved the add-on's way — a plain alarm relative to the due date — so the file reads
  the same in the original add-on. Only repeating to-do reminders (daily, weekly…), which the add-on can't express, use the
  plan property.
- Checked against 0.2.6 on the add-on sample and a fuller add-on-style file (time zones, repeats with exceptions and
  excluded dates, per-occurrence completion, start- and end-relative alarms, dated/due/repeating/listed to-dos, the
  add-on's flags, ages, e-mail links, unknown properties): items, every occurrence over two years, every alarm over 17
  months, import counts, re-import, export, and the file written back unchanged or after a save or tick are identical.
- The app and the setup now deal only with ReminderFoxAgain: the setup installs or updates ReminderFoxAgain, and the app
  keeps its data in `%APPDATA%\ReminderFoxAgain`. Importing from the add-on is unchanged.

## 0.4.0 — to-dos have a due-by date and their own reminders

Reminders and to-dos now work differently, as they should:

- A **reminder** happens at a time: it has a date (and time), and its alarm goes off before it, as before.
- A **to-do** is something to get done **by** a date. The editor's date is now **Due by** (with "Any time" or a time
  it's due by, or "No date"). Instead of one alarm, a to-do has a reminder plan:
  - **Remind me** on the due date, 1, 2 or 3 days, 1 or 2 weeks or 30 days before, or on a date you pick (for undated
    to-dos: starting on a date), **at** a time;
  - **then** no more, or every day, every 2 days, every week, every 2 weeks or every month, **until it's done** —
    optionally **also after the due date**.
  - The line underneath says it in words, e.g. "Every day at 9:00 AM, from Tuesday, October 27, until it's done or
    due (Nov 3)". In the list, a 🔔 flag shows the plan ("daily from 7 d before").
  - Each reminder is its own alarm: dismiss today's and tomorrow's still comes; tick the to-do (or Done in the alarm
    window) and they stop. If the PC was off, you get one card, not one per missed day. The alarm window shows
    "To-do · due by Thu, Oct 29", and "overdue" once it has passed.
- **Schedule as a reminder…** (right-click a to-do, or in the to-do editor): once you know the exact date, pick it
  (and a time, or all day) and an alarm; the to-do becomes a reminder on that date, keeping its notes, category,
  location, link and star. Unsaved edits in the editor are included. (The reverse, "Make it a to-do…", is still on a
  reminder's right-click menu.)
- Compatibility: the plan is stored as `X-REMINDERFOXAGAIN-REMIND`, with a standard alarm beside it (the first
  reminder, repeated daily or weekly up to the due date) so other calendar apps still get a reminder (apps that ignore absolute alarm times won't).
  To-dos with an old single alarm keep working; opening one shows it as "remind me once, … before".

## 0.3.4 — Plan ahead folded into Upcoming

- **Plan ahead is gone**: since 0.3.3, Upcoming shows every future date of repeating reminders too, so the two were
  nearly the same. How far ahead is set in Settings → Lists → Future dates to show (12 months by default).
- **Month headings count their reminders** in Upcoming, All reminders, Past and the other month-grouped lists, so busy
  months stand out (this came from Plan ahead). A list saved on Plan ahead opens on Upcoming.

## 0.3.3 — future repeats in every list

- **Upcoming, All reminders, Important, search results and views without a date range** now show every future date of a
  repeating reminder, projected from its repeat settings, for the next 12 months: every weekday meeting, every second
  Thursday, every monthly bill. Before, they showed only the next date (unless changed in Settings). Today, Next 7
  days, Selected day/month, the Month tab and the calendar already showed every date.
- Settings → Lists → **Future dates to show**: every date in the next 1, 3, 6 or 12 months (default) or 2 years, or only
  the next 1, 2, 3, 5 or 10 dates (the old behaviour is "only the next 1 date"). The next date of a reminder is always
  shown, however far off (a yearly anniversary next June, say).

## 0.3.2 — Import and Export in Settings

- A Plan ahead list (replaced in 0.3.4 by Upcoming, which now projects every repeat).
- **Import** and **Export** moved from the top bar into **Settings → Data → Import and export**, next to Import from
  ReminderFox. Ctrl+I and Ctrl+E still work.

## 0.3.1 — past reminders in the list

- **All reminders** and **Past** now list every past occurrence of a repeating reminder, ticked or not — the same
  ones the calendar panel and Month view show. Before, a repeating reminder appeared there only up to the last
  occurrence you had ticked, so one you had never ticked (a monthly payment, say) didn't appear at all, and Past listed
  only one-off reminders. Past and one-off, ticked and unticked: all are listed, oldest first.
- Tick or untick a past occurrence straight from the list.
- Settings → Lists → "In All and Past, show past ones from": the start of each series (default), the last 2 years,
  the last year or the last 3 months. Older occurrences you ticked are always kept.
- Views without a date range are unchanged (upcoming, plus ticked past ones); give a view a date range such as
  −1 years to 0 days to see past occurrences in it.

## 0.3.0 — more of the add-on's features are back

**Alarms**
- **Quick alarm** (⏰ in the toolbar, Ctrl+Q, or the tray menu): a one-off alarm in N minutes/hours/days or at a time,
  with text and notes, not saved as a reminder. The dialog lists the ones still waiting, each with Cancel.
- **Suspend alarms** until you turn them back on, for a while, or until a date and time (status bar, tray menu or
  Settings → Alarms). The status bar shows "🔕 Alarms suspended until …"; click it to resume. Alarms that fell due
  meanwhile show when you resume.
- **Snooze until a time** in the alarm window ("until…" then 15:30, 3:30 pm, 3pm; earlier than now means tomorrow).
- **Your own alarm sound** (.mp3, .wav, .ogg, .m4a…), with Test, and optionally **repeat the sound** every 1–15 minutes
  until you deal with the alarm.
- **Reminder pop-up** (the add-on's alert slider): today's and upcoming reminders in a small window in a corner of the
  screen at start-up and optionally every 15 min–4 h; stays open for a few seconds or until closed (hovering keeps it
  open); click an item to open it.
- **Count on the icon**: today's (or today's and upcoming) open items as a number on the tray and taskbar icons.

**Lists and views**
- **To-do lists as tabs** (Settings → Lists; replaced by the Lists tab's dropdown in 0.5.0): each list gets its own tab with its open count; the "To-Do's" tab shows
  the main list. **Manage lists…** adds, renames (or merges), reorders and removes lists (removing moves its to-dos to
  "To-Do's"). Right-click → **Move to list…**; a reminder can be **made a to-do** the same way.
- **My order** for to-dos: choose Order → My order, then drag rows or press Alt+↑ / Alt+↓ (stored as
  `X-APPLE-SORT-ORDER`, which other apps understand too).
- **Views**: saved filters for the Reminders tab (Show → Manage views…). Conditions on description, category, notes,
  location or anything; commas mean "any of these", different conditions must all match; an optional date range
  relative to today (for example −1 months to 0 days); optionally with dated to-dos — the same rules as the add-on.
- **Manage categories…**: rename (or merge into another), delete (removed from its items), add your own or a set of
  common ones; the editor's ▾ next to Category lets you tick categories.
- **Repeating reminders**: show the next 1, 2, 3, 5, 10 or all of the coming year's occurrences; hide repeating or
  completed reminders.

**Display**
- **Text size** 90–150 %, **date format** (as Windows, 17 Oct, ISO, m/d/y, d/m/y, d.m.y) and **12/24-hour times**.
- **Calendar panel**: hide it (◧ or Ctrl+B) for a wider list, or show 2 or 3 months. Past days with a to-do or
  "remind until completed" reminder still open get a red mark.
- **Go to date** (Ctrl+G or "Go to…" under the calendar).
- **Show on a map** for reminders with a location (editor 🗺 or right-click) with Google Maps, OpenStreetMap or Bing.
- **Tray tooltip labels** with the add-on's variables ([reminderDesc] [time] [timeUntil] [daysUntil] [longDay]
  [shortDay] [longMonth] [shortMonth] [numMonth] [date] [longYear] [shortYear]); upcoming reminders optional.

**Back up and restore** (Settings → Data)
- **Back up now** saves everything (lists and archive) as `backups\manual-<date-time>.ics`; **Save a backup copy…**
  also puts a copy where you choose.
- **Restore from a backup…** lists every backup (daily, yours, made before a restore) with
  date, kind and contents, or **Choose another file…**. It asks first, then replaces your data with the backup — what
  you had is saved first as `before-restore-<date-time>.ics`, so a restore can be undone the same way. A daily archive
  backup replaces only the archive.

Settings now has sections: General, Alarms, Display, Lists and Data.

## 0.2.6 — the Archive (replaced in 0.6.0 by the "Terminated or Suspended" list)

Keep reminders and to-dos that are expired or no longer valid for future reference, out of the lists:

- **Move to archive…** from the right-click menu or the editor. Pick a reason (Expired, Completed, No longer valid,
  Cancelled, No longer needed) and add an optional note. The toast has an **Undo** button.
- **Archive finished items…** on the Archive tab tidies up in one go: one-off reminders that are over, repeating
  reminders whose series has ended, and completed to-dos, finished before a date you choose. It shows what it found
  first; still-open "remind until completed" reminders are left alone.
- **The Archive tab** lists archived items (newest first) with when and why they were archived. Filter by type or
  reason, search, tick items (or tick all) and **↩ Restore to lists**, or double-click for the details. Deleting from
  the archive asks first. Restores have an Undo too.
- Archived items are kept whole, in their own file `archive.ics` next to `reminders.ics` (daily backups as
  `backups\archive-YYYY-MM-DD.ics`). They never show in the lists, month view, agenda or tray, never set off alarms, and
  the original add-on and other calendar apps don't see them. Restoring brings an item back exactly as it was: repeats,
  completion history, alarms and flags. Export → "The archive" saves it as an .ics file.
- The receiving file is always written first, so an item can't be lost if something fails half-way.
- Also fixed: a dialog opened straight from another dialog (for example Delete… from a details dialog) could be
  cancelled by the first one closing.

## 0.2.5 — the add-on's reminder flags work again

Data moved over from the ReminderFox add-on now behaves the same way it did there:

- **Remind daily until completed** (`X-REMINDERFOX-REMIND-UNTIL-COMPLETED`). Tick it in the editor (or right-click a
  reminder). If you miss the reminder, it moves to today — shown with an "Overdue since …" badge in the list, the agenda
  and the month view — and its alarm goes off again every day until you tick it. As in the add-on: a flag of 1 picks up
  an occurrence missed in the last 90 days (for repeating reminders, only one missed after the last edit), a flag of 2
  keeps carrying however old it is, and the app keeps the stored value at 1 or 2 so the original add-on reads the file the
  same way. Reminders without the flag are unchanged.
- **Ages in titles**: `Mom's <1960> birthday` shows as "Mom's 66th birthday" (`<1960#>` shows just "66"), in the lists,
  month view, agenda, alarms and tray tooltip. The editor keeps the raw title and previews the result. Each occurrence
  uses its own year (the add-on always used the current year).
- **Show in tooltip** (`X-REMINDERFOX-SHOW-IN-TOOLTIP`) for to-dos: a checkbox in the to-do editor and a right-click
  toggle. Flagged to-dos that are open and undated or due within 15 days are listed in the tray icon's tooltip after
  today's reminders.

## 0.2.4

- **Starred items in their own colour** — in the lists (coloured bar, star and title), month chips, the mini-calendar
  dots, the day agenda and the alarm window.
- **Themes** (Settings → Theme, a list and clickable swatches; applied instantly to both windows):
  Default (Fox, light or dark to match Windows), Fox (the original orange look, always light), Light (neutral, blue
  accent), Dark, Ocean (teal and sand) and High contrast (black, white, yellow and cyan, larger text, heavier lines and
  focus outlines, underlined starred titles and links — for low vision). Themes live in `src/ui/themes.css`.
  A saved theme of "Light" from 0.2.3 (which was the Fox look) becomes "Fox".
