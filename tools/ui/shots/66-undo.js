// a reminder was deleted: the message and the status bar have Undo
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const uid = (await window.rf.all()).find((d) => d.summary === 'Dentist' || d.kind === 'event').uid;
const p = window.__rf.S; void p;
await window.rf.remove(uid); await sleep(500);
window.__rf.toastUndo('Deleted'); await sleep(300);
