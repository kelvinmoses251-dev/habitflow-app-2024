// Run with: node --test scripts/
const test = require('node:test');
const assert = require('node:assert/strict');
const { localParts, reminderSlot, isHabitDone, dueSlot, buildMessage } = require('./reminder-logic');

const at = iso => new Date(iso);
const habit = (o = {}) => ({ name: 'Read', frequency: 'daily', completedDates: [], ...o });

test('local day and hour follow the user\'s timezone, not UTC', () => {
  // 23:30 UTC on the 23rd is already the 24th in Lagos (UTC+1) and still the 23rd in New York
  assert.deepEqual(localParts(at('2026-11-23T23:30:00Z'), 'Africa/Lagos'), { day: '2026-11-24', hour: 0 });
  assert.deepEqual(localParts(at('2026-11-23T23:30:00Z'), 'America/New_York'), { day: '2026-11-23', hour: 18 });
});

test('a missing or invalid timezone falls back to UTC', () => {
  assert.deepEqual(localParts(at('2026-11-23T09:15:00Z'), undefined), { day: '2026-11-23', hour: 9 });
  assert.deepEqual(localParts(at('2026-11-23T09:15:00Z'), 'Not/AZone'), { day: '2026-11-23', hour: 9 });
});

test('reminders go out in a morning and an evening window, with slack for a late job', () => {
  assert.equal(reminderSlot(7), null);
  assert.equal(reminderSlot(8), 'am');
  assert.equal(reminderSlot(10), 'am');
  assert.equal(reminderSlot(11), null);
  assert.equal(reminderSlot(19), null);
  assert.equal(reminderSlot(20), 'pm');
  assert.equal(reminderSlot(22), 'pm');
  assert.equal(reminderSlot(23), null);
});

test('a daily habit is done only if ticked on the user\'s local day', () => {
  const now = at('2026-11-23T23:30:00Z');                       // the 24th in Lagos
  const h = habit({ completedDates: ['2026-11-23'] });
  assert.equal(isHabitDone(h, now, 'Africa/Lagos'), false);
  assert.equal(isHabitDone(h, now, 'America/New_York'), true);
});

test('a weekly habit is done if ticked any day of the local Monday-to-Sunday week', () => {
  const now = at('2026-11-25T12:00:00Z');                       // Wednesday
  assert.equal(isHabitDone(habit({ frequency: 'weekly', completedDates: ['2026-11-23'] }), now, 'UTC'), true);   // Monday
  assert.equal(isHabitDone(habit({ frequency: 'weekly', completedDates: ['2026-11-22'] }), now, 'UTC'), false);  // last Sunday
  assert.equal(isHabitDone(habit({ frequency: 'weekly', completedDates: ['2026-11-29'] }), at('2026-11-29T12:00:00Z'), 'UTC'), true);  // Sunday itself
});

test('a monthly habit is done if ticked in the local month', () => {
  const now = at('2026-11-25T12:00:00Z');
  assert.equal(isHabitDone(habit({ frequency: 'monthly', completedDates: ['2026-11-01'] }), now, 'UTC'), true);
  assert.equal(isHabitDone(habit({ frequency: 'monthly', completedDates: ['2026-10-31'] }), now, 'UTC'), false);
});

test('a user is due when it is their reminder window and something is still open', () => {
  const user = { fcmToken: 't', tz: 'Africa/Lagos' };
  assert.equal(dueSlot(user, [habit()], at('2026-11-23T19:10:00Z')), '2026-11-23-pm');   // 20:10 in Lagos
  assert.equal(dueSlot(user, [habit()], at('2026-11-23T07:10:00Z')), '2026-11-23-am');   // 08:10 in Lagos
});

test('not due outside the window, e.g. the old fixed 21:00 UTC run for someone in Tokyo', () => {
  assert.equal(dueSlot({ fcmToken: 't', tz: 'Asia/Tokyo' }, [habit()], at('2026-11-23T21:00:00Z')), null);   // 06:00 in Tokyo
});

test('not due without a token, without habits, or when everything is done', () => {
  const now = at('2026-11-23T19:10:00Z');
  assert.equal(dueSlot({ tz: 'Africa/Lagos' }, [habit()], now), null);
  assert.equal(dueSlot({ fcmToken: 't', tz: 'Africa/Lagos' }, [], now), null);
  assert.equal(dueSlot({ fcmToken: 't', tz: 'Africa/Lagos' }, [habit({ completedDates: ['2026-11-23'] })], now), null);
});

test('deleted habits do not trigger a reminder', () => {
  assert.equal(dueSlot({ fcmToken: 't', tz: 'UTC' }, [habit({ deletedAt: 123 })], at('2026-11-23T20:10:00Z')), null);
});

test('never sent twice for the same window, even if the job runs every hour', () => {
  const user = { fcmToken: 't', tz: 'Africa/Lagos', lastReminder: '2026-11-23-pm' };
  assert.equal(dueSlot(user, [habit()], at('2026-11-23T20:10:00Z')), null);              // 21:10 in Lagos, same window
  assert.equal(dueSlot(user, [habit()], at('2026-11-24T07:10:00Z')), '2026-11-24-am');   // next morning
});

test('messages are data-only so the browser shows exactly one notification', () => {
  const m = buildMessage('tok', 'Body text');
  assert.equal(m.token, 'tok');
  assert.equal(m.notification, undefined);
  assert.deepEqual(m.data, { title: 'Habitly', body: 'Body text', url: '/' });
});

// ── With the app's rules passed in (what send-reminders.js does) ──
const path = require('path');
const { pathToFileURL } = require('url');
const loadRules = () => import(pathToFileURL(path.join(__dirname, '..', 'habit-rules.js')).href);

test('with the app\'s rules: a habit that rests today never triggers a reminder', async () => {
  const rules = await loadRules();
  const isOpen = (h, day) => rules.isOpenOn(h, day);
  const user = { fcmToken: 't', tz: 'UTC' };
  const thursdayEvening = at('2026-11-26T20:10:00Z');
  const mwf = habit({ schedule: { type: 'days', days: [1, 3, 5] } });
  assert.equal(dueSlot(user, [mwf], thursdayEvening, isOpen), null);                    // Mon/Wed/Fri habit on a Thursday
  assert.equal(dueSlot(user, [mwf], at('2026-11-27T20:10:00Z'), isOpen), '2026-11-27-pm');   // Friday: due and open
  assert.equal(dueSlot(user, [mwf], thursdayEvening), '2026-11-26-pm');                 // the old built-in check would have nagged
});

test('with the app\'s rules: paused, archived, not-started and week-complete habits are left alone', async () => {
  const rules = await loadRules();
  const isOpen = (h, day) => rules.isOpenOn(h, day);
  const user = { fcmToken: 't', tz: 'UTC' };
  const now = at('2026-11-25T20:10:00Z');                                              // Wednesday
  assert.equal(dueSlot(user, [habit({ pauses: [{ from: '2026-11-20' }] })], now, isOpen), null);
  assert.equal(dueSlot(user, [habit({ archivedAt: 1 })], now, isOpen), null);
  assert.equal(dueSlot(user, [habit({ startDate: '2026-12-01' })], now, isOpen), null);
  assert.equal(dueSlot(user, [habit({ frequency: 'weekly', schedule: { type: 'times', times: 2 }, completedDates: ['2026-11-23', '2026-11-24'] })], now, isOpen), null);
  assert.equal(dueSlot(user, [habit({ frequency: 'weekly', schedule: { type: 'times', times: 3 }, completedDates: ['2026-11-23', '2026-11-24'] })], now, isOpen), '2026-11-25-pm');
});

test('with the app\'s rules: an ordinary old habit is judged exactly as before', async () => {
  const rules = await loadRules();
  const isOpen = (h, day) => rules.isOpenOn(h, day);
  const user = { fcmToken: 't', tz: 'Africa/Lagos' };
  const now = at('2026-11-23T19:10:00Z');
  for (const h of [habit(), habit({ completedDates: ['2026-11-23'] }), habit({ frequency: 'weekly', completedDates: ['2026-11-23'] }), habit({ frequency: 'monthly', completedDates: ['2026-11-02'] }), habit({ frequency: 'monthly', completedDates: ['2026-10-30'] })])
    assert.equal(dueSlot(user, [h], now, isOpen), dueSlot(user, [h], now), JSON.stringify(h));
});

// ── A reminder time for each habit (roadmap 25) ──────────
const { dueReminders, reminderBody } = require('./reminder-logic');
const timed = (name, reminderHour, o = {}) => habit({ name, reminderHour, ...o });

test('timed: a habit is reminded in the hour chosen, in the user\'s own time zone', () => {
  const now = at('2026-11-23T06:10:00Z');                                    // 07:10 in Lagos, 15:10 in Tokyo
  assert.deepEqual(dueReminders({ fcmToken: 't', tz: 'Africa/Lagos' }, [timed('Stretch', 7)], now),
    { key: '2026-11-23-h07', field: 'lastTimedReminder', habitNames: ['Stretch'], more: false, marks: { lastTimedReminder: '2026-11-23-h07' } });
  assert.equal(dueReminders({ fcmToken: 't', tz: 'Asia/Tokyo' }, [timed('Stretch', 7)], now), null);
  assert.deepEqual(dueReminders({ fcmToken: 't', tz: 'Asia/Tokyo' }, [timed('Tea', 15), timed('Stretch', 7), timed('Walk', 15)], now).habitNames, ['Tea', 'Walk']);
  assert.equal(dueReminders({ tz: 'Africa/Lagos' }, [timed('Stretch', 7)], now), null);                 // no token, no reminder
});

test('timed: never twice in the same hour, and a new hour is a new reminder', () => {
  const user = { fcmToken: 't', tz: 'UTC', lastTimedReminder: '2026-11-23-h15' };
  assert.equal(dueReminders(user, [timed('Tea', 15)], at('2026-11-23T15:40:00Z')), null);
  assert.equal(dueReminders(user, [timed('Tea', 15), timed('Walk', 16)], at('2026-11-23T16:05:00Z')).key, '2026-11-23-h16');
  assert.equal(dueReminders(user, [timed('Tea', 15)], at('2026-11-24T15:05:00Z')).key, '2026-11-24-h15');
});

test('timed: done, deleted, resting, paused, archived and not-started habits are left alone', async () => {
  const rules = await loadRules();
  const isOpen = (h, day) => rules.isOpenOn(h, day);
  const user = { fcmToken: 't', tz: 'UTC' };
  const now = at('2026-11-26T15:10:00Z');                                    // a Thursday
  const quiet = [
    timed('Done', 15, { completedDates: ['2026-11-26'] }),
    timed('Deleted', 15, { deletedAt: 1 }),
    timed('Rest day', 15, { schedule: { type: 'days', days: [1, 3, 5] } }),
    timed('Paused', 15, { pauses: [{ from: '2026-11-20' }] }),
    timed('Archived', 15, { archivedAt: 1 }),
    timed('Next month', 15, { startDate: '2026-12-01' }),
  ];
  assert.equal(dueReminders(user, quiet, now, isOpen), null);
  assert.deepEqual(dueReminders(user, [...quiet, timed('Open', 15)], now, isOpen).habitNames, ['Open']);
});

test('timed: habits without a time keep the morning and evening reminders, exactly as before', () => {
  const cases = [
    [{ fcmToken: 't', tz: 'Africa/Lagos' }, [habit()], '2026-11-23T19:10:00Z'],
    [{ fcmToken: 't', tz: 'Africa/Lagos' }, [habit()], '2026-11-23T07:10:00Z'],
    [{ fcmToken: 't', tz: 'Asia/Tokyo' }, [habit()], '2026-11-23T21:00:00Z'],
    [{ fcmToken: 't', tz: 'Africa/Lagos' }, [habit({ completedDates: ['2026-11-23'] })], '2026-11-23T19:10:00Z'],
    [{ fcmToken: 't', tz: 'Africa/Lagos', lastReminder: '2026-11-23-pm' }, [habit()], '2026-11-23T20:10:00Z'],
    [{ fcmToken: 't', tz: 'UTC' }, [habit({ deletedAt: 3 })], '2026-11-23T20:10:00Z'],
    [{ fcmToken: 't', tz: 'UTC' }, [], '2026-11-23T20:10:00Z'],
  ];
  for (const [user, habits, when] of cases) {
    const got = dueReminders(user, habits, at(when));
    assert.equal(got ? got.key : null, dueSlot(user, habits, at(when)), when);
    if (got) assert.deepEqual([got.field, got.habitNames, got.marks], ['lastReminder', [], { lastReminder: got.key }]);
  }
});

test('timed: a habit with its own time is not also nagged in the general windows', () => {
  const user = { fcmToken: 't', tz: 'UTC' };
  assert.equal(dueReminders(user, [timed('Tea', 15)], at('2026-11-23T20:10:00Z')), null);             // evening window, but its time was 15:00
  assert.equal(dueReminders(user, [timed('Tea', 15), habit({ name: 'Read' })], at('2026-11-23T20:10:00Z')).key, '2026-11-23-pm');   // Read has no time
});

test('timed: the two kinds of reminder never make each other repeat', () => {
  const habits = [timed('Tea', 21), habit({ name: 'Read' })];
  // Evening reminder went at 20:00, Tea's at 21:00. At 22:00 nothing is left to send.
  assert.equal(dueReminders({ fcmToken: 't', tz: 'UTC', lastReminder: '2026-11-23-pm', lastTimedReminder: '2026-11-23-h21' }, habits, at('2026-11-23T22:10:00Z')), null);
  // Tea's went at 21:00 first; the evening one is still owed for Read.
  assert.equal(dueReminders({ fcmToken: 't', tz: 'UTC', lastTimedReminder: '2026-11-23-h21' }, habits, at('2026-11-23T22:10:00Z')).key, '2026-11-23-pm');
});

test('timed: an hour that is not a whole number from 0 to 23 counts as no time at all', () => {
  const user = { fcmToken: 't', tz: 'UTC' };
  for (const bad of [24, -1, 7.5, '15', null, NaN]) {
    assert.equal(dueReminders(user, [timed('Odd', bad)], at('2026-11-23T15:10:00Z')), null, String(bad));
    assert.equal(dueReminders(user, [timed('Odd', bad)], at('2026-11-23T20:10:00Z')).key, '2026-11-23-pm', String(bad));
  }
  assert.equal(dueReminders(user, [timed('Midnight', 0)], at('2026-11-23T00:10:00Z')).key, '2026-11-23-h00');
});

test('timed: the message names the habits, up to three', () => {
  assert.equal(reminderBody(['Stretch']), 'Time for Stretch.');
  assert.equal(reminderBody(['Stretch', 'Read']), 'Time for Stretch and Read.');
  assert.equal(reminderBody(['Stretch', 'Read', 'Walk']), 'Time for Stretch, Read and Walk.');
  assert.equal(reminderBody(['Stretch', 'Read', 'Walk', 'Tea']), 'Time for Stretch, Read and 2 more.');
  assert.equal(reminderBody(['A'.repeat(200)]).length <= 120, true);                                   // a very long name is cut, not sent whole
  assert.equal(reminderBody([]), null);
});

// ── Found in review ──
test('review: a run that starts late still sends the timed reminder of the hour before, once', () => {
  const user = { fcmToken: 't', tz: 'UTC' };
  const late = dueReminders(user, [timed('Stretch', 7)], at('2026-11-23T08:10:00Z'));                  // the 07:00 run never happened
  assert.deepEqual([late.key, late.habitNames], ['2026-11-23-h08', ['Stretch']]);
  assert.equal(dueReminders({ ...user, lastTimedReminder: '2026-11-23-h07' }, [timed('Stretch', 7)], at('2026-11-23T08:10:00Z')), null);   // it was sent on time
  assert.equal(dueReminders({ ...user, lastTimedReminder: late.key }, [timed('Stretch', 7)], at('2026-11-23T08:40:00Z')), null);            // never twice
  assert.equal(dueReminders(user, [timed('Stretch', 7)], at('2026-11-23T09:10:00Z')), null);          // two hours late is too late
  assert.deepEqual(dueReminders(user, [timed('Stretch', 7), timed('Read', 8)], at('2026-11-23T08:10:00Z')).habitNames, ['Stretch', 'Read']);
  assert.equal(dueReminders({ ...user, lastTimedReminder: '2026-11-22-h23' }, [timed('Stretch', 7)], at('2026-11-23T07:10:00Z')).key, '2026-11-23-h07');   // yesterday's key does not block today
});

test('review: timed habits in every morning hour do not swallow the morning reminder for the others', () => {
  const user = { fcmToken: 't', tz: 'UTC' };
  const habits = [timed('A', 8), timed('B', 9), timed('C', 10), habit({ name: 'Read' })];
  const first = dueReminders(user, habits, at('2026-11-23T08:10:00Z'));
  assert.deepEqual(first.habitNames, ['A']);
  assert.equal(first.more, true);                                                                        // one notification covers both
  assert.deepEqual(first.marks, { lastTimedReminder: '2026-11-23-h08', lastReminder: '2026-11-23-am' });
  assert.equal(reminderBody(first.habitNames, first.more), 'Time for A. Your other habits are still open too.');
  const second = dueReminders({ ...user, ...first.marks }, habits, at('2026-11-23T09:10:00Z'));
  assert.deepEqual([second.habitNames, second.more, second.marks], [['B'], false, { lastTimedReminder: '2026-11-23-h09' }]);
  assert.equal(dueReminders(user, [timed('A', 8), habit({ name: 'Read', completedDates: ['2026-11-23'] })], at('2026-11-23T08:10:00Z')).more, false);   // nothing else open
});

// ── Reminder settings (roadmap 84): chosen hours, quiet days, more than one device ──────────
const { tokensOf, remindHours, isQuietDay, couldBeDue, afterSend } = require('./reminder-logic');
const hourOf = h => at(`2026-11-23T${String(h).padStart(2, '0')}:10:00Z`);            // a Monday, UTC

test('settings: a profile in the old shape (one token, no settings) behaves exactly as before, hour by hour', () => {
  const old = { fcmToken: 't', tz: 'UTC', lastReminder: '2026-11-22-pm' };
  const habits = [habit(), timed('Stretch', 7)];
  for (let h = 0; h < 24; h++) {
    const was = dueReminders(old, habits, hourOf(h));
    assert.deepEqual(dueReminders({ ...old, remindAt: undefined, quietDays: undefined, devices: undefined }, habits, hourOf(h)), was, 'hour ' + h);
    assert.deepEqual(dueReminders({ ...old, remindAt: [], quietDays: [], devices: {} }, habits, hourOf(h)), was, 'empty settings, hour ' + h);
    assert.deepEqual(dueReminders({ ...old, remindAt: 'eight', quietDays: 'sunday', devices: 'phone' }, habits, hourOf(h)), was, 'nonsense settings, hour ' + h);
  }
  assert.deepEqual(tokensOf(old), [{ id: null, token: 't' }]);
  assert.deepEqual(remindHours(old), null, 'no chosen hours: the morning and evening windows');
});

test('settings: up to three chosen hours replace the morning and evening windows', () => {
  const user = { fcmToken: 't', tz: 'UTC', remindAt: [21, 7, 13] };
  assert.deepEqual(remindHours(user), [7, 13, 21]);
  assert.equal(dueReminders(user, [habit()], hourOf(6)), null);
  assert.deepEqual(dueReminders(user, [habit()], hourOf(7)), { key: '2026-11-23-g07', field: 'lastReminder', habitNames: [], more: false, marks: { lastReminder: '2026-11-23-g07' } });
  assert.equal(dueReminders({ ...user, lastReminder: '2026-11-23-g07' }, [habit()], hourOf(7)), null, 'never twice for one chosen hour');
  assert.equal(dueReminders({ ...user, lastReminder: '2026-11-23-g07' }, [habit()], hourOf(8)), null, 'nor in the hours after it');
  assert.equal(dueReminders(user, [habit()], hourOf(10)), null, '08:00 to 10:59 is no longer a reminder window');
  assert.equal(dueReminders({ ...user, lastReminder: '2026-11-23-g07' }, [habit()], hourOf(13)).key, '2026-11-23-g13');
  assert.equal(dueReminders(user, [habit()], hourOf(20)), null, 'nor is 20:00');
  assert.equal(dueReminders(user, [habit()], hourOf(21)).key, '2026-11-23-g21');
  assert.equal(dueReminders(user, [habit({ completedDates: ['2026-11-23'] })], hourOf(7)), null, 'nothing open, nothing sent');
});

test('settings: a run that starts late still sends a chosen hour, for up to two hours, once', () => {
  const user = { fcmToken: 't', tz: 'UTC', remindAt: [7, 8] };
  assert.equal(dueReminders({ fcmToken: 't', tz: 'UTC', remindAt: [7] }, [habit()], hourOf(9)).key, '2026-11-23-g07');
  assert.equal(dueReminders({ fcmToken: 't', tz: 'UTC', remindAt: [7] }, [habit()], hourOf(10)), null, 'three hours late is too late');
  assert.equal(dueReminders(user, [habit()], hourOf(8)).key, '2026-11-23-g08', 'the newest chosen hour is the one sent');
  assert.equal(dueReminders({ ...user, lastReminder: '2026-11-23-g08' }, [habit()], hourOf(9)), null, 'an earlier hour that was missed is not sent after a later one');
  assert.equal(dueReminders({ ...user, lastReminder: '2026-11-22-g08' }, [habit()], hourOf(8)).key, '2026-11-23-g08', "yesterday's does not block today's");
  assert.equal(dueReminders({ ...user, lastReminder: '2026-11-23-am' }, [habit()], hourOf(8)).key, '2026-11-23-g08', 'a morning reminder sent before the hours were chosen does not block them');
});

test('settings: hours that are not whole numbers from 0 to 23 are ignored, and only three count', () => {
  assert.deepEqual(remindHours({ remindAt: [7, 7, '8', 24, -1, 2.5, null] }), [7]);
  assert.deepEqual(remindHours({ remindAt: [9, 3, 15, 21, 6] }), [3, 9, 15]);
  assert.equal(remindHours({ remindAt: ['8', 99] }), null, 'nothing usable: the windows, as before');
  assert.equal(dueReminders({ fcmToken: 't', tz: 'UTC', remindAt: [99] }, [habit()], hourOf(8)).key, '2026-11-23-am');
});

test('settings: chosen hours and a habit with its own hour still make one notification', () => {
  const user = { fcmToken: 't', tz: 'UTC', remindAt: [7] };
  const hit = dueReminders(user, [habit({ name: 'Read' }), timed('Stretch', 7)], hourOf(7));
  assert.deepEqual([hit.habitNames, hit.more, hit.marks], [['Stretch'], true, { lastTimedReminder: '2026-11-23-h07', lastReminder: '2026-11-23-g07' }]);
  assert.equal(dueReminders({ ...user, ...hit.marks }, [habit({ name: 'Read' }), timed('Stretch', 7)], hourOf(7)), null);
  assert.equal(dueReminders({ ...user, ...hit.marks }, [habit({ name: 'Read' }), timed('Stretch', 7)], hourOf(8)), null);
});

test('settings: on a quiet day nothing is sent, by the user\'s own calendar', () => {
  const user = { fcmToken: 't', tz: 'UTC', quietDays: [1] };                       // Mondays
  assert.equal(isQuietDay(user, '2026-11-23'), true);
  assert.equal(isQuietDay(user, '2026-11-24'), false);
  assert.equal(dueReminders(user, [habit(), timed('Stretch', 8)], hourOf(8)), null, 'neither the general reminder nor a habit\'s own');
  assert.ok(dueReminders(user, [habit()], at('2026-11-24T08:10:00Z')), 'Tuesday is not quiet');
  // 23:30 UTC on Saturday the 21st is already Sunday in Lagos
  const lagos = { fcmToken: 't', tz: 'Africa/Lagos', quietDays: [0], remindAt: [0] };
  assert.equal(dueReminders(lagos, [habit()], at('2026-11-21T23:30:00Z')), null);
  assert.ok(dueReminders({ ...lagos, quietDays: [6] }, [habit()], at('2026-11-21T23:30:00Z')), 'Saturday is quiet, but there it is Sunday');
  assert.equal(isQuietDay({ quietDays: [7, '1', null] }, '2026-11-23'), false, 'days that are not 0 to 6 are ignored');
  assert.equal(dueReminders({ fcmToken: 't', tz: 'UTC', quietDays: [0, 1, 2, 3, 4, 5, 6] }, [habit()], hourOf(8)), null);
});

test('settings: every registered device is a token; the old single token is one of them', () => {
  const devices = { a: { token: 'tok-a', label: 'Chrome on Windows', seen: '2026-11-20' }, b: { token: 'tok-b', label: 'Safari on iPhone', seen: '2026-11-22' } };
  assert.deepEqual(tokensOf({ fcmToken: 'tok-b', devices }), [{ id: 'b', token: 'tok-b' }, { id: 'a', token: 'tok-a' }], 'no token twice');
  assert.deepEqual(tokensOf({ devices }), [{ id: 'b', token: 'tok-b' }, { id: 'a', token: 'tok-a' }], 'newest first');
  assert.deepEqual(tokensOf({ fcmToken: 'tok-old', devices }).map(t => t.token), ['tok-old', 'tok-b', 'tok-a'], 'a token saved by an older copy of the app still counts');
  assert.deepEqual(tokensOf({ fcmToken: 't', devices: { x: null, y: { token: '' }, z: { token: 7 }, w: 'tok' } }), [{ id: null, token: 't' }]);
  assert.deepEqual(tokensOf({}), []);
  assert.deepEqual(tokensOf(null), []);
  const many = Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['d' + i, { token: 'tok-' + i, seen: '2026-11-' + String(10 + i) }]));
  assert.equal(tokensOf({ devices: many }).length, 10, 'at most ten devices are sent to');
  assert.equal(tokensOf({ devices: many })[0].token, 'tok-13');
  assert.ok(dueReminders({ tz: 'UTC', devices }, [habit()], hourOf(8)), 'a person with devices and no single token is still reminded');
  assert.equal(dueReminders({ tz: 'UTC', devices: {} }, [habit()], hourOf(8)), null);
});

test('settings: after sending, dead devices are dropped and the single token stays a live one', () => {
  const devices = { a: { token: 'tok-a' }, b: { token: 'tok-b' } };
  const user = { fcmToken: 'tok-a', devices };
  assert.deepEqual(afterSend(user, [{ id: 'a', token: 'tok-a', ok: true }, { id: 'b', token: 'tok-b', ok: true }]), { sent: true, removeDevices: [], fcmToken: undefined });
  assert.deepEqual(afterSend(user, [{ id: 'a', token: 'tok-a', ok: true }, { id: 'b', token: 'tok-b', ok: false, dead: true }]), { sent: true, removeDevices: ['b'], fcmToken: undefined });
  assert.deepEqual(afterSend(user, [{ id: 'a', token: 'tok-a', ok: false, dead: true }, { id: 'b', token: 'tok-b', ok: true }]), { sent: true, removeDevices: ['a'], fcmToken: 'tok-b' }, 'the single token moves to a device that works');
  assert.deepEqual(afterSend(user, [{ id: 'a', token: 'tok-a', ok: false, dead: true }, { id: 'b', token: 'tok-b', ok: false, dead: true }]), { sent: false, removeDevices: ['a', 'b'], fcmToken: null });
  assert.deepEqual(afterSend(user, [{ id: 'a', token: 'tok-a', ok: false }, { id: 'b', token: 'tok-b', ok: false }]), { sent: false, removeDevices: [], fcmToken: undefined }, 'a failure that may pass (the network) removes nothing');
  // The old shape: one token, as before
  assert.deepEqual(afterSend({ fcmToken: 't' }, [{ id: null, token: 't', ok: true }]), { sent: true, removeDevices: [], fcmToken: undefined });
  assert.deepEqual(afterSend({ fcmToken: 't' }, [{ id: null, token: 't', ok: false, dead: true }]), { sent: false, removeDevices: [], fcmToken: null });
});

test('settings: the cheap check before reading habits lets through everyone who could be due, and nobody on a quiet day', () => {
  const now = hourOf(8);
  assert.equal(couldBeDue({ fcmToken: 't', tz: 'UTC' }, now), true, 'the morning window');
  assert.equal(couldBeDue({ fcmToken: 't', tz: 'UTC' }, hourOf(12)), false);
  assert.equal(couldBeDue({ fcmToken: 't', tz: 'UTC', reminderHours: [12] }, hourOf(12)), true, 'a habit with its own hour');
  assert.equal(couldBeDue({ fcmToken: 't', tz: 'UTC', reminderHours: [12] }, hourOf(13)), true, 'and the hour after, for a late run');
  assert.equal(couldBeDue({ fcmToken: 't', tz: 'UTC', remindAt: [12] }, hourOf(8)), false, 'chosen hours replace the windows');
  assert.equal(couldBeDue({ fcmToken: 't', tz: 'UTC', remindAt: [12] }, hourOf(14)), true);
  assert.equal(couldBeDue({ fcmToken: 't', tz: 'UTC', quietDays: [1] }, now), false);
  assert.equal(couldBeDue({ tz: 'UTC' }, now), false, 'no device, no reminder');
  // It never says no where dueReminders would say yes
  for (const user of [{ fcmToken: 't', tz: 'UTC' }, { fcmToken: 't', tz: 'UTC', remindAt: [5, 6, 23] }, { fcmToken: 't', tz: 'Asia/Tokyo', quietDays: [2], remindAt: [0] }, { tz: 'UTC', devices: { a: { token: 'x' } } }].map(u => ({ ...u, reminderHours: [3] })))
    for (let h = 0; h < 24; h++)
      if (dueReminders(user, [habit(), timed('Stretch', 3)], hourOf(h))) assert.equal(couldBeDue(user, hourOf(h)), true, JSON.stringify(user) + ' at ' + h);
});

test('settings: the job sends through the tested rules, to every device, and never logs a token', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, 'send-reminders.js'), 'utf8');
  assert.match(src, /couldBeDue\(/);
  assert.match(src, /tokensOf\(/);
  assert.match(src, /afterSend\(/);
  assert.ok(!/console\.\w+\(.*\.token/.test(src), 'no token is written to the log');
});
