// E2E: after files-closed.js, the page loads afresh by itself and everything is there.
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const m = await window.rf.meta();
check('opened: the reminders are there', `${m.count} ${m.closed} ${m.loadError}`, '17 false null');
check('opened: and shown', document.querySelectorAll('#listView tbody tr[data-key]').length > 100, true);
