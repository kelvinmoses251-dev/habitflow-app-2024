// Run with: node --test tests/notices.test.js
// The notification centre's list: what is kept, in what order, and how it is stored.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'notices.js')).href);
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const N = (id, at, o = {}) => ({ id, kind: 'milestone', title: 'Seven days', text: 'Read 10 pages', at, ...o });

test('addNotice: newest first, unread, the same thing never twice', async () => {
  const { addNotice, unreadCount } = await load();
  let list = addNotice([], N('m:a:7', 1000));
  list = addNotice(list, N('lvl:3', 3000, { kind: 'level', title: 'Level 3' }));
  list = addNotice(list, N('m:a:7', 5000));
  assert.deepEqual(list.map(n => [n.id, n.read]), [['lvl:3', false], ['m:a:7', false]]);
  assert.equal(unreadCount(list), 2);
  assert.deepEqual(Object.keys(list[0]).sort(), ['at', 'id', 'kind', 'read', 'text', 'title']);
});

test('addNotice: only the newest thirty are kept; junk is refused and cleaned out', async () => {
  const { addNotice, NOTICES_KEPT } = await load();
  let list = [];
  for (let i = 0; i < 40; i++) list = addNotice(list, N('n' + i, i));
  assert.equal(list.length, NOTICES_KEPT);
  assert.deepEqual([list[0].id, list[NOTICES_KEPT - 1].id], ['n39', 'n10']);
  for (const bad of [null, {}, N('', 1), N('x', NaN), N('x', 1, { kind: 'advert' }), N('x', 1, { title: '' })]) assert.equal(addNotice(list, bad).length, NOTICES_KEPT);
  assert.deepEqual(addNotice(['junk', null, N('ok', 5)], N('new', 9)).map(n => n.id), ['new', 'ok']);
  const long = addNotice([], N('l', 1, { title: 'x'.repeat(500), text: 'y'.repeat(900) }))[0];
  assert.deepEqual([long.title.length, long.text.length], [120, 240]);
});

test('markAllRead and unreadCount', async () => {
  const { addNotice, markAllRead, unreadCount } = await load();
  const list = addNotice(addNotice([], N('a', 1)), N('b', 2));
  assert.equal(unreadCount(markAllRead(list)), 0);
  assert.equal(unreadCount(list), 2, 'the original list is not changed');
  assert.equal(unreadCount(null), 0);
});

test('the list is kept per account on the device, and survives bad storage', async () => {
  const { addNotice, loadNotices, saveNotices, noticesKey } = await load();
  const s = store();
  assert.deepEqual(loadNotices(s, 'u1'), []);
  assert.equal(saveNotices(s, 'u1', addNotice([], N('a', 1))), true);
  assert.deepEqual(loadNotices(s, 'u1').map(n => n.id), ['a']);
  assert.deepEqual(loadNotices(s, 'u2'), [], 'another account sees nothing');
  assert.deepEqual(loadNotices(store({ [noticesKey('u1')]: '{not json' }), 'u1'), []);
  assert.deepEqual(loadNotices(store({ [noticesKey('u1')]: JSON.stringify([N('ok', 2), { id: 'bad' }, 'x']) }), 'u1').map(n => n.id), ['ok']);
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(loadNotices(broken, 'u1'), []);
  assert.equal(saveNotices(broken, 'u1', []), false);
});

test('noticeWhen: today, yesterday, or the date', async () => {
  const { noticeWhen } = await load();
  const now = new Date(2026, 10, 25, 15, 0).getTime();
  assert.equal(noticeWhen(new Date(2026, 10, 25, 14, 5).getTime(), now), 'Today, 14:05');
  assert.equal(noticeWhen(new Date(2026, 10, 24, 8, 30).getTime(), now), 'Yesterday, 08:30');
  assert.equal(noticeWhen(new Date(2026, 10, 12, 8, 30).getTime(), now), '12 Nov');
  assert.equal(noticeWhen(new Date(2025, 11, 31, 8, 30).getTime(), now), '31 Dec 2025');
});
