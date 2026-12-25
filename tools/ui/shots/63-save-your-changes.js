const sleep = (t) => new Promise((r) => setTimeout(r, t)); const $ = (id) => document.getElementById(id);
const it = (await window.rf.all()).find((d) => /^Dentist/.test(d.summary));
await window.__rf.openEditor({ uid: it.uid }); await sleep(300);
$('edNotes').focus(); $('edNotes').value = 'Ask about the night guard'; $('edNotes').dispatchEvent(new Event('input', { bubbles: true }));
console.log('KEY Escape'); await sleep(900);
