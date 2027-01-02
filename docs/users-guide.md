# ReminderFoxAgain 0.9.10 — User's Guide

Jan 1, 2027 · David

ReminderFoxAgain is a Thunderbird add-on for reminders, to-dos and pop-up alarms, and a tribute to the original [ReminderFox](https://github.com/tommut/reminderfox) add-on for Firefox and Thunderbird, created by Tom Mutdosch and Daniel Lee with Guenter Wahl. It reads and writes ReminderFox's own file, so everything you kept in ReminderFox comes across unchanged, and it turns emails into reminders.

Where Thunderbird isn't available or can't be used, the same app runs on its own on Windows, macOS and Linux: the **desktop app**. Both have the same windows and features; this guide says where they differ. Features that need email (chapter 8) are only in the add-on.

## 1. Getting started

### Install the Thunderbird add-on

You need Thunderbird 128 or later, on Windows, macOS or Linux.

1.  Download **ReminderFoxAgain-0.9.10-thunderbird.xpi**.

2.  In Thunderbird, open **≡ → Add-ons and Themes**, click **⚙ → Install Add-on From File…** and pick the .xpi.

3.  Thunderbird asks you to confirm, because the add-on isn't published on addons.thunderbird.net, and lists what the add-on may do. Click **Add**.

4.  The fox button appears in the toolbar at the top right, and a ReminderFoxAgain tab opens on the welcome page.

- **To update,** install the newer .xpi the same way. Your reminders stay.

- **Your data** is kept in the add-on's storage in your Thunderbird profile: reminders.ics, state.json and 30 days of daily backups, as in the desktop app. Settings → Data shows where.

- **What it may do.** Thunderbird lists these when you install: store data, show notifications, add menu items, open tabs and windows, keyboard shortcuts, read emails (the ones you make reminders from, and new ones for suggestions, answers and replies to invitations), tag emails, open a new message for you to send, read your address books (birthdays, address suggestions) and your accounts (who an invitation is from). It collects nothing and sends nothing by itself: every message it prepares waits for you to send it. It goes online only to read a calendar link you import or a calendar you subscribe to, after Thunderbird asks you to allow that one site.

### Install the desktop app (without Thunderbird)

Use the desktop app on a computer without Thunderbird, or where you can't add add-ons to it. It has every feature except those that need email. It and the add-on keep separate data; to move from one to the other, export in one and import in the other (Settings → Data).

#### On Windows

Put every release file in one folder, then double-click **Install or Update ReminderFoxAgain.bat**. No administrator rights are needed.

| File                                                  | Needed for                                        |
|-------------------------------------------------------|---------------------------------------------------|
| Install or Update ReminderFoxAgain.bat                | Always                                            |
| ReminderFoxAgain-Setup.ps1                            | Always                                            |
| ReminderFoxAgain-app-0.9.10.asar                      | Always                                            |
| ReminderFoxAgain-runtime-0.9.10.part1.bin … part6.bin | New installs, and updates from 0.9.5.2 or earlier |

- The app goes to %LOCALAPPDATA%\Programs\ReminderFoxAgain, with Start-menu and desktop shortcuts and an entry in Settings → Apps.

- Updating from 0.9.6 or later needs only the .bat, the .ps1 and the .asar, because the runtime (Electron 44.13.3) is the same. From 0.9.5.2 or earlier the runtime parts are needed too; without them the setup says so and changes nothing.

- Your data lives in %APPDATA%\ReminderFoxAgain. Updating never touches it.

#### On a Mac

Since 0.9.0 there has been one app for Apple silicon and Intel Macs, macOS 13 Ventura or later: ReminderFoxAgain-0.9.10-macos-universal.zip.

1.  Double-click the zip, then drag **ReminderFoxAgain.app** into **Applications**.

2.  The first time, macOS says it can't check the app for malicious software, because it isn't notarized by Apple. On macOS 15 and later, try to open it, then choose System Settings → **Privacy & Security** → **Open Anyway**. On macOS 13–14, Control-click the app → **Open** → **Open**.

3.  To update, quit the app (⌘Q) and replace it in Applications with the new one. Your reminders stay in ~/Library/Application Support/ReminderFoxAgain.

On a Mac the shortcuts use ⌥⇧ and the letter (⌥⇧A new reminder, ⌥⇧O new list item, ⌥⇧Q quick alarm; ⌘, opens Settings), the fox sits in the menu bar, and closing the window keeps the app running; click its Dock icon to bring it back.

#### On Linux

- **Debian, Ubuntu, Mint and similar:** download reminderfoxagain_0.9.10_amd64.deb (arm64 for ARM) and run sudo apt install ./reminderfoxagain_0.9.10_amd64.deb. Install a newer file the same way to update; sudo apt remove reminderfoxagain removes it.

- **Any other distribution, without root:** unpack ReminderFoxAgain-0.9.10-linux-x64.tar.gz and run ./install.sh in its folder. Run it again from a newer download to update; ./uninstall.sh removes the app and keeps your reminders.

- **GNOME:** add the "AppIndicator and KStatusNotifierItem Support" extension to see the fox in the top bar. Without it, closing the window quits the app, and Settings says so.

Your reminders are in ~/.config/ReminderFoxAgain.

### First start: bring your data over

When there is nothing to show yet, ReminderFoxAgain opens a welcome page with these choices:

1.  **Import from your ReminderFox add-on.**

    - *In the add-on*, it first says where the original add-on kept its file: the reminderfox folder of your Thunderbird (or Firefox) profile. To find it, open Thunderbird's **Help → Troubleshooting Information → Profile Folder → Open Folder**. Then **Choose the file…** opens the file picker: pick reminderfox.ics, and pick the profile's prefs.js with it to bring your list names too.

    - *In the desktop app*, it looks in your Firefox and Thunderbird profiles itself and lists what it finds, with the date each file last changed.

2.  **Import a reminderfox.ics or other calendar file…** Use this for a copied add-on file, or an export from Outlook or Google Calendar.

3.  **Start with an empty list.** You can import later from **Settings → Data → Import an .ics file…** or **Import from ReminderFox…**.

*Example:* ReminderFox is still in your Thunderbird profile. Choose **Import from your ReminderFox add-on**, open the profile folder as it says, go into reminderfox and pick reminderfox.ics and, one folder up, prefs.js. A summary such as “143 new items” appears. Everything keeps its repeats, alarms, categories and lists, and even empty lists come across, in the add-on's order.

### The main window

- **Where it is.** In Thunderbird, ReminderFoxAgain is a tab: the fox button in the toolbar (or **Alt+Shift+R**) opens it or brings it to the front. The desktop app is a window of its own.

- **Top bar.** **＋ Reminder** (Alt+Shift+A), **＋ List Item** (Alt+Shift+O), **⏰ Quick alarm** (Alt+Shift+Q), Search (Alt+Shift+K) and **⚙ Settings**. Import and Export are in Settings → Data (Alt+Shift+I, Alt+Shift+X).

- **Tabs.** Reminders, the **List dropdown**, and Month. The List dropdown is the tab for your lists: it shows the list being viewed, for example “List: To-Do's (3)”, in a box of its own that stands out from the bar (with an orange edge while its list is shown), and picking another list shows that one. Opening it from another tab takes you to your lists. The number beside Reminders, and beside each list, is how many items are still open.

- **Toolbar under the tabs.** It holds what to show, the category, **Show completed**, **📅 Calendars** (your calendar subscriptions) and, in the lists, the order for the current tab.

- **Calendar panel** on the right. It has a mini calendar with dots on busy days and the agenda for the selected day. The ◧ button (or Alt+Shift+B) hides and shows it.

- **A narrow window.** When the window is narrower than about 980 pixels, the calendar panel is hidden and so is the name beside the fox icon, and the search box gets narrower. At the smallest size the window allows, everything in the top bar still fits.

- **Status bar.** It shows the item count and the version. At the right are **↶ Undo** (once there is something to take back), 🖨 Print, **⏰ Alarms** (the Alarms view), **🔔 Alarms on** (click it to suspend alarms) and **Data file**. In the desktop app, Data file opens the folder that holds your reminders; in the add-on it saves a copy of reminders.ics.

- **Fox button or tray icon.** In Thunderbird, the fox button's tooltip lists today's reminders and its right-click menu has the everyday commands; alarms ring whenever Thunderbird is running. The desktop app keeps running in the system tray when its window is closed, so alarms still pop up; right-click the fox for the tray menu.

## 2. Reminders

A reminder is something that happens on a date: a one-off, a repeating event or an all-day event. Click **＋ Reminder** or press **Alt+Shift+A** to add one. You can also double-click a day in the calendar or the Month tab, or use the ＋ on the day agenda.

### The editor, field by field

| Field                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
|---------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Description                     | The title. ★ next to it marks the item as important (starred items get their own colour).                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Date, Time, All day             | A timed reminder has a time; an all-day one fills the whole day.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Ends                            | An optional end date and time, for events that last.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Repeat                          | The original ReminderFox's choices, each on the reminder's date: Yearly, Yearly by day (for example the 2nd Tuesday of November), Monthly, Monthly by day (the 2nd Tuesday), Weekly, Biweekly or Daily. After it’s done counts the next date from the day you tick it. When the date is the last of its month, there is also Monthly: On the last day. More repeat options… sets every N days, weeks, months or years, the week days, by date or by week day, and an end: never, on a date, or after N times. |
| Alarm                           | For timed reminders: at the time, 5 minutes up to 1 week before, or a custom number of minutes, hours, days or weeks. For all-day ones: on the day, or 1–14 days before, at a time you choose. ＋ Another alarm adds more, up to ten, and ✕ takes one away.                                                                                                                                                                                                                                                   |
| Remind me daily until completed | If you miss it, it moves to today and alarms every day until you tick it.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Category                        | One or more, separated by commas. ▾ opens a tick list of the categories you have.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Location                        | 🗺 opens the place on a map.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Link                            | ↗ opens the web address.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Notes                           | Free text, shown in the alarm window.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

The coloured line under Repeat says the rule in words, for example “Every 2 weeks on Thu”. **Save** (or Alt+Shift+S) stores the reminder.

**What you typed isn’t lost.** If you press Esc, or open another item from an alarm, the reminder pop-up, the tray or an email, while something in the editor isn’t saved yet, it asks: **Keep editing**, **Don’t save** or **Save**. Without changes it closes at once, and **Cancel** always does. Quick alarm, saved filters, your own themes and Invite people ask the same way. The desktop app also asks before it quits, and Thunderbird before it closes the ReminderFoxAgain tab.

<img src="media/users-guide/image1.png" style="width:6in;height:3.86441in" alt="The editor with a made-up reminder and the question Save your changes?, with Keep editing, Don&#39;t save and Save" />

Your reminders follow the clock on the wall: 9:00 stays 9:00 when you travel to another time zone. An imported reminder that belongs to a time zone keeps it, also after you edit it. The editor then names the zone, and the times you see are your local time.

### Examples

- **Dentist next Monday at 2:30 PM, alarm an hour before.** Choose the date, untick All day, type 14:30, then set Alarm to “1 hour before”.

- **A flight, with an alarm the day before and one two hours before.** Set Alarm to “1 day before”, click **＋ Another alarm** and choose “2 hours before”.

- **Recycling every second Thursday.** Pick a Thursday and set Repeat to **Biweekly**.

- **Book club on the last Tuesday of each month.** Pick a date that is a last Tuesday and set Repeat to Monthly by day (“On the last Tuesday”).

- **The rent on the last day of each month.** Pick a date that is the last of its month, such as Jan 31, and set Repeat to **Monthly: On the last day**. (Monthly on day 31 skips the shorter months; the editor says so.)

- **Canadian Thanksgiving.** Pick the 2nd Monday of October and set Repeat to Yearly by day.

- **Sarah's birthday with her age.** Type Sarah's \<1985\> birthday and set Repeat to Yearly. The lists show “Sarah's 41st birthday” in 2026 and “42nd” in 2027. \<1985#\> shows just the number (“41”). The editor keeps the raw text and previews the result underneath.

- **Pay the property tax, and keep nagging until it's paid.** Make it all-day with an alarm on the day, then tick **Remind me daily until completed**. If the day passes unticked, the reminder appears on today with an “Overdue since …” badge and alarms again each day.

- **Change the furnace filter three months after the last time.** Pick the first date, set Repeat to **After it’s done** and choose 3 months (see below).

### Change just one date of a repeating reminder

Open a date from the list, the calendar or its alarm: the editor shows that date, with its own time, place, notes and alarms. Change what is different this time and click **Save**. It asks which ones you mean:

- **Only this one** changes that date and leaves the others as they are. A date you move shows on its new day.

- **All occurrences** changes every date. A date you changed on its own before keeps what you changed there.

<img src="media/users-guide/image2.png" style="width:6in;height:3.86441in" alt="The editor asks whether to change only this date of a made-up weekly choir or all occurrences" />

How it repeats is the same for every date, so the editor shows it on one line. **Edit…** beside it opens the whole reminder, with what you typed so far, to change the repeat, its first date or its end.

<img src="media/users-guide/image3.png" style="width:6in;height:3.86441in" alt="One date of the made-up choir in the editor: its own time, the repeat on one line with Edit…, and two alarms" />

### Repeats counted from the day it’s done

Some things don’t belong to a day of the month. They are due so long after you last did them: the furnace filter, an oil change, watering a plant. For these, set Repeat to **After it’s done** and say how many days, weeks, months or years.

The item has one date, the next one. When you tick it, it moves to its next date, counted from the day you tick it, and the message has Undo. The editor says when it was last done. Its time of day, alarms and notes stay.

<img src="media/users-guide/image4.png" style="width:6in;height:3.86441in" alt="The editor with a made-up reminder that repeats 3 months after it&#39;s done, and when it was last done" />

For a reminder, choosing it also ticks **Remind me daily until completed**, so a day you miss moves along to today until you tick it. List items repeat this way too.

*Example:* the filter is due on Jan 1, and you change it on Jan 20. With 3 months, the next date is Apr 20. In a month without that day, it is the last day of the month.

*Example:* choir is every Wednesday at 7:00 PM, but on Jan 6 it starts an hour later. Open Jan 6, set the time to 8:00 PM, click Save and choose **Only this one**.

### Completing, duplicating, deleting

- Tick the ✓ box in the list to mark a reminder completed. For a repeating reminder, only that occurrence is ticked. One that repeats after it’s done moves to its next date instead.

- Right-click a reminder for these choices: **Edit…**, **Mark completed**, **Remind daily until completed**, **Make it a to-do…**, **Copy to a list…**, **Show on a map**, **Duplicate** (Alt+Shift+D) and **Delete…**. Duplicate makes an exact copy titled “… (copy)”, with the same repeats, alarm, notes and categories; the copy starts not completed.

- Deleting a repeating reminder asks whether to remove **only this one** or **all occurrences**. A date you removed stays removed when you later change the reminder, also its time or day. When you delete the last date that is left, the reminder goes too.

- Keyboard: ↑/↓ select a row, Enter opens it, Delete deletes it (after asking). The Menu key or Shift+F10 opens the right-click menu for that row: the arrow keys or a first letter move in it, Enter chooses, Esc closes it.

### Undo

After you delete, tick, change, add, move or copy something, the message has an **Undo** button. **↶ Undo** in the status bar and **Alt+Shift+Z** do the same (in the desktop app also Ctrl+Z), one step further back each time, up to 20 steps. Point at ↶ Undo to see what it would take back.

<img src="media/users-guide/image5.png" style="width:6in;height:3.86441in" alt="A reminder was just deleted: Undo in the message, and ↶ Undo in the status bar" />

Undo also takes back an import, and a list or category you renamed or removed. The steps are kept until you close Thunderbird or quit the app; after that, a backup brings things back (chapter 6).

## 3. To-dos and lists

A to-do (a list item) is something to get done, with or without a due date. Click **＋ List Item** or press **Alt+Shift+O**. Its editor is titled New list item and is like the reminder editor, with these differences (and the reminders described below):

- **No date** makes an undated to-do.

- **List** chooses the list it belongs to. The main list is “To-Do's”.

- **Show in the tray tooltip** lists it in the tray icon's tooltip while it is open and undated or due within 15 days.

Tick a to-do to complete it. A repeating to-do moves on to its next date (“Done — moved to the next date”). An overdue due date shows in red. **Show completed** in the toolbar shows or hides finished to-dos, and keeps the item you were looking at in place.

### Due by, and reminders until it's done

A reminder happens **at** a time; a to-do has to be done **by** a date. So a to-do's date is its **Due by** date: tick **Any time**, give the time it's due by, or tick **No date**. Instead of alarms, a to-do has its own reminders:

| Setting                 | Choices                                                                                                                      |
|-------------------------|------------------------------------------------------------------------------------------------------------------------------|
| Remind me               | Don't remind me; on the due date; 1, 2 or 3 days, 1 or 2 weeks, or 30 days before; on a date… (undated to-dos: starting on…) |
| at                      | The time of day for every reminder                                                                                           |
| Then                    | No more (just once); every day, every 2 days, every week, every 2 weeks, every month — until it's done                       |
| also after the due date | Keep reminding when it's overdue (for repeating reminders)                                                                   |

The line under the settings says what will happen, and in the list a 🔔 flag shows the plan, for example “daily from 7 d before”. Every reminder is its own alarm. Dismissing today's doesn't stop tomorrow's; ticking the to-do (or **Done** in the alarm window) stops them all. The alarm window shows “To-do · due by Thu, Oct 29”, plus “overdue” once that has passed.

*Example 1 — an expense report due by Nov 3:* Due by Nov 3, Any time. Remind me **1 week before** at 9:00, then **every day**, untick *also after the due date*. You get a reminder each morning from Oct 27 until you tick it or Nov 3 passes.

*Example 2 — renew the passport, no fixed date:* tick No date. Remind me **starting on** Nov 1 at 7:30 PM, then **every week**, until it's done.

*Example 3 — a single nudge:* Due by Dec 15. Remind me **2 days before** at 10:00, then **no more**.

To-dos with an old single alarm, from the add-on or earlier ReminderFoxAgain versions, keep working. Opening one shows its alarm as “remind me once, … before”.

### When the date is known: schedule it as a reminder

Some to-dos turn into appointments once you know when: “book the dentist” becomes “Dentist, Nov 27 at 2:00 PM”. Right-click the to-do and choose **Schedule as a reminder…**, or use the button at the bottom of the to-do editor.

1.  Pick the **Date**, then a **Time** or **All day**. It starts on the due date if there was one.

2.  Pick an **Alarm**: before the time, or on the day or the day before at 9:00 for all-day ones.

3.  Click **Make it a reminder**.

The to-do leaves its list and becomes a reminder on that date. It keeps its notes, category, location, link and star; any unsaved changes in the editor are included. Click **Show** on the confirmation to jump to that day. A repeating to-do offers **Keep repeating**. To go the other way, right-click a reminder and choose **Make it a to-do…**.

### The List dropdown

Your own lists hold to-dos, just like “To-Do's”, which is the main list. The **List dropdown** in the tab bar, between Reminders and Month, chooses which list is shown, one at a time. Each list shows its number of open items. **All lists** shows every list together, and each row names its list. The dropdown ends with **＋ New list…** and **Manage lists…**. The list you were looking at is remembered, and **＋ List Item** (Alt+Shift+O) adds to the list being shown.

Example: make a list called “Groceries”. In the List dropdown, choose **＋ New list…**, type Groceries and click OK. The empty list opens; press Alt+Shift+O and the new item is already set to Groceries.

### Working with the items in a list

Click an item to select it, then use the row under the toolbar. Right-click it for the same commands.

- **Duplicate** (Alt+Shift+D): an exact copy right after the original, titled “… (copy)”. Its due date, repeat, reminders, notes, categories and star come along; the copy starts not completed.

- **Move to…**: puts it on another list. Only its list changes.

- **Copy to…**: puts an exact copy on another list; the original stays where it is.

- **Delete** (Del): removes it, after asking.

The buttons stay greyed out until an item is selected. To add an item, use **＋ List Item** on the list you want.

Example: “Buy printer ink” is on Errands, and you want it on Groceries too. Select it, click **Copy to…**, choose Groceries and click **Copy**. It's now on both lists; ticking one doesn't tick the other.

### Manage lists

In **Manage lists…** (at the end of the List dropdown, or in Settings → View):

- **Rename…** a list. Renaming to a name that already exists offers to merge the two lists.

- ↑ / ↓ sets the order of the lists in the dropdown.

- **Remove…** a list. If it has to-dos, choose **Move to “To-Do's”** (the default) or **Delete list and to-dos**.

- “To-Do's” is the main list and can't be renamed or removed, as in the add-on.

### Move or copy to another list

Right-click a to-do and choose **Move to list…** or **Copy to list…**, then pick a list or **New list…**. Right-click a reminder and choose **Make it a to-do…** to turn it into a to-do on the same date (its repeat, alarm and notes stay), or **Copy to a list…** to keep the reminder and put a to-do copy on a list.

### Order

**Order** in the lists' toolbar (before **Show completed**) sorts by any column: **My order** (below), **Due by** (the default), **Time**, **Description** (A to Z), **Important** (starred first), **Completed** (the most recently completed first), **Repeat** (repeating ones first), **Category** (A to Z, those without a category last) or **Alarm** (those with reminders first). Ties are sorted by due date. Completed items stay at the bottom, except when ordering by Completed. The choice is remembered.

*Example:* a long Errands list. Choose Order → Category to see everything for the hardware store together, then Order → Due by to see what is most urgent.

<img src="media/users-guide/image6.png" style="width:6in;height:3.86441in" alt="A list ordered by Category, with Order before Show completed in the toolbar" />

### My order

Set **Order** in the toolbar to **My order**. Then either:

- drag a row up or down (a coloured line shows where it will land), or

- select a row and press **Alt+↑** / **Alt+↓**, or right-click → **Move up** / **Move down**.

Completed to-dos always stay at the bottom. Pressing Alt+↑/↓ while another order is chosen switches to My order for you. The order is saved in the file (as X-APPLE-SORT-ORDER), so other calendar apps keep it too.

## 4. Finding things

### Show filters (Reminders tab)

| Show                          | Lists                                                                                                                   |
|-------------------------------|-------------------------------------------------------------------------------------------------------------------------|
| Upcoming                      | Everything from today on (the default), grouped by month, with every date of repeating reminders for the next 12 months |
| Today / Next 7 days           | Just that span                                                                                                          |
| Selected day / Selected month | The day or month picked in the calendar panel                                                                           |
| All reminders                 | Past and future: every past occurrence of repeating reminders, ticked or not, plus one-offs                             |
| Past                          | Everything that is over, ticked or not, one-off or repeating, newest at the bottom; tick missed ones here               |
| Important                     | Starred reminders only                                                                                                  |
| your saved filters            | Saved filters (below)                                                                                                   |

**Category** narrows any of these to one category, and **Show completed** (ticked at first) shows or hides the reminders you have ticked, in every Show choice and in search. Every list with future dates (Upcoming, All reminders, Important, search and saved filters without a date range) shows each future date of a repeating reminder. **Settings → View → Future dates to show** sets how far: every date in the next 1, 3, 6 or 12 months (default) or 2 years, or only the next 1, 2, 3, 5 or 10 dates. The next date is always shown, however far off. Settings → View can also hide repeating reminders, and limit how far back All and Past go (the start of each series, 2 years, 1 year or 3 months; older ticked ones always stay). Saved filters without a date range show future dates and ticked past ones.

*Example — what is left to do this month:* Show → Selected month, then untick **Show completed**. Only the reminders you haven't ticked yet remain.

Ticking or unticking **Show completed** keeps your place: the reminder at the top of the list stays at the top (or the next one, if it was a ticked one that is now hidden), however many rows appear or disappear above it. Adding or deleting a reminder, and subscribing to a calendar or removing one, keep your place the same way; at the very top of the list you stay at the top, so a new reminder there shows.

*Example — jumping to a date:* Show → Upcoming, then click Dec 24 in the calendar panel. The list now starts with the first reminder on or after Christmas Eve; scroll up for what comes before.

### Seeing what's ahead

Upcoming shows every future date of every repeating reminder, worked out from its repeat settings, for as far ahead as Settings → View → Future dates to show says (12 months by default). Each month heading shows how many reminders fall in that month, so busy months stand out.

*Example 1 — bills for the coming year:* Show → Upcoming, Category **Bills**. Every hydro, phone and tax payment appears month by month, with a count in each month's heading.

*Example 2 — a busy quarter:* set Future dates to show to **3 months**. The weekday stand-up appears about 65 times and the fortnightly recycling 6 times; the month headings show which month is fullest.

For dated to-dos alongside reminders, use the **Month** tab with **Show to-dos** ticked.

### Search

Type in the search box (Alt+Shift+K). It searches descriptions, notes, locations and categories across all reminders, whatever filter is chosen. Clear the box to go back to where you were.

### Saved filters (Manage reminders)

A saved filter (the add-on called it a view) is a filter you build once and pick from the Show list, under **Saved filters**. Choose Show → **Manage reminders…** (or Settings → View → **Manage reminders…**, the first button) → **＋ New saved filter…**.

- Each **condition** is a field (Anything, Description, Category, Notes, Location) plus words.

- Commas inside one condition mean “any of these”. Separate conditions must **all** match, the same rules as the add-on.

- **Only dates from … to … from today** limits the dates. Negative numbers go back in time.

- **Include dated to-dos** adds to-dos with a due date.

- The line at the bottom of the editor reads your saved filter back in words. The hint above the list names it, for example “Saved filter “Birthdays” · 3 reminders”.

*Example 1 — Birthdays and anniversaries:* Category is Birthday, Anniversary.

*Example 2 — Appointments this month:* Anything contains dentist, doctor, appointment, plus Location contains Yonge, dates from 0 days to 1 month.

*Example 3 — What I did last month:* no conditions, dates from −1 month to 0 days.

In **Manage reminders** you can Show, Edit, Delete and reorder saved filters (↑/↓).

### Categories

**Settings → View → Manage categories…** lists every category and how many items use it.

- **Rename…** changes it on every item. Renaming to an existing name merges the two.

- **Delete…** removes it from its items; the items stay.

- **Add** creates an empty category for later.

- **Add common ones** adds Anniversary, Appointment, Birthday, Business, Call, Holiday, Meeting, Personal, Shopping and Travel.

### Month tab: Day, Week and Month views

The **Day \| Week \| Month** switch at the left of the toolbar picks the view, and the tab is named after it. The choice is remembered.

- **Day** shows the day picked in the calendar panel; **Week** shows its week in seven columns, from the first day of the week set in Settings. Click a day's heading to pick it.

- Both show the full 24 hours, which scroll (they open at 7 AM, or earlier when something starts earlier, and stay where you scrolled). Each timed item sits at its start time and is as tall as it lasts; items at the same time sit side by side. All-day items and list items without a time are in the **All day** row at the top. A red line marks the time now. In Day, an item also shows its place, how it repeats and, for a subscribed calendar, its name.

- **‹ ›** and **Page Up / Page Down** move a day or a week, **Today** and **Go to…** jump there, and a day picked in the calendar panel shows that day (or its week). Click an item to open it. Double-click in the hours to add a reminder on that day at that half hour, or in the All day row for an all-day one. **Show to-dos** and **Show completed** work as in the Month view.

- Back in **Month**, the month of the picked day is shown.

<img src="media/users-guide/image7.png" style="width:6in;height:3.86441in" alt="The Week view in the add-on: a week of 24 hours with made-up reminders at their times, all-day items and a subscribed holiday at the top, and a line at the time now" />

The Month view is a full month grid. Timed items show their time, all-day ones are solid, and to-dos start with ☐. An event that lasts for days or months shows on each of its days. Click an item to open it. Double-click an empty spot to add a reminder on that day. “+3 more” opens that day in the list. **Show to-dos** turns to-dos on and off. **Show completed** is ticked every time the app starts, so the reminders and list items you have ticked show too, struck through; untick it to see only what is still to do (until you close the app).

The Month tab scrolls: it is a run of weeks, so past and coming months are a turn of the mouse wheel or a swipe on the touchpad away.

- Six weeks fill the view, and the weeks settle on a week's edge when you stop.

- The month in focus is in the title; the days of the other months are dimmed, and each month's 1st is labelled (“Dec 1”).

- More weeks load as you near either end. **‹ ›** and **Page Up / Page Down** move a month at a time; **Today** and **Go to…** jump there.

- A change to your reminders, a filter or a search keeps the view where it is.

<img src="media/users-guide/image8.png" style="width:6in;height:3.86441in" alt="The Month tab scrolled halfway between November and December, with made-up reminders" />

<img src="media/users-guide/image9.png" style="width:6in;height:3.86441in" alt="The Month tab with Show completed ticked: a ticked reminder and a completed list item, struck through" />

### Calendar panel and Go to date

- A dot marks a day with open items. A starred item makes it the starred colour. Completed list items don't appear in the mini calendar or the agenda.

- A **red mark** under a past day means something there is still open: a to-do not ticked, or a “remind until completed” reminder.

- Click a day to see its agenda below. In the Reminders tab the list also moves to that day: the first reminder on or after it goes to the top, within what Show lists (a day after the last one shows the end of the list). Double-click to add a reminder.

- **Today**, **Go to…** (or **Alt+Shift+J**) and **Show day in list** sit under the calendar. Go to has quick jumps: Today, +1 week, +1 month, +1 year.

- Settings → Display shows 1, 2 or 3 months. ◧ or **Alt+Shift+B** hides the panel for a wider list.

*Example:* to check what is on Christmas Eve, press Alt+Shift+J, choose 24 Dec and press **Go**. The Reminders tab shows that day, and the calendar jumps to December.

### Show on a map

For an item with a location, right-click → **Show on a map**, or click 🗺 in the editor. It opens Google Maps, OpenStreetMap or Bing Maps (Settings → Display → Maps).

### Calendar subscriptions

Subscribe to any calendar with a web address: holidays, sports, a school or team calendar (https://, http:// or webcal://). Its events show among your reminders in the subscription's own colour, marked with its name, and they are read-only. A calendar larger than 10 MB isn't added: the download stops there and says so.

<img src="media/users-guide/image10.png" style="width:6in;height:3.86441in" alt="The Month tab with a subscribed holiday calendar in green, and the Calendars menu open, with made-up reminders" />

- **Subscribe:** **📅 Calendars** in the Reminders or Month toolbar → **Subscribe to a calendar…**, or Settings → Data → **Calendar subscriptions…**. Paste the address and click **Subscribe**; the calendar's own name is used. The add-on asks Thunderbird once for permission to read that site.

- **Which views show it:** 📅 Calendars in each toolbar has a tick for every subscription, so one calendar can be in the Month tab but not in the Reminders list (the calendar panel follows the Month tab). A dot on the button means some are hidden in that view.

- **Its events:** opening one shows it read-only, with **Copy to my reminders** to make your own copy (also on its right-click menu). It can be ticked like your own reminders (in the list, or Mark completed on its right-click menu), and stays ticked when the calendar is fetched again; it can't be changed or deleted.

- **Mark past events completed:** an option for each subscription in **Calendar subscriptions…** (off at first). Its events then count as completed once they are over, so past holidays or games don't stand out as open. You can still untick one, and it stays open.

- **Alarms:** another option for each subscription in **Calendar subscriptions…** (None at first, so a calendar of holidays stays quiet). **As in the calendar** rings the alarms that the calendar itself has; the other choices ring a time before every event. Events that last all day ring at 9:00 AM. Such an alarm names its calendar, and **Done** ticks the event.

- **Kept up to date:** each subscription is fetched again every hour, 6 hours, 12 hours, day (at first) or week. If its site can't be reached, the last good copy stays, the dialog says why, and it is tried again: after 1, 5 and 15 minutes, then every half hour. **Calendar subscriptions…** also renames, recolours, refreshes and removes them.

<img src="media/users-guide/image11.png" style="width:6in;height:3.86441in" alt="Calendar subscriptions with a made-up holiday calendar and its Alarm set to 1 day before" />

*Example:* paste the web address of your country's public holidays, click Subscribe, then in the Reminders toolbar's 📅 Calendars untick it: the holidays show in the Month tab only.

## 5. Alarms

### The alarm window

When an alarm is due, a window opens in the bottom-right corner of the screen, on top of other windows, with a sound. Each due alarm is a card showing the title, when it is, how late it is, and the notes. Each card has:

| Control                     | Does                                                                                           |
|-----------------------------|------------------------------------------------------------------------------------------------|
| Amount + unit, **Snooze**   | Comes back after that many seconds, minutes or hours (1–999)                                   |
| until… + a time, **Snooze** | Comes back at that time of day: 15:30, 3:30 pm or 3pm. A time earlier than now means tomorrow. |
| **Open**                    | Opens the item in the editor                                                                   |
| **Done**                    | Marks that occurrence completed                                                                |
| **Dismiss**                 | Closes this alarm; the reminder itself stays                                                   |

**Snooze all** and **Dismiss all** sit at the bottom. **–** hides the window until the next alarm. The default snooze is set in Settings → Alarms. An alarm stays until you answer it.

**Missed alarms.** What fell due while the app was closed, or the PC was off or asleep, rings as soon as the app runs again, however long that was. The newest card is at the top. When several dates of one reminder were missed, they share one card, which names the earlier ones. **Snooze** and **Dismiss** answer all of them. **Done** ticks the date shown, and the others stay open under Show → **Past**.

<img src="media/users-guide/image12.png" style="width:5.20833in;height:3.75in" alt="The alarm window after some days away, with made-up reminders: one card names the earlier dates that were missed" />

*Example:* the dentist alarm goes off at 1:30 PM, but you want it again just before you leave. Choose **until…**, type 2:05 pm, and press Snooze.

### The Alarms view

Every alarm in one place: **⏰ Alarms** in the status bar, **Alarms…** in the fox button's menu (the tray menu on the desktop), or **Alt+Shift+L**.

<img src="media/users-guide/image13.png" style="width:6in;height:3.86441in" alt="The Alarms view with made-up reminders: one ringing, one snoozed, a quick alarm, alarms to come and one skipped" />

It lists what is ringing, what is snoozed and until when, then every alarm still to ring in the next 24 hours, 7 days, 30 days or 12 months (the choice is remembered), in the order they ring, with quick alarms among them. It refreshes itself while open.

| Alarm               | What you can do                                                                  |
|---------------------|----------------------------------------------------------------------------------|
| Ringing             | **Snooze** (for your default snooze time), **Dismiss**, **Open**                 |
| Snoozed             | **Ring now**, **Dismiss**, **Open**                                              |
| To come             | **Skip** this one time (the others of a repeating reminder still ring), **Open** |
| Skipped             | **Undo skip**, **Open**                                                          |
| Quick alarm to come | **Cancel**, **Open**                                                             |

**Open** shows the reminder or list item in the editor, where its alarm can be changed or removed for good.

### Quick alarms

A one-off alarm that isn't saved as a reminder, like the add-on's Quick Alarm. Use **⏰ Quick alarm** in the top bar, **Alt+Shift+Q**, or the tray menu.

- Type the alarm text and optional notes.

- Choose **In** N minutes, hours or days, or **At** a time and date. The line underneath confirms it: “Goes off today at 12:58 PM (in 20 minutes).”

- **Waiting to go off** lists pending quick alarms, each with **Cancel**.

A quick alarm rings like any other and survives a restart. Done or Dismiss removes it.

*Example:* pasta is on the stove. Press Alt+Shift+Q, type “Drain the pasta”, In **9** minutes, **Set alarm**.

### Suspend alarms

For a meeting or a presentation: click **🔔 Alarms on** in the status bar, or use the tray menu → **Suspend alarms…**, or Settings → Alarms. Choose one of:

- **Until I turn them back on**,

- **For** N minutes, hours or days, or

- **Until** a time and date.

While alarms are suspended, no alarm windows or pop-ups appear. The status bar reads “🔕 Alarms suspended until 3:30 PM · Resume”, and the tray tooltip says so too. Click the status bar text (or tray → **Resume alarms**) to turn alarms back on. Anything that fell due meanwhile shows then.

### Sound

Settings → Alarms:

- **Play a sound with alarms** turns sound on or off.

- **Sound** chooses the alarm sound: **Chime** (the default), **Bell**, **Marimba**, **Digital beeps** or **Alarm clock**. **Your own file…** picks a sound file of your own (.mp3, .wav, .ogg, .m4a, .aac, .flac or .webm, up to 10 MB); it then stays in the list as “Your file: …”, so you can switch back and forth. Choosing a sound plays it, and **▶ Test** plays it again. The reminder pop-up uses the same sound.

- **Repeat the sound** once (the default), every 1, 2, 5, 10 or 15 minutes, or **Continuously until cleared**: the sound plays again and again until you Snooze, Open, tick Done or Dismiss the alarm (or Snooze all, Dismiss all, or hide the alarm window with –). The next alarm starts it again.

*Example — a heavy sleeper's wake-up call:* choose **Alarm clock** and **Continuously until cleared**. The 6:30 AM reminder keeps ringing until you get up and press Snooze or Dismiss.

### Reminder pop-up

The add-on's “alert slider”: a small window in a corner of the screen listing today's and upcoming reminders. Turn it on in Settings → Alarms → **Show a pop-up with today's and upcoming reminders**. Then choose:

- **Show:** today's and upcoming, only today's, or only upcoming.

- **When:** at start-up only, or also every 15 minutes, 30 minutes, 1 hour, 2 hours or 4 hours.

- **Keep it open:** 5 seconds to 1 minute, or until you close it. Hovering keeps it open.

- **Corner** and **Play the sound**.

“Upcoming” means the next 15 days, which you can change from 1 to 60. Click an item in the pop-up to open it. **Show it now**, or tray → **Show today's reminders**, opens it at any time.

### Fox button and tray icon

In Thunderbird the fox button in the toolbar does what the tray icon does in the desktop app.

- **Number on the icon.** Settings → Alarms → **Count on the icon** shows today's (or today's and upcoming) open items as a red number on the tray and taskbar icons.

- **Tooltip.** Hover the tray fox to see today's reminders, then upcoming ones and flagged to-dos. Settings → Display → **Tray icon tooltip** sets the wording with the add-on's codes. *Example:* \[time\] \[reminderDesc\] gives “5:30 PM Thanksgiving dinner”. \[shortMonth\] \[date\] (\[daysUntil\] days) \[reminderDesc\] gives “Oct 26 (8 days) Dentist”.

- **Menu.** Open, Add reminder…, Add list item…, Quick alarm…, Suspend or Resume alarms, Show today's reminders, Alarms…, Suggestions from email when there are any (add-on), and Quit (desktop app).

## 6. Items you no longer need, import and export, backup and restore

### Items you no longer need

There is no Archive tab. Put items you want to keep for reference on a list, for example **Terminated or Suspended**: select them and use **Move to…**, or right-click a reminder and choose **Make it a to-do…**. Tick them if they shouldn't set off alarms any more, or delete what you don't need.

The **Terminated or Suspended** list is kept for this: it can't be renamed or removed, and its items stay on the list only. They don't show in the Reminders list, the Month, Week and Day views or the calendar panel. (Alarms set on them still ring until you tick them.)

If an earlier version left items in its archive, the app moves them into the “Terminated or Suspended” list the first time it starts, and says how many, with a **Show** button. A copy of the old archive is kept in the backups folder first (“The archive, before it became a list”). An archived reminder becomes a list item there, keeping its repeat, alarm, notes and categories; the archive reason isn't kept.

### Import and export

- **Settings → Data → Import an .ics file…** (Alt+Shift+I) adds items from one or more .ics files. Every import (also from the welcome page and **Import from ReminderFox…**) first shows what the file holds and asks how to bring it in — see *Import choices* below. Since 0.9.1, dates that other programs write their own way (such as Tue Oct 20 2026 10:00:00 GMT-0400) are read and saved the iCalendar way; a date that can't be read is left out and the rest of the file still comes in.

- **Settings → Data → Export to .ics…** (Alt+Shift+X) saves everything, reminders only, to-dos only as an .ics file. Outlook, Google Calendar, Thunderbird, Apple Calendar and the original add-on can open it.

**Files from other programs.** A time that belongs to another time zone shows in your local time, also when the file only names the zone. A list item with a start and a due date shows on its due date. A repeat that ends on a day includes that day.

### Import choices

The Import dialog names the file, counts its reminders and list items, and says how many are already here (same item, the newer copy is kept) and how many look like duplicates (same title and date as an item you have). Then choose:

| Choice     | Options (default first)                                                                    |
|------------|--------------------------------------------------------------------------------------------|
| How        | **Add to what I have**, or **Replace everything** (your items are saved as a backup first) |
| Duplicates | **Skip items with the same title and date as one I have**, or **Import them anyway**       |
| Category   | None, or a category added to every imported item (pick one you have or type a new one)     |

<img src="media/users-guide/image14.png" style="width:6in;height:3.86441in" alt="The Import dialog for an add-on file, with one likely duplicate and a category typed in" />

Replace everything asks once more. What you had is saved as “Saved before an import replaced everything”, so **Restore from a backup…** can bring it back. Duplicates only matter when adding: replacing brings in everything in the file.

*Example 1 — a holiday calendar:* import holidays.ics with Category **Holidays**. Every holiday gets that category, so the Category filter shows them on their own, and Manage categories… can rename or remove them later in one step.

*Example 2 — a second copy of your add-on file:* the dialog says “12 look like duplicates”. Leave **Skip** chosen and only the new items come in.

*Example 3 — starting over from the add-on:* choose **Replace everything**, confirm, and the app holds exactly what the add-on file holds.

### Print, or save as PDF

Click **🖨 Print** in the status bar, or press **Ctrl+P** (⌘P on a Mac) or **Alt+Shift+P**. Choose what to print:

- **The list as shown**, or the calendar as shown: the same items, order and headings as on the screen.

- **The selected item**, with everything about it. Select it first, or right-click it and choose **Print…**.

- **An agenda, day by day**, for the days you choose: reminders, open list items and subscribed calendars.

Untick **With places and notes** for a shorter page. Every item has a box to tick on paper.

To get a PDF in the desktop app, click **Save as PDF…**. In Thunderbird, click **Print…** and choose the PDF in place of a printer in the next window.

<img src="media/users-guide/image15.png" style="width:6in;height:3.86441in" alt="The Print window with made-up reminders behind it" />

*Example:* a week for the fridge door. Press Ctrl+P, choose **An agenda, day by day**, set the first and last day, untick places and notes, and click **Print…**.

### Backups

The app keeps these backups in the backups folder next to your data:

| Kind                       | When                                                  | Name                                                                    |
|----------------------------|-------------------------------------------------------|-------------------------------------------------------------------------|
| Daily backup               | The first change each day (the last 30 days are kept) | reminders-YYYY-MM-DD.ics (archive-YYYY-MM-DD.ics from earlier versions) |
| Daily copy of the settings | The first change each day (the last 30 days are kept) | state-YYYY-MM-DD.json                                                   |
| Backup made by you         | **Back up now**                                       | manual-\<date-time\>.ics (everything, with your settings)               |
| Saved before a restore     | Every restore                                         | before-restore-\<date-time\>.ics                                        |
| Saved before an import     | Every import that replaces everything                 | before-import-\<date-time\>.ics                                         |

The backups you make yourself, and the ones saved before a restore or an import, also hold your settings, themes, empty lists, saved filters and calendar subscriptions. So they have the web addresses of your calendars in them: keep a backup as private as your reminders. An export has none of this.

If your reminders or settings file is ever damaged, the app uses the newest good one of these by itself and tells you.

In Settings → Data:

- **Back up now** makes a manual backup.

- **Save a backup copy…** makes a manual backup and also saves a copy where you choose, for example a USB stick or OneDrive.

- **Open backups folder** shows the backups in File Explorer (desktop app; in the add-on, Restore… lists every backup).

### Restore from a backup

Settings → Data → **Restore from a backup…** lists every backup, newest first, with its date and time, its kind and what it holds (for example “143 items”).

1.  Click a backup, or **Choose another file…** for one stored elsewhere.

2.  Click **Restore…** The app says what will be replaced and asks you to confirm. When the backup also holds your settings, a ticked box offers to bring back its settings, lists, saved filters and calendar subscriptions too. Untick it to restore only the reminders.

3.  Your current data is saved first as “Saved before a restore”. Then the backup replaces it, and a message confirms what was restored.

<img src="media/users-guide/image16.png" style="width:6in;height:3.86441in" alt="The question before a restore, with the box for the settings, lists, saved filters and calendar subscriptions" />

A backup from an earlier version that holds archived items brings them into the “Terminated or Suspended” list; items you already have are left as they are.

*Example — undoing a mistake:* you deleted a list of to-dos by accident yesterday, and the app was closed since, so Undo no longer has it. Restore yesterday’s daily backup. If that turns out to be the wrong one, open Restore again and pick the “Saved before a restore” entry at the top to go back.

## 7. Settings, themes, shortcuts and help

### Settings reference

Settings take effect at once; there is no Save button.

| Section | Setting                                                                                                                                          | Choices (default first)                                                                                                |
|---------|--------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------|
| General | Start when Windows starts (desktop app)                                                                                                          | On / off                                                                                                               |
| General | Keep running in the tray when the window is closed (desktop app)                                                                                 | On / off                                                                                                               |
| General | Tag emails that have a reminder or list item; Suggest reminders from new email in the inbox; Birthday reminders from your address books (add-on) | On; on; off                                                                                                            |
| General | Week starts on                                                                                                                                   | Sunday, Monday                                                                                                         |
| General | Theme                                                                                                                                            | Default, Fox, Light, Dark, Ocean, High contrast, or your own (＋ New theme…)                                           |
| Alarms  | Play a sound; Sound; Repeat the sound                                                                                                            | On; Chime, Bell, Marimba, Digital beeps, Alarm clock or your file; once, every 1–15 min, or continuously until cleared |
| Alarms  | Default alarm for new reminders                                                                                                                  | None, at the time, 5 min … 1 week before                                                                               |
| Alarms  | Default snooze                                                                                                                                   | 10 minutes (1–999 seconds, minutes or hours)                                                                           |
| Alarms  | Reminder pop-up                                                                                                                                  | Off; show, when, keep open, corner, sound                                                                              |
| Alarms  | “Upcoming” means the next                                                                                                                        | 15 days (1–60)                                                                                                         |
| Alarms  | Count on the icon                                                                                                                                | Today's, today's and upcoming, no                                                                                      |
| Display | Text size                                                                                                                                        | Normal; 90 %, 110 %, 125 %, 150 %                                                                                      |
| Display | Language                                                                                                                                         | System language; or any of the 34 languages, each under its own name                                                   |
| Display | Dates                                                                                                                                            | As in Windows (Oct 17), 17 Oct, 2026-10-17, 10/17/2026, 17/10/2026, 17.10.2026                                         |
| Display | Times                                                                                                                                            | As in Windows, 12-hour, 24-hour                                                                                        |
| Display | Calendar panel; months in it                                                                                                                     | On; 1, 2 or 3                                                                                                          |
| Display | Maps                                                                                                                                             | Google Maps, OpenStreetMap, Bing Maps                                                                                  |
| Display | Tray icon tooltip                                                                                                                                | Wording for today's and upcoming reminders (Reset restores it)                                                         |
| Display | Columns                                                                                                                                          | Reminders and Lists: every column ticked (the description always shows)                                                |
| View    | Manage reminders… (saved filters), lists…, categories…                                                                                           | See sections 3 and 4                                                                                                   |
| View    | Future dates to show (Upcoming, All, Important, search, saved filters)                                                                           | Every date in the next 12 months; 1, 3, 6 months, 2 years; or only the next 1, 2, 3, 5, 10 dates                       |
| View    | In All and Past, show past ones from                                                                                                             | The start of each series; the last 2 years, last year, last 3 months                                                   |
| View    | Hide repeating reminders                                                                                                                         | Off / on                                                                                                               |
| Data    | Import an .ics file…, Import from ReminderFox…, Export to .ics…; Back up now, Save a backup copy…, Restore…, folders                             | See section 6                                                                                                          |

### Themes

Every theme gives starred items their own colour and applies at once to every window.

- **Default:** Fox, light or dark to match Windows.

- **Fox:** the original orange, always light.

- **Light:** neutral, with a blue accent.

- **Dark:** the Fox look, always dark.

- **Ocean:** teal and sand.

- **High contrast** (for low vision): black, white, yellow and cyan, larger text, heavier lines and focus outlines, and underlined starred titles.

For even larger text, combine High contrast with Text size 125 % or 150 %.

### Your own themes

**Settings → General → ＋ New theme…** makes a theme from five colours (and, if you like, seven item colours): **Background**, **Lists and panels**, **Text**, **Accent** (buttons, today, selection) and **Starred items**. Pick a colour, or type its code (#rrggbb). The whole window shows the theme while you choose, and a small preview, which stays in sight, shows text, a button and the colours of past, today’s, coming, starred and completed items. Everything else — lines, hover colours, soft tints, whether text on buttons is black or white, light or dark — is worked out from the five.

- **Start from** fills in the colours of any theme, built-in or yours, as a starting point.

- A warning appears if the text, the accent or the starred colour would be hard to read on the lists (it checks the contrast the way accessibility guidelines do: 4.5:1 for text, 3:1 for the accent and starred items).

- **Save** keeps it and switches to it. **Cancel** puts the old theme back.

- Your themes are listed under **Your themes** in the Theme list and get a swatch. With one chosen, **Edit…** changes its colours and **Delete…** removes it (the app goes back to Default).

**Item text colours** (optional): tick a colour to use it for items that are **Completed**, **Not completed**, **Starred** or **Not starred**, and **Past**, **Today** or **Coming**. The most particular one wins: Completed, then Starred or Not starred, then Past, Today or Coming, then Not completed. Unticked ones follow the theme. They apply in the lists, the Month tab and the calendar panel's day list.

<img src="media/users-guide/image17.png" style="width:6in;height:3.86441in" alt="The theme editor&#39;s item text colours, with Past and Today ticked, and the preview that shows them" />

In every built-in theme, a past reminder that is neither completed nor starred has the same colour as today's and coming ones.

<img src="media/users-guide/image18.png" style="width:6in;height:3.86441in" alt="The theme editor with a dark green theme being made" />

<img src="media/users-guide/image19.png" style="width:6in;height:3.86441in" alt="The main window in the new theme" />

*Example — a calm dark theme:* ＋ New theme…, Start from Dark, set Accent to a soft teal (#4db6ac) and Starred items to amber (#ffca28), name it “Evening” and Save.

### Language

ReminderFoxAgain speaks the same 34 languages as the original ReminderFox add-on: English, Deutsch, Français, Español, Italiano, Nederlands, Português (Brasil and Portugal), Català, Galego, Svenska, Dansk, Norsk bokmål, Suomi, Eesti, Magyar, Русский, Українська, Беларуская, Polski, Čeština, Slovenčina, Română, Türkçe, Tiếng Việt, 简体中文, 繁體中文, 日本語, 한국어, العربية, עברית, Монгол, Gaeilge and Frysk.

- By default it follows Thunderbird's language in the add-on, and the system's display language in the desktop app. A language it doesn't have falls back to the nearest one (Swiss German to Deutsch, Hong Kong Chinese to 繁體中文), else English.

- **Settings → Display → Language** picks one. The windows reload in the new language at once and Settings stays open. The date and time pickers in the editor follow at the next start.

- Dates and times are written the way your Windows region writes them when it uses the same language, otherwise the way the chosen language usually writes them.

- Arabic and Hebrew run right to left.

- Your own words — titles, notes, places, categories, lists, saved filters — are never translated, even when the app uses the same word itself. The main list “To-Do's” shows under its name in your language (“Aufgaben” in German), but the file keeps the add-on's name, so the add-on still finds it.

<img src="media/users-guide/image20.png" style="width:6in;height:3.86441in" alt="Settings → Display in Japanese, with the Language list" />

The translations were written for ReminderFoxAgain and have not yet been checked by native speakers; the Language setting says so too. Corrections are welcome.

*Example:* a family PC shared by two people. Leave Language on **System language** and each Windows account sees ReminderFoxAgain in its own language, with the same reminders file format.

### Columns

**Settings → Display → Columns** chooses which columns the Reminders tab and the lists show. Each has a row of ticks: ✓ Completed, ★ Important, Date (Due by in the lists), Day (Reminders only), Time, Repeat, Category and 🔔 Alarm. Untick one to hide it; the Description always shows and takes the room. The two rows are separate, so the lists can be simpler than the Reminders tab.

<img src="media/users-guide/image21.png" style="width:6in;height:3.86441in" alt="Settings → Display → Columns, with Day and Repeat hidden in the Reminders tab" />

*Example — a cleaner shopping list:* in the Lists row, untick Due by, Time, Repeat and 🔔 Alarm. The lists now show just the tick, the star, the item and its category.

### Keyboard shortcuts

The shortcuts are **Alt+Shift** and a letter, the same in the add-on and the desktop app (⌥⇧ and the letter on a Mac). In Thunderbird they work anywhere, not just in the ReminderFoxAgain tab: they bring it to the front first. Thunderbird keeps the Ctrl keys for itself, and Alt+Shift with the first letter of one of its menus opens that menu, so the letters avoid those.

| Keys                      | Action                                                                          |
|---------------------------|---------------------------------------------------------------------------------|
| Alt+Shift+R               | Open ReminderFoxAgain (add-on)                                                  |
| Alt+Shift+A               | New reminder                                                                    |
| Alt+Shift+O               | New item in the list being shown                                                |
| Alt+Shift+Q               | Quick alarm                                                                     |
| Alt+Shift+K               | Search                                                                          |
| Alt+Shift+J               | Go to a date                                                                    |
| Alt+Shift+B               | Show or hide the calendar panel                                                 |
| Alt+Shift+I / Alt+Shift+X | Import / export                                                                 |
| Alt+Shift+S               | Save in the editor                                                              |
| Alt+Shift+D               | Duplicate the selected item                                                     |
| Alt+Shift+Z               | Undo the last change (in the desktop app also Ctrl+Z)                           |
| Ctrl+P or Alt+Shift+P     | Print, or save as PDF                                                           |
| Alt+Shift+L               | The Alarms view                                                                 |
| ↑ / ↓, Enter, Delete      | Select, open, delete the selected row                                           |
| Menu key or Shift+F10     | The right-click menu of the selected row                                        |
| Alt+↑ / Alt+↓             | Move a to-do up or down (My order)                                              |
| Page Up / Page Down       | A day, week or month back or on, in the Day, Week and Month views               |
| Esc                       | Close a menu or dialog (it asks first when something you typed isn’t saved yet) |

To change a shortcut in Thunderbird: Add-ons and Themes → ⚙ → Manage Extension Shortcuts. The tooltips (“New reminder (Alt+Shift+A)”) show the shortcuts as they are set.

### When another program changes your reminders file (desktop app)

A calendar program, a text editor or a sync tool may change reminders.ics while ReminderFoxAgain is open. The app shows those changes within 15 seconds, or as soon as you use it, and says so. If the same item was changed in both places, the newer change is kept and the other goes to the backups folder. If the file can’t be read any more, your reminders stay as they were, and the other file is set aside in the backups folder.

If you have that item open with something typed, the app tells you that saving replaces the other program’s change.

### With a screen reader

Every button, box and list has a name, every window says what it is, and each tick box says which reminder it belongs to. Messages, the number of reminders found, and the row you move to with ↑ and ↓ are read out. Enter and Space press the button you are on.

### Troubleshooting and questions

- **No alarm appeared.** Check the status bar: “🔕 Alarms suspended” means alarms are off, so click it to resume. In the add-on, alarms ring while Thunderbird is running. In the desktop app, check that it is running (the fox in the tray); with **Keep running in the tray** off, closing the window quits the app.

- **An alarm keeps coming back every day.** The reminder has **Remind me daily until completed**. Tick it, or untick the option.

- **A monthly reminder is missing in some months.** Monthly on day 31 (or 30, or 29) skips the months without that day. Open it, click **Edit…** beside how it repeats, and choose **Monthly: On the last day** (it is there when the first date is the last of its month).

- **Thunderbird asks whether you want to leave the page.** Something you typed in the ReminderFoxAgain tab isn’t saved yet. Stay on the page, then save it or close the editor.

- **“Your reminders file was damaged and could not be read.”** The app uses the newest good backup and says from when it is; changes made after that may be missing. The damaged file is kept as reminders.ics.unreadable. To use another backup, click Restore from a backup… in that message. The settings file is looked after the same way.

- **“Your last changes are not saved yet.”** The disk is full, or another program holds the file. Your changes are still in the window and are saved as soon as that works. Leave the app open until the message goes, or click **Save a copy…**

- **“Your reminders could not be opened just now”** (add-on) or **“ReminderFoxAgain can’t open your reminders”** (desktop app). Another program, such as a virus scanner or a backup, holds the file, or Thunderbird’s storage isn’t ready yet. Nothing has been changed. The add-on keeps trying by itself; if the message stays, restart Thunderbird. The desktop app asks you: choose **Try again**.

- **Many alarms at once after a break.** They are what fell due while the app was closed. **Dismiss all** answers them in one click.

- **A reminder from another calendar program is missing.** Versions before 0.9.7 left out a date that some programs write in a short form, so the reminder had none and didn’t show. Import the file again, and it gets its date.

- **Will the original ReminderFox add-on still read my file?** Yes. ReminderFoxAgain writes the add-on's own properties.

- **Where are my files?** In the add-on, in its storage in your Thunderbird profile (Settings → Data says so); **Data file** saves a copy of reminders.ics, and **Save a backup copy…** a backup. In the desktop app, in %APPDATA%\ReminderFoxAgain: reminders.ics, state.json (settings and alarm state), sounds\\ and backups\\ Click **Data file** in the status bar to open the folder.

- **Moving to a new computer.** Use **Save a backup copy…** on the old one, then **Restore → Choose another file…** on the new one (this also moves data between the add-on and the desktop app). Your settings, lists, saved filters and calendar subscriptions come along; an alarm sound file of your own, and whether the app starts with the computer, are set again there. For the desktop app you can also copy the whole %APPDATA%\ReminderFoxAgain folder.

- **Uninstall.** The add-on: Add-ons and Themes → ReminderFoxAgain → ⋯ → Remove (save a backup copy first: its data goes with it). The desktop app: Settings → Apps → ReminderFoxAgain; you are asked before your data folder is removed.

- **A shortcut opens a Thunderbird menu instead.** Another add-on or a change in Thunderbird may use the same keys. Pick other keys in Add-ons and Themes → ⚙ → Manage Extension Shortcuts.

- **An email should have given a suggestion, but didn’t (add-on).** Only new email in the inbox is read, and only what the rules understand. Right-click the email → **Add reminder…** works for any email.

- **“Waiting for a reply” rings although someone answered (add-on).** The answer came as a new email, with another subject or from another address. Click **Done** in the alarm window.

- **Open email says the email can't be found.** It was deleted, or it is in an account that isn't set up in this Thunderbird.

## 8. Email and Thunderbird (add-on only)

These need Thunderbird, so the desktop app has none of them. Every message the add-on prepares opens for you to check and send; it never sends one by itself.

### Reminders and list items from email

Right-click an email in the message list and choose **ReminderFoxAgain → Add reminder…** or **Add list item…**. The editor opens with the email's subject as the description and the date, time and place the email mentions, if it gives them. Check it, change anything, and save.

- **Add reminder…** — the date found is the reminder's date.

- **Add list item…** — a new item in the list being shown: the date and time found are its **due by** date and time.

| What                  | How                                                                                                                                                                                                                                 |
|-----------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Description           | The subject, without “Re:”, “Fwd:”, “AW:” and the like.                                                                                                                                                                             |
| Date                  | The first date that is today or later, from the subject, else from the email's text. Dates already past and dates more than three years away are passed over. No date found: today.                                                 |
| Time                  | A time next to the date (“at 2:30 pm”, “14:30”, “noon”, “15h30”), the start of a range (“from 9:00 am to noon”) or a labelled time (“Time: 9:15 am”). With a time the reminder is timed; without one it is all day.                 |
| Location              | A labelled field (“Location:”, “Where:”, “Venue:”, “Address:”, and the like in other languages), with the street address on the next lines, or a street address on a line of its own.                                               |
| Dates it understands  | 2026-11-03 · November 3, 2026 · Nov 3 · Tuesday, Nov 3rd · 3 November 2026 · 03/11/2026 in the order your language writes it · today, tomorrow · on Friday, next Friday. Names are understood in English and in the app's language. |
| Words like “tomorrow” | Read from the day the email was sent.                                                                                                                                                                                               |
| What is left out      | Quoted replies (lines starting with “\>”, and everything after “On … wrote:”), so an old date in the conversation isn't picked.                                                                                                     |

The email is read on your computer; nothing is sent anywhere.

*Example:* an email “Re: Parent–teacher meeting” says “Thursday, Nov 12 at 6:30 pm, Room 204”. Right-click it → Add reminder…: the editor opens on Nov 12, 6:30 PM, with Location Room 204. Set an alarm and save.

**When the weekday doesn’t fit the date.** An email that says “Saturday, November 26, 2026” has a mistake in it: that day is a Thursday. The editor says so under the date, with a button for the nearest Saturday.

### Invitations that arrive by email

Choose **Add reminder…** on an email with an invitation or another calendar file. A window shows exactly what it says: the event, its time in your time zone, its place and who sent it. Click **Add** to add it, with its repeats and your usual alarm. **Use the email’s text instead** opens the editor as for any other email.

- **It was changed:** choose Add reminder… on the later email. The window finds the reminder you have and shows when it was before. **Update** takes over the change; your own alarms, categories and star stay.

- **It was cancelled:** the window says so, and **Delete** removes the reminder. When only one date of a repeating event is cancelled, only that date goes.

- **When such an email arrives**, a notification tells you. Click it to see the change. Nothing in your reminders changes until you say so.

<img src="media/users-guide/image22.png" style="width:6in;height:3.86441in" alt="The window From this email: a made-up meeting that was moved, with when it was before, and Update" />

### Booking emails

Many airlines, hotels and shops put the details of a booking in their emails in a form that programs can read. **Add reminder…** then fills in the editor exactly: flights, trains, buses, hotels, restaurants, rental cars, events, deliveries and bills, with the place, the end and the reservation number. When there are several, such as the flights there and back, you tick the ones to add. A flight that leaves in another time zone shows in your time, with the local time there in the notes. If an email has no such details, its text is read as described above.

### Suggestions from new email

When an email arrives in your inbox, ReminderFoxAgain looks for something to remember in it: a bill, a deadline, something that expires, an appointment, an invitation or a booking. The line **✉ Suggestions from email** above the list says how many it found. Click it to see them as cards, each with the words of the email it is taken from and the alarms it would get.

- **Add** adds it as shown.

- **Edit…** opens it in the editor first. The card goes when you save.

- **Ignore** puts it away. **Undo** on the card brings it back. **Ignore all** puts all of them away.

- **✉ Open email** opens the email itself.

<img src="media/users-guide/image23.png" style="width:6in;height:3.86441in" alt="Suggestions from email as cards, from made-up emails: a bill, a deadline and an appointment, each with Add, Edit… and Ignore" />

Nothing is added until you say so. There is no sound and no pop-up, and a suggestion goes by itself once its day is over. Bills, deadlines and things that expire are reminded daily until completed, with alarms ahead of the day.

Your emails are read on your computer only, by fixed rules that look for a date with a time, or for words such as “please send … by”, “amount due” or “appointment” beside it, in English and the app’s language. They won’t find everything, and sometimes suggest something you don’t need. Left out are newsletters, automatic answers, your own emails, other folders than the inbox, and anything you already have. To turn it off: Settings → General → “Suggest reminders from new email in the inbox”.

*Example:* an email says “Please send me your comments by January 7”. Its card says Deadline, Thursday, January 7, with alarms at 9:00 the day before and on the day. Click **Add**.

### Remind me if nobody replies

In the message you are writing, click **Remind me** in its toolbar. Its menu has these choices, for this message only; a ✓ on the button shows that one is chosen:

- **Add a reminder after sending:** after the email is sent, the editor opens with its subject and any date it mentions, linked to the sent email.

- **If nobody replies: in 1, 2, 3, 7 or 14 days:** after the email is sent, a reminder “Waiting for a reply: …” is made for that day at 9:00, and a notification says so.

- **No reminder:** the usual.

When an answer arrives, in any folder, the reminder is ticked off by itself. Before it rings, the add-on also looks for an answer that you read on another device. Automatic answers, such as an out-of-office message, don’t count.

For an email you sent earlier, right-click it in the message list and choose **ReminderFoxAgain → Remind me if nobody replies…**. The editor opens with a date three days after it was sent, or tomorrow if that is over; choose another day if you like, and save.

*Example:* you ask the school a question and choose “If nobody replies: in 3 days”. They answer the next day, and the reminder is done without ringing.

### Open the email it came from

A reminder or list item made from an email remembers it: **✉ Open email** in its editor, or **Open email** in its right-click menu, opens that email in a Thunderbird tab, wherever it was filed. Reminders made from email in the original ReminderFox add-on open their emails the same way.

### What else only Thunderbird makes possible

| Feature                           | How to use it                                                                                                                                                                                                                                                                                                                                                                                        |
|-----------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Remind me after sending           | In the message you are writing, click **Remind me** in its toolbar and choose Add a reminder after sending, or a reminder that is there only if nobody replies (see above).                                                                                                                                                                                                                          |
| Tags on emails                    | An email with an open reminder or list item gets the orange **ReminderFoxAgain** tag, which goes when the item is done or deleted. Settings → General → “Tag emails that have a reminder or list item” (on at first).                                                                                                                                                                                |
| Send by email…                    | Right-click a reminder or list item → **Send by email…**. A new message opens with it as text and as an .ics file.                                                                                                                                                                                                                                                                                   |
| Birthdays from your address books | Settings → General → “Birthday reminders from your address books” (off at first). Each contact with a birthday gets a yearly reminder, such as “Ana Lima's birthday \<1990\>”, in the Birthday category. Changed contacts are followed.                                                                                                                                                              |
| Selected text, and calendar links | Select text in an email and right-click → **Add reminder…** or **Add list item…**: its first line is the description. Right-click a link to an .ics file → **Import this calendar…**.                                                                                                                                                                                                                |
| Invitations and replies           | Right-click a reminder → **Invite people…**, type the addresses (suggested from your address books) → **Create invitation**. A new message opens with the invitation. For a repeating reminder it takes along the dates you deleted or changed, and it keeps its time of day after a clock change. When someone answers, a notification says so and the editor shows “Invited: Ana Lima (accepted)”. |

## With thanks

ReminderFoxAgain exists because of [ReminderFox](https://github.com/tommut/reminderfox), the reminder and to-do add-on created by Tom Mutdosch and Daniel Lee, with Guenter Wahl, and translated by its community into dozens of languages. Its file format, its repeat and “remind until completed” rules, its views, quick alarms and alert slider are theirs. This app tries to honour them faithfully and keep their users' data safe. Thank you.
