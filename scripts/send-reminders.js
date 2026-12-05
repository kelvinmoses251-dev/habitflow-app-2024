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
const { runReminders } = require('./reminder-run');       // the run itself: tested in reminder-run.test.js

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

async function main() {
  // The app's own rules for what is due and done (an ES module in the project root, shared with the browser)
  const rules = await import('../habit-rules.js');
  return runReminders({ db, messaging, del: admin.firestore.FieldValue.delete(), isOpen: (habit, day) => rules.isOpenOn(habit, day), now: new Date(), dry: DRY });
}

main().catch(err => {
  console.error('Error during reminder script:', err);
  process.exit(1);
});
