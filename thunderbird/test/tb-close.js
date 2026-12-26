// E2E (0.9.8): something typed that isn't saved yet, for the runner, which then closes the tab (run.js: tabCloses)
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const $ = (id) => document.getElementById(id);
await window.__rf.openEditor({ kind: 'event' }); await sleep(400);
console.log('KEY D'); await sleep(300); // a letter typed for real: a page nobody has touched may not ask
$('edSummary').value = 'Dentist'; $('edSummary').dispatchEvent(new Event('input', { bubbles: true }));
