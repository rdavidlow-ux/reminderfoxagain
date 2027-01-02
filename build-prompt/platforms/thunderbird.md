# Platform: Thunderbird add-on (the main platform)

ReminderFoxAgain as a Thunderbird MailExtension for Thunderbird 128 and later, on Windows, macOS and Linux. It is the
same app: the pages in `src/ui` and the modules in `src/core` are used unchanged; only the host is new. The reference
source has it complete in `thunderbird/` and `src/host/`; rebuild it from there.

## Stack

Node.js 22 for the build and tests; `ical.js` **2.2.1** bundled into the add-on. No other runtime dependency. Manifest
V2 with a persistent background page (`background.scripts`), so the alarm engine keeps its timers as in the desktop
main process. `browser_specific_settings.gecko`: id `reminderfoxagain@rdavidlow-ux.github.io`, `strict_min_version` `128.0`;
`author` `David Low`.

## Host

| Part | File | Job |
| --- | --- | --- |
| Host core | `src/host/core.js` | The platform-neutral half of the desktop `src/main.js`: data file, `state.json`, daily backups, the alarm engine, quick alarms, suspend, pop-up data, badge and tooltip text, import and export, subscriptions, the Alarms view, and the whole `window.rf` channel table. It takes an adapter (storage, timers, windows, notifications, files, fetch, clock) and imports no Electron or Node module. While the storage can't be read (`files.read` or `files.list` rejects), it says so, refuses every call that would change something and keeps trying; then the pages load afresh (0.9.6). |
| Adapter | `thunderbird/background.js` | Runs the core in the background page. Files are `storage.local` entries with the desktop names (`reminders.ics`, `state.json`, `backups/<name>`, `subscriptions/<id>.ics`). The main window is a tab (`tabs.create`, focused when it exists); the alarm (500×360, bottom right) and pop-up (360×380, chosen corner) are `windows.create({type:'popup'})`, plus `notifications.create`. The toolbar button (`browserAction`) has the tooltip, the badge and the tray menu (`menus` with `contexts:['browser_action']`). `idle.onStateChanged` re-checks alarms after sleep. |
| Bridge | `thunderbird/bridge.js` | `window.rf` in each page, as `runtime.sendMessage({channel, args})`; events come back as messages. File pickers (`<input type=file>`) and saving (a download link) run in the page, because only a page can show them. |
| Overlay | `thunderbird/tb.js`, `tb.css` | Hides the desktop-only settings (start at login, tray, open folders), adds where the data is kept, Settings → General's "Tag emails…" and "Birthday reminders…", the Invite people dialog, and the welcome page's **Import from your ReminderFox add-on**: an add-on can't search other profile folders, so it says where `reminderfox.ics` is (the profile's `reminderfox` folder; Help → Troubleshooting Information → Profile Folder → Open Folder) and **Choose the file…** opens the picker (picking `prefs.js` too brings the list names). |
| Shortcuts | `thunderbird/shortcuts.json` | `commands`: Alt+Shift+R open, and A, O, Q, K, J, B, I, X, D, S, L, Z, P, each forwarded to the page as that key. Letters avoid Thunderbird's menu access keys (F E V G M N T H). Tooltips read `commands.getAll()`. |
| Wording | `src/ui/i18n-dom.js` | When `document.documentElement.dataset.host === 'thunderbird'`, three texts read the Thunderbird way and the tooltips show the commands as set. |

`meta().host` is `thunderbird` (`meta().platform` the operating system). The bridge adds `window.rf.openEmail(messageId)`; its presence shows ✉ Open email in the editor and the right-click menu.

## Email features (Thunderbird only)

| Feature | APIs |
| --- | --- |
| Add reminder… / Add list item… on an email or selected text, in a ReminderFoxAgain submenu | `menus` (`message_list`, `selection`), `messages.getFull`; `src/host/maildate.js` finds the first date to come, the time and the place (quoted replies left out; relative words from the sent date) |
| Open email | The Message-ID in `X-REMINDERFOX-MESSAGEID` (as the original add-on), `messages.query({headerMessageId})`, `messageDisplay.open` |
| Remind me after sending (Send++) | `compose_action` of `type: menu` with radio items (`compose_action_menu`): No reminder, Add a reminder after sending, If nobody replies: in 1, 2, 3, 7 or 14 days; each window has its own choice, set right in `menus.onShown`; `compose.onAfterSend` (0.9.10) |
| Remind me if nobody replies (0.9.10) | After sending, `mail:waitFor` makes an all-day reminder "Waiting for a reply: <subject>" with an alarm at 9:00 and a notification; on an email of the person's own in the message list, **Remind me if nobody replies…** opens the editor (`mail:wait`, three days after it was sent). Every new email in any folder goes to `mail:answer`: `isAnswer()` takes one whose In-Reply-To or References name the email, or, when it names none, one with "Re:", the same subject and an author it was sent to; never the person's own or automatic ones. The item is then done and no step of Undo. Before its alarm rings, `findReply` searches with `messages.query` (45 s after the start at the earliest; after 90 s it rings anyway). |
| Suggestions from new email (0.9.10) | `messages.onNewMailReceived` in the inbox → `mail:suggest` (not junk, the person's own, or older than three days). Calendar files: only new events ahead; then booking details; then `suggestionOf()` of `src/host/suggest.js` unless the headers say mailing list or automatic. Rules: every date ahead with the sentence around it, words for pay, expire, ask and meet in English and the app's language, and "by" words beside the date; a lone weekday needs a time or "by". Kept in `state.json` (`suggestions`, 30 at most, until their day is over; `suggested`, the last 500 Message-IDs); nothing the person has already. The line `#tbSugBar` above the list opens the cards (`#tbSuggest`: kind, sender, title, when, place, the quoted words, alarms; Add, Edit…, Ignore, Undo, Ignore all). Alarms: pay 2 days before and on the day, deadline the day before and on the day, expiry 2 weeks and 2 days before, all at 9:00 and until completed; an appointment the usual alarm or an hour. `settings.tbSuggest`, on at first. |
| Tags | `messages.tags.create` (orange "ReminderFoxAgain"), `messages.update`; removed when the item is done or deleted |
| Send by email…, Invite people… | `compose.beginNew` with the item as text and an `.ics` (`METHOD:REQUEST`, ORGANIZER from `accounts`/`identities`, ATTENDEEs; `Store.invite`); `messages.onNewMailReceived` reads `METHOD:REPLY` and records PARTSTAT by UID. A repeating meeting is in the computer's time zone, which the file describes, so it keeps its time of day after a clock change; the dates deleted, listed or changed one by one go along (each changed one with ORGANIZER, ATTENDEE, SEQUENCE and DTSTAMP), and the repeat's UNTIL is in UTC. A single meeting is in UTC (0.9.7) |
| Birthdays | `addressBooks.contacts`, the vCard BDAY → yearly items in the Birthday category, followed on change. When the address books can't be read, or give no contact at all, none is removed (0.9.6) |
| Calendar files in emails (0.9.9) | "Add reminder…" on an email with a text/calendar part or .ics attachment (REQUEST, PUBLISH, CANCEL or no method) emits `ui:found` instead of `ui:new`: `src/host/invites.js` compares each event with the item of the same UID (new, changed, same, older, cancelled, one date cancelled) and the page shows it (`#tbFound`); `mail:take` does what was picked. The organizer's fields are taken over, the person's alarms, categories, star and ticks stay; `X-REMINDERFOXAGAIN-INVITE` keeps which version it is. New mail that changes or cancels an item only shows a notification whose click opens that window. |
| Booking details (0.9.9) | JSON-LD and microdata (schema.org) in the HTML part, read in the background page without running or loading anything; `src/host/bookings.js` makes flights, trains, buses, hotels, restaurants, rental cars, events, deliveries and bills of them. One fills the editor in, several are picked from. A time given for another place is turned into this computer's, with the time there in the notes. |
| Weekday check (0.9.9) | `findDate` gives `weekday: {said, other}` when the weekday written with the date isn't the date's; the editor says it (`#edWkNote`) with a button for the nearest date that fits. |
| Import this calendar… (.ics link), subscriptions | `permissions.request({origins:[<that origin>/*]})` (optional_permissions `*://*/*`), then `fetch` (30 seconds and 10 MB at most); webcal:// as https:// |

Permissions: `storage`, `unlimitedStorage`, `notifications`, `menus`, `tabs`, `idle`, `messagesRead`, `messagesTags`,
`messagesUpdate`, `compose`, `addressBooks`, `accountsRead`. Never send a message without the user: every one opens in
a compose window.

## Build (`build-thunderbird.sh`, `thunderbird/build.js`)

1. Run the unit tests (seven time zones as the desktop build).
2. Bundle the core, the store, `zones.js`, `startup.js`, `alarmlist.js`, `subscriptions.js`, `undo.js`, `settingsfile.js`, `maildate.js`, `invites.js`, `bookings.js`, `suggest.js`, ical.js and the locales into `host.js`.
3. Copy `src/ui` into the add-on with `bridge.js`, `tb.js` and `tb.css` added to each page.
4. Write `manifest.json` (version from `package.json`) and zip `dist/release-thunderbird/ReminderFoxAgain-<ver>-thunderbird.xpi`
   with sorted entries and fixed dates (`SOURCE_DATE_EPOCH=1767225600`), so two builds give the same file.

## Tests

- **Unit:** `test/host-core.test.js` and `test/reliability.test.js` run the core with the in-memory adapter of
  `test/fake-host.js`, whose clock the test moves and whose storage can refuse; `test/maildate.test.js` the date, time and
  place finder; `test/other-programs.test.js` the invitations sent, `test/mailcal.test.js` those received and the booking details; `test/suggest.test.js` and `test/mail-suggest.test.js` suggestions and answers. All are in `npm test`.
- **UI:** `thunderbird/test/e2e.sh` serves the built add-on, opens its background page in Chromium with
  `mock-browser.js` (storage, tabs, windows, browserAction, menus, notifications, commands, permissions, messages and
  tags, compose, addressBooks, accounts), clicks the toolbar button, and runs the desktop's `tools/ui/*.js` scripts in
  the tab and the alarm window, plus `tb-smoke.js`, `tb-welcome.js`, `tb-close.js`, `tb-mail.js` and `tb-suggest.js` for what the add-on does its own way. Last line:
  `0 problem(s)` (about 1,335 checks). Thunderbird has Firefox's engine, so run them there too:
  `RF_FIREFOX=/path/to/firefox` (0.9.7, with `puppeteer-core`).
- **Lint:** `web-ext lint -s dist/thunderbird`: 0 errors. Its warnings name only Thunderbird-only APIs and permissions (since 0.9.4 the pages use `RF.setHTML` instead of `innerHTML`).
- **Real Thunderbird:** install the .xpi (Add-ons and Themes → ⚙ → Install Add-on From File…) or load
  `dist/thunderbird/manifest.json` as a temporary add-on, and check the shortcuts, the welcome import, alarms and the
  email features with real mail.

## Deliverables

`ReminderFoxAgain-<ver>-thunderbird.xpi`, `SHA256SUMS`, and a README that says: install from file (Thunderbird asks to
confirm, since it isn't signed by addons.thunderbird.net), update by installing the newer .xpi, remove from Add-ons and
Themes (back up first: the data is in the add-on's storage).
