// a repeat on the last day of the month
const sleep = (t) => new Promise((r) => setTimeout(r, t));
await window.__rf.openEditor({ kind: 'event', date: '2027-01-31', prefill: { summary: 'Pay the rent' } }); await sleep(400);
const f = document.getElementById('edFreq'); f.value = 'MORE'; f.dispatchEvent(new Event('change', { bubbles: true }));
document.getElementById('edUnitSel').value = 'MONTHLY'; document.getElementById('edUnitSel').dispatchEvent(new Event('change', { bubbles: true }));
await sleep(300);
