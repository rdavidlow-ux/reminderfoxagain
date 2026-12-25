// the question when one date of a repeating reminder was changed
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const uid = await window.rf.save({ kind: 'event', summary: 'Piano lesson', date: '2026-09-02', time: '17:00', endTime: '17:45', allDay: false, repeat: { freq: 'WEEKLY', interval: 1, byday: ['WE'], end: 'never' }, alarms: [{ minutes: 30 }] });
const d = new Date(); d.setDate(d.getDate() + ((3 - d.getDay() + 7) % 7 || 7)); d.setHours(17, 0, 0, 0);
await window.__rf.openEditor({ uid, start: d.getTime() }); await sleep(400);
document.getElementById('edTime').value = '18:00'; document.getElementById('edEndTime').value = '18:45';
document.getElementById('edSave').click(); await sleep(500);
