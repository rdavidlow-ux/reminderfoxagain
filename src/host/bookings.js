'use strict';
// The booking details shops, airlines and hotels put in their emails for programs to read (0.9.9): schema.org data, as
// JSON-LD or as microdata, which the add-on's background page collects from the HTML. They say exactly when and where,
// where the text of such an email is mostly tables. Plain functions: test/mailcal.test.js.
//
// bookingsOf(data, { now, tr, time }) → [{ summary, date, time, endDate, endTime, location, notes, url, start }]
//   data    what was found: objects as in JSON-LD ({ "@type": "FlightReservation", … }), also in lists and "@graph"
//   tr      translates; time(ms) writes a time of day
//   dates and times are this computer's; when the email gives a time of day somewhere else, that one is in the notes
// Left out: what is over, cancelled, or has no date. The email is someone else's text: only short texts are taken from it.

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MAX = 40; // bookings looked at in one email

const first = (v) => (Array.isArray(v) ? v[0] : v);
function text(v, max = 200) {
  v = first(v);
  if (v && typeof v === 'object') v = v['@value'] != null ? v['@value'] : v.name;
  v = first(v);
  return typeof v === 'string' || typeof v === 'number' ? String(v).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}
const obj = (v) => { v = first(v); return v && typeof v === 'object' ? v : typeof v === 'string' ? { name: v } : {}; };
const typeOf = (o) => [].concat((o && o['@type']) || []).map((t) => String(t).replace(/^.*[/#:]/, ''));
const link = (v) => { const u = text(typeof first(v) === 'object' ? (first(v) || {})['@id'] || (first(v) || {}).target || (first(v) || {}).url : v, 500); return /^https?:\/\/[^\s<>"]+$/i.test(u) ? u : ''; };

// "2027-03-04", "2027-03-04T20:15", "2027-03-04T20:15:00-08:00", "…Z" → { ms, day (no time), there: 'HH:MM' when that is
// the time of day somewhere else }
function when(v) {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?\s*$/i.exec(text(v));
  if (!m) return null;
  const [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4] || 0, m[5] || 0].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const here = new Date(y, mo - 1, d, h, mi);
  if (!m[4]) return { ms: here.getTime(), day: true };
  if (!m[6]) return { ms: here.getTime() };
  const z = /^z$/i.test(m[6]) ? 0 : (m[6][0] === '-' ? -1 : 1) * (Number(m[6].slice(1, 3)) * 60 + Number(m[6].slice(-2)));
  const ms = Date.UTC(y, mo - 1, d, h, mi) - z * 60000;
  const same = new Date(ms).getHours() === h && new Date(ms).getMinutes() === mi && new Date(ms).getDate() === d;
  return { ms, ...(same || /^z$/i.test(m[6]) ? {} : { there: here.getTime() }) };
}
function address(v) {
  v = first(v);
  if (typeof v === 'string') return text(v);
  if (!v || typeof v !== 'object') return '';
  return ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode'].map((k) => text(v[k], 100)).filter(Boolean).join(', ') || text(v.name);
}
function place(v) { const o = obj(v); const a = address(o.address); const n = text(o.name); return [n, a && a !== n ? a : ''].filter(Boolean).join(', '); }
const airport = (v) => { const o = obj(v); const [n, c] = [text(o.name, 80), text(o.iataCode, 5)]; return { short: c || n, long: n && c ? `${n} (${c})` : n || c }; };

// everything with a type we know, wherever it is in the data
function collect(data, out = [], depth = 0) {
  if (!data || typeof data !== 'object' || depth > 6 || out.length >= MAX) return out;
  if (Array.isArray(data)) { for (const x of data.slice(0, 200)) collect(x, out, depth + 1); return out; }
  if (typeOf(data).some((t) => READ[t] || /Event$/.test(t))) { out.push(data); return out; }
  for (const k of ['@graph', 'itemListElement', 'item', 'mainEntity', 'orderDelivery', 'subReservation', 'reservations']) if (data[k]) collect(data[k], out, depth + 1);
  return out;
}

const reservation = (o, tr) => [text(o.reservationNumber || o.reservationId || o.confirmationNumber, 60)].filter(Boolean).map((n) => tr('Reservation number: {n}', { n }));
function trip(word) {
  return (o, tr) => {
    const t = obj(o.reservationFor); const from = obj(t.departureStation || t.departureBusStop); const to = obj(t.arrivalStation || t.arrivalBusStop);
    const n = text(t.trainNumber || t.busNumber || t.trainName || t.busName || t.name, 40);
    const [a, b] = [text(from), text(to)];
    return { summary: [n && tr(word, { n }), a && b ? `${a} → ${b}` : ''].filter(Boolean).join(', '), start: when(t.departureTime), end: when(t.arrivalTime), location: [place(from), text(t.departurePlatform, 20)].filter(Boolean).join(', '),
      notes: [text(t.provider || o.provider), ...reservation(o, tr)] };
  };
}
function eventOf(e, o, tr) {
  return { summary: text(e.name), start: when(e.startDate), end: when(e.endDate), location: place(e.location), notes: [...(o ? reservation(o, tr) : [])], url: link(e.url) };
}
const READ = {
  FlightReservation: (o, tr) => {
    const f = obj(o.reservationFor); const [from, to] = [airport(f.departureAirport), airport(f.arrivalAirport)];
    const line = obj(f.airline || o.airline || f.provider); const code = text(line.iataCode, 5); const n = text(f.flightNumber, 12);
    const number = code && !n.toUpperCase().startsWith(code.toUpperCase()) ? `${code} ${n}` : n;
    const gate = [text(f.departureTerminal, 10) && tr('Terminal {n}', { n: text(f.departureTerminal, 10) }), text(f.departureGate, 10) && tr('Gate {n}', { n: text(f.departureGate, 10) })].filter(Boolean);
    return { summary: [number && tr('Flight {n}', { n: number }), from.short && to.short ? `${from.short} → ${to.short}` : ''].filter(Boolean).join(', '), start: when(f.departureTime || f.departureDay), end: when(f.arrivalTime), location: [from.long, ...gate].filter(Boolean).join(', '), notes: [text(line.name), ...reservation(o, tr)] };
  },
  TrainReservation: trip('Train {n}'),
  BusReservation: trip('Bus {n}'),
  LodgingReservation: (o, tr) => {
    const h = obj(o.reservationFor); const tel = text(h.telephone, 40);
    return { summary: tr('Hotel: {name}', { name: text(h.name) }), named: text(h.name), start: when(o.checkinTime || o.checkinDate || o.checkInTime), end: when(o.checkoutTime || o.checkoutDate || o.checkOutTime), location: place(h), notes: [...reservation(o, tr), tel] };
  },
  FoodEstablishmentReservation: (o, tr) => { const h = obj(o.reservationFor); return { summary: tr('Restaurant: {name}', { name: text(h.name) }), named: text(h.name), start: when(o.startTime), end: when(o.endTime), location: place(h), notes: reservation(o, tr) }; },
  RentalCarReservation: (o, tr) => {
    const c = obj(o.reservationFor); const who = text(obj(c.rentalCompany || c.provider || o.provider).name) || text(c.name);
    return { summary: tr('Rental car: {name}', { name: who }), named: who, start: when(o.pickupTime), end: when(o.dropoffTime), location: place(o.pickupLocation), notes: reservation(o, tr) };
  },
  EventReservation: (o, tr) => eventOf(obj(o.reservationFor), o, tr),
  ParcelDelivery: (o, tr) => {
    const [a, b] = [when(o.expectedArrivalFrom), when(o.expectedArrivalUntil)]; const no = text(o.trackingNumber, 60);
    const what = text(o.itemShipped) || text(obj(obj(o.partOfOrder).merchant || obj(o.partOfOrder).seller).name) || text(obj(o.carrier || o.provider).name) || no;
    const one = a && b && dayKey(new Date(a.ms)) !== dayKey(new Date(b.ms)); // some days: it is there by the last one
    return { summary: tr('Delivery: {name}', { name: what }), named: what, start: one ? { ms: b.ms, day: true } : a || (b && { ms: b.ms, day: true }), end: one || !a ? null : b,
      location: '', notes: [text(obj(o.carrier || o.provider).name), no && tr('Tracking number: {n}', { n: no })], url: link(o.trackingUrl) };
  },
  Invoice: (o, tr) => {
    const who = text(obj(o.provider || o.broker).name); const p = obj(o.totalPaymentDue || o.minimumPaymentDue);
    const d = when(o.paymentDueDate || o.paymentDue);
    return { summary: tr('Bill: {name}', { name: who }), named: who, start: d && { ms: d.ms, day: true }, location: '', notes: [[text(p.price, 20), text(p.priceCurrency, 5)].filter(Boolean).join(' ')], url: link(o.url), bill: true };
  },
};

function bookingsOf(data, { now = Date.now(), tr = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] == null ? m : v[k])), time = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; } } = {}) {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const out = []; const seen = new Set();
  for (const o of collect(data)) {
    if (/Cancel/i.test(text(o.reservationStatus)) || /Cancel/i.test(text(o.eventStatus))) continue;
    const t = typeOf(o).find((x) => READ[x]);
    const b = t ? READ[t](o, tr) : eventOf(o, null, tr);
    if (!b.start || !b.summary || b.named === '' || b.start.ms < today.getTime()) continue;
    const s = new Date(b.start.ms); const e = b.end && b.end.ms > b.start.ms ? new Date(b.end.ms) : null;
    const notes = [b.start.there != null ? tr('Local time there: {time}', { time: time(b.start.there) }) : '', ...b.notes].filter(Boolean);
    const r = {
      summary: b.summary, date: dayKey(s), time: b.start.day ? null : `${pad(s.getHours())}:${pad(s.getMinutes())}`,
      endDate: e && dayKey(e) !== dayKey(s) ? dayKey(e) : null, endTime: e && !b.start.day ? `${pad(e.getHours())}:${pad(e.getMinutes())}` : null,
      location: b.location || '', notes: notes.join('\n'), url: b.url || '', start: b.start.ms, ...(b.bill ? { bill: true } : {}),
    };
    if (b.end && b.end.day && !b.start.day && r.endDate) r.endTime = r.time; // (only the day it ends is known)
    const key = `${r.summary}|${r.start}`; // several travellers, one flight
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out.sort((a, b) => a.start - b.start);
}

module.exports = { bookingsOf };
