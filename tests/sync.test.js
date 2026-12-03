// Run with: node --test tests/sync.test.js
// Is everything saved? What the sync indicator says, and the counter behind it.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'sync.js')).href);
const NOW = Date.UTC(2026, 10, 25, 12, 0, 0);

test('agoWords: how long ago, in words', async () => {
  const { agoWords } = await load();
  assert.equal(agoWords(NOW - 5000, NOW), 'just now');
  assert.equal(agoWords(NOW - 60000, NOW), 'a minute ago');
  assert.equal(agoWords(NOW - 5 * 60000, NOW), '5 minutes ago');
  assert.equal(agoWords(NOW - 65 * 60000, NOW), 'an hour ago');
  assert.equal(agoWords(NOW - 3 * 3600000, NOW), '3 hours ago');
  assert.match(agoWords(NOW - 3 * 86400000, NOW), /^on \d+ Nov$/);
  assert.equal(agoWords(NOW + 5000, NOW), 'just now', 'a clock a little ahead is not "in the future"');
  assert.equal(agoWords(NaN, NOW), '');
});

test('syncState: saved, saving, waiting, offline and refused', async () => {
  const { syncState, SLOW_MS } = await load();
  const base = { online: true, pending: 0, failed: 0, oldest: 0, lastSynced: NOW - 120000, now: NOW };
  assert.deepEqual([syncState(base).kind, syncState(base).label, syncState(base).retry], ['saved', 'Saved', false]);
  assert.match(syncState(base).detail, /Everything is saved\. Last synced 2 minutes ago\./);
  assert.deepEqual([syncState({ ...base, pending: 2, oldest: 300 }).kind, syncState({ ...base, pending: 2, oldest: 300 }).label], ['saving', 'Saving']);
  const slow = syncState({ ...base, pending: 1, oldest: SLOW_MS });
  assert.deepEqual([slow.kind, slow.label, slow.retry], ['waiting', '1 change waiting', true]);
  const off = syncState({ ...base, online: false, pending: 3 });
  assert.deepEqual([off.kind, off.label, off.retry], ['waiting', '3 changes waiting', true]);
  assert.match(off.detail, /You are offline\. They are saved on this device/);
  assert.deepEqual([syncState({ ...base, online: false }).kind, syncState({ ...base, online: false }).label], ['offline', 'Offline']);
  const bad = syncState({ ...base, failed: 1, pending: 2 });
  assert.deepEqual([bad.kind, bad.label, bad.dismiss, bad.retry], ['problem', '1 change not saved', true, true]);
  assert.match(bad.detail, /2 changes more are still waiting/);
  assert.match(syncState({ ...base, lastSynced: NaN }).detail, /Not synced yet in this visit/);
  assert.equal(syncState().kind, 'saved');
});

test('syncState never says Saved while anything is waiting or was refused', async () => {
  const { syncState } = await load();
  for (const online of [true, false]) for (const pending of [0, 1, 5]) for (const failed of [0, 1]) for (const oldest of [0, 9000]) {
    const s = syncState({ online, pending, failed, oldest, lastSynced: NOW, now: NOW });
    if (pending || failed || !online) assert.notEqual(s.kind, 'saved', JSON.stringify({ online, pending, failed, oldest }));
    assert.ok(!/NaN|undefined/.test(s.label + s.detail));
  }
});

test('createSync: counts what is sent and not yet answered', async () => {
  const { createSync } = await load();
  let now = 1000, changes = 0;
  const sync = createSync(() => changes++, () => now);
  assert.deepEqual(sync.snapshot(), { online: true, pending: 0, failed: 0, oldest: 0, lastSynced: NaN, older: -1, now: 1000 });
  const a = sync.begin(); now = 1500; const b = sync.begin(); now = 3000;
  assert.deepEqual([sync.snapshot().pending, sync.snapshot().oldest], [2, 2000]);
  a(true);
  assert.deepEqual([sync.snapshot().pending, sync.snapshot().lastSynced, sync.snapshot().oldest], [1, 3000, 1500]);
  a(true); a(false);
  assert.equal(sync.snapshot().pending, 1, 'an answer counts once');
  b(false);
  assert.deepEqual([sync.snapshot().pending, sync.snapshot().failed], [0, 1]);
  sync.clearFailed(); assert.equal(sync.snapshot().failed, 0);
  now = 9000; sync.synced(); assert.equal(sync.snapshot().lastSynced, 9000);
  sync.begin(); sync.reset();
  assert.deepEqual([sync.snapshot().pending, sync.snapshot().failed, Number.isNaN(sync.snapshot().lastSynced)], [0, 0, true]);
  assert.ok(changes >= 8, 'every change is announced');
  assert.equal(sync.snapshot(false).online, false);
});

test('changes from an earlier visit or another tab are never reported as saved', async () => {
  const { createSync, syncState } = await load();
  let now = 1000;
  const sync = createSync(() => {}, () => now);
  const say = (online = true) => syncState(sync.snapshot(online));
  assert.equal(say().kind, 'saved');
  const done = sync.earlier();                                  // asked the database; no answer yet
  assert.equal(say().kind, 'saving');
  assert.match(say().detail, /earlier/);
  assert.equal(say(false).kind, 'waiting', 'offline with earlier changes unsent is not just "Offline"');
  now = 8000;
  assert.equal(say().kind, 'waiting', 'unanswered for a while: waiting, with a retry');
  assert.equal(say().retry, true);
  const mine = sync.begin(); mine(true);                        // a write of this page's own is answered
  assert.notEqual(say().kind, 'saved', 'the earlier ones are still out');
  done();
  assert.equal(say().kind, 'saved');
  const first = sync.earlier(), second = sync.earlier();        // only the latest check counts
  first();
  assert.notEqual(say().kind, 'saved');
  second();
  assert.equal(say().kind, 'saved');
  sync.earlier(); sync.reset();
  assert.equal(say().kind, 'saved', 'signing out forgets it');
});
