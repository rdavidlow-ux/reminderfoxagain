'use strict';
// What the app starts from: the settings (state.json), the reminders (reminders.ics) and an earlier version's archive
// (archive.ics). Shared by the desktop main process (src/main.js) and the host core (src/host/core.js), 0.9.6.
//
// A damaged file is kept aside as "<name>.unreadable", the newest good copy in backups/ takes its place, and the person
// is told (notes, noteTexts). A file that can't be read just now (another program has it open, the storage isn't ready)
// is something else: openFiles then rejects, and the host tries again instead of starting with an empty list.
//
// files: { read(name) → text, or null when there is no such file; rejects when it can't be read just now
//          list() → [{ name, mtime }]     names like 'reminders.ics', 'backups/reminders-2026-10-31.ics'
//          copy(from, to) }               (each may return a promise)

// nothing in it: an empty file or only zeros, which is what a power cut can leave
const isBlank = (text) => !/[^\s\0\uFEFF]/.test(String(text));

function parseState(text) {
  let s = null;
  try { s = JSON.parse(text); } catch (e) { return null; }
  return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
}
function parseStore(Store, text) {
  if (text == null || isBlank(text)) return null;
  try { return new Store(text); } catch (e) { return null; }
}

// → { state (null: none yet), store, text (reminders.ics as it was read), archive, archiveBroken, notes,
//     stateBad, storeBad: the file on disk is damaged; recovered: a copy from backups/ is used instead of it }
async function openFiles({ files, Store }) {
  const list = await files.list();
  const names = new Set(list.map((f) => f.name));
  const copies = (re) => list.filter((f) => re.test(f.name)).sort((a, b) => b.mtime - a.mtime);
  const quietly = async (name) => { try { return await files.read(name); } catch (e) { return null; } };
  async function keepAside(name, text) {
    let keep = `${name}.unreadable`;
    for (let n = 2; names.has(keep) && (await quietly(keep)) !== text; n++) keep = `${name}.unreadable-${n}`;
    if (!names.has(keep)) await files.copy(name, keep);
    return keep;
  }
  const out = { state: null, store: null, text: null, archive: new Store(''), archiveBroken: false, stateBad: false, storeBad: false, recovered: { state: false, store: false }, notes: [] };
  // all three are read before anything is decided or written
  const texts = {};
  for (const name of ['state.json', 'reminders.ics', 'archive.ics']) texts[name] = await files.read(name);

  if (texts['state.json'] != null) {
    out.state = parseState(texts['state.json']);
    if (!out.state) {
      out.stateBad = true;
      const note = { file: 'settings', kept: await keepAside('state.json', texts['state.json']), from: null };
      for (const f of copies(/^backups\/state-\d{4}-\d{2}-\d{2}\.json$/)) {
        const s = parseState(await quietly(f.name));
        if (s) { out.state = s; out.recovered.state = true; note.from = f.mtime; break; }
      }
      out.notes.push(note);
    } else if (!(Number(out.state.lastCheck) > 0)) {
      // written before 0.9.6, which saved it with every alarm check: alarms were last looked at when it was last written
      const f = list.find((x) => x.name === 'state.json');
      if (f && f.mtime > 0) out.state.lastCheck = f.mtime;
    }
  }

  out.text = texts['reminders.ics'];
  if (texts['reminders.ics'] == null) out.store = new Store('');
  else {
    out.store = parseStore(Store, texts['reminders.ics']);
    if (!out.store) {
      out.storeBad = true;
      const note = { file: 'reminders', kept: await keepAside('reminders.ics', texts['reminders.ics']), from: null, items: 0 };
      // the newest copy with something in it
      for (const f of copies(/^backups\/(?:reminders|manual|before-restore|before-import)-.*\.ics$/i)) {
        const s = parseStore(Store, await quietly(f.name));
        if (!s) continue;
        for (const d of s.list()) if (d.archivedAt) s.extract(d.uid); // a copy made by hand also holds the archive
        if (!s.count()) continue;
        out.store = s; out.recovered.store = true; note.from = f.mtime; note.items = s.count();
        break;
      }
      if (!out.store) out.store = new Store('');
      out.notes.push(note);
    }
  }

  if (texts['archive.ics'] != null && !isBlank(texts['archive.ics'])) {
    const a = parseStore(Store, texts['archive.ics']);
    if (a) out.archive = a;
    else { out.archiveBroken = true; out.notes.push({ file: 'archive', kept: await keepAside('archive.ics', texts['archive.ics']) }); }
  }
  return out;
}

// The notes in the app's language. tr(text, vars) translates; when(ms) writes a date and time.
function noteTexts(notes, tr, when) {
  return notes.map((n) => {
    if (n.file === 'archive') return tr('Your archive file could not be read. It was kept as {file}.', { file: n.kept });
    if (n.file === 'settings') {
      return n.from
        ? tr('Your settings file was damaged and could not be read. ReminderFoxAgain is using its copy from {date} instead. The damaged file was kept as {file}.', { date: when(n.from), file: n.kept })
        : tr('Your settings file was damaged and could not be read, so your settings, empty lists and calendar subscriptions start afresh. The damaged file was kept as {file}.', { file: n.kept });
    }
    return n.from
      ? tr('Your reminders file was damaged and could not be read. ReminderFoxAgain is using the backup from {date} instead ({items}); changes made after it may be missing. The damaged file was kept as {file}.',
        { date: when(n.from), items: tr(n.items === 1 ? '{n} item' : '{n} items', { n: n.items }), file: n.kept })
      : tr('Your reminders file was damaged and could not be read, and there is no backup to use instead, so your list is empty. The damaged file was kept as {file}.', { file: n.kept });
  });
}

module.exports = { openFiles, noteTexts, isBlank };
