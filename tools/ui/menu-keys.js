// E2E (0.9.9): the right-click menu of the selected item from the keyboard: the Menu key and Shift+F10, then the arrow
// keys, Home, End, a first letter, Enter and Escape.
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const check = (name, got, want) => console.log(`E2E ${name}: ${got} (expected ${want})${String(got) === String(want) ? '' : '  WRONG'}`);
const $ = (id) => document.getElementById(id);
const R = window.__rf;
const ctx = $('ctx');
const row = (t) => [...document.querySelectorAll('#listView tbody tr[data-key]')].find((x) => x.querySelector('.t') && x.querySelector('.t').textContent === t);
const key = async (k, o = {}) => { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })); await sleep(400); };
const open = () => !ctx.classList.contains('hidden');
const at = () => (ctx.contains(document.activeElement) ? document.activeElement.dataset.ctx : 'not in the menu');
const items = () => [...ctx.querySelectorAll('button')];
const day = (n) => RF.dayKey(new Date(Date.now() + n * 864e5));
try {
  await window.rf.save({ kind: 'event', summary: 'Piano tuner', date: day(1), allDay: true });
  await R.setTab('reminders'); $('remFilter').value = 'upcoming'; $('remFilter').dispatchEvent(new Event('change')); await sleep(700);
  for (const tr of document.querySelectorAll('#listView tr.selected')) tr.classList.remove('selected');
  R.S.selKey = null;
  await key('ContextMenu');
  check('nothing selected: no menu', open(), false);
  row('Piano tuner').querySelector('.c-desc').click(); await sleep(300);
  await key('ContextMenu');
  check('the Menu key opens it, on its first entry', `${open()} ${at() === items()[0].dataset.ctx}`, 'true true');
  check('it is a menu, named after the item', `${ctx.getAttribute('role')} ${ctx.getAttribute('aria-label')} ${items().every((b) => b.getAttribute('role') === 'menuitem')}`, 'menu Piano tuner true');
  const box = ctx.getBoundingClientRect(); const r = row('Piano tuner').getBoundingClientRect();
  check('it is at the item, inside the window', `${box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth} ${box.top < r.bottom + 40 || box.bottom > innerHeight - 10}`, 'true true');
  await key('ArrowDown'); check('arrow down', at(), items()[1].dataset.ctx);
  await key('ArrowUp'); await key('ArrowUp'); check('arrow up goes round to the last', at(), items().at(-1).dataset.ctx);
  await key('Home'); check('Home', at(), items()[0].dataset.ctx);
  await key('End'); check('End', at(), items().at(-1).dataset.ctx);
  await key('p'); check('a letter goes to the entry that starts with it', at(), 'print');
  await key('Escape');
  check('Escape closes it; the item stays selected', `${open()} ${row('Piano tuner').classList.contains('selected')}`, 'false true');
  await key('F10', { shiftKey: true });
  check('Shift+F10 opens it too', `${open()} ${at() === items()[0].dataset.ctx}`, 'true true');
  // the browser's own contextmenu after the key does not open the page's menu over it
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.body.dispatchEvent(e);
  check('the browser\'s own menu stays away', e.defaultPrevented, true);
  await key('Tab'); check('Tab closes it', open(), false);
  // chosen for real: the copy
  await key('ContextMenu'); await key('End');
  ctx.querySelector('[data-ctx=dup]').focus();
  console.log('KEY Enter'); await sleep(1200);
  check('Enter does what the entry says', !!row('Piano tuner (copy)'), true);
  check('… and the menu is closed, the editor not opened', `${open()} ${$('editor').open}`, 'false false');
  // with the mouse it is as before
  await sleep(1000);
  row('Piano tuner').querySelector('.c-desc').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); await sleep(400);
  check('the right button still opens it', open(), true);
  await key('Escape'); check('… and Escape closes it', open(), false);
  // in a text box the keys are the text box's
  $('search').focus(); await key('F10', { shiftKey: true }); check('not from a text box', open(), false); $('search').blur();
} catch (e) { console.log(`E2E ERROR ${e && e.stack || e}`); }
