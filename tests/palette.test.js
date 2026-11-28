// Run with: node --test tests/palette.test.js
// The command palette's decisions: what can be done, and which results a query brings up, in what order.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'palette-logic.js')).href);
const item = (id, title, extra = {}) => ({ id, title, group: 'Actions', ...extra });

// ── Ranking ────────────────────────────────────────────────
test('rank: with nothing typed, everything is offered in its own order', async () => {
  const { rank } = await load();
  const items = [item('a', 'New habit'), item('b', 'Home'), item('c', 'Stats')];
  assert.deepEqual(rank('', items).map(i => i.id), ['a', 'b', 'c']);
  assert.deepEqual(rank('   ', items).map(i => i.id), ['a', 'b', 'c']);
});

test('rank: a title that starts with the query beats a word that does, which beats a match in the middle', async () => {
  const { rank } = await load();
  const items = [item('mid', 'Unread books'), item('word', 'Go read'), item('start', 'Read 10 pages'), item('none', 'Stretch')];
  assert.deepEqual(rank('read', items).map(i => i.id), ['start', 'word', 'mid']);
});

test('rank: every word typed must be found; capitals and accents do not matter; keywords count', async () => {
  const { rank } = await load();
  const items = [item('a', 'Café au lait'), item('b', 'Read 10 pages'), item('c', 'Dark theme', { keywords: 'appearance night mode' }), item('d', 'Read the news')];
  assert.deepEqual(rank('CAFE', items).map(i => i.id), ['a']);
  assert.deepEqual(rank('read pages', items).map(i => i.id), ['b']);
  assert.deepEqual(rank('night', items).map(i => i.id), ['c']);
  assert.deepEqual(rank('zzz', items), []);
});

test('rank: letters in order still find something when nothing closer does, ranked last', async () => {
  const { rank } = await load();
  const items = [item('a', 'Weekly review'), item('b', 'What\'s new'), item('c', 'Week strip')];
  assert.deepEqual(rank('wkrv', items).map(i => i.id), ['a']);
  assert.deepEqual(rank('wee', items).map(i => i.id), ['a', 'c']);
});

test('rank: equal matches keep their order, junk is ignored, and a long list is quick', async () => {
  const { rank } = await load();
  assert.deepEqual(rank('re', [item('1', 'Read'), item('2', 'Rest'), item('3', 'Review')]).map(i => i.id), ['1', '2', '3']);
  assert.deepEqual(rank('x', [null, {}, item('ok', 'x')]).map(i => i.id), ['ok']);
  const many = Array.from({ length: 3000 }, (_, i) => item('h' + i, 'Habit number ' + i + ' with a fairly long name to look through'));
  const t = performance.now(); const out = rank('number 29', many); const ms = performance.now() - t;
  assert.ok(out.length > 0 && ms < 80, ms + ' ms');
});

// ── What can be done ───────────────────────────────────────
const H = (id, name, o = {}) => ({ id, name, category: 'health', frequency: 'daily', completedDates: [], ...o });
test('buildCommands: places, actions, and each habit to open; open habits can be completed', async () => {
  const { buildCommands } = await load();
  const habits = [H('a', 'Read'), H('b', 'Run', { done: true }), H('c', 'Old', { archivedAt: 1 })];
  const cmds = buildCommands({ habits, canComplete: h => h.id === 'a' });
  const ids = cmds.map(c => c.id);
  for (const id of ['go:home', 'go:stats', 'go:profile', 'new', 'ideas', 'theme', 'review', 'export', 'install', 'whats-new', 'signout']) assert.ok(ids.includes(id), id);
  assert.ok(ids.includes('open:a') && ids.includes('open:b'));
  assert.ok(!ids.includes('open:c'), 'an archived habit has no page');
  assert.deepEqual(ids.filter(i => i.startsWith('done:')), ['done:a']);
  assert.deepEqual(cmds.find(c => c.id === 'done:a'), { id: 'done:a', group: 'Complete today', title: 'Read', sub: 'Mark as done', keywords: 'complete done tick check' });
  assert.equal(cmds.find(c => c.id === 'open:a').group, 'Habits');
  assert.ok(cmds.every(c => typeof c.title === 'string' && c.title && typeof c.group === 'string'));
  assert.deepEqual(buildCommands({}).filter(c => c.group === 'Habits'), []);
});
