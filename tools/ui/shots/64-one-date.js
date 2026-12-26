// one date of a repeating reminder, with two alarms
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const uid = await window.rf.save({ kind: 'event', summary: 'Piano lesson', date: '2026-09-02', time: '17:00', endTime: '17:45', allDay: false, location: 'Music school', categories: ['Family'], repeat: { freq: 'WEEKLY', interval: 1, byday: ['WE'], end: 'never' }, alarms: [{ minutes: 1440 }, { minutes: 30 }] });
const d = new Date(); d.setDate(d.getDate() + ((3 - d.getDay() + 7) % 7 || 7)); d.setHours(17, 0, 0, 0);
await window.__rf.openEditor({ uid, start: d.getTime() }); await sleep(500);
