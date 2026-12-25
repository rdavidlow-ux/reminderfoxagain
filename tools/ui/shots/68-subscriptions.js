// calendar subscriptions, one of them with alarms
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const one = (id, name, url, color, more) => ({ id, name, url, color, refreshHours: 24, showList: true, showMonth: true, autoDone: false, alarm: null, updated: Date.now() - 3600000, error: '', count: 12, ...more });
await window.rf.setSettings({ subscriptions: [one('s1', 'Holidays', 'https://calendars.example.com/holidays.ics', '#2e7d32', { autoDone: true }), one('s2', 'Chess club', 'https://club.example.com/evenings.ics', '#1565c0', { alarm: 60, count: 38 })] });
await sleep(600); window.__rfx.openSubscriptions(); await sleep(500);
