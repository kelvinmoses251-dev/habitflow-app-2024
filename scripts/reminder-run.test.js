// Run with: node --test scripts/reminder-run.test.js
// The hourly job itself, run against a pretend database and a pretend push service: who it finds, what it sends,
// what it writes back, and what one failure can and cannot do to everybody else.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runReminders } = require('./reminder-run');

const EIGHT = new Date('2026-12-07T08:05:00Z');             // a Monday morning, inside the morning window in UTC
const quiet = { log() {}, error() {} };

function world(users, { failUpdate = [], sendThrowsOnBatch = 0, deadTokens = [] } = {}) {
  const updates = {}, sent = [], asked = [];
  let batches = 0;
  const userDocs = Object.entries(users).map(([id, data]) => ({ id, data: () => data, ref: { id, update: async change => {
    if (failUpdate.includes(id)) { const e = new Error('5 NOT_FOUND: No document to update'); e.code = 5; throw e; }
    updates[id] = { ...(updates[id] || {}), ...change };
  } } }));
  const match = (data, field, op, value) => {
    const v = data[field];
    if (op === '>') return typeof v === 'string' && v > value;
    if (op === '!=') return v !== undefined && v !== value;
    throw Error('unexpected query ' + op);
  };
  const db = { collection: name => ({ where: (field, op, value) => ({ get: async () => {
    if (name === 'habits') return { docs: [{ data: () => ({ name: 'Read', userId: value, frequency: 'daily', completedDates: [] }) }] };
    asked.push(field + ' ' + op);
    const docs = userDocs.filter(d => match(d.data(), field, op, value));
    return { size: docs.length, docs };
  } }) }) };
  const messaging = { sendEach: async messages => {
    if (++batches === sendThrowsOnBatch) throw new Error('network');
    assert.ok(messages.length <= 500, 'a batch is at most 500');
    sent.push(...messages.map(m => m.token));
    return { responses: messages.map(m => deadTokens.includes(m.token) ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true }) };
  } };
  const run = (extra = {}) => runReminders({ db, messaging, del: '<delete>', isOpen: () => true, now: EIGHT, log: quiet, ...extra });
  return { run, updates, sent, asked };
}

test('a profile in the old shape gets one reminder and one mark, as before', async () => {
  const w = world({ ann: { fcmToken: 'tok-ann', tz: 'UTC' } });
  const out = await w.run();
  assert.deepEqual(w.sent, ['tok-ann']);
  assert.deepEqual(Object.keys(w.updates.ann), ['lastReminder']);
  assert.equal(out.sent, 1);
});

test('a person whose devices are listed but who has no single token is still found and reminded', async () => {
  const w = world({ ben: { tz: 'UTC', devices: { phone0000001: { token: 'tok-phone', label: 'x', seen: '2026-12-06' } } } });
  await w.run();
  assert.deepEqual(w.sent, ['tok-phone'], 'the device is reached although fcmToken is gone');
  assert.ok(w.updates.ben && w.updates.ben.lastReminder, 'and the reminder is marked as sent');
});

test('someone found both ways is reminded once', async () => {
  const w = world({ cat: { fcmToken: 'tok-a', tz: 'UTC', devices: { a00000000001: { token: 'tok-a', label: 'x', seen: '' }, b00000000001: { token: 'tok-b', label: 'x', seen: '' } } } });
  await w.run();
  assert.deepEqual(w.sent.slice().sort(), ['tok-a', 'tok-b']);
});

test('a profile that cannot be written does not stop the run or lose anybody else their mark', async () => {
  const w = world({ gone: { fcmToken: 'tok-gone', tz: 'UTC' }, dan: { fcmToken: 'tok-dan', tz: 'UTC' }, eve: { fcmToken: 'tok-eve', tz: 'UTC' } }, { failUpdate: ['gone'] });
  const out = await w.run();                                 // resolves: the account deleted meanwhile is skipped
  assert.ok(w.updates.dan && w.updates.dan.lastReminder, 'dan is marked');
  assert.ok(w.updates.eve && w.updates.eve.lastReminder, 'eve is marked');
  assert.equal(out.unwritten, 1);
});

test('marks are written batch by batch, so a later failure cannot make earlier people be reminded twice', async () => {
  const users = {};
  for (let i = 0; i < 70; i++) {                              // 70 people with 10 devices each: 700 messages, two batches
    const devices = {};
    for (let d = 0; d < 10; d++) devices[`dev${String(i).padStart(3, '0')}${String(d).padStart(6, '0')}`] = { token: `tok-${i}-${d}`, label: 'x', seen: '2026-12-06' };
    users[`u${String(i).padStart(3, '0')}`] = { fcmToken: `tok-${i}-0`, tz: 'UTC', devices };
  }
  const w = world(users, { sendThrowsOnBatch: 2 });
  await assert.rejects(w.run(), /network/);
  const marked = Object.keys(w.updates).length;
  assert.ok(marked > 0 && marked < 70, `the first batch's people are marked (${marked})`);
  assert.equal(w.sent.length, marked * 10, 'exactly the people who were reached');
});

test('a device whose token is dead is taken off, and a person is never split across batches', async () => {
  const w = world({ fay: { fcmToken: 'tok-old', tz: 'UTC', devices: { a00000000001: { token: 'tok-old', label: 'x', seen: '2026-01-01' }, b00000000001: { token: 'tok-new', label: 'x', seen: '2026-12-06' } } } }, { deadTokens: ['tok-old'] });
  const out = await w.run();
  assert.equal(w.updates.fay['devices.a00000000001'], '<delete>');
  assert.equal(w.updates.fay.fcmToken, 'tok-new', 'the single token moves to a device that works');
  assert.ok(w.updates.fay.lastReminder);
  assert.equal(out.removed, 1);
});

test('a dry run sends and writes nothing', async () => {
  const w = world({ ann: { fcmToken: 'tok-ann', tz: 'UTC' } });
  await w.run({ dry: true });
  assert.deepEqual(w.sent, []);
  assert.deepEqual(w.updates, {});
});

test('if the second way of finding people fails, the first still works', async () => {
  const w = world({ ann: { fcmToken: 'tok-ann', tz: 'UTC' } });
  const db = { collection: name => ({ where: (field, op, value) => ({ get: async () => {
    if (op === '!=') throw new Error('index missing');
    return name === 'habits' ? { docs: [{ data: () => ({ name: 'Read', userId: value, frequency: 'daily', completedDates: [] }) }] }
      : { size: 1, docs: [{ id: 'ann', data: () => ({ fcmToken: 'tok-ann', tz: 'UTC' }), ref: { id: 'ann', update: async c => { w.updates.ann = c; } } }] };
  } }) }) };
  await w.run({ db });
  assert.deepEqual(w.sent, ['tok-ann']);
});
