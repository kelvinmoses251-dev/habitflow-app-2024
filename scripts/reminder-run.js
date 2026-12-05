// The hourly reminder run, with the database and the push service passed in so it can be tested without either
// (reminder-run.test.js). send-reminders.js connects it to Firebase. The decisions are in reminder-logic.js.
const { dueReminders, reminderBody, buildMessage, couldBeDue, tokensOf, afterSend } = require('./reminder-logic');

// Plain, useful reminders. Short, specific and never guilt-tripping.
const REMINDER_MESSAGES = [
  'You still have habits to complete today.',
  "A quick check-in: some of today's habits are still open.",
  "Keep your streak going. Complete today's habits.",
  "Today's habits only take a few minutes. Open Habitly to finish them.",
  'Your habits for today are waiting.',
];

// Tokens that will never work again: the browser unsubscribed or the app data was cleared.
const DEAD_TOKEN = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);

// Everybody with reminders on. The single token finds people as it always has; the list of devices finds those
// whose single token was removed by an older copy of the app while another of their devices still wants reminders.
// If that second look fails, the first still stands.
async function findUsers(db, log) {
  const byId = new Map();
  const first = await db.collection('users').where('fcmToken', '>', '').get();
  first.docs.forEach(d => byId.set(d.id, d));
  try {
    const second = await db.collection('users').where('devices', '!=', null).get();
    second.docs.forEach(d => { if (!byId.has(d.id)) byId.set(d.id, d); });
  } catch (err) { log.error('Could not look for people by their device list:', err && err.message); }
  return [...byId.values()];
}

const MAX_BATCH = 500;                // the push service accepts at most this many messages at once

// runReminders({ db, messaging, del, isOpen, now, dry, log }): del is the database's "delete this field" value.
async function runReminders({ db, messaging, del, isOpen, now = new Date(), dry = false, log = console }) {
  const userDocs = await findUsers(db, log);
  log.log(`${userDocs.length} user(s) with reminders on.`);

  const due = [];
  for (const userDoc of userDocs) {
    const user = userDoc.data();
    if (!couldBeDue(user, now)) continue;
    const habitsSnap = await db.collection('habits').where('userId', '==', userDoc.id).get();
    const hit = dueReminders(user, habitsSnap.docs.map(d => d.data()), now, isOpen);
    if (hit) due.push({ ref: userDoc.ref, user, devices: tokensOf(user), slot: hit.key, marks: hit.marks, body: reminderBody(hit.habitNames, hit.more) });
  }

  if (!due.length) { log.log('Nobody is due a reminder this hour.'); return { sent: 0, failed: 0, removed: 0, unwritten: 0 }; }
  log.log(`${due.length} reminder(s) due.`);
  if (dry) { due.forEach(d => log.log(`  would remind ${d.ref.id} for ${d.slot} on ${d.devices.length} device(s)`)); return { sent: 0, failed: 0, removed: 0, unwritten: 0 }; }

  // One reminder per person, the same words on each of their devices. People are sent to in groups of whole
  // people, and each group's results are written back before the next group is sent, so a failure later in the
  // run cannot leave someone who was reached unmarked (and reminded again next hour).
  const groups = [[]];
  let size = 0;
  for (const d of due) {
    if (!d.devices.length) continue;
    if (size + d.devices.length > MAX_BATCH) { groups.push([]); size = 0; }
    groups[groups.length - 1].push(d); size += d.devices.length;
  }
  let sent = 0, failed = 0, removed = 0, unwritten = 0;
  for (const group of groups) {
    if (!group.length) continue;
    const queue = [];
    for (const d of group) {
      const body = d.body || REMINDER_MESSAGES[Math.floor(Math.random() * REMINDER_MESSAGES.length)];
      d.results = [];
      for (const device of d.devices) queue.push({ d, device, message: buildMessage(device.token, body) });
    }
    const res = await messaging.sendEach(queue.map(q => q.message));
    res.responses.forEach((r, j) => {
      const { d, device } = queue[j];
      const code = r.success ? null : r.error && r.error.code;
      if (!r.success) log.error(`  failed for ${d.ref.id}: ${code}`);          // never log the token itself
      d.results.push({ id: device.id, token: device.token, ok: !!r.success, dead: DEAD_TOKEN.has(code) });
    });
    // One person's profile failing to save (an account deleted a moment ago, say) is theirs alone
    const writes = await Promise.allSettled(group.map(async d => {
      const after = afterSend(d.user, d.results);
      const change = after.sent ? { ...d.marks } : {};
      after.sent ? sent++ : failed++;
      for (const id of after.removeDevices) { change[`devices.${id}`] = del; removed++; }
      if (after.fcmToken === null) { change.fcmToken = del; if (!after.removeDevices.length) removed++; }
      else if (typeof after.fcmToken === 'string') change.fcmToken = after.fcmToken;
      return Object.keys(change).length ? d.ref.update(change) : null;
    }));
    writes.forEach((w, i) => {
      if (w.status !== 'rejected') return;
      unwritten++;
      log.error(`  could not save for ${group[i].ref.id}: ${(w.reason && (w.reason.code || w.reason.message)) || 'unknown'}`);
    });
  }
  log.log(`Reminded ${sent}, failed ${failed}, dead devices removed ${removed}, not saved ${unwritten}.`);
  return { sent, failed, removed, unwritten };
}

module.exports = { runReminders };
