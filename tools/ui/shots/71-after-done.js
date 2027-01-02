// repeats counted from the day it's done (0.9.10)
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const set = (id, v, ev = 'change') => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); };
const uid = await window.rf.save({ kind: 'event', summary: 'Change the furnace filter', date: window.RF.dayKey(new Date()), allDay: true, repeatAfter: { freq: 'MONTHLY', interval: 3 }, untilDone: true, alarms: [{ minutes: -540 }] });
await window.rf.complete(uid, true); await sleep(600);
for (const t of document.querySelectorAll('.toast')) t.classList.add('hidden');
await window.__rf.openEditor({ uid }); await sleep(500);
