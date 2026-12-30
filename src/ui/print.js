'use strict';
/* global RF */
// ReminderFoxAgain: Print, and Save as PDF (0.9.9). What is printed is made for paper: a plain list or an agenda, black on
// white, put in #printDoc, which only the printer sees (styles.css, @media print). The desktop app prints and writes the
// PDF through Electron (src/main.js, print:*); in Thunderbird its own print window does both.
(function () {
  const A = window.__rf;
  const { S, listName } = A;
  const { fmt, esc, T, dayKey, parseKey, addDays } = RF;
  const $ = (id) => document.getElementById(id);
  const ls = { get: (k) => { try { return localStorage.getItem(`rf.${k}`); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(`rf.${k}`, v); } catch (e) { /* not kept */ } } };
  const listView = $('listView');

  const page = document.createElement('div');
  page.id = 'printDoc';
  page.setAttribute('translate', 'no'); // (its words are translated here)
  page.setAttribute('aria-hidden', 'true');
  document.body.appendChild(page);

  // ------------------------------------------------------------ the page
  const box = (done) => `<span class="pd-box">${done ? '✓' : ''}</span>`;
  const titleOf = (r) => `${r.important ? '★ ' : ''}${esc(r.summary || T('(no description)'))}`;
  function more(r, opts) {
    const small = [opts.notes && r.location, opts.list && r.list && listName(r.list), r.subName, (r.categories || []).join(', ')].filter(Boolean).map(esc).join(' · ');
    return (small ? `<div class="pd-small">${small}</div>` : '') + (opts.notes && r.notes ? `<div class="pd-notes">${esc(r.notes.trim())}</div>` : '');
  }
  const timeCell = (r) => (r.allDay || r.start == null ? '' : `${fmt.time(r.start)}${r.kind === 'event' && r.end > r.start && dayKey(r.end) === dayKey(r.start) ? ` – ${fmt.time(r.end)}` : ''}`);
  // an event over several days says until when
  function lastDay(r) {
    if (r.kind !== 'event' || r.end == null || r.end <= r.start) return '';
    const last = dayKey(r.allDay ? r.end - 1 : r.end);
    return last > dayKey(r.start) ? ` <span class="pd-until">(${esc(fmt.date(r.start))} – ${esc(fmt.date(parseKey(last)))})</span>` : '';
  }
  const row = (r, cells, opts) => `<tr class="${r.completed ? 'pd-done' : ''}"><td class="pd-chk">${box(r.completed)}</td>${cells}<td class="pd-what"><span>${titleOf(r)}</span>${lastDay(r)}${more(r, opts)}</td></tr>`;
  const table = (rows) => `<table>${rows}</table>`;
  const nothing = () => `<p>${esc(T('Nothing to show.'))}</p>`;
  function put(title, html) {
    RF.setHTML(page, `<h1>${esc(title)}</h1><div class="pd-date">${esc(fmt.long(Date.now()))}</div>${html || nothing()}`);
    page.dataset.title = title;
  }

  // the Reminders list or a to-do list, with the rows, the order and the headings it has on the screen
  function shownTitle() {
    if (S.tab === 'month') return calSpan().title;
    if (S.search.trim()) return T('Search: {s}', { s: S.search.trim() });
    if (S.tab !== 'reminders') return A.curList() ? listName(A.curList()) : T('All lists');
    if (S.filter === 'day') return fmt.long(parseKey(S.selDay));
    if (S.filter === 'month') return fmt.month(parseKey(S.selDay));
    const o = $('remFilter').selectedOptions[0];
    return `${T('Reminders')}: ${o ? o.textContent : ''}`;
  }
  function listPage(opts) {
    const todo = S.tab !== 'reminders';
    const by = new Map((todo ? S.todos : S.rows).map((r) => [todo ? r.uid : A.keyOf(r), r]));
    let rows = ''; // (one table, so the columns stand under each other)
    for (const tr of listView.querySelectorAll('tbody tr')) {
      if (tr.classList.contains('sep')) { const td = tr.querySelector('td').cloneNode(true); for (const x of td.querySelectorAll('.sep-count')) x.remove(); rows += `<tr class="pd-head"><td colspan="4">${esc(td.textContent.trim())}</td></tr>`; continue; }
      const r = by.get(todo ? tr.dataset.uid : tr.dataset.key);
      if (!r) continue;
      const start = tr.dataset.start ? Number(tr.dataset.start) : todo ? null : r.start;
      const it = todo ? { ...r, start, completed: tr.classList.contains('done') } : r;
      const day = todo ? (r.date ? fmt.date(parseKey(r.date)) : '') : `${fmt.weekday(r.start)}, ${fmt.date(r.start)}`;
      const time = todo ? (r.date && r.time ? fmt.time(parseKey(r.date).getTime() + r.time.split(':').reduce((h, m) => h * 60 + Number(m), 0) * 60000) : '') : timeCell(r);
      rows += row(it, `<td class="pd-day">${esc(day)}</td><td class="pd-time">${esc(time)}</td>`, { ...opts, list: todo && !A.curList() });
    }
    put(shownTitle(), rows && table(rows));
  }

  // days with what is on them, from a day up to (not with) another
  function agendaPage(items, from, to, title, opts) {
    const days = new Map();
    for (const r of items) {
      if (r.start >= to.getTime() || (r.end > r.start ? r.end : r.start + 1) <= from.getTime()) continue;
      const k = dayKey(Math.max(r.start, from.getTime()));
      if (!days.has(k)) days.set(k, []);
      days.get(k).push(r);
    }
    let html = ''; const times = items.some((r) => !r.allDay);
    for (const k of [...days.keys()].sort()) {
      const rows = days.get(k).sort((a, b) => (b.allDay - a.allDay) || a.start - b.start || String(a.summary).localeCompare(String(b.summary)));
      html += `<section><h2>${esc(fmt.long(parseKey(k)))}</h2>${table(rows.map((r) => row(r, times ? `<td class="pd-time pd-same">${esc(timeCell(r))}</td>` : '', { ...opts, list: r.kind === 'todo' })).join(''))}</section>`;
    }
    put(title, html);
  }
  function calSpan() {
    const d = parseKey(S.selDay);
    if (S.calMode === 'day') return { from: d, to: addDays(d, 1), title: fmt.long(d) };
    if (S.calMode === 'week') { const a = addDays(d, -((d.getDay() - (Number(S.settings.weekStart) || 0) + 7) % 7)); return { from: a, to: addDays(a, 7), title: `${fmt.date(a)} – ${fmt.date(addDays(a, 6))}` }; }
    const a = new Date(S.monthView.getFullYear(), S.monthView.getMonth(), 1);
    return { from: a, to: new Date(a.getFullYear(), a.getMonth() + 1, 1), title: fmt.month(a) };
  }

  function shownPage(opts) {
    if (S.tab !== 'month') { listPage(opts); return; }
    const c = calSpan();
    agendaPage(S.calRows || [], c.from, c.to, c.title, opts);
  }

  // one item with everything there is about it
  async function itemPage(sel) {
    const d = await window.rf.get(sel.uid, sel.start == null ? undefined : sel.start);
    if (!d) { put('', ''); return; }
    const day = (k) => fmt.long(parseKey(k)); const at = (k, t) => fmt.time(parseKey(k).getTime() + t.split(':').reduce((h, m) => h * 60 + Number(m), 0) * 60000);
    let when = d.date ? day(d.date) + (d.time ? `, ${at(d.date, d.time)}` : '') : T('No date');
    if (d.endDate || d.endTime) when += ` – ${[d.endDate && d.endDate !== d.date ? day(d.endDate) : '', d.endTime ? at(d.endDate || d.date, d.endTime) : ''].filter(Boolean).join(', ')}`;
    const lines = [[d.kind === 'todo' ? T('Due by') : T('Date'), when], [T('Repeat'), d.repeatText], [T('Location'), d.location], [T('List'), d.list && listName(d.list)], [T('Category'), (d.categories || []).join(', ')], [T('Link'), d.url], [T('Notes'), (d.notes || '').trim()]];
    put(d.display || d.summary || T('(no description)'), `<table class="pd-one">${lines.filter(([, v]) => v).map(([l, v]) => `<tr><th>${esc(l)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`);
  }

  // ------------------------------------------------------------ the window
  const SEL = () => { const tr = S.tab !== 'month' && S.selKey ? listView.querySelector(`tbody tr[data-key="${CSS.escape(S.selKey)}"]`) : null; return tr && { uid: tr.dataset.uid, start: tr.dataset.start ? Number(tr.dataset.start) : null, title: tr.querySelector('.c-desc .t').textContent }; };
  const pdf = typeof window.rf.printPdf === 'function';
  function openPrint(opts = {}) {
    if (S.welcome) return;
    const one = SEL();
    const opt = (v, label, on) => `<label class="inline-chk"><input type="radio" name="prWhat" value="${v}"${on ? ' checked' : ''}> <span translate="no">${esc(label)}</span></label>`;
    const d = window.__rfx.dlg('printDlg', {
      title: 'Print',
      body: opt('shown', S.tab === 'month' ? T('The calendar as shown ({name})', { name: shownTitle() }) : T('The list as shown ({name})', { name: shownTitle() }), !opts.one) +
        (one ? opt('one', T('The selected item ({name})', { name: one.title }), !!opts.one) : '') + opt('agenda', T('An agenda, day by day'), false) +
        `<div class="row pr-days"><label for="prFrom">From</label><input class="inp" type="date" id="prFrom" value="${S.today}"><label for="prTo">to</label><input class="inp" type="date" id="prTo" value="${dayKey(addDays(parseKey(S.today), 6))}"></div>` +
        `<label class="inline-chk"><input type="checkbox" class="chk" id="prNotes"${ls.get('printNotes') === '0' ? '' : ' checked'}> With places and notes</label>` +
        (pdf ? '' : '<div class="note">For a PDF, choose it in place of a printer in the next window.</div>'),
      foot: `<span class="spacer"></span><button type="button" class="btn" data-x>Cancel</button>${pdf ? '<button type="button" class="btn" id="prPdf">Save as PDF…</button>' : ''}<button type="submit" class="btn primary" id="prGo">Print…</button>`,
    });
    const what = () => d.querySelector('input[name=prWhat]:checked').value;
    const sync = () => { for (const el of d.querySelectorAll('.pr-days input')) el.disabled = what() !== 'agenda'; $('prNotes').disabled = what() === 'one'; };
    d.addEventListener('change', sync); sync();
    async function make() {
      ls.set('printNotes', $('prNotes').checked ? '1' : '0');
      const o = { notes: $('prNotes').checked };
      if (what() === 'one') await itemPage(one);
      else if (what() === 'agenda') {
        const [a, b] = [$('prFrom').value, $('prTo').value];
        if (!a || !b || b < a) { A.toast('The last day must be on or after the first.'); $('prTo').focus(); return false; }
        if (parseKey(b) - parseKey(a) > 800 * 86400000) { A.toast('Please choose at most two years.'); $('prTo').focus(); return false; }
        const end = addDays(parseKey(b), 1);
        const items = await A.rangeWithSubs(parseKey(a).getTime(), end.getTime(), { includeTodos: true }, 'month');
        agendaPage(items.filter((r) => !r.completed), parseKey(a), end, a === b ? fmt.long(parseKey(a)) : `${fmt.date(parseKey(a))} – ${fmt.date(parseKey(b))}`, o);
      } else shownPage(o);
      return true;
    }
    const go = async (fn) => {
      const ok = await A.guard(make());
      if (!ok) return;
      d.close();
      const title = document.title;
      document.title = page.dataset.title.slice(0, 80); // (the name a printer or a PDF gets)
      ready = true;
      try { await fn(); } finally { document.title = title; }
    };
    $('prGo').addEventListener('click', () => go(async () => { await A.guard(window.rf.printPaper()); done(); }));
    if (pdf) $('prPdf').addEventListener('click', () => go(async () => { const p = await A.guard(window.rf.printPdf(page.dataset.title)); done(); if (p) A.toast(`Exported to ${p}`, 4500); }));
    d.showModal();
    $('prGo').focus();
  }

  // Printed by the program's own Print command (Thunderbird's File menu): the list or the calendar as it is shown
  let ready = false;
  const done = () => { ready = false; };
  window.addEventListener('beforeprint', () => { if (!ready && !S.welcome) shownPage({ notes: ls.get('printNotes') !== '0' }); });
  window.addEventListener('afterprint', () => { if (!pdf) done(); });

  Object.assign(window.__rfx, { openPrint });
  $('printLink').addEventListener('click', () => openPrint());
})();
