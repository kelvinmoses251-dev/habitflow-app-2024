// Sends habit reminders. Run hourly by .github/workflows/daily-reminders.yml.
//
//   node send-reminders.js          send
//   node send-reminders.js --dry    show who would be reminded, send nothing
//
// Each user is reminded in their OWN morning (from 08:00) and evening (from 20:00), or at the hours they chose
// (up to three), at most once each, never on their quiet days, and only if a habit is still open on their local
// day. A habit with its own reminder hour is announced by name in that hour instead. One reminder goes to every
// device the person has reminders on. The decisions live in reminder-logic.js (tested).

const admin = require('firebase-admin');
const { dueReminders, reminderBody, buildMessage, couldBeDue, tokensOf, afterSend } = require('./reminder-logic');

const DRY = process.argv.includes('--dry');

const serviceAccountKeyJson = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!serviceAccountKeyJson) {
  console.error('FATAL ERROR: FIREBASE_SERVICE_ACCOUNT environment variable is not set.');
  process.exit(1);
}
let serviceAccount;
try {
  serviceAccount = JSON.parse(serviceAccountKeyJson);
} catch (err) {
  console.error('FATAL ERROR: Could not parse FIREBASE_SERVICE_ACCOUNT as JSON.');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();
const messaging = admin.messaging();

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

async function runReminders() {
  const now = new Date();
  // The app's own rules for what is due and done (an ES module in the project root, shared with the browser)
  const rules = await import('../habit-rules.js');
  const isOpen = (habit, day) => rules.isOpenOn(habit, day);
  // Only users who switched reminders on have a token. (The app keeps fcmToken set to one of a person's devices
  // for as long as any device has reminders on, so this one query finds everybody.)
  const usersSnap = await db.collection('users').where('fcmToken', '>', '').get();
  console.log(`${usersSnap.size} user(s) with reminders on.`);

  const due = [];
  for (const userDoc of usersSnap.docs) {
    const user = userDoc.data();
    // Cheap check first, so habits are only read for users who could be due right now: at one of their reminder
    // hours (or in a window), or at an hour one of their habits asks for, and never on one of their quiet days.
    if (!couldBeDue(user, now)) continue;
    const habitsSnap = await db.collection('habits').where('userId', '==', userDoc.id).get();
    const hit = dueReminders(user, habitsSnap.docs.map(d => d.data()), now, isOpen);
    if (hit) due.push({ ref: userDoc.ref, user, devices: tokensOf(user), slot: hit.key, marks: hit.marks, body: reminderBody(hit.habitNames, hit.more) });
  }

  if (!due.length) { console.log('Nobody is due a reminder this hour.'); return; }
  console.log(`${due.length} reminder(s) due.`);
  if (DRY) { due.forEach(d => console.log(`  would remind ${d.ref.id} for ${d.slot} on ${d.devices.length} device(s)`)); return; }

  // One reminder per person, the same words on each of their devices.
  const queue = [];
  for (const d of due) {
    const body = d.body || REMINDER_MESSAGES[Math.floor(Math.random() * REMINDER_MESSAGES.length)];
    d.results = [];
    for (const device of d.devices) queue.push({ d, device, message: buildMessage(device.token, body) });
  }
  for (let i = 0; i < queue.length; i += 500) {                          // sendEach accepts at most 500
    const res = await messaging.sendEach(queue.slice(i, i + 500).map(q => q.message));
    res.responses.forEach((r, j) => {
      const { d, device } = queue[i + j];
      const code = r.success ? null : r.error && r.error.code;
      if (!r.success) console.error(`  failed for ${d.ref.id}: ${code}`);          // never log the token itself
      d.results.push({ id: device.id, token: device.token, ok: !!r.success, dead: DEAD_TOKEN.has(code) });
    });
  }

  let sent = 0, failed = 0, removed = 0;
  await Promise.all(due.map(d => {
    const after = afterSend(d.user, d.results);
    const change = after.sent ? { ...d.marks } : {};
    after.sent ? sent++ : failed++;
    for (const id of after.removeDevices) { change[`devices.${id}`] = admin.firestore.FieldValue.delete(); removed++; }
    if (after.fcmToken === null) { change.fcmToken = admin.firestore.FieldValue.delete(); if (!after.removeDevices.length) removed++; }
    else if (typeof after.fcmToken === 'string') change.fcmToken = after.fcmToken;
    return Object.keys(change).length ? d.ref.update(change) : null;
  }));
  console.log(`Reminded ${sent}, failed ${failed}, dead devices removed ${removed}.`);
}

runReminders().catch(err => {
  console.error('Error during reminder script:', err);
  process.exit(1);
});
