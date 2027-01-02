'use strict';
// Undo (0.9.8): the last changes the person made can be taken back, the newest first. Kept in memory, so there is
// nothing to undo when the program starts. Shared by the desktop main process (src/main.js) and the host core of the
// Thunderbird add-on (src/host/core.js), which both run the calls of their pages through run().
//
// A step holds what it changed as that was before: whole items (with the dates changed on their own), the names of lists
// and categories, ticks in subscriptions, and what became of the items' alarms. Taking it back puts back just that, and
// leaves alone what changed since. What the person did not do is no step: a reply to an invitation or a birthday from
// the address book takes its item out of the steps (drop), so an undo can't take it back by the way.
const { keyParts } = require('./alarmlist');

const MAX = 20;
// The calls that are steps: what was done (a word the pages have, so it is translated), to what, and which items it may
// change (uids; null: any). A new item is noticed by itself.
const word = (s) => String(s == null ? '' : s).trim();
const STEPS = {
  'data:save': (dto) => (dto && dto.uid ? { what: 'Edit', uids: [dto.uid] } : { what: dto && dto.kind === 'todo' ? 'New list item' : 'New reminder', title: word(dto && dto.summary), uids: [] }),
  'data:delete': (uid) => ({ what: 'Delete', uids: [uid] }),
  'data:complete': (uid, done) => ({ what: done ? 'Completed' : 'Not completed', uids: [uid] }),
  'data:moveToList': (uid) => ({ what: 'Move', uids: [uid] }),
  'data:duplicate': (uid, o) => ({ what: o && o.list != null ? 'Copy' : 'Duplicate', of: uid, uids: [] }),
  'subs:copy': (uid) => ({ what: 'Copy', of: uid, uids: [] }),
  'data:order': (uids) => ({ what: 'Order', title: '', uids: uids || [] }),
  'lists:rename': (from) => ({ what: 'Rename list', title: word(from), uids: null }),
  'lists:remove': (name) => ({ what: 'Delete', title: word(name), uids: null }),
  'categories:rename': (from, to) => ({ what: word(to) ? 'Rename category' : 'Delete', title: word(from), uids: null }),
  'ics:importPaths': () => ({ what: 'Import', title: '', uids: null }),
  'ics:importPath': () => ({ what: 'Import', title: '', uids: null }),
  'mail:take': () => ({ what: 'Import', title: '', uids: null }), // from an email (0.9.9)
  'sug:take': (id, s) => ({ what: 'New reminder', title: word(s && s.summary), uids: null }), // a suggestion (0.9.10)
  // Done in the alarm window
  'alarm:complete': (key) => { const { uid } = keyParts(key); return uid.startsWith('quick') ? null : { what: 'Completed', uids: [uid] }; },
};
const NAMES = ['lists', 'categories']; // in the settings
const ALARMS = ['dismissed', 'snoozed', 'waiting']; // in the state, by alarm key

const text = (x) => JSON.stringify(x);
// an item without the stamps every save renews: a save that changed nothing is no step
const bare = (json) => json.replace(/\["(?:dtstamp|last-modified|sequence)",[^\]]*\]/g, '');
// a list of names as it is now, without what came with a step and with what went, at its place
function namesBack(now, before, after) {
  const came = after.filter((x) => !before.includes(x)); const gone = before.filter((x) => !after.includes(x));
  if (!came.length && !gone.length) return text(now) === text(after) ? before.slice() : now;
  const out = now.filter((x) => !came.includes(x));
  for (const x of gone) {
    if (out.includes(x)) continue;
    let at = 0;
    for (let i = before.indexOf(x) - 1; i >= 0 && !at; i--) at = out.indexOf(before[i]) + 1;
    out.splice(at, 0, x);
  }
  return out;
}

// getStore(), getState(): the host's, as they are now; titleOf(uid): an item's title
function createUndo({ getStore, getState, titleOf }) {
  let steps = [];
  let last = 0;
  let just = false; // the last call that could be a step was one

  function look(uids) {
    const store = getStore(); const state = getState();
    const mine = uids && new Set(uids);
    const alarms = {};
    for (const k of ALARMS) alarms[k] = Object.fromEntries(Object.entries(state[k] || {}).filter(([key]) => !mine || mine.has(keyParts(key).uid)));
    return {
      items: new Map((uids ? uids.filter((u) => store.items.has(u)) : [...store.items.keys()]).map((u) => [u, text(store.copyOf(u))])),
      all: new Set(store.items.keys()), zones: store.zones(), alarms, ticks: state.subsDone || {},
      names: Object.fromEntries(NAMES.map((k) => [k, [...(state.settings[k] || [])]])),
    };
  }
  // what is different now, as it was; null when nothing is
  function difference(was, uids) {
    const now = look(uids);
    const store = getStore();
    const items = new Map();
    for (const [u, json] of was.items) if (!store.items.has(u) || bare(now.items.get(u)) !== bare(json)) items.set(u, json);
    for (const u of store.items.keys()) if (!was.all.has(u)) items.set(u, null);
    const names = NAMES.filter((k) => text(was.names[k]) !== text(now.names[k])).map((k) => [k, was.names[k], now.names[k]]);
    const ticks = [];
    if (was.ticks !== now.ticks) {
      for (const id of new Set([...Object.keys(was.ticks), ...Object.keys(now.ticks)])) {
        const [a, b] = [was.ticks[id] || {}, now.ticks[id] || {}];
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) ticks.push([id, k, a[k]]);
      }
    }
    if (!items.size && !names.length && !ticks.length) return null;
    const alarms = ALARMS.map((k) => { const [a, b] = [was.alarms[k], now.alarms[k]]; return [k, Object.entries(a).filter(([key]) => !(key in b)), Object.keys(b).filter((key) => !(key in a))]; });
    return { items, zones: was.zones, names, ticks, alarms };
  }

  // fn does what the call ch asks for; when it changed something, that is a step
  function run(ch, args, fn) {
    const spec = Object.prototype.hasOwnProperty.call(STEPS, ch) ? STEPS[ch](...args) : null;
    if (!spec) return fn();
    const uids = spec.uids && spec.uids.map(String);
    const title = spec.title != null ? spec.title : titleOf(spec.of || uids[0]) || '';
    const was = look(uids);
    just = false;
    const note = (r) => {
      const d = difference(was, uids);
      just = !!d;
      if (d) { steps.push({ id: ++last, what: spec.what, title, ...d }); steps = steps.slice(-MAX); }
      return r;
    };
    const r = fn();
    return r && typeof r.then === 'function' ? r.then(note) : note(r);
  }

  const touches = (a, b) => [...a.items.keys()].some((u) => b.items.has(u)) || (a.names.length > 0 && b.names.length > 0) || a.ticks.some(([id, k]) => b.ticks.some(([i, j]) => i === id && j === k));
  // Takes back the newest step, or the one with this id: that one only when no later step touched the same. → what it
  // was, or null when there is nothing to take back. The host saves and tells the pages.
  function undo(id) {
    const i = id == null ? steps.length - 1 : steps.findIndex((s) => s.id === id);
    const s = steps[i];
    if (!s || steps.slice(i + 1).some((x) => touches(s, x))) return null;
    steps.splice(i, 1);
    just = false;
    const state = getState();
    if (s.items.size) getStore().putBack([...s.items].map(([u, json]) => [u, json && JSON.parse(json)]), s.zones);
    for (const [k, before, after] of s.names) state.settings[k] = namesBack(state.settings[k] || [], before, after);
    if (s.ticks.length) {
      const all = { ...(state.subsDone || {}) };
      for (const [k, key, v] of s.ticks) { const own = { ...(all[k] || {}) }; if (v === undefined) delete own[key]; else own[key] = v; if (Object.keys(own).length) all[k] = own; else delete all[k]; }
      state.subsDone = all;
    }
    for (const [k, gone, came] of s.alarms) {
      if (!state[k]) state[k] = {};
      for (const key of came) delete state[k][key];
      for (const [key, v] of gone) if (!(key in state[k])) state[k][key] = v;
    }
    return { what: s.what, title: s.title, names: s.names.length > 0 };
  }
  // the newest step; now: only when the last thing done made it (saving something unchanged makes none)
  const newest = (now) => { const s = steps[steps.length - 1]; return s && (just || !now) ? { id: s.id, what: s.what, title: s.title } : null; };
  // these items were changed by something else than the person
  function drop(uids) {
    const set = new Set(uids.map(String));
    steps = steps.filter((s) => { let hit = false; for (const u of set) if (s.items.delete(u)) hit = true; return !hit || s.items.size > 0 || s.names.length > 0 || s.ticks.length > 0; });
  }
  const clear = () => { steps = []; };
  return { run, undo, newest, drop, clear };
}

module.exports = { createUndo };
