// Run with: node --test tests/help.test.js
// The help centre (roadmap item 90): what guides there are, what a search finds, and that the guides agree with
// the app wherever that can be checked from the source (keys, numbers, the names of things on screen).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const mod = name => import(pathToFileURL(path.join(__dirname, '..', name)).href);
const load = () => mod('help.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const all = g => `${g.title} ${g.body.join(' ')}`;

test('guides: at least twelve, each short, with a title, text and an id of its own', async () => {
  const { GUIDES } = await load();
  assert.ok(GUIDES.length >= 12, String(GUIDES.length));
  assert.equal(new Set(GUIDES.map(g => g.id)).size, GUIDES.length);
  assert.equal(new Set(GUIDES.map(g => g.title)).size, GUIDES.length);
  for (const g of GUIDES) {
    assert.match(g.id, /^[a-z][a-z-]*$/);
    assert.ok(g.title.length >= 5 && g.title.length <= 60, g.title);
    assert.ok(Array.isArray(g.body) && g.body.length >= 1 && g.body.length <= 4, g.id);
    g.body.forEach(p => assert.ok(typeof p === 'string' && p.length >= 30 && p.length <= 260, `${g.id}: ${p.length}`));
    assert.ok(typeof g.keywords === 'string' && g.keywords.length > 3, g.id);
  }
});

test('guides: the subjects the roadmap asks for are all covered', async () => {
  const { GUIDES, searchGuides } = await load();
  for (const subject of ['add a habit', 'schedule', 'streak', 'shield', 'reminders', 'offline', 'sync', 'install', 'export', 'delete account', 'keyboard shortcuts']) {
    assert.ok(searchGuides(subject, GUIDES).length >= 1, subject);
  }
});

test('guides: plain text only. No markup, no emoji, no dashes used as punctuation, no address but ours', async () => {
  const { GUIDES, CONTACT_EMAIL } = await load();
  assert.equal(CONTACT_EMAIL, 'info.habitly@gmail.com');
  for (const g of GUIDES) {
    const text = `${all(g)} ${g.keywords}`;
    assert.doesNotMatch(text, /[<>]/, g.id);
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, g.id);
    assert.doesNotMatch(text, /[–—]/, g.id);
    assert.doesNotMatch(text, /@/, g.id);
    assert.doesNotMatch(text, /https?:/, g.id);
  }
});

test('searchGuides: by title and by text, every word needed, title matches first, case and accents ignored', async () => {
  const { GUIDES, searchGuides } = await load();
  assert.equal(searchGuides('', GUIDES).length, GUIDES.length);
  assert.equal(searchGuides('   ', GUIDES).length, GUIDES.length);
  assert.equal(searchGuides('STREAK', GUIDES)[0].id, 'streaks');
  assert.ok(searchGuides('streak', GUIDES).length >= 3);                     // streaks, shields, pause...
  assert.deepEqual(searchGuides('seven days later', GUIDES).map(g => g.id), ['shields']);      // found in the text alone
  assert.deepEqual(searchGuides('csv', GUIDES).map(g => g.id), ['export']);
  assert.deepEqual(searchGuides('shíeld recharge', GUIDES).map(g => g.id), ['shields']);       // a keyword, and an accent
  assert.deepEqual(searchGuides('zzzz', GUIDES), []);
  assert.deepEqual(searchGuides('streak zzzz', GUIDES), []);
  assert.deepEqual(searchGuides('x', null), []);
  assert.deepEqual(searchGuides('a', [null, {}, { title: 'A thing', body: ['words'] }]).map(g => g.title), ['A thing']);
});

test('contactHref: an email to the one published address, with nothing about the person in it', async () => {
  const { contactHref } = await load();
  assert.match(contactHref(), /^mailto:info\.habitly@gmail\.com\?subject=[A-Za-z%0-9]+$/);
});

// ── The guides against the app ─────────────────────────────
test('the keys the shortcuts guide names are the keys the app listens for', async () => {
  const { GUIDES } = await load();
  const { SHORTCUTS } = await mod('shortcuts.js');
  const real = new Set(SHORTCUTS.flatMap(s => s.keys.map(k => k.toLowerCase())));
  const guide = GUIDES.find(g => g.id === 'shortcuts').body.join(' ');
  const named = [...guide.matchAll(/(?<![A-Za-z])([A-Z?/]|Esc|Space|Ctrl)(?![A-Za-z])/g)].map(m => m[1].toLowerCase());
  assert.ok(named.length >= 10, named.join());
  named.forEach(k => assert.ok(real.has(k), `the guide names "${k}", which is not a shortcut`));
  for (const id of ['new', 'palette', 'go:home', 'go:stats', 'go:profile', 'next', 'prev', 'toggle', 'edit', 'help']) assert.ok(SHORTCUTS.some(s => s.id === id), id);
});

test('the numbers in the guides are the app’s numbers', async () => {
  const { GUIDES } = await load();
  const { XP_PER_HABIT, XP_DAILY_BONUS, LEVELS } = await mod('motivation.js');
  const guide = id => GUIDES.find(g => g.id === id).body.join(' ');
  const app = read('app.js'), page = read('index.html');
  assert.ok(guide('xp').includes(`earns ${XP_PER_HABIT} XP`) && guide('xp').includes(`${XP_DAILY_BONUS} more`));
  assert.ok(guide('complete').includes(`${XP_PER_HABIT} XP`));
  assert.equal(LEVELS.length, 10);
  assert.ok(guide('xp').includes('ten levels') && guide('xp').includes(LEVELS[0].title) && guide('xp').includes(LEVELS[9].title));
  assert.match(app, /SHIELD_RECHARGE_MS = 7 \* 24 \* 60 \* 60 \* 1000/);            // "comes back seven days later"
  assert.ok(guide('shields').includes('seven days later'));
  assert.match(app, /cannot be unchecked after 1 hour/);                           // "taken back for one hour"
  assert.ok(guide('complete').includes('one hour'));
  assert.match(page, /Habits are permanently deleted after 1 hour\./);             // "Recently deleted, for one hour"
  assert.ok(guide('pause').includes('for one hour'));
  assert.match(page, /data-run="30"[\s\S]{0,120}data-run="66"/);                   // "30 or 66 days"
  assert.ok(guide('schedule').includes('30 or 66 days'));
  assert.match(page, /<option value="7">7 times a week<\/option>/);
  assert.match(read('habit-rules.js'), /can still be filled in until the end of the following day/);
});

test('the things the guides tell people to choose are on screen under those names', async () => {
  const { GUIDES } = await load();
  const page = read('index.html').replace(/<svg[\s\S]*?<\/svg>/g, ''), app = read('app.js');
  const guides = GUIDES.map(all).join(' ');
  const onPage = ['New habit', 'Add habit', 'Browse ideas', 'Start and end', 'Count by', 'Reminder', 'Ask before completing', 'Daily reminders', 'Archive', 'Recently deleted',
    'Install app', 'Export data', 'Delete account', 'Fill in yesterday', 'Look back', 'Your data', 'PDF report', 'Spreadsheet (CSV)', 'Edit', 'Help'];
  for (const name of onPage) {
    assert.ok(guides.includes(name), `no guide mentions ${name}`);
    assert.ok(page.includes(`>${name}<`) || page.includes(`>${name}</`) || page.includes(`${name}</`) || app.includes(name), `${name} is not in the app`);
  }
  // The sections a guide sends people to in Profile exist under those names.
  const { GROUPS } = await mod('settings.js');
  for (const [, section] of guides.matchAll(/in Profile, under ([A-Z][a-z]+(?: [a-z]+)*)/gi)) {
    assert.ok(GROUPS.some(g => g.title === section) || ['Archive', 'Recently deleted'].includes(section), `Profile has no "${section}"`);
  }
  for (const label of ['Saved', 'Saving', 'Offline']) assert.ok(read('sync.js').includes(`label: '${label}'`), label);
});
