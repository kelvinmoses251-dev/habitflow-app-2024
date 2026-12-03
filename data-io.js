// data-io.js: what comes into the app as a file, and the one file that holds everything stored.
//
//   Import   habits from a CSV: either the spreadsheet Habitly itself exports (one row per check-in, see
//            stats-export.js), or a simple list with a "name" column and optional "category" and "frequency".
//            readImport() only reads and reports: what would be added, what is skipped and why, and each row
//            that cannot be used. Nothing is stored until the person confirms (data-import.js).
//   Export   fullExport() gathers the account, the stored profile, every habit and what is kept on this device
//            into one object, written out as JSON.
//
// Pure: no page, no network. Unit tests: node --test tests/data-io.test.js
//
// Text from a file is only ever kept as text. A cell that looks like a formula (=, +, -, @) is not special here:
// it is a name like any other, and the page shows names with textContent.

export const MAX_BYTES = 1024 * 1024;       // a megabyte: far more than any list of habits needs
export const MAX_ROWS = 500;                // rows of a simple list; habits in a file of check-ins
export const NAME_MAX = 60;                 // as in the habit form
const MAX_CHECKIN_ROWS = 40000;             // a bound on work; a megabyte holds fewer rows than this
export const tooBig = size => size > MAX_BYTES;

// ── Bytes to text ──────────────────────────────────────────
// Spreadsheets save CSV as UTF-8 (with or without a mark), as UTF-16 ("Unicode text"), or in an older Windows
// encoding. { text, note }: text is null when the file is not text at all; note says when letters may be wrong.
export function decodeBytes(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const as = (enc, from = 0, fatal = false) => new TextDecoder(enc, { fatal }).decode(b.subarray(from));
  let text, note = '';
  if (b[0] === 0xFF && b[1] === 0xFE) text = as('utf-16le', 2);
  else if (b[0] === 0xFE && b[1] === 0xFF) text = as('utf-16be', 2);
  else {
    try { text = as('utf-8', b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF ? 3 : 0, true); }
    catch (_) { text = as('windows-1252'); note = 'This file was not saved as UTF-8, so some letters may be wrong. Check the names below.'; }
  }
  if (/\u0000/.test(text)) return { text: null, note: '' };        // a spreadsheet file, a picture: not a CSV
  return { text, note };
}

// ── CSV ────────────────────────────────────────────────────
// Rows of cells. Quoted cells may hold the separator, line breaks and doubled quotes. The separator is whichever
// of comma, semicolon or tab the first line uses most. Empty lines are dropped. Never throws.
export function parseCsv(input) {
  const text = String(input == null ? '' : input).replace(/^﻿/, '');
  if (!text) return [];
  const first = text.split(/\r?\n|\r/, 1)[0];
  const count = ch => first.split(ch).length - 1;
  const sep = [',', ';', '\t'].reduce((best, ch) => (count(ch) > count(best) ? ch : best), ',');
  const rows = [];
  let row = [], cell = '', quoted = false, wasQuoted = false;
  const endCell = () => { row.push(wasQuoted ? cell : cell.trim()); cell = ''; wasQuoted = false; };
  const endRow = () => { endCell(); if (row.length > 1 || row[0] !== '') rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { quoted = true; wasQuoted = true; cell = ''; }
    else if (ch === sep) endCell();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else cell += ch;
  }
  if (cell !== '' || row.length || wasQuoted) endRow();
  return rows;
}

// One cell as the plain text it stands for: no control characters, and without the apostrophe that Habitly's own
// export (and careful spreadsheets) put in front of a value that would otherwise be run as a formula.
function plain(value) {
  const s = String(value == null ? '' : value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}
const keyOf = name => name.toLowerCase();
const isRealDay = v => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1970 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

// "Every day", "Mon, Wed, Fri", "3 times a week", "Once a month" (as stats-export.js writes them), or the plain
// words daily, weekly, monthly. Returns { frequency, schedule } (schedule only when it says more), or null.
const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function readSchedule(words) {
  const w = String(words || '').toLowerCase().trim();
  if (w === '' || w === 'daily' || w === 'every day') return { frequency: 'daily' };
  if (w === 'weekly' || w === 'once a week') return { frequency: 'weekly' };
  if (w === 'monthly' || w === 'once a month') return { frequency: 'monthly' };
  const times = /^([2-7]) times a week$/.exec(w);
  if (times) return { frequency: 'weekly', schedule: { type: 'times', times: +times[1] } };
  const days = w.split(/[\s,]+/).filter(Boolean).map(d => DAY_NAMES.indexOf(d.slice(0, 3)));
  if (days.length && days.every(d => d >= 0)) {
    const set = [...new Set(days)].sort((a, b) => a - b);
    return set.length === 7 ? { frequency: 'daily' } : { frequency: 'daily', schedule: { type: 'days', days: set } };
  }
  return null;
}

// readImport(text, { cats: [{ key, label }], existing: [names you already have], today: 'YYYY-MM-DD' })
// → { error, kind, habits, skipped, problems, counts }
//   error     why the whole file cannot be used ('' when it can)
//   kind      'list' or 'check-ins'
//   habits    what would be added: { name, category, frequency, schedule?, completedDates, target?, progress?, moods?, backfilled? }
//   skipped   { name, reason }: already here, or twice in the file
//   problems  { line, message }: rows that cannot be used, by their line in the file
//   counts    { rows, habits, checkins, skipped, problems }
export function readImport(text, opts = {}) {
  const cats = Array.isArray(opts.cats) ? opts.cats : [];
  const today = typeof opts.today === 'string' ? opts.today : '9999-12-31';
  const have = new Set((Array.isArray(opts.existing) ? opts.existing : []).map(n => keyOf(plain(n))));
  const out = { error: '', kind: null, habits: [], skipped: [], problems: [], counts: { rows: 0, habits: 0, checkins: 0, skipped: 0, problems: 0 } };
  const stop = message => { out.error = message; out.habits = []; out.skipped = []; out.problems = []; return out; };
  const rows = parseCsv(text);
  if (!rows.length) return stop('This file is empty.');
  const head = rows[0].map(c => plain(c).toLowerCase());
  const col = name => head.findIndex(h => h === name || h.startsWith(name + ' '));
  const at = { date: col('date'), habit: col('habit'), name: col('name'), category: col('category'), frequency: col('frequency'), schedule: col('schedule'), count: col('count'), late: col('filled in late'), mood: col('mood') };
  const checkins = at.date >= 0 && at.habit >= 0;
  if (!checkins && at.name < 0 && at.habit < 0) return stop('The first line must name the columns. Use "name", and if you like "category" and "frequency", or choose a spreadsheet exported from Habitly.');
  const body = rows.slice(1);
  if (!body.length) return stop('This file has no rows under its first line.');
  out.kind = checkins ? 'check-ins' : 'list';
  out.counts.rows = body.length;
  if (!checkins && body.length > MAX_ROWS) return stop(`This file has ${body.length} rows. The most that can be imported at once is ${MAX_ROWS}.`);
  if (checkins && body.length > MAX_CHECKIN_ROWS) return stop(`This file has ${body.length} rows, which is more than can be imported at once.`);

  const catOf = word => { const w = word.toLowerCase(); return w === '' ? '' : (cats.find(c => c.key === w || String(c.label).toLowerCase() === w) || {}).key || null; };
  const fallbackCat = cats.length ? cats[0].key : 'health';
  const found = new Map();                                     // name (lower case) → the habit being built
  const dropped = new Set();                                   // names already said to be skipped
  const problem = (i, message) => out.problems.push({ line: i + 2, message });
  const skip = (name, reason) => out.skipped.push({ name, reason });
  const cell = (r, i) => (i >= 0 ? plain(r[i]) : '');

  body.forEach((r, i) => {
    const name = cell(r, checkins ? at.habit : at.name >= 0 ? at.name : at.habit);
    if (!name) return problem(i, 'This row has no name.');
    if (name.length > NAME_MAX) return problem(i, `The name is longer than ${NAME_MAX} characters.`);
    const catWord = cell(r, at.category), category = catOf(catWord);
    if (category === null) return problem(i, `"${catWord}" is not one of the categories.`);
    const key = keyOf(name);

    if (!checkins) {
      const freqWord = cell(r, at.frequency), sched = readSchedule(freqWord);
      if (!sched) return problem(i, `"${freqWord}" is not daily, weekly or monthly.`);
      if (have.has(key)) return skip(name, 'You already have a habit with this name.');
      if (found.has(key)) return skip(name, 'It is in the file twice.');
      found.set(key, { name, category: category || fallbackCat, frequency: sched.frequency, ...(sched.schedule ? { schedule: sched.schedule } : {}), completedDates: [] });
      return;
    }

    const day = cell(r, at.date);
    if (!isRealDay(day)) return problem(i, `"${day}" is not a real date. Dates are written like 2026-03-14.`);
    if (day > today) return problem(i, `${day} is still to come.`);
    const schedWord = cell(r, at.schedule), sched = readSchedule(schedWord);
    if (!sched) return problem(i, `"${schedWord}" is not a schedule Habitly knows.`);
    if (have.has(key)) { if (!dropped.has(key)) { dropped.add(key); skip(name, 'You already have a habit with this name.'); } return; }
    let h = found.get(key);
    if (!h) { h = { name, category: category || fallbackCat, frequency: sched.frequency, completedDates: [], last: '' }; found.set(key, h); }
    if (h.completedDates.includes(day)) return;
    h.completedDates.push(day);
    if (day >= h.last) {                                       // the newest row says what the habit is now
      h.last = day; h.frequency = sched.frequency; if (category) h.category = category;
      if (sched.schedule) h.schedule = sched.schedule; else delete h.schedule;
    }
    const count = /^(\d+(?:\.\d+)?)\s*(.*)$/.exec(cell(r, at.count));
    if (count && +count[1] > 0 && +count[1] <= 100000) {
      (h.progress ||= {})[day] = +count[1];
      h.unit = count[2].slice(0, 12).trim();
    }
    const mood = +cell(r, at.mood);
    if (Number.isInteger(mood) && mood >= 1 && mood <= 5) (h.moods ||= {})[day] = mood;
    if (cell(r, at.late).toLowerCase() === 'yes') (h.backfilled ||= {})[day] = true;
    out.counts.checkins++;
  });

  if (found.size > MAX_ROWS) return stop(`This file holds ${found.size} habits. The most that can be imported at once is ${MAX_ROWS}.`);
  out.habits = [...found.values()].map(h => {
    const { last, unit, ...habit } = h;
    habit.completedDates.sort();
    if (habit.progress) habit.target = { amount: Math.max(...Object.values(habit.progress)), unit: unit || '', step: 1 };
    return habit;
  });
  out.counts.habits = out.habits.length;
  out.counts.skipped = out.skipped.length;
  out.counts.problems = out.problems.length;
  return out;
}

// The document stored for one imported habit: the same shape the habit form makes, with only the fields that have
// a value. A habit that comes with history starts on the day of its first check-in.
export function habitDoc(h, { userId, now = Date.now(), order = now } = {}) {
  const first = h.completedDates && h.completedDates[0];
  const [y, m, d] = first ? first.split('-').map(Number) : [];
  const doc = {
    userId, name: h.name, category: h.category, frequency: h.frequency || 'daily',
    completedDates: [...(h.completedDates || [])],
    createdAt: (first ? new Date(Math.min(now, new Date(y, m - 1, d, 12).getTime())) : new Date(now)).toISOString(),
    order,
  };
  for (const k of ['schedule', 'target', 'progress', 'moods', 'backfilled']) if (h[k] && Object.keys(h[k]).length) doc[k] = h[k];
  return doc;
}

// ── Everything, in one file ────────────────────────────────
// A push token lets a server send notifications to one browser. The file says that one exists, never all of it.
const shortToken = t => (typeof t === 'string' && t ? `(a push token ending in ${t.slice(-6)})` : t);
const opened = v => { if (typeof v !== 'string' || !/^[[{]/.test(v)) return v; try { return JSON.parse(v); } catch (_) { return v; } };

// fullExport({ madeAt, user, profile, habits, storage: { key: value }, caches: [{ name, files }] })
export function fullExport({ madeAt, user = {}, profile, habits, storage, caches } = {}) {
  const p = profile && typeof profile === 'object' ? JSON.parse(JSON.stringify(profile)) : {};
  if ('fcmToken' in p) p.fcmToken = shortToken(p.fcmToken);
  if (p.devices && typeof p.devices === 'object') for (const d of Object.values(p.devices)) if (d && typeof d === 'object' && 'token' in d) d.token = shortToken(d.token);
  const kept = {};
  for (const [k, v] of Object.entries(storage && typeof storage === 'object' ? storage : {})) {
    kept[k] = /^firebase:/.test(k) ? '(your sign-in session on this device: left out of this file)' : opened(v);
  }
  const meta = user.metadata || {};
  return {
    about: 'Everything Habitly stores for this account and keeps on this device. This file was made on your device and sent nowhere.',
    format: 'habitly-export', version: 1,
    exportedAt: madeAt || new Date().toISOString(),
    account: {
      id: user.uid || '', name: user.displayName || '', email: user.email || '', emailVerified: !!user.emailVerified,
      createdAt: meta.creationTime || '', lastSignInAt: meta.lastSignInTime || '',
      signInWith: Array.isArray(user.providerData) ? user.providerData.map(x => x && x.providerId).filter(Boolean) : [],
    },
    profile: p,
    habits: Array.isArray(habits) ? JSON.parse(JSON.stringify(habits)) : [],
    thisDevice: { storage: kept, caches: Array.isArray(caches) ? caches.map(c => ({ name: String(c.name), files: Number(c.files) || 0 })) : [] },
  };
}
