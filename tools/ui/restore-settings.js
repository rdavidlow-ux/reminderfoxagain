// E2E (0.9.8): "Back up now" also holds the settings, empty lists and saved filters; restoring asks whether to bring
// them back
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx;
const answer = async (label) => { const b = [...document.querySelectorAll('#cfFoot button')].find((x) => x.textContent === label); if (b) b.click(); else console.log(`E2E no button "${label}" WRONG`); await sleep(1200); };
const now = async () => { const m = await window.rf.meta(); return `${m.settings.theme || 'default'}, ${m.todoLists.includes('Gift ideas')}, ${(m.settings.views || []).map((v) => v.name).join('+') || 'no filters'}`; };
try {
  await R.setSetting({ theme: 'ocean', lists: ['Gift ideas'], views: [{ name: 'Work', criteria: [{ field: 'categories', value: 'Work' }], date: null, includeTodos: false }] });
  const file = await window.rf.backupNow(false);
  const name = String(file).split(/[\\/]/).pop();
  const pick = async () => { await X.openRestore(); await sleep(500); const tr = [...document.querySelectorAll('#rsList tr[data-i]')].find((x) => x.textContent.includes(name)); tr.click(); await sleep(200); return [...document.querySelectorAll('#rsList tr[data-i]')].find((x) => x.textContent.includes(name)); };
  await R.setSetting({ theme: 'dark', lists: [], views: [] });
  const added = await window.rf.save({ kind: 'event', summary: 'Added later', date: '2027-02-01', allDay: true });
  let tr = await pick();
  check('the list of backups says it holds the settings', /, settings/.test(tr.textContent), true);
  $('rsGo').click(); await sleep(400);
  check('it asks, ticked at first', $('rsSettings') && $('rsSettings').checked, true);
  $('rsSettings').click(); await answer('Restore'); await answer('OK');
  check('not ticked: only the reminders', `${await window.rf.get(added) == null} ${await now()}`, 'true dark, false, no filters');
  await pick(); $('rsGo').click(); await sleep(400); await answer('Restore'); await answer('OK');
  check('ticked: the settings too', await now(), 'ocean, true, Work');
  check('the window shows them', `${document.documentElement.dataset.theme} ${[...$('remFilter').options].some((o) => o.textContent === 'Work')}`, 'ocean true');
  // a daily backup has none: no such question
  const daily = (await window.rf.backupList()).find((b) => /^reminders-/.test(b.name));
  if (daily) { await X.openRestore(); await sleep(400); [...document.querySelectorAll('#rsList tr[data-i]')].find((x) => x.textContent.includes(daily.name)).click(); await sleep(150); $('rsGo').click(); await sleep(400); check('a daily backup: no such question', !!$('rsSettings') && $('confirm').contains($('rsSettings')), false); await answer('Cancel'); $('restoreDlg').close(); }
  await R.setSetting({ theme: '', lists: [], views: [] });
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
