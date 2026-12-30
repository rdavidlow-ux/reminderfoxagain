'use strict';
// The desktop app's reminders file, which other programs may change too while the app is open (0.9.9): a calendar
// program that uses the same file, a text editor, a sync tool. The app looks at it before every change, every save and
// every alarm check, takes in what is new, and never writes over a change it hasn't seen.
const fs = require('fs');
const path = require('path');
const { writeAtomic, readOrNull } = require('./diskfiles');
const { mergeOutside } = require('../core/merge');
const { isBlank } = require('../core/startup');

const SETTLE = 3000; // a file that can't be read this soon after it was written may still be being written

// { file, Store, getStore, setStore(store), before(text): the file is about to be replaced by another program's version,
//   keep(name, text): saves a copy for the person, stamp(): a date and time for its name }
function createDataFile({ file, Store, getStore, setStore, before, keep, stamp, now = Date.now }) {
  let known = null;  // the text as it was last read or written here (null: there was no file)
  let seen = null;   // the file's time and size then
  let missing = null; // since when the file is not there
  const sign = () => { try { const st = fs.statSync(file); return `${st.mtimeMs} ${st.size}`; } catch (e) { return e.code === 'ENOENT' ? 'none' : null; } };

  // what the store was read from
  let ready = false; // before the app has read the file there is nothing to compare with
  function opened(text) { ready = true; known = text; seen = text == null ? 'none' : null; missing = null; }

  // Has another program changed the file? Then its changes are taken in. mine: the store has changes that aren't in the
  // file. → null, or { uids, came, went, changed, twice (names of the copies kept), damaged (idem) }
  function look(mine) {
    if (!ready) return null;
    const at = sign();
    if (at == null || at === seen) { missing = null; return null; }
    if (at === 'none') { if (missing == null) missing = now(); return null; } // removed, or being replaced just now
    missing = null;
    let text = null;
    try { text = readOrNull(file); } catch (e) { return null; } // held by the other program: looked at again
    if (text == null) return null;
    if (text === known) { seen = at; return null; }
    let got = null;
    try { if (isBlank(text)) throw new Error('empty'); got = mergeOutside(Store, { base: known, theirs: text, mine: mine ? getStore() : null }); } catch (e) {
      if (!mine && now() - Number(at.split(' ')[0]) < SETTLE) return null;
      // not a calendar (any more): a copy is kept, and what is here stays
      const damaged = isBlank(text) ? null : keep(`changed-outside-${stamp()}.ics.unreadable`, text);
      known = text; seen = at;
      return { uids: [], came: 0, went: 0, changed: 0, twice: null, damaged, unusable: true };
    }
    if (known != null) before(known);
    setStore(got.store);
    known = text; seen = at;
    let twice = null;
    if (got.twice.length) { const s = new Store(''); s.putBack(got.twice, got.store.zones()); twice = keep(`changed-twice-${stamp()}.ics`, s.toString()); }
    return { uids: got.uids, came: got.came, went: got.went, changed: got.changed, twice, damaged: null };
  }
  // Writes the store. → what was taken in just before it, as look()
  function write() {
    const r = look(true);
    const text = getStore().toString();
    writeAtomic(file, text);
    known = text; seen = sign(); missing = null;
    return r;
  }
  return { opened, look, write, gone: () => missing != null && now() - missing > SETTLE };
}

module.exports = { createDataFile };
