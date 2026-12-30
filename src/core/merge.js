'use strict';
// Changes another program made to the reminders file while the app was open (0.9.9), put together with what is here.
// Three versions of the file: `base` as it was last read or written here, `theirs` as it is on the disk now, and `mine`,
// the store, which may hold changes that aren't in the file yet.

const text = (x) => JSON.stringify(x);
const stampOf = (entry) => {
  const c = entry && entry.comps && entry.comps[0];
  const p = c && c[1].find((x) => x[0] === 'last-modified');
  const t = p ? Date.parse(p[3]) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

// → { store, uids: the items they changed, came, went, changed: how many, twice: the versions that were not kept, as
//     [uid, entry], of items changed in both places (the newer one is kept) }
// mine: null when nothing here has changed since `base`: then what is on the disk is taken as it is
function mergeOutside(Store, { base, theirs, mine }) {
  const now = new Store(theirs); // throws when it isn't a calendar
  const was = new Store(base == null ? '' : base);
  const look = (s, uid) => (s.items.has(uid) ? text(s.copyOf(uid)) : null);
  const out = { store: now, uids: [], came: 0, went: 0, changed: 0, twice: [] };
  for (const uid of new Set([...was.items.keys(), ...now.items.keys()])) {
    const a = look(was, uid); const b = look(now, uid);
    if (a === b) continue;
    out.uids.push(uid);
    if (a == null) out.came++; else if (b == null) out.went++; else out.changed++;
  }
  if (!mine) return out;
  // what was changed here goes on top of theirs
  const theirsChanged = new Set(out.uids); const back = [];
  for (const uid of new Set([...was.items.keys(), ...mine.items.keys()])) {
    const a = look(was, uid); const m = look(mine, uid); const t = look(now, uid);
    if (a === m || m === t) continue;
    const entry = mine.copyOf(uid);
    if (theirsChanged.has(uid)) {
      // changed in both places: a deletion gives way to a change, else the newer change is kept
      const other = now.copyOf(uid);
      const theirsWins = !entry || (other && stampOf(other) > stampOf(entry));
      if (entry && other) out.twice.push([uid, theirsWins ? entry : other]);
      if (theirsWins) continue;
    }
    back.push([uid, entry]);
  }
  now.putBack(back, mine.zones());
  return out;
}

module.exports = { mergeOutside };
