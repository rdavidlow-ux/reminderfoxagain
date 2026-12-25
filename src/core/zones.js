'use strict';
// Time zones by name (0.9.7). A calendar file should describe each zone it uses (VTIMEZONE), but many only name it. The
// names are looked up in the engine's own table (Intl), which Node, Electron, Thunderbird and the phones' web views have.
//   zoneName(id)                  the zone an id stands for ("America/Toronto"), or null
//   namedZone(id)                 the ICAL.Timezone for it, or null
//   zoneText(id, name, fromYear)  the VTIMEZONE that describes it, for files other programs read
const ICAL = require('ical.js');

const MIN = 60000; const DAY = 86400000;
const pad = (n, w = 2) => String(n).padStart(w, '0');

// ---------------------------------------------------------------- names
// Windows' names for the zones, as Outlook and Exchange write them (Unicode CLDR, windowsZones.xml, December 2026):
// "Tokyo" is "Tokyo Standard Time"
const WINDOWS = 'Dateline=Etc/GMT+12;Aleutian=America/Adak;Hawaiian=Pacific/Honolulu;Marquesas=Pacific/Marquesas;'
  + 'Alaskan=America/Anchorage;Pacific=America/Los_Angeles;US Mountain=America/Phoenix;Mountain=America/Denver;'
  + 'British Columbia=America/Vancouver;Yukon=America/Whitehorse;Alberta=America/Edmonton;'
  + 'Central America=America/Guatemala;Central=America/Chicago;Easter Island=Pacific/Easter;'
  + 'Canada Central=America/Regina;Manitoba=America/Winnipeg;SA Pacific=America/Bogota;Eastern=America/New_York;'
  + 'Haiti=America/Port-au-Prince;Cuba=America/Havana;US Eastern=America/Indianapolis;'
  + 'Turks And Caicos=America/Grand_Turk;Paraguay=America/Asuncion;Atlantic=America/Halifax;Venezuela=America/Caracas;'
  + 'Central Brazilian=America/Cuiaba;SA Western=America/La_Paz;Pacific SA=America/Santiago;'
  + 'Newfoundland=America/St_Johns;Tocantins=America/Araguaina;E. South America=America/Sao_Paulo;'
  + 'SA Eastern=America/Cayenne;Argentina=America/Buenos_Aires;Greenland=America/Godthab;'
  + 'Montevideo=America/Montevideo;Magallanes=America/Punta_Arenas;Saint Pierre=America/Miquelon;Bahia=America/Bahia;'
  + 'Azores=Atlantic/Azores;Cape Verde=Atlantic/Cape_Verde;GMT=Europe/London;Greenwich=Atlantic/Reykjavik;'
  + 'Sao Tome=Africa/Sao_Tome;Morocco=Africa/Casablanca;W. Europe=Europe/Berlin;Central Europe=Europe/Budapest;'
  + 'Romance=Europe/Paris;Central European=Europe/Warsaw;W. Central Africa=Africa/Lagos;Jordan=Asia/Amman;'
  + 'GTB=Europe/Bucharest;Middle East=Asia/Beirut;Egypt=Africa/Cairo;E. Europe=Europe/Chisinau;Syria=Asia/Damascus;'
  + 'West Bank=Asia/Hebron;South Africa=Africa/Johannesburg;FLE=Europe/Kiev;Israel=Asia/Jerusalem;'
  + 'South Sudan=Africa/Juba;Kaliningrad=Europe/Kaliningrad;Sudan=Africa/Khartoum;Libya=Africa/Tripoli;'
  + 'Namibia=Africa/Windhoek;Arabic=Asia/Baghdad;Turkey=Europe/Istanbul;Arab=Asia/Riyadh;Belarus=Europe/Minsk;'
  + 'Russian=Europe/Moscow;E. Africa=Africa/Nairobi;Iran=Asia/Tehran;Arabian=Asia/Dubai;Astrakhan=Europe/Astrakhan;'
  + 'Azerbaijan=Asia/Baku;Mauritius=Indian/Mauritius;Saratov=Europe/Saratov;Georgian=Asia/Tbilisi;'
  + 'Volgograd=Europe/Volgograd;Caucasus=Asia/Yerevan;Afghanistan=Asia/Kabul;West Asia=Asia/Tashkent;'
  + 'Ekaterinburg=Asia/Yekaterinburg;Pakistan=Asia/Karachi;Qyzylorda=Asia/Qyzylorda;India=Asia/Calcutta;'
  + 'Sri Lanka=Asia/Colombo;Nepal=Asia/Katmandu;Central Asia=Asia/Bishkek;Bangladesh=Asia/Dhaka;Omsk=Asia/Omsk;'
  + 'Myanmar=Asia/Rangoon;SE Asia=Asia/Bangkok;Altai=Asia/Barnaul;W. Mongolia=Asia/Hovd;North Asia=Asia/Krasnoyarsk;'
  + 'N. Central Asia=Asia/Novosibirsk;Tomsk=Asia/Tomsk;China=Asia/Shanghai;North Asia East=Asia/Irkutsk;'
  + 'Singapore=Asia/Singapore;W. Australia=Australia/Perth;Taipei=Asia/Taipei;Ulaanbaatar=Asia/Ulaanbaatar;'
  + 'Aus Central W.=Australia/Eucla;Transbaikal=Asia/Chita;Tokyo=Asia/Tokyo;North Korea=Asia/Pyongyang;'
  + 'Korea=Asia/Seoul;Yakutsk=Asia/Yakutsk;Cen. Australia=Australia/Adelaide;AUS Central=Australia/Darwin;'
  + 'E. Australia=Australia/Brisbane;AUS Eastern=Australia/Sydney;West Pacific=Pacific/Port_Moresby;'
  + 'Tasmania=Australia/Hobart;Vladivostok=Asia/Vladivostok;Lord Howe=Australia/Lord_Howe;'
  + 'Bougainville=Pacific/Bougainville;Magadan=Asia/Magadan;Norfolk=Pacific/Norfolk;Sakhalin=Asia/Sakhalin;'
  + 'Central Pacific=Pacific/Guadalcanal;New Zealand=Pacific/Auckland;Fiji=Pacific/Fiji;'
  + 'Chatham Islands=Pacific/Chatham;Tonga=Pacific/Tongatapu;Samoa=Pacific/Apia;Line Islands=Pacific/Kiritimati';
const WINDOWS_OTHER = 'UTC-11=Etc/GMT+11;UTC-09=Etc/GMT+9;Pacific Standard Time (Mexico)=America/Tijuana;UTC-08=Etc/GMT+8;'
  + 'Mountain Standard Time (Mexico)=America/Mazatlan;Central Standard Time (Mexico)=America/Mexico_City;'
  + 'Eastern Standard Time (Mexico)=America/Cancun;UTC-02=Etc/GMT+2;UTC=Etc/UTC;Russia Time Zone 3=Europe/Samara;'
  + 'Russia Time Zone 10=Asia/Srednekolymsk;Russia Time Zone 11=Asia/Kamchatka;UTC+12=Etc/GMT-12;UTC+13=Etc/GMT-13';
let windows = null;
function windowsName(id) {
  if (!windows) {
    windows = new Map();
    const add = (list, end) => { for (const x of list.split(';')) { const [k, v] = x.split('='); windows.set(`${k}${end}`.toLowerCase(), v); } };
    add(WINDOWS, ' Standard Time'); add(WINDOWS_OTHER, '');
  }
  return windows.get(id.toLowerCase()) || null;
}
function known(name) { try { formatter(name); return true; } catch (e) { return false; } }
const names = new Map();
function zoneName(id) {
  const s = String(id == null ? '' : id).trim().replace(/^"(.*)"$/, '$1').trim();
  if (!s) return null;
  if (!names.has(s)) names.set(s, findName(s));
  return names.get(s);
}
function findName(s) {
  const win = windowsName(s);
  if (win) return known(win) ? win : null;
  // "GMT+02:00", "UTC-5": whole hours from UTC (in the table's names the sign is the other way round)
  const off = /^(?:GMT|UTC)\s*([+-])0?(\d{1,2})(?::?00)?$/i.exec(s);
  if (off) { const n = `Etc/GMT${off[1] === '+' ? '-' : '+'}${off[2]}`; return Number(off[2]) && known(n) ? n : null; }
  // "/mozilla.org/20050126_1/Europe/Berlin": the end of the path is the name. "America/New York": with a space
  const parts = s.replace(/ /g, '_').split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) { const n = parts.slice(i).join('/'); if (/^[A-Za-z]/.test(n) && known(n)) return n; }
  return null;
}

// ---------------------------------------------------------------- offsets
const formatters = new Map();
function formatter(name) {
  let f = formatters.get(name);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); formatters.set(name, f); }
  return f;
}
// how far the zone's clocks are ahead of UTC at the moment ms, in milliseconds
function offsetAt(name, ms) {
  const p = {};
  for (const x of formatter(name).formatToParts(ms)) p[x.type] = Number(x.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
// the clock changes of a (UTC) year: { base: the offset at its start, changes: [{ at, from, to }] }
const years = new Map();
function changesOf(name, year) {
  const key = `${name} ${year}`;
  let y = years.get(key);
  if (y) return y;
  y = { base: offsetAt(name, Date.UTC(year, 0, 1)), changes: [] };
  const end = Date.UTC(year + 1, 0, 1);
  let a = Date.UTC(year, 0, 1); let from = y.base;
  while (a < end) {
    const b = Math.min(a + 10 * DAY, end);
    const to = offsetAt(name, b);
    if (to !== from) {
      let lo = a; let hi = b; // the change is after lo, and at hi at the latest
      while (hi - lo > 1000) { const mid = lo + Math.floor((hi - lo) / 2000) * 1000; if (offsetAt(name, mid) === from) lo = mid; else hi = mid; }
      y.changes.push({ at: hi, from, to });
    }
    a = b; from = to;
  }
  years.set(key, y);
  return y;
}
function offsetOf(name, ms) {
  const y = changesOf(name, new Date(ms).getUTCFullYear());
  let off = y.base;
  for (const c of y.changes) if (ms >= c.at) off = c.to;
  return off;
}
// The offset at a time its clocks show (wall: that time as if it were UTC). An hour that comes twice, when the clocks go
// back, is the first one; one that is left out, when they go forward, counts on from before it (RFC 5545, 3.3.5).
function offsetOnWall(name, wall) {
  const near = new Set([new Date(wall - 2 * DAY).getUTCFullYear(), new Date(wall + 2 * DAY).getUTCFullYear()]);
  for (const y of near) for (const c of changesOf(name, y).changes) if (Math.abs(c.at - wall) < 2 * DAY) return wall < c.at + Math.max(c.from, c.to) ? c.from : c.to;
  return offsetOf(name, wall);
}

function namedZone(id) {
  const name = zoneName(id);
  if (!name) return null;
  const zone = new ICAL.Timezone({ tzid: String(id) });
  zone.named = name;
  // ical.js asks with the time this zone's clocks show, and, when it turns another time into one here, with that in UTC
  zone.utcOffset = (t) => {
    const ms = Date.UTC(t.year, t.month - 1, t.day, t.hour || 0, t.minute || 0, t.second || 0);
    return (t.zone && t.zone !== zone ? offsetOf(name, ms) : offsetOnWall(name, ms)) / 1000;
  };
  return zone;
}

// ---------------------------------------------------------------- descriptions
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const stamp = (ms) => { const d = new Date(ms); return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`; };
const utcOffset = (ms) => { const s = Math.abs(ms) / 1000; return `${ms < 0 ? '-' : '+'}${pad(Math.floor(s / 3600))}${pad(Math.floor(s / 60) % 60)}${s % 60 ? pad(s % 60) : ''}`; };
function shortName(name, ms) {
  try { const p = new Intl.DateTimeFormat('en-US', { timeZone: name, timeZoneName: 'short' }).formatToParts(ms).find((x) => x.type === 'timeZoneName'); return p ? p.value : ''; } catch (e) { return ''; }
}
// the ways to say a change's day as a rule for every year: "the 2nd Sunday of March", "the last Sunday of October"
function rulesFor(c) {
  const d = new Date(c.wall);
  const day = d.getUTCDate(); const month = d.getUTCMonth() + 1;
  const last = day + 7 > new Date(Date.UTC(d.getUTCFullYear(), month, 0)).getUTCDate();
  const nth = Math.ceil(day / 7);
  const ways = [...(nth <= 4 ? [nth] : []), ...(last ? [-1] : [])];
  return ways.map((n) => `${stamp(c.wall).slice(8)} ${c.from} ${c.to} FREQ=YEARLY;BYMONTH=${month};BYDAY=${n}${WD[d.getUTCDay()]}`);
}
// A VTIMEZONE for the years from fromYear on. The clock changes of the coming years are two yearly rules where they
// follow one (most zones do), so it holds for a meeting that repeats for ever; other changes are listed one by one, for
// ten years ahead.
function zoneText(id, name, fromYear) {
  const now = new Date().getUTCFullYear();
  const from = Math.max(1900, Number(fromYear) || now); // (before that, each town had a time of its own)
  const start = Math.min(from, now) - 1; const end = Math.max(from, now) + 10;
  const all = [];
  for (let y = start; y <= end; y++) for (const c of changesOf(name, y).changes) all.push({ ...c, wall: c.at + c.from });
  const inYear = (y) => all.filter((c) => new Date(c.wall).getUTCFullYear() === y);
  // the years at the end in which both changes keep to the same rules
  let since = null; let forward = null; let back = null;
  for (let y = end; y >= start; y--) {
    const list = inYear(y);
    const up = list.filter((c) => c.to > c.from); const down = list.filter((c) => c.to < c.from);
    if (up.length !== 1 || down.length !== 1) break;
    const f = rulesFor(up[0]).filter((r) => !forward || forward.includes(r)); const b = rulesFor(down[0]).filter((r) => !back || back.includes(r));
    if (!f.length || !b.length) break;
    since = y; forward = f; back = b;
  }
  if (since != null && since > now) since = null;
  const out = ['BEGIN:VTIMEZONE', `TZID:${id}`];
  const part = (c, more) => {
    const kind = c.to > c.from ? 'DAYLIGHT' : 'STANDARD'; const short = shortName(name, c.at + 60 * MIN);
    out.push(`BEGIN:${kind}`, `TZOFFSETFROM:${utcOffset(c.from)}`, `TZOFFSETTO:${utcOffset(c.to)}`, ...(short ? [`TZNAME:${short}`] : []), `DTSTART:${stamp(c.wall)}`, ...more, `END:${kind}`);
  };
  const single = all.filter((c) => since == null || new Date(c.wall).getUTCFullYear() < since);
  const base = changesOf(name, start).base;
  // before the first change there is (a zone without any: always)
  if (!all.length) part({ at: Date.UTC(start, 0, 1), wall: Date.UTC(1970, 0, 1), from: base, to: base }, []);
  else if (all[0].at > Date.UTC(start + 1, 0, 1) - DAY) part({ at: Date.UTC(start, 0, 1), wall: Date.UTC(start, 0, 1), from: base, to: base }, []);
  // changes alike share one part
  const alike = new Map();
  for (const c of single) { const k = `${c.from} ${c.to}`; if (!alike.has(k)) alike.set(k, []); alike.get(k).push(c); }
  for (const list of alike.values()) part(list[0], list.slice(1).map((c) => `RDATE:${stamp(c.wall)}`));
  if (since != null) for (const [c, rules] of [[inYear(since).find((x) => x.to > x.from), forward], [inYear(since).find((x) => x.to < x.from), back]]) part(c, [`RRULE:${rules[0].split(' ')[3]}`]);
  out.push('END:VTIMEZONE');
  return out.join('\r\n');
}

module.exports = { zoneName, namedZone, zoneText, offsetAt };
