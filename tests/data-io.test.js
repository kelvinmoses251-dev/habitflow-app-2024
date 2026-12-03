// Run with: node --test tests/data-io.test.js
// What comes into the app as a file (habits from a CSV) and the one file that holds everything stored.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'data-io.js')).href);
const loadExport = () => import(pathToFileURL(path.join(__dirname, '..', 'stats-export.js')).href);

const CATS = [['health', 'Health'], ['mind', 'Mind'], ['reading', 'Reading'], ['fitness', 'Fitness']].map(([key, label]) => ({ key, label }));
const catLabel = k => (CATS.find(c => c.key === k) || CATS[0]).label;
const TODAY = '2026-12-03';
const opts = (o = {}) => ({ cats: CATS, existing: [], today: TODAY, ...o });
const bytes = s => new TextEncoder().encode(s);

// ── Reading a CSV ──────────────────────────────────────────
test('parseCsv: quotes, doubled quotes, commas and line breaks inside a cell, any line ending', async () => {
  const { parseCsv } = await load();
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\n"two\nlines",z\r'), [['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', 'z']]);
  assert.deepEqual(parseCsv('﻿name,category\nRead,reading\n\n'), [['name', 'category'], ['Read', 'reading']], 'a byte order mark and empty lines are dropped');
  assert.deepEqual(parseCsv('name;category\nRead;reading'), [['name', 'category'], ['Read', 'reading']], 'semicolons, as some spreadsheets write');
  assert.deepEqual(parseCsv('name\tcategory\nRead\treading'), [['name', 'category'], ['Read', 'reading']], 'tabs');
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv('"never closed,a\nb'), [['never closed,a\nb']], 'an unclosed quote does not throw');
});

test('decodeBytes: UTF-8 with or without a mark, UTF-16 from Excel, and a fallback for older encodings', async () => {
  const { decodeBytes } = await load();
  assert.equal(decodeBytes(bytes('name\nCafé')).text, 'name\nCafé');
  assert.equal(decodeBytes(new Uint8Array([0xEF, 0xBB, 0xBF, 0x61])).text, 'a');
  assert.equal(decodeBytes(new Uint8Array([0xFF, 0xFE, 0x61, 0x00, 0x2C, 0x00, 0x62, 0x00])).text, 'a,b');
  assert.equal(decodeBytes(new Uint8Array([0xFE, 0xFF, 0x00, 0x61])).text, 'a');
  const latin = decodeBytes(new Uint8Array([0x43, 0x61, 0x66, 0xE9]));           // "Café" as Windows-1252
  assert.equal(latin.text, 'Café');
  assert.match(latin.note, /not saved as UTF-8/);
  assert.equal(decodeBytes(bytes('plain')).note, '');
  assert.equal(decodeBytes(new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0x00, 0x00, 0x00, 0x08])).text, null, 'a file that is not text is refused');
});

// ── A simple list ──────────────────────────────────────────
test('readImport: a simple name, category, frequency file', async () => {
  const { readImport } = await load();
  const r = readImport('Name, Category ,Frequency\nRead,Reading,daily\nRun,fitness,Weekly\nCall mum,,\nSave,MIND,monthly\n', opts());
  assert.equal(r.error, '');
  assert.equal(r.kind, 'list');
  assert.deepEqual(r.habits.map(h => [h.name, h.category, h.frequency]), [['Read', 'reading', 'daily'], ['Run', 'fitness', 'weekly'], ['Call mum', 'health', 'daily'], ['Save', 'mind', 'monthly']]);
  assert.ok(r.habits.every(h => h.completedDates.length === 0));
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.counts, { rows: 4, habits: 4, checkins: 0, skipped: 0, problems: 0 });
});

test('readImport: only a name column is enough, and columns may come in any order', async () => {
  const { readImport } = await load();
  assert.deepEqual(readImport('name\nRead\nRun', opts()).habits.map(h => h.name), ['Read', 'Run']);
  assert.deepEqual(readImport('frequency,name\nweekly,Run', opts()).habits.map(h => [h.name, h.frequency]), [['Run', 'weekly']]);
});

test('readImport: each row that cannot be used is listed with its line and the reason; the rest still come in', async () => {
  const { readImport } = await load();
  const r = readImport(['name,category,frequency', ',reading,daily', 'Read,knitting,daily', 'Run,fitness,hourly', 'x'.repeat(61) + ',health,daily', 'Good,health,daily'].join('\n'), opts());
  assert.deepEqual(r.habits.map(h => h.name), ['Good']);
  assert.deepEqual(r.problems.map(p => p.line), [2, 3, 4, 5]);
  assert.match(r.problems[0].message, /no name/i);
  assert.match(r.problems[1].message, /knitting/);
  assert.match(r.problems[2].message, /hourly/);
  assert.match(r.problems[3].message, /60/);
  assert.equal(r.counts.problems, 4);
});

test('readImport: a habit you already have is skipped by name, whatever its capitals; so is a repeat inside the file', async () => {
  const { readImport } = await load();
  const r = readImport('name\nread\nRun\n RUN \nSwim', opts({ existing: ['Read', 'Old one'] }));
  assert.deepEqual(r.habits.map(h => h.name), ['Run', 'Swim']);
  assert.deepEqual(r.skipped.map(s => s.name), ['read', 'RUN']);
  assert.match(r.skipped[0].reason, /already have/);
  assert.match(r.skipped[1].reason, /twice/);
  assert.equal(r.counts.skipped, 2);
});

test('readImport: cells that look like formulas or HTML are kept as plain text, never run or trusted', async () => {
  const { readImport } = await load();
  const r = readImport('name,category\n"=HYPERLINK(""http://example.com"",""x"")",health\n\'=SUM(A1),health\n+1 walk,health\n<img src=x onerror=alert(1)>,health\n@home,health', opts());
  assert.deepEqual(r.habits.map(h => h.name), ['=HYPERLINK("http://example.com","x")', '=SUM(A1)', '+1 walk', '<img src=x onerror=alert(1)>', '@home']);
  assert.deepEqual(r.problems, []);
});

test('readImport: files that are not a list of habits are refused in words', async () => {
  const { readImport, MAX_ROWS } = await load();
  assert.match(readImport('', opts()).error, /empty/i);
  assert.match(readImport('one,two\n1,2', opts()).error, /name/);
  assert.match(readImport('name\n', opts()).error, /no rows/i);
  const big = 'name\n' + Array.from({ length: MAX_ROWS + 1 }, (_, i) => 'Habit ' + i).join('\n');
  const r = readImport(big, opts());
  assert.match(r.error, new RegExp(String(MAX_ROWS)));
  assert.equal(r.habits.length, 0, 'nothing is offered from a file over the limit');
  assert.equal(readImport('name\n' + Array.from({ length: MAX_ROWS }, (_, i) => 'Habit ' + i).join('\n'), opts()).habits.length, MAX_ROWS);
});

test('tooBig: a megabyte at most', async () => {
  const { tooBig, MAX_BYTES } = await load();
  assert.equal(MAX_BYTES, 1024 * 1024);
  assert.equal(tooBig(MAX_BYTES), false);
  assert.equal(tooBig(MAX_BYTES + 1), true);
});

// ── The app's own export ───────────────────────────────────
const mine = () => [
  { id: 'a', name: 'Read, "slowly"', category: 'reading', frequency: 'daily', completedDates: ['2026-11-30', '2026-12-01', '2026-12-02'], moods: { '2026-12-01': 4 } },
  { id: 'b', name: '=SUM(A1)', category: 'health', frequency: 'daily', completedDates: ['2026-12-01'] },
  { id: 'c', name: 'Water', category: 'health', frequency: 'daily', completedDates: ['2026-11-29', '2026-12-02'], target: { amount: 8, unit: 'glasses', step: 1 }, progress: { '2026-11-29': 8, '2026-12-02': 8 }, backfilled: { '2026-11-29': true } },
  { id: 'd', name: 'Gym', category: 'fitness', frequency: 'weekly', schedule: { type: 'times', times: 3 }, completedDates: ['2026-11-24', '2026-11-26'] },
  { id: 'e', name: 'Stretch', category: 'fitness', frequency: 'daily', schedule: { type: 'days', days: [1, 3, 5] }, completedDates: ['2026-11-30'] },
  { id: 'f', name: 'Budget', category: 'mind', frequency: 'monthly', completedDates: ['2026-11-02'] },
  { id: 'g', name: 'Call', category: 'mind', frequency: 'weekly', completedDates: ['2026-11-25'] },
];

test('readImport: the spreadsheet the app exports comes back as the same habits and check-ins', async () => {
  const { readImport, habitDoc } = await load();
  const { toCsv } = await loadExport();
  const csv = toCsv(mine(), catLabel);
  const r = readImport(csv, opts());
  assert.equal(r.error, '');
  assert.equal(r.kind, 'check-ins');
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.counts, { rows: 11, habits: 7, checkins: 11, skipped: 0, problems: 0 });
  const by = Object.fromEntries(r.habits.map(h => [h.name, h]));
  assert.deepEqual(by['Read, "slowly"'].completedDates, ['2026-11-30', '2026-12-01', '2026-12-02']);
  assert.deepEqual(by['Read, "slowly"'].moods, { '2026-12-01': 4 });
  assert.equal(by['Read, "slowly"'].category, 'reading');
  assert.ok(by['=SUM(A1)'], 'the apostrophe the export put in front of a formula is taken off again');
  assert.deepEqual(by.Water.target, { amount: 8, unit: 'glasses', step: 1 });
  assert.deepEqual(by.Water.progress, { '2026-11-29': 8, '2026-12-02': 8 });
  assert.deepEqual(by.Water.backfilled, { '2026-11-29': true });
  assert.deepEqual([by.Gym.frequency, by.Gym.schedule], ['weekly', { type: 'times', times: 3 }]);
  assert.deepEqual([by.Stretch.frequency, by.Stretch.schedule], ['daily', { type: 'days', days: [1, 3, 5] }]);
  assert.deepEqual([by.Budget.frequency, by.Budget.schedule], ['monthly', undefined]);
  assert.deepEqual([by.Call.frequency, by.Call.schedule], ['weekly', undefined]);
  // And the round trip: what was imported exports to the very same file
  const docs = r.habits.map((h, i) => ({ id: 'n' + i, ...habitDoc(h, { userId: 'u', now: 1, order: i }) }));
  assert.equal(toCsv(docs, catLabel), csv);
});

test('readImport: check-in rows with a bad date, a date still to come or an unknown schedule are listed, not guessed', async () => {
  const { readImport } = await load();
  const head = 'Date,Habit,Category,Schedule,Count,Filled in late,Mood (1 to 5)';
  const r = readImport([head, '2026-02-30,Read,Reading,Every day,,,', '2027-01-01,Read,Reading,Every day,,,', 'yesterday,Read,Reading,Every day,,,', '2026-12-01,Read,Reading,Fortnightly,,,', '2026-12-01,,Reading,Every day,,,', '2026-12-02,Read,Reading,Every day,,,9', '2026-12-02,Read,Reading,Every day,,,'].join('\r\n'), opts());
  assert.deepEqual(r.problems.map(p => p.line), [2, 3, 4, 5, 6]);
  assert.match(r.problems[0].message, /not a real date/i);
  assert.match(r.problems[1].message, /still to come/i);
  assert.match(r.problems[3].message, /Fortnightly/);
  assert.deepEqual(r.habits.map(h => [h.name, h.completedDates, h.moods]), [['Read', ['2026-12-02'], undefined]], 'a mood outside 1 to 5 is dropped, and a day is counted once');
  assert.equal(r.counts.checkins, 1);
});

test('readImport: more habits than the limit in a check-in file is refused', async () => {
  const { readImport, MAX_ROWS } = await load();
  const head = 'Date,Habit,Category,Schedule,Count,Filled in late,Mood (1 to 5)';
  const rows = Array.from({ length: MAX_ROWS + 1 }, (_, i) => `2026-12-01,Habit ${i},Health,Every day,,,`);
  assert.match(readImport([head, ...rows].join('\n'), opts()).error, new RegExp(String(MAX_ROWS)));
  const many = Array.from({ length: 1200 }, (_, i) => `${2023 + Math.floor(i / 300)}-0${1 + Math.floor((i % 300) / 28) % 9}-${String(1 + (i % 28)).padStart(2, '0')},Read,Health,Every day,,,`);
  const r = readImport([head, ...many].join('\n'), opts());
  assert.equal(r.error, '', 'one habit with years of check-ins is fine: the limit is on habits');
  assert.equal(r.habits.length, 1);
});

test('habitDoc: what is stored is a habit like any other, with only the fields that have a value', async () => {
  const { readImport, habitDoc } = await load();
  const [h] = readImport('name,category,frequency\nRead,reading,weekly', opts()).habits;
  const d = habitDoc(h, { userId: 'u-1', now: Date.UTC(2026, 11, 3, 9), order: 77 });
  assert.deepEqual(Object.keys(d).sort(), ['category', 'completedDates', 'createdAt', 'frequency', 'name', 'order', 'userId']);
  assert.deepEqual([d.userId, d.name, d.category, d.frequency, d.completedDates, d.order], ['u-1', 'Read', 'reading', 'weekly', [], 77]);
  assert.equal(d.createdAt, '2026-12-03T09:00:00.000Z');
  const [old] = readImport('Date,Habit,Category,Schedule\n2024-03-05,Run,Fitness,Every day\n2024-03-01,Run,Fitness,Every day', opts()).habits;
  const made = new Date(habitDoc(old, { userId: 'u', now: Date.now(), order: 1 }).createdAt);
  assert.deepEqual([made.getFullYear(), made.getMonth(), made.getDate()], [2024, 2, 1], 'a habit with history starts on its first check-in');
});

// ── Everything, in one file ────────────────────────────────
test('fullExport: the account, the profile, every habit and what is kept on this device', async () => {
  const { fullExport } = await load();
  const out = fullExport({
    madeAt: '2026-12-03T10:00:00.000Z',
    user: { uid: 'u-1', displayName: 'Ada', email: 'ada@example.com', emailVerified: true, metadata: { creationTime: 'Mon, 05 Jan 2026 10:00:00 GMT', lastSignInTime: 'Wed, 02 Dec 2026 08:00:00 GMT' }, providerData: [{ providerId: 'password' }], stsTokenManager: { accessToken: 'secret' } },
    profile: { xp: 300, fcmToken: 'aaaaaaaaaaaaaaaaaaaaaaaa-token-xyz789', devices: { d1: { token: 'bbbbbbbbbbbbbbbbbbbb-123456', label: 'Chrome on Windows', seen: '2026-12-01' } } },
    habits: [{ id: 'h1', name: 'Read', completedDates: ['2026-12-01'], journals: [{ date: '2026-12-01T10:00:00Z', text: 'Good.' }] }],
    storage: { theme: 'dark', habitly_notices_u1: '[{"t":"x"}]', 'firebase:authUser:abc': '{"stsTokenManager":{}}' },
    caches: [{ name: 'habitly-gen-1', files: 42 }],
  });
  assert.equal(out.format, 'habitly-export');
  assert.equal(out.version, 1);
  assert.equal(out.exportedAt, '2026-12-03T10:00:00.000Z');
  assert.deepEqual(out.account, { id: 'u-1', name: 'Ada', email: 'ada@example.com', emailVerified: true, createdAt: 'Mon, 05 Jan 2026 10:00:00 GMT', lastSignInAt: 'Wed, 02 Dec 2026 08:00:00 GMT', signInWith: ['password'] });
  assert.equal(out.profile.xp, 300);
  assert.deepEqual(out.habits, [{ id: 'h1', name: 'Read', completedDates: ['2026-12-01'], journals: [{ date: '2026-12-01T10:00:00Z', text: 'Good.' }] }]);
  assert.equal(out.thisDevice.storage.theme, 'dark');
  assert.deepEqual(out.thisDevice.storage.habitly_notices_u1, [{ t: 'x' }], 'stored JSON is opened up, so the file can be read');
  assert.deepEqual(out.thisDevice.caches, [{ name: 'habitly-gen-1', files: 42 }]);
  const text = JSON.stringify(out);
  assert.ok(!/secret|token-xyz789|bbbbbbbb|stsTokenManager/.test(text), 'no sign-in session and no whole push token is written out');
  assert.match(out.profile.fcmToken, /ending in xyz789/);
  assert.match(out.profile.devices.d1.token, /ending in 123456/);
  assert.equal(out.profile.devices.d1.label, 'Chrome on Windows');
  assert.match(String(out.thisDevice.storage['firebase:authUser:abc']), /left out/);
});

test('fullExport: an account with nothing yet still makes a complete file', async () => {
  const { fullExport } = await load();
  const out = fullExport({ madeAt: '2026-12-03T10:00:00.000Z', user: { uid: 'u-1' } });
  assert.deepEqual(out.habits, []);
  assert.deepEqual(out.profile, {});
  assert.deepEqual(out.thisDevice, { storage: {}, caches: [] });
  assert.equal(out.account.email, '');
});
