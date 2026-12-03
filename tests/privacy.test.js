// Run with: node --test tests/privacy.test.js
// The privacy dashboard must describe everything the app keeps. These tests read the app's own source: a storage
// key or a profile field that is written anywhere and described nowhere fails here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const load = () => import(pathToFileURL(path.join(ROOT, 'privacy.js')).href);

// Every shipped script and page (tests, tools and the reminder job do not run in the browser)
const sources = () => fs.readdirSync(ROOT).filter(f => /\.(js|html)$/.test(f) && f !== 'firebase-messaging-sw.js')
  .map(f => ({ file: f, text: fs.readFileSync(path.join(ROOT, f), 'utf8') }));

// The keys written with localStorage / sessionStorage .setItem(...), as written in the source: a quoted name, a
// template, a constant or a small function, each resolved to an example key such as "habitly_notices_UID".
function keysWritten() {
  const found = [];
  for (const { file, text } of sources()) {
    const consts = new Map();
    // const NAME = 'key' | `key_${uid}` | () => `key_${...}` | condition ? 'key_' + uid : 'key'   (the first quoted text on the line)
    for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=[^'"`\n;]*(['"`])((?:(?!\2).)*)\2/g)) consts.set(m[1], m[3]);
    for (const m of text.matchAll(/(localStorage|sessionStorage|storage|store)\.setItem\(\s*([^,]+),/g)) {
      const arg = m[2].trim();
      let key = null;
      const lit = /^(['"`])(.*)\1$/.exec(arg);
      if (lit) key = lit[2];
      else { const name = /^(\w+)/.exec(arg); if (name && consts.has(name[1])) key = consts.get(name[1]); }
      if (key && /_$/.test(key)) key = key + 'UID';                // 'habitly_seen_' + currentUser.uid
      found.push({ file, where: m[1] === 'sessionStorage' ? 'session' : 'local', arg, key: key === null ? null : key.replace(/\$\{[^}]*\}/g, 'UID') });
    }
  }
  return found;
}

test('the scan finds the keys the app is known to write (so the tests below mean something)', () => {
  const keys = keysWritten().map(k => k.key);
  for (const k of ['theme', 'habitly_sound', 'habitly_analytics', 'habitly_reminders', 'habitly_notices_UID', 'habitly_milestones_UID', 'habitly_demo', 'habitly_link_email', 'habitly_summary', 'allDoneCelebrated'])
    assert.ok(keys.includes(k), k + ' was found: ' + JSON.stringify([...new Set(keys)]));
  assert.ok(new Set(keys).size >= 25, 'found ' + new Set(keys).size + ': ' + JSON.stringify([...new Set(keys)]));
});

test('every storage key the app writes is described on the privacy dashboard', async () => {
  const { describeKey } = await load();
  const unknown = keysWritten().filter(k => k.key === null);
  assert.deepEqual(unknown.map(k => `${k.file}: ${k.arg}`), [], 'a key the scan cannot read: write it as a name, a template or a constant');
  const missing = keysWritten().filter(k => !describeKey(k.key, k.where));
  assert.deepEqual([...new Set(missing.map(k => `${k.key} (${k.where}, ${k.file})`))], [], 'add these to STORED in privacy.js, in plain words');
});

test('describeKey: each key belongs to one group, said in plain words; a stranger belongs to none', async () => {
  const { describeKey, STORED } = await load();
  assert.equal(describeKey('theme').id, 'look');
  assert.equal(describeKey('habitly_analytics').id, 'choices');
  assert.equal(describeKey('habitly_notices_u-123').id, 'notices');
  assert.equal(describeKey('habitly_device').id, 'reminders');
  assert.equal(describeKey('allDoneCelebrated', 'session').id, 'visit');
  assert.equal(describeKey('something_else'), null);
  assert.equal(describeKey('firebase:authUser:abc:[DEFAULT]').id, 'signin');
  for (const g of STORED) {
    assert.ok(g.title && g.what && /^[A-Z]/.test(g.title) && /\.$/.test(g.what), g.id + ' is described in a sentence');
    assert.ok(!/localStorage|JSON|cache key|uid/i.test(g.title + g.what), g.id + ' is in plain words');
  }
  assert.equal(new Set(STORED.map(g => g.id)).size, STORED.length);
});

test('deviceInventory: what this device holds, by group, with anything not described listed by name', async () => {
  const { deviceInventory } = await load();
  const inv = deviceInventory({ local: ['theme', 'habitly_sound', 'habitly_notices_u1', 'mystery_key'], session: ['allDoneCelebrated'] });
  assert.deepEqual(inv.groups.map(g => [g.id, g.count]), [['look', 2], ['notices', 1], ['visit', 1]]);
  assert.deepEqual(inv.unknown, ['mystery_key']);
  assert.deepEqual(deviceInventory({}).groups, []);
});

test('every profile field the app or the reminder job writes is described', async () => {
  const { describeField, PROFILE_FIELDS } = await load();
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const written = new Set();
  // setDoc / updateDoc on users/{uid}: the top-level names in the object that follows
  for (const m of app.matchAll(/(?:setDoc|updateDoc)\(doc\(db, 'users', [^)]*\),\s*\{([\s\S]{0,700}?)\}\s*(?:,\s*\{\s*merge|\))/g))
    for (const f of m[1].matchAll(/(?:^|[,{\n])\s*(\w+)\s*:/g)) written.add(f[1]);
  for (const f of ['xp', 'streakShields', 'displayName', 'fcmToken', 'tz', 'email', 'lastActive']) assert.ok(written.has(f), f + ' was found by the scan: ' + [...written].join(', '));
  const extra = ['avatar', 'lastReminder', 'lastTimedReminder', 'devices', 'remindAt', 'quietDays'];      // the picture upload, the hourly job, reminder settings
  const missing = [...written, ...extra].filter(f => !describeField(f));
  assert.deepEqual(missing, [], 'add these to PROFILE_FIELDS in privacy.js');
  for (const [name, words] of Object.entries(PROFILE_FIELDS)) assert.ok(typeof words === 'string' && words.length > 3 && !/token|uid/i.test(words.replace(/push token/g, '')), name);
});

test('habitFacts: counts only, never what a note says', async () => {
  const { habitFacts } = await load();
  const facts = habitFacts([
    { name: 'Read', completedDates: ['2026-12-01', '2026-12-02'], journals: [{ text: 'secret thought' }, { text: '  ' }], moods: { '2026-12-01': 4 } },
    { name: 'Run', completedDates: ['2026-12-01'], archivedAt: 5 },
    { name: 'Old', completedDates: [], deletedAt: 9, journals: [{ text: 'x' }] },
    null,
  ]);
  assert.deepEqual(facts, { habits: 3, active: 1, archived: 1, deleted: 1, checkins: 3, notes: 2, moods: 1 });
  assert.ok(!JSON.stringify(facts).includes('secret'));
  assert.deepEqual(habitFacts(null), { habits: 0, active: 0, archived: 0, deleted: 0, checkins: 0, notes: 0, moods: 0 });
});
