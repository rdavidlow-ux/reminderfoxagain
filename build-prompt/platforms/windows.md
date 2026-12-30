# Platform: Windows 11 (x64)

The reference source **is** the Windows build. Reproduce it: same stack, same installer, same release files. Work in a
Linux shell. Everything is testable there except launching the final `.exe` (the installer is tested with PowerShell 7
on Linux).

## Stack

Node.js 22, Electron **44.13.3**, `ical.js` **2.2.1** (only runtime dependency), `@electron/packager` **20.3.1**. Pin
exact versions; commit `package-lock.json`. Plain HTML/CSS/JS, no framework. `package.json` as in the reference
(`name reminderfoxagain`, `productName ReminderFoxAgain`, `version 0.9.9`, `main src/main.js`) including its `package`
script.

## Host specifics

- `app.setAppUserModelId('org.reminderfoxagain.desktop')`, single-instance lock, `autoplay-policy=no-user-gesture-required`.
- Data in `%APPDATA%\ReminderFoxAgain` (`app.setPath('userData', …)` unless `RF_DATA_DIR`).
- No connection by itself: `session.defaultSession.setSpellCheckerLanguages([])` first thing in `whenReady` cancels the
  spelling dictionary that Electron otherwise fetches from Google at every start (0.9.6, all desktop targets).
- The time zone can change while the app runs, but Node reads it only at the start: `delete process.env.TZ` with every
  alarm check makes it look again, then `checkZone()` (0.9.6, all desktop targets).
- ReminderFox add-on files (`rf:findOld`): `<profile>\reminderfox\reminderfox.ics` under the Firefox, Thunderbird, SeaMonkey,
  Waterfox and Pale Moon profile folders in `%APPDATA%`.
- Main window 1180×760 (min 820×540). Alarm window 500×360, frameless, always on top, bottom-right of the work area,
  `showInactive` + `flashFrame`. Pop-up 360×380 in the chosen corner.
- Tray `assets/tray.png`. The badge uses the tray image plus a taskbar overlay icon (`setOverlayIcon`).
- Start with Windows: `app.setLoginItemSettings({openAtLogin, args:['--hidden'], name:'org.reminderfoxagain.desktop'})`,
  and switch off the old run ids `org.remindmeagainfox.desktop`, `org.rfox.desktop`, `org.reminderfox.desktop`.
- `meta().platform = 'windows'`.

## Installer (per user, no admin; Windows PowerShell 5.1 syntax, also runs in pwsh 7 on Linux)

Exactly as `reference/source/installer/`:

- `Install or Update ReminderFoxAgain.bat` runs `ReminderFoxAgain-Setup.ps1`, a template filled by
  `installer/fill-setup.sh` (version, runtime version, hashes, part count).
- It verifies the `.asar`. For the runtime it uses the installed one if the Electron version matches, else the
  `…-runtime-<ver>.partN.bin` files (joined, SHA-256 checked, unzipped). From 0.7.0 an installed runtime without
  `locales\de.pak` (from 0.6.x, which kept only en-US, en-GB and fr) is replaced when the parts are present; without the
  parts it is kept, with the note "Note: the installed runtime has date pickers in English only…". An installed
  runtime of another Electron version with no parts at hand stops the update with "This update comes with a new
  runtime (Electron <ver>; the installed one is <old>). Put the runtime parts … next to this script. Nothing was
  changed…" (0.9.5.1).
- It stages `Programs\ReminderFoxAgain.new` and swaps it in with rollback, and creates the shortcuts and the HKCU Uninstall key. It writes `Uninstall ReminderFoxAgain.ps1`,
  which keeps the data unless the user types YES.

## Build (`build.sh`)

1. Unit tests in seven time zones.
2. `npm run package` (win32 x64, asar, ignores tests/docs/installer).
3. Keep only the en-US and en-GB Chromium locales plus those in `CHROMIUM_LOCALES` in `src/main.js` (30 files), so date pickers follow the chosen language.
4. Copy `app.asar` → `ReminderFoxAgain-app-0.9.9.asar`.
5. Runtime zip: `touch` everything to 2026-01-01 UTC, `zip -X -9 -D` from a sorted list, split into 28 MiB parts.
6. Fill the setup template (CRLF) and the .bat (CRLF).

Two builds in a row must give identical SHA-256 for every release file.

## Checks

`npm test` in 7 zones · `tools/e2e.sh` (about 1,135 lines, no WRONG/ERROR; six of its runs in German, French as the system language, a pick in Settings, and Arabic; four in the alarm window) ·
`tools/test-setup.sh` 22/22 · `tools/shots.sh` vs `reference/screenshots/` · two identical builds.

## Deliverables

`dist/release/`: `Install or Update ReminderFoxAgain.bat`, `ReminderFoxAgain-Setup.ps1`,
`ReminderFoxAgain-app-0.9.9.asar`, `ReminderFoxAgain-runtime-0.9.9.part1.bin … part6.bin`; a source zip (no
`node_modules`, no `dist`); the screenshots. Updating with the same runtime needs only the .bat, .ps1 and .asar: 0.9.7, 0.9.8 and 0.9.9 have
the one of 0.9.6 (Electron 44.13.3). Updating from 0.9.5.2 or earlier needs the parts too.
