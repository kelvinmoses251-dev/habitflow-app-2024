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

// ── Search across habits and notes ─────────────────────────
const note = (iso, text) => ({ date: iso, text });
test('searchContent: notes are found by their text, newest first, with the match marked and the habit named', async () => {
  const { searchContent } = await load();
  const habits = [
    H('a', 'Run', { journals: [note('2026-11-20T08:00:00', 'My knee felt fine after the long run.'), note('2026-10-02T08:00:00', 'Knee sore. Short day.')] }),
    H('b', 'Read', { journals: [note('2026-11-22T21:00:00', 'Finished the chapter on knees and hips.')] }),
  ];
  const out = searchContent(habits, 'KNEE');
  assert.deepEqual(out.map(r => [r.id, r.group, r.sub]), [
    ['note:b:2026-11-22T21:00:00', 'Notes', 'Read · 22 Nov 2026'],
    ['note:a:2026-11-20T08:00:00', 'Notes', 'Run · 20 Nov 2026'],
    ['note:a:2026-10-02T08:00:00', 'Notes', 'Run · 2 Oct 2026'],
  ]);
  assert.deepEqual(out[1].parts, [{ text: 'My ', hit: false }, { text: 'knee', hit: true }, { text: ' felt fine after the long run.', hit: false }]);
  assert.equal(out[1].title, 'My knee felt fine after the long run.');
});

test('searchContent: every word must be in the note; accents are ignored; a long note is cut around the match', async () => {
  const { searchContent } = await load();
  const long = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor. The café was closed so I walked the long way home and it took an hour. ' + 'More text follows here. '.repeat(10);
  const habits = [H('a', 'Walk', { journals: [note('2026-11-20T08:00:00', long), note('2026-11-19T08:00:00', 'Short walk, no cafe.')] })];
  assert.deepEqual(searchContent(habits, 'cafe closed').map(r => r.id), ['note:a:2026-11-20T08:00:00']);
  const r = searchContent(habits, 'cafe')[0];
  assert.ok(r.title.length <= 130 && r.title.startsWith('…') && r.title.endsWith('…'), r.title);
  assert.deepEqual(r.parts.filter(p => p.hit).map(p => p.text), ['café']);
  assert.equal(r.parts.map(p => p.text).join(''), r.title);
});

test('searchContent: a habit is also found by its cue or category, without repeating one found by name', async () => {
  const { searchContent } = await load();
  const habits = [H('a', 'Run', { cue: 'After work, before dinner', category: 'fitness' }), H('b', 'After work walk'), H('c', 'Old', { cue: 'After work', archivedAt: 1 })];
  assert.deepEqual(searchContent(habits, 'after work', k => ({ fitness: 'Fitness', health: 'Health' })[k]).map(r => [r.id, r.group, r.sub]), [['open:a', 'Habits', 'Cue: After work, before dinner']]);
  assert.deepEqual(searchContent(habits, 'fitness', k => ({ fitness: 'Fitness', health: 'Health' })[k]).map(r => [r.id, r.sub]), [['open:a', 'Fitness']]);
});

test('searchContent: too little typed, nothing to search, junk and archived habits give nothing; results are capped', async () => {
  const { searchContent } = await load();
  assert.deepEqual(searchContent([H('a', 'Run', { journals: [note('2026-11-20T08:00:00', 'knee')] })], 'k'), []);
  assert.deepEqual(searchContent([], 'knee'), []);
  assert.deepEqual(searchContent(null, 'knee'), []);
  assert.deepEqual(searchContent([null, H('x', 'Gone', { archivedAt: 1, journals: [note('2026-11-20T08:00:00', 'knee')] }), H('y', 'Odd', { journals: 'no' })], 'knee'), []);
  const many = [H('a', 'Run', { journals: Array.from({ length: 80 }, (_, i) => note(new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), 'knee day ' + i)) })];
  assert.equal(searchContent(many, 'knee').length, 20);
});
