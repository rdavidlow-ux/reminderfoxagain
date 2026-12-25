'use strict';
// The desktop app's files on disk (0.9.6): written so that a crash or a power cut leaves the old file or the new one,
// never half of one, and read so that "there is no such file" isn't mixed up with "it can't be read just now".
const fs = require('fs');
const path = require('path');

// what Windows answers while another program (a virus scanner, a backup, a sync tool) has the file open
const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES', 'ETXTBSY']);

// a short wait that keeps everything else waiting too: a save is one step
function pause(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { const end = Date.now() + ms; while (Date.now() < end) { /* wait */ } }
}

// tries: how often the last step is tried while the file is busy, `wait` ms apart
function writeAtomic(file, text, { tries = 8, wait = 40 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd); // on the disk before it takes the old file's place
  } finally { fs.closeSync(fd); }
  for (let i = 1; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      if (!BUSY.has(e.code) || i >= tries) throw e;
      pause(wait);
    }
  }
}

// the text of a file, or null when there is no such file; any other problem is thrown
function readOrNull(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

// { read, list, copy } of a data folder and its backups/, for openFiles (src/core/startup.js)
function folderFiles(dir) {
  const at = (name) => path.join(dir, ...name.split('/'));
  return {
    read: async (name) => readOrNull(at(name)),
    copy: async (from, to) => { fs.mkdirSync(path.dirname(at(to)), { recursive: true }); fs.copyFileSync(at(from), at(to)); },
    list: async () => {
      const out = [];
      for (const [folder, pre] of [[dir, ''], [path.join(dir, 'backups'), 'backups/']]) {
        let names = [];
        try { names = fs.readdirSync(folder); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        for (const n of names) { try { const st = fs.statSync(path.join(folder, n)); if (st.isFile()) out.push({ name: pre + n, mtime: st.mtimeMs }); } catch (e) { /* gone meanwhile */ } }
      }
      return out;
    },
  };
}

module.exports = { writeAtomic, readOrNull, folderFiles };
