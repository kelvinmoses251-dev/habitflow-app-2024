// Run with: node --test tests/shortcuts.test.js
// Keyboard shortcuts: which key (or pair of keys) means what, and when keys are left alone.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'shortcuts.js')).href);
const k = (key, o = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...o });

test('single keys: ? / n j k e', async () => {
  const { createKeys } = await load();
  const keys = createKeys();
  assert.equal(keys.feed(k('?')), 'help');
  assert.equal(keys.feed(k('?', { shiftKey: true })), 'help', 'on most keyboards ? needs Shift');
  assert.equal(keys.feed(k('/')), 'palette');
  assert.equal(keys.feed(k('n')), 'new');
  assert.equal(keys.feed(k('N')), 'new');
  assert.equal(keys.feed(k('j')), 'next');
  assert.equal(keys.feed(k('k')), 'prev');
  assert.equal(keys.feed(k('e')), 'edit');
  assert.equal(keys.feed(k('x')), null);
});

test('g then h, s or p goes to a place; anything else cancels; the pair must be quick', async () => {
  const { createKeys, SEQUENCE_MS } = await load();
  let now = 1000;
  const keys = createKeys(() => now);
  assert.equal(keys.feed(k('g')), null, 'g alone does nothing yet');
  assert.equal(keys.feed(k('s')), 'go:stats');
  assert.equal(keys.feed(k('s')), null, 's alone means nothing');
  keys.feed(k('g')); assert.equal(keys.feed(k('h')), 'go:home');
  keys.feed(k('g')); assert.equal(keys.feed(k('p')), 'go:profile');
  keys.feed(k('g')); assert.equal(keys.feed(k('x')), null);
  assert.equal(keys.feed(k('h')), null, 'the g was used up');
  keys.feed(k('g')); now += SEQUENCE_MS + 1;
  assert.equal(keys.feed(k('s')), null, 'too slow: not a pair');
  keys.feed(k('g')); assert.equal(keys.feed(k('n')), null, 'g then n is not "new"');
});

test('keys are left alone while typing, with a dialog open, or with Ctrl, Cmd or Alt held', async () => {
  const { createKeys } = await load();
  const keys = createKeys();
  assert.equal(keys.feed(k('n', { typing: true })), null);
  assert.equal(keys.feed(k('?', { typing: true })), null);
  assert.equal(keys.feed(k('n', { dialog: true })), null);
  assert.equal(keys.feed(k('n', { ctrlKey: true })), null);
  assert.equal(keys.feed(k('n', { metaKey: true })), null);
  assert.equal(keys.feed(k('j', { altKey: true })), null);
  keys.feed(k('g')); assert.equal(keys.feed(k('s', { typing: true })), null, 'a pair does not finish inside a field');
  assert.equal(keys.feed(k('s')), null);
  assert.equal(keys.feed(null), null);
  assert.equal(keys.feed({}), null);
});

test('the cheat sheet lists every shortcut the handler knows, in groups, in words', async () => {
  const { SHORTCUTS, createKeys } = await load();
  assert.ok(SHORTCUTS.length >= 9);
  assert.ok(SHORTCUTS.every(s => s.keys.length && s.does.length > 3 && s.group));
  const ids = new Set(SHORTCUTS.map(s => s.id));
  for (const id of ['help', 'palette', 'new', 'go:home', 'go:stats', 'go:profile', 'next', 'prev', 'edit']) assert.ok(ids.has(id), id);
  const keys = createKeys();
  for (const s of SHORTCUTS.filter(x => x.keys.length === 1 && x.keys[0].length === 1)) assert.equal(keys.feed(k(s.keys[0].toLowerCase())), s.id, s.keys[0]);
});
