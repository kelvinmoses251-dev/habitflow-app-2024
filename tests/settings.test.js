// Run with: node --test tests/settings.test.js
// Settings in sections, with search (roadmap item 82): which sections there are, what a search finds, and that
// the page really is laid out that way with every control still in it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'settings.js')).href);
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const ORDER = ['appearance', 'reminders', 'habits', 'sound', 'region', 'accessibility', 'data', 'account', 'help'];

test('GROUPS: the nine sections, in the agreed order, each with a title', async () => {
  const { GROUPS } = await load();
  assert.deepEqual(GROUPS.map(g => g.id), ORDER);
  GROUPS.forEach(g => assert.ok(typeof g.title === 'string' && g.title.length >= 4, g.id));
});

test('settingMatches: every word typed must be found; case, accents and punctuation do not matter', async () => {
  const { settingMatches } = await load();
  const row = 'Dark mode Light text on a dark background Appearance';
  for (const q of ['', '   ', 'dark', 'DARK', 'mode dark', 'appear', 'dark, mode!', 'dárk']) assert.equal(settingMatches(q, row), true, q);
  for (const q of ['sound', 'dark sound', 'modes']) assert.equal(settingMatches(q, row), false, q);
  assert.equal(settingMatches('x', ''), false);
  assert.equal(settingMatches('x', null), false);
  assert.equal(settingMatches(null, 'anything'), true);
});

test('filterSettings: which rows stay, which sections empty out, and how many are left', async () => {
  const { filterSettings } = await load();
  const groups = [
    { id: 'appearance', title: 'Appearance', rows: [{ text: 'Dark mode', off: false }] },
    { id: 'sound', title: 'Sound', rows: [{ text: 'Sound effects', off: false }, { text: 'Sound theme', off: true }, { text: 'Vibration A short buzz', off: false }] },
    { id: 'region', title: 'Region', rows: [] },
  ];
  const all = filterSettings('', groups);
  assert.deepEqual(all.groups.map(g => [g.id, g.empty, g.rows.map(r => r.show)]), [['appearance', false, [true]], ['sound', false, [true, true, true]], ['region', true, []]]);
  assert.deepEqual([all.total, all.searching], [3, false]);              // a row the app has switched off is never counted

  const buzz = filterSettings('buzz', groups);
  assert.deepEqual(buzz.groups.map(g => [g.empty, g.rows.map(r => r.show)]), [[true, [false]], [false, [false, false, true]], [true, []]]);
  assert.deepEqual([buzz.total, buzz.searching], [1, true]);

  const section = filterSettings('sound', groups);                        // a section's own name brings up all of it
  assert.deepEqual(section.groups[1].rows.map(r => r.show), [true, true, true]);
  assert.equal(section.total, 2);

  const none = filterSettings('zzz', groups);
  assert.deepEqual([none.total, none.groups.every(g => g.empty)], [0, true]);
  assert.deepEqual(filterSettings('x', null), { groups: [], total: 0, searching: true });
});

// ── The page itself ────────────────────────────────────────
const sections = [...html.matchAll(/<section class="settings-group[^"]*" data-group="([a-z]+)"[^>]*>([\s\S]*?)<\/section>/g)].map(m => ({ id: m[1], body: m[2] }));

test('index.html: nine sections in order, each with an h3, inside the settings block', () => {
  assert.deepEqual(sections.map(s => s.id), ORDER);
  sections.forEach(s => assert.match(s.body, /^\s*<h3[^>]*>[^<]{4,}<\/h3>/, s.id));
  const block = html.slice(html.indexOf('id="settings"'), html.indexOf('</section>', html.lastIndexOf('data-group="help"')));
  assert.equal((block.match(/data-group="/g) || []).length, 9);
  assert.match(block, /id="settings-search"/);
});

test('index.html: every control that was in Profile is still there, once, in the section it belongs to', () => {
  const where = {
    'dark-mode-toggle': 'appearance', 'notif-toggle': 'reminders',
    'confirm-toggle': 'habits', 'mood-toggle': 'habits', 'recap-toggle': 'habits', 'smart-sort-toggle': 'habits', 'open-archive-btn': 'habits', 'open-recovery-btn': 'habits',
    'sound-toggle': 'sound', 'sound-theme-row': 'sound', 'haptics-toggle': 'sound',
    'export-data-btn': 'data', 'analytics-toggle': 'data',
    'logout-btn': 'account', 'delete-account-btn': 'account',
    'open-tutorial-btn': 'help', 'install-app-row': 'help', 'install-app-btn': 'help', 'shortcuts-open': 'help',
  };
  for (const [id, group] of Object.entries(where)) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `${id} appears once`);
    assert.ok(sections.find(s => s.id === group).body.includes(`id="${id}"`), `${id} is in ${group}`);
  }
  for (const href of ['/whats-new.html', '/privacy.html', '/terms.html']) assert.ok(sections.find(s => s.id === 'help').body.includes(`href="${href}"`), href);
});

test('index.html: every row has a label, and the rows that do something say what in a line beneath', () => {
  for (const s of sections) {
    const rows = s.body.split('class="setting-row').slice(1);
    rows.forEach(r => assert.match(r, /class="setting-label[^"]*"[^>]*>[^<]+</, `${s.id}: a row without a label`));
    const described = rows.filter(r => /class="setting-desc"[^>]*>[^<]{8,}</.test(r)).length;
    assert.ok(described >= rows.length - 1, `${s.id}: ${described} of ${rows.length} rows described`);
  }
});
