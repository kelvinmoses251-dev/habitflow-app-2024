// Run with: node --test tests/reminders.test.js
// Reminder settings as the app keeps them on the profile: chosen hours, quiet days and the list of devices.
// (What the hourly job does with them is tested in scripts/reminder-logic.test.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'reminders.js')).href);
const job = require('../scripts/reminder-logic');

test('deviceLabel: the browser and what it runs on, in plain words, from the user agent', async () => {
  const { deviceLabel } = await load();
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), 'Chrome on Windows');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'), 'Edge on Windows');
  assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'Safari on iPhone');
  assert.equal(deviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'), 'Chrome on Android');
  assert.equal(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'), 'Firefox on Mac');
  assert.equal(deviceLabel('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), 'Chrome on Linux');
  assert.equal(deviceLabel(''), 'A browser');
  assert.equal(deviceLabel(undefined), 'A browser');
});

test('newDeviceId: a short random name with nothing of the person or the machine in it', async () => {
  const { newDeviceId } = await load();
  const a = newDeviceId(), b = newDeviceId();
  assert.match(a, /^[a-z0-9]{12}$/);
  assert.notEqual(a, b);
});

test('hoursShown: a profile with no chosen hours shows the morning and evening it already gets', async () => {
  const { hoursShown, DEFAULT_HOURS } = await load();
  assert.deepEqual(DEFAULT_HOURS, [8, 20]);
  assert.deepEqual(hoursShown({}), [8, 20]);
  assert.deepEqual(hoursShown(null), [8, 20]);
  assert.deepEqual(hoursShown({ remindAt: [21, 7] }), [7, 21]);
  assert.deepEqual(hoursShown({ remindAt: ['x'] }), [8, 20]);
});

test('cleanHours: one to three whole hours, in order, none twice; with none left the choice is not stored', async () => {
  const { cleanHours } = await load();
  assert.deepEqual(cleanHours([20, 7, 7]), [7, 20]);
  assert.deepEqual(cleanHours([9, 3, 15, 21]), [3, 9, 15]);
  assert.deepEqual(cleanHours(['', '13', 24, null]), [13], 'values straight from the page are numbers in text');
  assert.equal(cleanHours([]), null);
  assert.equal(cleanHours(['', '']), null);
});

test('cleanQuiet: weekdays 0 to 6, in order, none twice', async () => {
  const { cleanQuiet } = await load();
  assert.deepEqual(cleanQuiet([6, '0', 6, 9, 'x']), [0, 6]);
  assert.deepEqual(cleanQuiet([]), []);
  assert.deepEqual(cleanQuiet(null), []);
});

test('what the app stores is what the hourly job reads', async () => {
  const { cleanHours, cleanQuiet, registerChange } = await load();
  const profile = { tz: 'UTC', remindAt: cleanHours(['7', '21']), quietDays: cleanQuiet(['1']), ...registerChange({}, { id: 'abc123abc123', token: 'tok-a', label: 'Chrome on Windows', today: '2026-11-24' }) };
  assert.deepEqual(job.remindHours(profile), [7, 21]);
  assert.equal(job.isQuietDay(profile, '2026-11-23'), true);
  assert.deepEqual(job.tokensOf(profile), [{ id: 'abc123abc123', token: 'tok-a' }]);
  assert.equal(job.dueReminders(profile, [{ name: 'Read', completedDates: [] }], new Date('2026-11-24T07:10:00Z')).key, '2026-11-24-g07');
});

test('registerChange: this device is added with its token, label and the day, and becomes the single token', async () => {
  const { registerChange } = await load();
  const mine = { id: 'abc123abc123', token: 'tok-a', label: 'Chrome on Windows', today: '2026-12-03' };
  assert.deepEqual(registerChange({}, mine), { fcmToken: 'tok-a', devices: { abc123abc123: { token: 'tok-a', label: 'Chrome on Windows', seen: '2026-12-03' } } });
  // An old profile with one token from another device: that device is kept, as an entry of its own
  const old = registerChange({ fcmToken: 'tok-old' }, mine);
  assert.equal(old.fcmToken, 'tok-a');
  assert.deepEqual(Object.values(old.devices).map(d => d.token).sort(), ['tok-a', 'tok-old']);
  assert.match(Object.keys(old.devices).find(k => k !== 'abc123abc123'), /^[a-z0-9]{12}$/);
  assert.equal(Object.values(old.devices).find(d => d.token === 'tok-old').label, 'A device set up earlier');
  // The same device again, with a new token (browsers change them): one entry, not two
  const again = registerChange({ fcmToken: 'tok-a', devices: { abc123abc123: { token: 'tok-a', label: 'Chrome on Windows', seen: '2026-11-01' } } }, { ...mine, token: 'tok-a2' });
  assert.deepEqual(again, { fcmToken: 'tok-a2', devices: { abc123abc123: { token: 'tok-a2', label: 'Chrome on Windows', seen: '2026-12-03' } } });
  // The same token under another id (storage was cleared on this device): the stale entry goes
  const cleared = registerChange({ devices: { oldid000000a: { token: 'tok-a', seen: '2026-11-01' }, other0000000: { token: 'tok-b', seen: '2026-11-02' } } }, mine);
  assert.deepEqual(cleared.devices, { abc123abc123: { token: 'tok-a', label: 'Chrome on Windows', seen: '2026-12-03' }, oldid000000a: null });
});

test('registerChange: at most ten devices; the one not seen for longest makes room', async () => {
  const { registerChange, MAX_DEVICES } = await load();
  assert.equal(MAX_DEVICES, 10);
  const devices = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['dev00000000' + i, { token: 'tok-' + i, label: 'x', seen: '2026-11-' + String(10 + i) }]));
  const change = registerChange({ devices }, { id: 'abc123abc123', token: 'tok-new', label: 'Chrome on Windows', today: '2026-12-03' });
  assert.equal(change.devices.dev000000000, null, 'the oldest is dropped');
  assert.equal(Object.values(change.devices).filter(v => v === null).length, 1);
});

test('removeChange: removing a device takes it off the list; the single token moves to one that is left, or goes', async () => {
  const { removeChange } = await load();
  const devices = { a: { token: 'tok-a', seen: '2026-11-01' }, b: { token: 'tok-b', seen: '2026-11-20' }, c: { token: 'tok-c', seen: '2026-11-10' } };
  assert.deepEqual(removeChange({ fcmToken: 'tok-a', devices }, 'c'), { devices: { c: null } }, 'not the single token: nothing else changes');
  assert.deepEqual(removeChange({ fcmToken: 'tok-a', devices }, 'a'), { devices: { a: null }, fcmToken: 'tok-b' }, 'it moves to the device seen most recently');
  assert.deepEqual(removeChange({ fcmToken: 'tok-a', devices: { a: devices.a } }, 'a'), { devices: { a: null }, fcmToken: null });
  assert.deepEqual(removeChange({ fcmToken: 'tok-old' }, null), { fcmToken: null }, 'the one token of an old profile');
  assert.deepEqual(removeChange({ fcmToken: 'tok-old', devices: { b: devices.b } }, null), { fcmToken: 'tok-b' });
  assert.deepEqual(removeChange({ devices }, 'zzz'), {}, 'a device that is not there changes nothing');
  assert.deepEqual(removeChange({ devices: { b: devices.b } }, 'b'), { devices: { b: null } }, 'no single token left behind pointing nowhere');
  assert.deepEqual(removeChange({ fcmToken: 'tok-b', devices: { b: devices.b, twin: { token: 'tok-b' } } }, 'b'), { devices: { b: null, twin: null }, fcmToken: null }, 'the same token under two names goes together');
});

test('devicesShown: newest first, this device marked, and a token from before the list as an entry of its own', async () => {
  const { devicesShown } = await load();
  const devices = { a: { token: 'tok-a', label: 'Chrome on Windows', seen: '2026-11-01' }, b: { token: 'tok-b', label: '<b>Safari</b>', seen: '2026-11-20' }, junk: 'x', empty: { token: '' } };
  assert.deepEqual(devicesShown({ fcmToken: 'tok-a', devices }, 'a'), [
    { id: 'b', label: '<b>Safari</b>', seen: '2026-11-20', mine: false },
    { id: 'a', label: 'Chrome on Windows', seen: '2026-11-01', mine: true },
  ]);
  assert.deepEqual(devicesShown({ fcmToken: 'tok-old', devices: { a: devices.a } }, 'a'), [
    { id: 'a', label: 'Chrome on Windows', seen: '2026-11-01', mine: true },
    { id: null, label: 'A device set up earlier', seen: '', mine: false },
  ]);
  assert.deepEqual(devicesShown({}, 'a'), []);
  assert.deepEqual(devicesShown(null, null), []);
  assert.equal(devicesShown({ devices: { a: { token: 't', label: 'x'.repeat(200) } } }, null)[0].label.length, 40, 'a label is kept short');
});

test('seenWords: when a device last had the app open, in words', async () => {
  const { seenWords } = await load();
  assert.equal(seenWords('2026-12-03', '2026-12-03'), 'Seen today');
  assert.equal(seenWords('2026-12-02', '2026-12-03'), 'Seen yesterday');
  assert.equal(seenWords('2026-11-20', '2026-12-03'), 'Seen 20 Nov');
  assert.equal(seenWords('2025-11-20', '2026-12-03'), 'Seen 20 Nov 2025');
  assert.equal(seenWords('', '2026-12-03'), '');
  assert.equal(seenWords('soon', '2026-12-03'), '');
});

test('removedElsewhere: a device that was registered and is no longer on the profile was taken off somewhere else', async () => {
  const { removedElsewhere } = await load();
  const me = { id: 'thispc000001', token: 'tok-A' };
  assert.equal(removedElsewhere({ fcmToken: 'tok-B', devices: { phone0000001: { token: 'tok-B', label: 'x', seen: '' } } }, me), true, 'only another device is listed');
  assert.equal(removedElsewhere({}, me), true, 'nothing is listed at all');
  assert.equal(removedElsewhere({ devices: { thispc000001: { token: 'tok-old', label: 'x', seen: '' } } }, me), false, 'still listed by name, with an older token');
  assert.equal(removedElsewhere({ devices: { other0000001: { token: 'tok-A', label: 'x', seen: '' } } }, me), false, 'listed under an older name, by its token');
  assert.equal(removedElsewhere({ fcmToken: 'tok-A' }, me), false, 'a profile from before the list that holds this token');
  assert.equal(removedElsewhere(null, me), true);
});
