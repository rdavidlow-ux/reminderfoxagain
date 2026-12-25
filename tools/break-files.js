#!/usr/bin/env node
// Damages a sample data folder, for the UI checks of what the app does then (tools/ui/files-*.js).
//   node tools/break-files.js <dataDir> damaged|lost|missed
// damaged = the reminders and the settings files are cut off; backups/ has a good copy of each
// lost    = the reminders file is all zeros, as a power cut can leave it, and there is no backup
// missed  = nothing damaged: the app was closed for five days, with a reminder due in between and one due every day
'use strict';
const path = require('path');
const fs = require('fs');
const { Store } = require(path.join(__dirname, '..', 'src', 'core', 'store'));

const [dir, how] = process.argv.slice(2);
const at = (...p) => path.join(dir, ...p);
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const reminders = fs.readFileSync(at('reminders.ics'), 'utf8');
if (how === 'damaged') {
  fs.mkdirSync(at('backups'), { recursive: true });
  const yesterday = daysAgo(1);
  const copy = (name, text) => { fs.writeFileSync(at('backups', name), text); fs.utimesSync(at('backups', name), yesterday, yesterday); };
  copy(`reminders-${key(yesterday)}.ics`, reminders);
  copy(`state-${key(yesterday)}.json`, JSON.stringify({ settings: { welcomeDone: true, themeVersion: 2, theme: 'ocean', lists: ['Films to see'] } }, null, 2));
  fs.writeFileSync(at('reminders.ics'), reminders.slice(0, Math.floor(reminders.length / 3)));
  fs.writeFileSync(at('state.json'), '{ "settings": { "welcomeDone": tr');
} else if (how === 'lost') {
  fs.writeFileSync(at('reminders.ics'), '\0'.repeat(reminders.length));
} else if (how === 'missed') {
  const s = new Store('');
  s.upsert({ kind: 'event', summary: 'Pills', date: key(daysAgo(30)), time: '00:01', alarm: { minutes: 0 }, repeat: { freq: 'DAILY', interval: 1, end: 'never' } });
  s.upsert({ kind: 'event', summary: 'Pay the rent', date: key(daysAgo(3)), time: '17:00', alarm: { minutes: 0 } });
  fs.writeFileSync(at('reminders.ics'), s.toString());
  fs.writeFileSync(at('state.json'), JSON.stringify({ settings: { welcomeDone: true, themeVersion: 2 }, keyFormat: 2, waiting: {}, lastCheck: daysAgo(5).getTime() }));
} else { console.error('usage: node tools/break-files.js <dataDir> damaged|lost|missed'); process.exit(1); }
