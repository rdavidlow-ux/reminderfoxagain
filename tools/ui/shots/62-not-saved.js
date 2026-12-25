console.log('FILES block'); await new Promise((r) => setTimeout(r, 700));
await window.rf.save({ kind: 'event', summary: 'Pick up the parcel', date: new Date(Date.now() + 86400000).toLocaleDateString('en-CA'), time: '10:00', alarm: null });
await new Promise((r) => setTimeout(r, 1500));
