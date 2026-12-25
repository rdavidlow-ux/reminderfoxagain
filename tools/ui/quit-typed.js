// E2E (0.9.8, desktop): the app quits with something typed that isn't saved yet. It asks first, in its window: when the
// window's ✕ quits (the tray's and the macOS menu's Quit go the same way), and when the system asks the app to quit.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf; const X = window.__rfx; const T = RF.T;
const cf = $('confirm');
const type = (el, text) => { el.focus(); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); };
const asks = () => (cf.open ? [...document.querySelectorAll('#cfFoot button')].map((b) => b.textContent).join(' / ') : 'no question');
const answer = async (label) => { const b = [...document.querySelectorAll('#cfFoot button')].find((x) => x.textContent === T(label)); if (b) b.click(); else console.log(`E2E no button "${label}" WRONG`); await sleep(400); };
const quit = async (how = 'window') => { console.log(`QUIT ${how}`); await sleep(900); };
try {
  await window.rf.setSettings({ closeToTray: false }); // the ✕ quits
  const uid = await window.rf.save({ kind: 'event', summary: 'Dentist', date: RF.dayKey(new Date()), allDay: true });
  await R.openEditor({ uid }); await sleep(400);
  type($('edNotes'), 'Bring the referral'); await sleep(200);
  await quit();
  check('quitting with typed text asks', asks(), 'Keep editing / Don\'t save / Save');
  await answer('Keep editing'); await sleep(400);
  check('Keep editing: still running, the text is there', $('edNotes').value, 'Bring the referral');
  type($('edSummary'), ''); await quit(); await answer('Save'); await sleep(400);
  check('Save that can\'t be done: still running, the window is open', `${$('editor').open} ${asks()}`, 'true no question');
  $('edCancel').click(); await sleep(300);
  // two windows: each is asked about, the one in front first; Don't save closes it
  X.openQuick(); await sleep(400); type($('qaNotes'), 'the blue pan');
  await R.openEditor({ uid }); await sleep(300); type($('edNotes'), 'Bring the referral'); await sleep(200);
  await quit('app');
  await answer("Don't save"); await sleep(300);
  check('two windows: the second question is about the other one', `${$('editor').open} ${asks()}`, 'false Keep editing / Don\'t save / Set alarm');
  await answer('Keep editing');
  check('… and quitting stops there', $('qaNotes').value, 'the blue pan');
  $('quickDlg').close(); await sleep(200);
  await R.openEditor({ uid }); await sleep(300); type($('edNotes'), 'Bring the referral'); await sleep(200);
  await quit();
  check('asked again', asks(), 'Keep editing / Don\'t save / Save');
  await answer('Save'); // saves, then the app is gone: tools/e2e.sh looks at the file
  await sleep(4000);
  console.log('E2E the app did not quit after Save WRONG');
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
