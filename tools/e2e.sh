#!/usr/bin/env bash
# UI checks: runs each script in tools/ui/ against fresh sample data and prints its E2E lines.
# Every line shows the value found and the expected one; a mismatch is marked WRONG.
set -uo pipefail
cd "$(dirname "$0")/.."
TMP="$(mktemp -d)"
# a made-up calendar to subscribe to (tools/ui/subscriptions.js)
node tools/sample-calendar.js serve 8765 & CAL_PID=$!
trap 'kill $CAL_PID 2>/dev/null; rm -rf "$TMP"' EXIT
run() { # name sample mainScript [alarmScript]   (env SIZE=WxH fixes the window size)
  [ -n "${ONLY:-}" ] && [[ " $ONLY " != *" $1 "* ]] && return 0   # ONLY="lists archive" runs just those
  local dir="$TMP/${KEEP:-$1}"   # KEEP=<earlier run> runs again on that run's data and settings
  if [ -z "${KEEP:-}" ]; then rm -rf "$dir"; node tools/sample-data.js "$dir" "$2" >/dev/null; fi
  cp test/reminderfox-addon-sample.ics "$dir/addon-sample.ics"
  [ -n "${ARCHIVE:-}" ] && cp "$ARCHIVE" "$dir/archive.ics"   # an archive.ics left by an earlier version
  [ -n "${BREAK:-}" ] && node tools/break-files.js "$dir" "$BREAK"   # damaged files, or alarms missed for days
  mkdir -p "$dir/addon-profile/reminderfox"   # an add-on profile: its file plus the prefs.js with its list names
  cp test/reminderfox-addon-full.ics "$dir/addon-profile/reminderfox/reminderfox.ics"; cp test/reminderfox-addon-prefs.js "$dir/addon-profile/prefs.js"
  echo "== $1"
  RF_WINDOW_SIZE="${SIZE:-}" XDG_CONFIG_HOME="$TMP/profile-${KEEP:-$1}" RF_DATA_DIR="$dir" RF_SCREENSHOT="$TMP/$1.png" RF_SCRIPT="$(pwd)/tools/ui/$3" RF_ALARM_SCRIPT="${4:+$(pwd)/tools/ui/$4}" \
    timeout 120 xvfb-run -a -s "-screen 0 1400x900x24" ./node_modules/.bin/electron tools/console-wrapper.js --no-sandbox --disable-gpu \
    > "$TMP/$1.log" 2>/dev/null
  if grep -q '^E2E' "$TMP/$1.log"; then grep '^E2E' "$TMP/$1.log"; else echo "E2E ERROR no output from $1"; fi
}
run editor-and-todos basic editor-and-todos.js
run history bills history.js
run positions bills positions.js
run snooze basic snooze.js
run alarm-snooze basic none.js alarm-snooze.js
run alarm-continuous basic none.js alarm-continuous.js
run themes basic themes.js
run addon-compat basic addon-compat.js
ARCHIVE=test/archive-sample.ics run archive-to-list basic archive-to-list.js
run past-repeats basic past-repeats.js
run upcoming-import basic upcoming-import.js
run todo-remind basic todo-remind.js
run lists-views basic lists-views.js
run lists basic lists.js
run alarms-data basic alarms-data.js
run alarms-view basic alarms-view.js
run month-scroll basic month-scroll.js
run day-week bills day-week.js
run archive-list basic archive-list.js
run subscriptions basic subscriptions.js
run item-colours basic item-colours.js
run safe-html basic safe-html.js
run injection basic injection.js
run keep-place bills keep-place.js
run repeat-choices basic repeat-choices.js
run after-done basic after-done.js
run shortcuts basic shortcuts.js
run import-month basic import-month.js
run view-options basic view-options.js
run place-themes bills place-themes.js
run long-events basic long-events.js
run typed-text basic typed-text.js
run names basic names.js
run one-date basic one-date.js
run several-alarms basic several-alarms.js
run undo basic undo.js
run restore-settings basic restore-settings.js
run sub-alarms basic sub-alarms.js alarm-sub.js
RF_LANG=de run own-names basic own-names.js
run menu-keys basic menu-keys.js
run print basic print.js
run outside basic outside.js
run quit-typed basic quit-typed.js
[ -d "$TMP/quit-typed" ] && echo "E2E quitting: what was typed is saved: $(grep -c 'DESCRIPTION:Bring the referral' "$TMP/quit-typed/reminders.ics") (expected 1)$(grep -q 'DESCRIPTION:Bring the referral' "$TMP/quit-typed/reminders.ics" || echo '  WRONG')" | tee "$TMP/quit-saved.log"
# files that are damaged or can't be written or read, and alarms missed while the app was closed (0.9.6)
BREAK=damaged run files-damaged basic files-damaged.js
BREAK=lost run files-lost basic files-lost.js
run files-refused basic files-refused.js
BREAK=missed run alarm-missed basic none.js alarm-missed.js
if [ -z "${ONLY:-}" ] || [[ " $ONLY " == *" files-locked "* ]]; then
echo "== files-locked"   # a folder stands in for a file another program holds: asked twice, then the app quits; nothing is changed
d="$TMP/files-locked"; node tools/sample-data.js "$d" basic >/dev/null; mv "$d/reminders.ics" "$TMP/kept.ics"; mkdir "$d/reminders.ics"; cp "$d/state.json" "$TMP/kept.json"
XDG_CONFIG_HOME="$TMP/profile-locked" RF_DATA_DIR="$d" RF_ASK=1,0 RF_OPEN_WAIT=20 timeout 60 xvfb-run -a ./node_modules/.bin/electron . --no-sandbox --disable-gpu 2>/dev/null | grep '^RF_ASKED' > "$TMP/asked.txt"
node -e '
const fs = require("fs"); const [asked, a, b, dir] = process.argv.slice(1);
const chk = (n, g, w) => console.log(`E2E locked file: ${n}: ${g} (expected ${w})${String(g) === String(w) ? "" : "  WRONG"}`);
const q = fs.readFileSync(asked, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l.slice(9)));
chk("the app asks, and asks again", q.length, 2);
chk("what it says", (q[0] || []).join(" ").replace(/\(.*/, "").trim(), "ReminderFoxAgain can\u0027t open your reminders Another program may be using the file, such as a virus scanner or a backup. Nothing has been changed.");
chk("the settings are as they were", fs.readFileSync(a, "utf8") === fs.readFileSync(b, "utf8"), true);
chk("nothing new in the folder", fs.readdirSync(dir).sort().join(" "), "reminders.ics state.json");
' "$TMP/asked.txt" "$TMP/kept.json" "$d/state.json" "$d" | tee "$TMP/files-locked.log"
fi
if [ -z "${ONLY:-}" ] || [[ " $ONLY " == *" no-connections "* ]]; then
echo "== no-connections"   # started and used without a calendar subscription, the app contacts no address (0.9.6)
d="$TMP/no-connections"; node tools/sample-data.js "$d" basic >/dev/null
XDG_CONFIG_HOME="$TMP/profile-net" RF_DATA_DIR="$d" RF_SCREENSHOT="$TMP/net.png" RF_SCRIPT="$(pwd)/tools/ui/none.js" timeout 60 xvfb-run -a ./node_modules/.bin/electron tools/console-wrapper.js --no-sandbox --disable-gpu "--log-net-log=$TMP/net.json" >/dev/null 2>&1
node -e '
const t = require("fs").readFileSync(process.argv[1], "utf8"); const found = [...new Set(t.match(/https?:\/\/[^"\\ ]+/g) || [])].join(" ") || "none";
console.log(`E2E addresses the app contacts by itself: ${found} (expected none)${found === "none" && t.length > 1000 ? "" : "  WRONG"}`);
' "$TMP/net.json" | tee "$TMP/no-connections.log"
fi
# languages: chosen for the run, taken from the system locale, picked in Settings (used from the next start), right-to-left
RF_LANG=de run i18n-de basic i18n.js
LANG=fr_FR.UTF-8 LC_ALL=fr_FR.UTF-8 LANGUAGE=fr run i18n-system-fr basic i18n.js
run i18n-pick basic i18n-pick.js
KEEP=i18n-pick run i18n-picked basic i18n.js
RF_LANG=ar run i18n-ar basic i18n.js
# platforms (0.9.0): the wording and shortcuts for macOS and Linux, a GNOME desktop without tray icons, start at login
RF_FAKE_PLATFORM=win32 run platform-windows basic platform.js
RF_FAKE_PLATFORM=darwin run platform-macos basic platform.js
RF_FAKE_PLATFORM=darwin RF_LANG=de run platform-macos-de basic platform.js
RF_FAKE_PLATFORM=linux RF_TEST_AUTOSTART=1 run platform-linux basic platform.js
if [ -z "${ONLY:-}" ] || [[ " $ONLY " == *" platform-linux "* ]]; then
f="$TMP/profile-platform-linux/autostart/reminderfoxagain.desktop"
echo "E2E Linux: autostart entry written: $([ -f "$f" ] && grep -c -e '^Exec="reminderfoxagain" --hidden$' -e '^X-GNOME-Autostart-enabled=true$' "$f" || echo 0) (expected 2)$([ -f "$f" ] && [ "$(grep -c -e '^Exec="reminderfoxagain" --hidden$' -e '^X-GNOME-Autostart-enabled=true$' "$f")" = 2 ] || echo '  WRONG')" | tee "$TMP/autostart.log"
fi
RF_FAKE_PLATFORM=linux RF_FAKE_TRAYLESS=1 run platform-linux-trayless basic platform.js
# the macOS application menu: labels and shortcuts (RF_PRINT_MENU prints it and the app quits)
menu() { RF_FAKE_PLATFORM=darwin RF_PRINT_MENU=1 RF_LANG="$1" XDG_CONFIG_HOME="$TMP/menu-$1" RF_DATA_DIR="$TMP/menu-$1/data" timeout 60 xvfb-run -a ./node_modules/.bin/electron . --no-sandbox --disable-gpu 2>/dev/null | sed -n 's/^RF_MENU //p'; }
menu en > "$TMP/menu-en.json"; menu de > "$TMP/menu-de.json"
node -e '
const [en, de] = process.argv.slice(1).map((f) => JSON.parse(require("fs").readFileSync(f, "utf8")));
const chk = (n, g, w) => console.log(`E2E macOS menu: ${n}: ${g} (expected ${w})${String(g) === String(w) ? "" : "  WRONG"}`);
const acc = (m) => m.flatMap((t) => (t.submenu || []).filter((i) => i.accelerator).map((i) => i.accelerator)).join(" ");
chk("menus", en.map((t) => t.label).join(","), "ReminderFoxAgain,File,Edit,View,Window");
chk("shortcuts", acc(en), "Command+, Command+Q Alt+Shift+A Alt+Shift+O Alt+Shift+Q Alt+Shift+I Alt+Shift+X Alt+Shift+P Alt+Shift+B Alt+Shift+J Alt+Shift+K Alt+Shift+L");
chk("Edit is the standard menu (copy, paste, undo)", en[2].role, "editMenu");
chk("German menus", de.map((t) => t.label).join(","), "ReminderFoxAgain,Ablage,Bearbeiten,Ansicht,Fenster");
chk("German: same shortcuts", acc(de), acc(en));
' "$TMP/menu-en.json" "$TMP/menu-de.json" | tee "$TMP/menu.log"
for w in 820 990 1180; do   # 820: the smallest the window can be
  SIZE=${w}x760 run "layout-$w-bills" bills layout.js
  SIZE=${w}x760 run "layout-$w-basic" basic layout.js
done
# the longest header wording (German, Ukrainian) at the smallest window
RF_LANG=de SIZE=820x760 run layout-820-de basic layout.js
RF_LANG=uk-UA SIZE=820x760 run layout-820-uk basic layout.js
RF_LANG=uk-UA SIZE=981x760 run layout-981-uk basic layout.js   # just wide enough for the full name and the calendar panel
echo "== done: $(grep -h '^E2E' "$TMP"/*.log | grep -c -E 'WRONG|ERROR') problem(s)"
