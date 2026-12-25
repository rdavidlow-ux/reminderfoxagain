// E2E (0.9.7): what was typed isn't lost. Escape, or another item opened from an alarm, the tray or an email, asks
// first when something typed isn't saved yet; without changes a window closes at once, and so does its Cancel button.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx; const T = RF.T;
const ed = $('editor'); const cf = $('confirm');
const press = async (k) => { console.log(`KEY ${k}`); await sleep(350); };
const clicked = () => press('F8'); // what is clicked here is clicked by the page: a real key stands in for the hand
const type = (el, text) => { el.focus(); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const answer = async (label) => { const b = [...document.querySelectorAll('#cfFoot button')].find((x) => x.textContent === T(label)); if (b) b.click(); else console.log(`E2E no button "${label}" WRONG`); await sleep(400); };
const open = (id) => { const d = typeof id === 'string' ? $(id) : id; return !!(d && d.open); };
const asks = () => (cf.open ? [...document.querySelectorAll('#cfFoot button')].map((b) => b.textContent).join(' / ') : 'no question');
const THREE = ['Keep editing', "Don't save", 'Save'].map((s) => T(s)).join(' / ');
const notes = async (uid) => (await window.rf.get(uid)).notes;
try {
  const add = (o) => window.rf.save({ kind: 'event', date: RF.dayKey(new Date()), allDay: false, time: '15:00', alarm: null, notes: '', ...o });
  const a = await add({ summary: 'Dentist' }); const b = await add({ summary: 'Piano lesson' });
  const c = await add({ summary: 'Exam', repeat: { freq: 'WEEKLY', interval: 1, byday: ['MO', 'TH'], end: 'never' }, alarm: { minutes: 15 }, categories: ['School'], important: true });
  const t = await window.rf.save({ kind: 'todo', summary: 'Hand in the form', date: RF.dayKey(new Date()), allDay: true, notes: '', remind: { start: 'before', days: 2, at: '08:00', every: 'day', afterDue: true } });
  await R.refresh(); await sleep(500);
  const edit = async (o) => { await R.openEditor(o); await sleep(350); };

  // nothing changed: Escape closes at once, for every kind of item
  for (const [name, o] of [['a new reminder', { kind: 'event' }], ['a new list item', { kind: 'todo' }], ['a reminder', { uid: a }], ['a repeating one', { uid: c }], ['a list item with a plan', { uid: t }],
    ['one started from an email', { kind: 'event', prefill: { summary: 'Lunch', time: '12:30', messageId: 'x@example.com' } }]]) {
    await edit(o); await sleep(200); await press('Escape');
    check(`Escape without changes closes ${name}`, `${open(ed)} ${asks()}`, 'false no question');
    if (cf.open) await answer("Don't save");
    if (ed.open) ed.close();
  }

  // typed something: Escape asks
  await edit({ uid: a }); type($('edNotes'), 'Bring the referral');
  await press('Escape');
  check('Escape with typed notes asks', `${open(ed)} ${asks()}`, `true ${THREE}`);
  await answer('Keep editing');
  check('Keep editing: the text is still there', `${open(ed)} ${$('edNotes').value}`, 'true Bring the referral');
  check('… and the cursor is back in it', document.activeElement && document.activeElement.id, 'edNotes');
  await press('Escape'); await press('Escape');
  check('Escape on the question keeps editing', `${open(ed)} ${asks()}`, 'true no question');
  await press('Escape'); await answer("Don't save");
  check("Don't save: closed, the item is as it was", `${open(ed)} [${await notes(a)}]`, 'false []');
  await edit({ uid: a }); type($('edNotes'), 'Bring the referral');
  await press('Escape'); await answer('Save');
  check('Save: closed and saved', `${open(ed)} [${await notes(a)}]`, 'false [Bring the referral]');
  await edit({ uid: a }); type($('edNotes'), 'x'); type($('edNotes'), 'Bring the referral');
  await press('Escape');
  check('typed and put back: no question', `${open(ed)} ${asks()}`, 'false no question');
  // Save that can't be done yet: the window says why and stays
  await edit({ uid: a }); type($('edSummary'), ''); await press('Escape'); await answer('Save');
  check('Save without a description: it stays open', open(ed), true);
  $('edCancel').click(); await sleep(200);
  check('Cancel closes at once', `${open(ed)} ${asks()}`, 'false no question');
  // the choices that are not text count too
  for (const [name, fn] of [['the star', () => $('edImportant').click()], ['another weekday', () => { document.querySelector('#edDays button[data-wd="FR"]').click(); }], ['a list item instead', () => document.querySelector('#editor .seg button[data-kind="todo"]').click()]]) {
    await edit({ uid: c }); fn(); await sleep(100); await press('Escape');
    check(`changed ${name}: Escape asks`, asks(), THREE);
    await answer("Don't save"); if (ed.open) ed.close();
  }

  // another item opened from an alarm, the pop-up or the tray
  const elsewhere = async (uid) => { await window.rf.openFromSlider(uid, null); await sleep(700); };
  await edit({ uid: a }); type($('edNotes'), 'Ask about the bill');
  await elsewhere(b);
  check('another item opened meanwhile: it asks', `${$('edSummary').value}, ${asks()}`, `Dentist, ${THREE}`);
  await answer('Keep editing');
  check('Keep editing: still the first one', `${$('edSummary').value} [${$('edNotes').value}]`, 'Dentist [Ask about the bill]');
  await elsewhere(b); await answer('Save'); await sleep(300);
  check('Save: the first is saved, the other one is open', `${await notes(a)}, ${open(ed)} ${$('edSummary').value}`, 'Ask about the bill, true Piano lesson');
  await elsewhere(a);
  check('without changes the other one opens at once', `${open(ed)} ${$('edSummary').value}, ${asks()}`, 'true Dentist, no question');
  type($('edNotes'), 'nothing'); await elsewhere(b); await elsewhere(c); await answer("Don't save"); await sleep(400);
  check("two in a row, then Don't save: the last one is open", `${$('edSummary').value}, ${await notes(a)}, ${asks()}`, 'Exam, Ask about the bill, no question');
  // the list of categories opened from the editor: Escape closes only that; and it goes with the item it belongs to
  await clicked(); $('edCatPick').click(); await sleep(300); await press('Escape');
  check('Escape on the list of categories closes only that', `${open('catPickDlg')} ${open(ed)} ${asks()}`, 'false true no question');
  $('edCatPick').click(); await sleep(300); await elsewhere(a);
  check('another item opened: no list of categories left over', `${open('catPickDlg')} ${$('edSummary').value}`, 'false Dentist');
  ed.close(); await sleep(200);

  // the other windows that hold typed text
  const TWO = (label) => ['Keep editing', "Don't save", label].map((s) => T(s)).join(' / ');
  X.openQuick(); await sleep(500); await press('Escape');
  check('Quick alarm without changes closes', `${open('quickDlg')} ${asks()}`, 'false no question');
  X.openQuick(); await sleep(500); type($('qaNotes'), 'the blue pan'); await press('Escape');
  check('Quick alarm with typed notes asks', `${open('quickDlg')} ${asks()}`, `true ${TWO('Set alarm')}`);
  await answer('Keep editing');
  check('… and keeps them', `${open('quickDlg')} ${$('qaNotes').value}`, 'true the blue pan');
  await press('Escape'); await answer('Set alarm'); await sleep(300);
  check('… or sets it', `${open('quickDlg')} ${(await window.rf.quickList()).filter((q) => q.notes === 'the blue pan').length}`, 'false 1');
  await clicked(); X.openViews(); await sleep(300); await clicked(); $('vwNew').click(); await sleep(300); type($('veName'), 'Mine'); await press('Escape');
  check('a saved filter with a typed name asks', `${open('viewEdDlg')} ${asks()}`, `true ${TWO('Save')}`);
  await answer("Don't save");
  check("Don't save closes it, not the window below", `${open('viewEdDlg')} ${open('viewsDlg')} ${(R.S.settings.views || []).length}`, `false true ${(R.S.settings.views || []).length}`);
  $('viewsDlg').close(); await sleep(150);
  X.editTheme(null); await sleep(300); type($('thName'), 'Moss'); await press('Escape');
  check('a theme with a typed name asks', `${open('themeDlg')} ${asks()}`, `true ${TWO('Save')}`);
  await answer("Don't save"); await sleep(200);
  check("Don't save closes it", open('themeDlg'), false);
  if (window.RFTB) {
    await window.RFTB.openInvite(a); await sleep(300); await press('Escape');
    check('Invite people without changes closes', `${open('tbInvite')} ${asks()}`, 'false no question');
    await window.RFTB.openInvite(a); await sleep(300); type($('tbInvTo'), 'liam@example.com, '); await press('Escape');
    check('Invite people with a typed address asks', `${open('tbInvite')} ${asks()}`, `true ${TWO('Create invitation')}`);
    await answer("Don't save");
    check("Don't save closes it", open('tbInvite'), false);
  }
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
