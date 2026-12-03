// Run with: node --test tests/profile-summary.test.js
// The numbers on Profile (roadmap item 81): active habits, best streak, total check-ins, XP, level and shields,
// worked out from the habits a person already has. Pure functions: no page, no Firebase.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'profile-summary.js')).href);

const num = k => { const [y, m, d] = k.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const key = n => { const d = new Date(n * 86400000); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
const TODAY = '2026-11-25';                                   // a Wednesday
const ago = n => key(num(TODAY) - n);
const run = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(n); return out; };
const H = (name, days = [], o = {}) => ({ id: name.toLowerCase(), name, category: 'health', frequency: 'daily', completedDates: days.map(ago), createdAt: '2025-01-05T10:00:00Z', ...o });

test('profile-summary.js loads the same copies of the rules and the levels as the app', () => {
  const v = (f, mod) => (fs.readFileSync(path.join(__dirname, '..', f), 'utf8').match(new RegExp(mod + '\\.js\\?v=(\\d+)')) || [])[1];
  for (const mod of ['habit-rules', 'motivation']) {
    assert.ok(v('app.js', mod));
    assert.equal(v('profile-summary.js', mod), v('app.js', mod), mod);
  }
});

test('an account with nothing: every number is zero and nothing throws', async () => {
  const { profileSummary } = await load();
  for (const habits of [[], null, undefined, 'junk', [null, 7, {}]]) {
    const s = profileSummary(habits, { today: TODAY });
    assert.deepEqual([s.active, s.paused, s.archived, s.checkIns, s.bestStreak, s.bestStreakHabit, s.xp, s.level, s.rank, s.shields],
      [habits && habits.length === 3 ? 1 : 0, 0, 0, 0, 0, '', 0, 1, 'Starter', 0], JSON.stringify(habits));
  }
  assert.equal(profileSummary([], {}).checkIns, 0);
  assert.equal(profileSummary().active, 0);
});

test('active habits: archived, finished and paused ones are counted apart', async () => {
  const { profileSummary } = await load();
  const s = profileSummary([
    H('Read'), H('Run'),
    H('Old', [], { archivedAt: 1, archivedOn: ago(10) }),
    H('Course', [], { endDate: ago(3) }),
    H('Rest', [], { pauses: [{ from: ago(2) }] }),
    H('Gone', [], { deletedAt: 5 }),
  ], { today: TODAY });
  assert.deepEqual([s.active, s.paused, s.archived], [2, 1, 2]);
});

test('check-ins: every completed day of every habit, archived ones included, the same day never twice', async () => {
  const { profileSummary } = await load();
  const a = H('Read', run(0, 9)), b = H('Old', run(20, 24), { archivedAt: 1, archivedOn: ago(10) });
  a.completedDates.push(a.completedDates[0], 'junk', null, 20261125);
  const weekly = H('Call', [1, 8], { frequency: 'weekly' });
  assert.equal(profileSummary([a, b, weekly], { today: TODAY }).checkIns, 17);
});

test('best streak: the longest run of days any daily habit has had, and whose it was', async () => {
  const { profileSummary } = await load();
  const s = profileSummary([
    H('Read', [...run(0, 3), ...run(30, 41)]),               // 4 now, 12 once
    H('Run', run(0, 6)),                                     // 7 now
    H('Call', run(0, 60), { frequency: 'weekly' }),          // counted in weeks, so it is left out of a figure in days
    H('Old', run(100, 120), { archivedAt: 1, archivedOn: ago(99) }),   // a record stays a record
  ], { today: TODAY });
  assert.deepEqual([s.bestStreak, s.bestStreakHabit], [21, 'Old']);
  const two = profileSummary([H('Read', run(0, 3)), H('Run', run(0, 3))], { today: TODAY });
  assert.deepEqual([two.bestStreak, two.bestStreakHabit], [4, 'Read']);
  const none = profileSummary([H('Call', [1], { frequency: 'weekly' })], { today: TODAY });
  assert.deepEqual([none.bestStreak, none.bestStreakHabit], [0, '']);
});

test('XP, level and shields come through cleaned', async () => {
  const { profileSummary } = await load();
  const s = profileSummary([], { today: TODAY, xp: 300, shields: 2 });
  assert.deepEqual([s.xp, s.level, s.rank, s.toGo, s.nextRank, s.shields], [300, 3, 'Steady', 150, 'Consistent', 2]);
  const bad = profileSummary([], { today: TODAY, xp: NaN, shields: -4 });
  assert.deepEqual([bad.xp, bad.level, bad.shields], [0, 1, 0]);
  assert.equal(profileSummary([], { today: TODAY, xp: 99999 }).isTop, true);
});

test('memberSince: month and year, or nothing when the date is unknown', async () => {
  const { memberSince } = await load();
  assert.equal(memberSince('2026-01-05T10:00:00Z'), 'January 2026');
  assert.equal(memberSince('Mon, 05 Jan 2026 10:00:00 GMT'), 'January 2026');
  for (const bad of [undefined, null, '', 'never', {}]) assert.equal(memberSince(bad), '');
});

test('initials: two letters from a name, one from an email, a question mark from nothing', async () => {
  const { initials } = await load();
  assert.equal(initials('Test User'), 'TU');
  assert.equal(initials('  ada   lovelace  king '), 'AL');
  assert.equal(initials('Cher'), 'C');
  assert.equal(initials('', 'test@example.com'), 'T');
  assert.equal(initials('', ''), '?');
  assert.equal(initials(null, null), '?');
});
