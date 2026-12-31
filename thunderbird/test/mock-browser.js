'use strict';
// A stand-in for the Thunderbird WebExtension API (the parts the add-on uses), for running the built add-on in
// Chromium (thunderbird/test/run.js). Injected into every page before its scripts. The background page is /_bg.html;
// the add-on's pages are opened by the test runner when the background page asks for a tab or a window.
// Messages travel on a BroadcastChannel, as runtime messages do between extension pages.
(function () {
  const IS_BG = location.pathname === '/_bg.html';
  const params = new URLSearchParams(location.search);
  const TAB = Number(params.get('tab')) || 0;
  const ch = new BroadcastChannel('rf-mock');
  const listeners = (name) => { const ls = []; return { addListener: (f) => ls.push(f), removeListener: (f) => { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); }, hasListener: (f) => ls.includes(f), _fire: (...a) => ls.map((f) => f(...a)), _ls: ls, name }; };
  const onMessage = listeners('runtime.onMessage');
  let seq = 0;
  const pending = new Map();
  ch.onmessage = async (e) => {
    const d = e.data;
    if (IS_BG && d.type === 'msg') {
      let value;
      for (const r of onMessage._fire(d.msg, { tab: d.tab ? { id: d.tab } : undefined, url: d.url })) if (r !== undefined) { value = await r; break; }
      ch.postMessage({ type: 'resp', id: d.id, to: d.from, value });
    } else if (!IS_BG && d.type === 'resp' && d.to === PAGE_ID && pending.has(d.id)) {
      pending.get(d.id)(d.value); pending.delete(d.id);
    } else if (!IS_BG && d.type === 'evt') {
      onMessage._fire(d.msg, {});
    }
  };
  const PAGE_ID = `${location.pathname}#${TAB}#${Math.random()}`;
  const sendMessage = (msg) => {
    if (IS_BG) { ch.postMessage({ type: 'evt', msg }); return Promise.resolve(); }
    return new Promise((res) => { const id = ++seq; pending.set(id, res); ch.postMessage({ type: 'msg', id, from: PAGE_ID, tab: TAB, url: location.href, msg }); });
  };
  const ok = (v) => Promise.resolve(v);

  // the background page's view of tabs and windows; the runner opens and closes the real pages
  const state = { tabs: new Map(), windows: new Map(), next: 100, requests: [], badge: '', title: '', menus: [], notes: [], urls: [] };
  const onRemovedWin = listeners('windows.onRemoved');
  const onRemovedTab = listeners('tabs.onRemoved');
  const onClicked = listeners('browserAction.onClicked');
  const onMenu = listeners('menus.onClicked');
  const onCommand = listeners('commands.onCommand');
  const onShown = listeners('menus.onShown');
  const onBeforeSend = listeners('compose.onBeforeSend');
  const onAfterSend = listeners('compose.onAfterSend');
  const onNote = listeners('notifications.onClicked');
  const onNewMail = listeners('messages.onNewMailReceived');
  const onContact = { onCreated: listeners('contacts.onCreated'), onUpdated: listeners('contacts.onUpdated'), onDeleted: listeners('contacts.onDeleted') };
  const abs = (u) => new URL(u, location.origin).href;
  // Like Thunderbird, permissions.request only works while a click, a key or a menu item is being handled: the flag is
  // cleared in the first microtask after the event, so a request made after an await is refused.
  let userInput = 0;
  const handlingInput = (fn) => { userInput++; queueMicrotask(() => { userInput--; }); return fn(); };
  if (!IS_BG) for (const t of ['click', 'keydown', 'keyup', 'mousedown', 'mouseup', 'submit']) window.addEventListener(t, () => { userInput++; queueMicrotask(() => { userInput--; }); }, true);
  window.__mock = {
    state,
    refuse: (window.__seed || {}).refuse || '', // 'get' or 'set': the storage can't do that just now
    // the runner: a page it opened, or one the person closed
    opened: (kind, id, url) => { if (kind === 'tab') state.tabs.set(id, { id, url, windowId: 1 }); },
    closed: (kind, id) => { if (kind === 'tab') { state.tabs.delete(id); onRemovedTab._fire(id); } else { state.windows.delete(id); onRemovedWin._fire(id); } },
    clickButton: () => handlingInput(() => onClicked._fire({})),
    clickMenu: (id, info, tab) => handlingInput(() => onMenu._fire({ menuItemId: id, ...(info || {}) }, tab)),
    // a menu opens (its context, what it is on) → its items as they are shown; the compose window's button has one too
    showMenu: async (context, info, tab) => { await Promise.all(onShown._fire({ contexts: ['all', context], ...(info || {}) }, tab)); return state.menus.filter((m) => m.contexts && m.contexts.includes(context) && m.visible !== false).map((m) => `${m.checked ? '(•) ' : ''}${m.title}`); },
    // the compose window sends (onBeforeSend, then onAfterSend)
    send: async (tabId, details, info) => { for (const r of onBeforeSend._fire({ id: tabId }, details)) await r; await Promise.all(onAfterSend._fire({ id: tabId }, info)); },
    newMail: (ids) => Promise.all(onNewMail._fire({ path: '/Inbox' }, { messages: ids.map((id) => ({ id })) })),
    // new email in the inbox, with what the message list knows of it (author, subject, date, headerMessageId)
    newEmail: (list, folder) => { for (const m of list) state.heads[m.id] = m; return Promise.all(onNewMail._fire(folder || { path: '/INBOX', specialUse: ['inbox'] }, { messages: list })); },
    putEmail: (m) => { state.heads[m.id] = m; }, // one that was read on another device
    addMessage: (id, part) => { state.msgs[id] = part; },
    clickNote: (id) => Promise.all(onNote._fire(id)),
    contactChanged: () => onContact.onUpdated._fire({}),
    command: (name) => handlingInput(() => onCommand._fire(name)),
  };
  const seed = window.__seed || {};
  const store = new Map(Object.entries(seed.storage || {}));
  // the emails in the folders (seed.library: Message-ID → {id, tags}), tags and messages started in the compose window
  state.library = JSON.parse(JSON.stringify(seed.library || {}));
  state.tags = []; state.msgs = {}; state.heads = {}; state.composed = []; state.compose = {}; state.permissions = [];
  const byId = (id) => Object.values(state.library).find((m) => m.id === id);
  window.browser = {
    runtime: {
      getURL: (p) => abs(`/${p}`),
      sendMessage,
      onMessage,
      getPlatformInfo: () => ok({ os: seed.os || 'linux' }),
      onInstalled: listeners('runtime.onInstalled'),
    },
    i18n: { getUILanguage: () => seed.uiLanguage || 'en-CA' },
    storage: { local: {
      get: (k) => { if (window.__mock.refuse === 'get') return Promise.reject(new Error('An unexpected error occurred')); const out = {}; for (const key of k == null ? [...store.keys()] : [].concat(k)) if (store.has(key)) out[key] = JSON.parse(JSON.stringify(store.get(key))); return ok(out); },
      set: (o) => { if (window.__mock.refuse === 'set') return Promise.reject(new Error('QuotaExceededError')); for (const [k, v] of Object.entries(o)) store.set(k, JSON.parse(JSON.stringify(v))); return ok(); },
      remove: (k) => { for (const key of [].concat(k)) store.delete(key); return ok(); },
    } },
    tabs: {
      create: ({ url }) => { const id = state.next++; state.tabs.set(id, { id, url: abs(url), windowId: 1 }); state.requests.push({ kind: 'tab', id, url: abs(url) }); return ok({ id, windowId: 1 }); },
      get: (id) => (state.tabs.has(id) ? ok(state.tabs.get(id)) : Promise.reject(new Error('no tab'))),
      query: () => ok([...state.tabs.values()]),
      update: (id) => ok(state.tabs.get(id)),
      onRemoved: onRemovedTab,
    },
    windows: {
      create: (o) => { const id = state.next++; state.windows.set(id, { id, ...o, url: abs(o.url) }); state.requests.push({ kind: 'window', id, url: abs(o.url), width: o.width, height: o.height }); return ok({ id }); },
      get: (id) => (state.windows.has(id) ? ok(state.windows.get(id)) : Promise.reject(new Error('no window'))),
      update: (id, o) => { if (state.windows.has(id)) Object.assign(state.windows.get(id), o); return ok(); },
      remove: (id) => { if (state.windows.has(id)) { state.windows.delete(id); state.requests.push({ kind: 'close', id }); onRemovedWin._fire(id); } return ok(); },
      onRemoved: onRemovedWin,
      openDefaultBrowser: (url) => { state.urls.push(url); return ok(); },
    },
    browserAction: {
      setBadgeText: ({ text }) => { state.badge = text; return ok(); },
      setBadgeBackgroundColor: () => ok(),
      setTitle: ({ title }) => { state.title = title; return ok(); },
      onClicked,
    },
    menus: {
      create: (o) => { state.menus.push(o); return o.id; },
      remove: (id) => { state.menus = state.menus.filter((m) => m.id !== id); return ok(); },
      update: async (id, o) => { const m = state.menus.find((x) => x.id === id); if (!m) throw new Error('no item'); if (o.checked) for (const x of state.menus) if (x.type === 'radio') x.checked = false; Object.assign(m, o); },
      refresh: () => { state.refreshed = (state.refreshed || 0) + 1; },
      onShown,
      onClicked: onMenu,
    },
    notifications: { create: (id, o) => { state.notes.push({ ...o, id }); return ok(id); }, onClicked: onNote },
    idle: { onStateChanged: listeners('idle.onStateChanged') },
    // the emails the runner offers (seed.messages: id → the MessagePart tree messages.getFull returns)
    messages: {
      getFull: async (id) => { const m = state.msgs[id] || (seed.messages || {})[id]; if (!m) throw new Error('no message'); return m; },
      query: async ({ headerMessageId, author, subject, fromDate }) => {
        if (!headerMessageId) return { messages: Object.values(state.heads).filter((m) => (!author || String(m.author).toLowerCase().includes(author)) && (!subject || m.subject.includes(subject)) && (!fromDate || new Date(m.date) > fromDate)) };
        const m = state.library[headerMessageId]; return { messages: m ? [{ id: m.id, headerMessageId, tags: m.tags.slice() }] : [] }; },
      update: async (id, { tags }) => { const m = byId(id); if (!m) throw new Error('no message'); if (tags) m.tags = tags.slice(); },
      tags: {
        list: async () => state.tags.slice(),
        create: async (key, tag, color) => { if (state.tags.some((x) => x.key === key)) throw new Error('exists'); state.tags.push({ key, tag, color }); },
      },
      // (attachments: a test adds them to its message as { files: [{ name, contentType, text }] })
      listAttachments: async (id) => ((state.msgs[id] || {}).files || []).map((f, i) => ({ name: f.name, contentType: f.contentType, size: f.text.length, partName: `1.${i + 2}` })),
      getAttachmentFile: async (id, part) => { const f = ((state.msgs[id] || {}).files || [])[Number(part.split('.')[1]) - 2]; if (!f) throw new Error('none'); return new File([f.text], f.name, { type: f.contentType }); },
      onNewMailReceived: onNewMail,
    },
    composeAction: {
      setBadgeText: ({ tabId, text }) => { state.compose[tabId] = text; return ok(); },
      setBadgeBackgroundColor: () => ok(),
      setTitle: ({ title }) => { state.composeTitle = title; return ok(); },
      setLabel: ({ label }) => { state.composeLabel = label; return ok(); },
    },
    // a new message: recorded with its attachments as text (the runner checks what would be sent)
    compose: {
      beginNew: async (d) => {
        const attachments = [];
        for (const a of d.attachments || []) attachments.push({ name: a.file.name, type: a.file.type, text: await a.file.text() });
        state.composed.push({ ...d, attachments });
        return { id: state.next++ };
      },
      onBeforeSend,
      onAfterSend,
    },
    accounts: {
      getDefault: async () => (seed.account || null),
      list: async () => (seed.account ? [seed.account] : []),
    },
    identities: { getDefault: async () => (seed.account ? seed.account.identities[0] : null) },
    addressBooks: {
      list: async () => JSON.parse(JSON.stringify(seed.addressBooks || [])),
      contacts: {
        quickSearch: async (q) => (seed.addressBooks || []).flatMap((b) => b.contacts).filter((c) => c.vCard.toLowerCase().includes(String(q).toLowerCase())),
        ...onContact,
      },
    },
    permissions: {
      contains: async ({ origins }) => origins.every((o) => state.permissions.includes(o)),
      request: ({ origins }) => {
        if (!userInput) return Promise.reject(new Error('permissions.request may only be called from a user input handler'));
        state.requested = (state.requested || 0) + 1;
        for (const o of origins) if (!state.permissions.includes(o)) state.permissions.push(o);
        return Promise.resolve(true);
      },
    },
    // opening an email by its Message-ID: recorded; an unknown one is not found
    messageDisplay: { getDisplayedMessage: async () => (seed.displayed || null), open: async (o) => { if (!(seed.knownMessageIds || []).includes(o.headerMessageId)) throw new Error('not found'); state.openedEmails = (state.openedEmails || []).concat(o.headerMessageId); return {}; } },
    // the shortcuts the manifest suggests (seed.shortcuts can change one, as a person can in Thunderbird)
    commands: {
      getAll: async () => {
        const m = await (await fetch('/manifest.json')).json();
        return Object.entries(m.commands || {}).map(([name, c]) => ({ name, description: c.description, shortcut: (seed.shortcuts || {})[name] ?? c.suggested_key.default }));
      },
      onCommand,
      onChanged: listeners('commands.onChanged'),
    },
  };
}());
