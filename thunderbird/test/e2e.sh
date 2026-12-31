#!/usr/bin/env bash
# UI checks for the Thunderbird add-on: the built add-on (dist/thunderbird) in Chromium with a mock of
# Thunderbird's WebExtension API, running the desktop's tools/ui scripts plus its own (tb-smoke.js).
# Every line shows the value found and the expected one; WRONG or ERROR is a problem. Build first: ./build-thunderbird.sh
# RF_FIREFOX=/path/to/firefox runs them in that Firefox instead: it has the engine of Thunderbird (needs puppeteer-core).
set -uo pipefail
cd "$(dirname "$0")/../.."
LOG="$(mktemp)"; trap 'rm -f "$LOG"' EXIT
run() { echo "== $*"; timeout 180 node thunderbird/test/run.js "$@" 2>&1 | grep '^E2E' | tee -a "$LOG"; }
run tb-smoke.js
run tb-close.js
run --sample empty tb-welcome.js
run editor-and-todos.js
run --sample bills history.js
run --sample bills positions.js
run snooze.js
run --alarm alarm-snooze.js none.js
run --alarm alarm-continuous.js none.js
run themes.js
run addon-compat.js
run past-repeats.js
run upcoming-import.js
run todo-remind.js
run lists-views.js
run lists.js
run alarms-data.js
run alarms-view.js
run month-scroll.js
run --sample bills day-week.js
run archive-list.js
run subscriptions.js
run item-colours.js
run safe-html.js
run injection.js
run --sample bills keep-place.js
run repeat-choices.js
run after-done.js
run shortcuts.js
run import-month.js
run view-options.js
run --sample bills place-themes.js
run long-events.js
run typed-text.js
run names.js
run one-date.js
run several-alarms.js
run undo.js
run restore-settings.js
run menu-keys.js
run print.js
run tb-mail.js
run tb-suggest.js
run --alarm alarm-sub.js sub-alarms.js
run --lang de own-names.js
run --break damaged files-damaged.js
run --break lost files-lost.js
run files-refused.js
run --break closed files-closed.js,files-opened.js
run --break missed --alarm alarm-missed.js none.js
run --lang de i18n.js
run --lang de tb-suggest-de.js
run --lang ar i18n.js
for w in 820 990 1180; do run --size ${w}x760 --sample bills layout.js; run --size ${w}x760 layout.js; done
run --lang uk-UA --size 820x760 layout.js
echo "== done: $(grep -c '^E2E' "$LOG") checks, $(grep -c -E 'WRONG|ERROR' "$LOG") problem(s)"
