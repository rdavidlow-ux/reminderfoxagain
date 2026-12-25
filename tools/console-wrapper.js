'use strict';
// Starts the app and prints renderer console lines that start with "E2E" (for tools/e2e.sh).
//   electron tools/console-wrapper.js [--no-sandbox ...]
// A page that says "FILES block" gets data files that can't be written (a folder stands where the new file is written
// first), and "FILES free" makes them writable again (tools/ui/files-refused.js). "KEY Escape" presses that key for real:
// a key event made in the page doesn't close a dialog (tools/ui/typed-text.js). "QUIT window" closes the window as its ✕
// does, "QUIT app" quits as the system asks an app to (tools/ui/quit-typed.js).
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
function files(what) {
  for (const f of ['reminders.ics.tmp', 'state.json.tmp']) {
    const p = path.join(process.env.RF_DATA_DIR, f);
    if (what === 'block') { fs.rmSync(p, { force: true }); fs.mkdirSync(p, { recursive: true }); } else fs.rmSync(p, { recursive: true, force: true });
  }
}
app.on('web-contents-created', (e, wc) => {
  wc.on('console-message', (ev, level, message) => {
    const msg = ev && typeof ev.message === 'string' ? ev.message : message;
    if (typeof msg === 'string' && msg.startsWith('E2E')) process.stdout.write(msg + '\n');
    if (typeof msg === 'string' && msg.startsWith('FILES ')) files(msg.slice(6));
    if (msg === 'QUIT window') BrowserWindow.fromWebContents(wc).close();
    if (msg === 'QUIT app') app.quit();
    if (typeof msg === 'string' && msg.startsWith('KEY ')) { wc.focus(); for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: msg.slice(4) }); }
  });
});
require('../src/main.js');
