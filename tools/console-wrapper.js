'use strict';
// Starts the app and prints renderer console lines that start with "E2E" (for tools/e2e.sh).
//   electron tools/console-wrapper.js [--no-sandbox ...]
// A page that says "FILES block" gets data files that can't be written (a folder stands where the new file is written
// first), and "FILES free" makes them writable again (tools/ui/files-refused.js). "KEY Escape" presses that key for real:
// a key event made in the page doesn't close a dialog (tools/ui/typed-text.js). "QUIT window" closes the window as its ✕
// does, "QUIT app" quits as the system asks an app to (tools/ui/quit-typed.js). "SAVE list.pdf" answers the next save
// window with that file in the data folder, and nothing is sent to a printer (tools/ui/print.js); "OUTSIDE {from, to}"
// changes a text in reminders.ics as another program would, "OUTSIDE remove" removes it (tools/ui/outside.js).
const { app, BrowserWindow, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
function files(what) {
  for (const f of ['reminders.ics.tmp', 'state.json.tmp']) {
    const p = path.join(process.env.RF_DATA_DIR, f);
    if (what === 'block') { fs.rmSync(p, { force: true }); fs.mkdirSync(p, { recursive: true }); } else fs.rmSync(p, { recursive: true, force: true });
  }
}
const inData = (f) => path.join(process.env.RF_DATA_DIR, f);
function outside(what) {
  const f = inData('reminders.ics');
  if (what === 'remove') { fs.rmSync(f); return; }
  const { from, to } = JSON.parse(what); const text = fs.readFileSync(f, 'utf8');
  if (!text.includes(from)) process.stdout.write(`E2E ERROR not in the file: ${from}\n`);
  fs.writeFileSync(f, text.replace(from, to));
}
app.on('web-contents-created', (e, wc) => {
  wc.print = (o, cb) => setTimeout(() => cb(true), 100);
  wc.on('console-message', (ev, level, message) => {
    const msg = ev && typeof ev.message === 'string' ? ev.message : message;
    if (typeof msg === 'string' && msg.startsWith('E2E')) process.stdout.write(msg + '\n');
    if (typeof msg === 'string' && msg.startsWith('FILES ')) files(msg.slice(6));
    if (typeof msg === 'string' && msg.startsWith('SAVE ')) { const real = dialog.showSaveDialog; dialog.showSaveDialog = async () => { dialog.showSaveDialog = real; return { canceled: false, filePath: inData(msg.slice(5)) }; }; }
    if (typeof msg === 'string' && msg.startsWith('OUTSIDE ')) outside(msg.slice(8));
    if (msg === 'QUIT window') BrowserWindow.fromWebContents(wc).close();
    if (msg === 'QUIT app') app.quit();
    if (typeof msg === 'string' && msg.startsWith('KEY ')) { wc.focus(); const k = msg.slice(4); for (const type of k === 'Enter' ? ['keyDown', 'char', 'keyUp'] : ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: k }); }
  });
});
require('../src/main.js');
