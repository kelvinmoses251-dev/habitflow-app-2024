// account.js: the one dialog for managing the account itself. Change the name, change the email address (a
// confirmation goes to the new address before anything changes), change the password (the current one is asked
// for), and delete the account, confirming who you are in the same dialog instead of sending you away to sign in
// again. Fetched the first time one of those is opened.
//
// app.js passes what belongs to it: open(mode, { auth, user, toast, setBusy, setFieldError, clearFieldError,
// track, nameChanged(name), erase(user) }). Nothing a person types here is ever sent to analytics.
import {
  updateProfile, EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup,
  verifyBeforeUpdateEmail, updatePassword, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const $ = id => document.getElementById(id);
const FRESH_MS = 4 * 60000;          // Firebase deletes a login only within about five minutes of signing in
const NAME_MAX = 40, PASSWORD_MIN = 6;
const isEmail = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

// Which ways of signing in this account has. One made with an emailed link also reports "password".
export function signInWays(user) {
  const ids = Array.isArray(user && user.providerData) ? user.providerData.map(p => p && p.providerId) : [];
  return { password: ids.includes('password'), google: ids.includes('google.com') };
}

// Firebase's error codes in words a person can act on, and the field each belongs under (null: the line below).
const PROBLEMS = {
  'auth/wrong-password':         ['current', 'That password is not right. Check it and try again.'],
  'auth/invalid-credential':     ['current', 'That password is not right. Check it and try again.'],
  'auth/invalid-login-credentials': ['current', 'That password is not right. Check it and try again.'],
  'auth/missing-password':       ['current', 'Enter your current password.'],
  'auth/too-many-requests':      ['current', 'Too many attempts. Wait a few minutes, then try again.'],
  'auth/email-already-in-use':   ['email', 'That address already has a Habitly account. Use a different one.'],
  'auth/invalid-email':          ['email', "That email address doesn't look right."],
  'auth/invalid-new-email':      ['email', "That email address doesn't look right."],
  'auth/weak-password':          ['new', `Choose a longer password: at least ${PASSWORD_MIN} characters.`],
  'auth/password-does-not-meet-requirements': ['new', 'That password is too simple. Make it longer, or mix letters and numbers.'],
  'auth/network-request-failed': [null, 'You seem to be offline. Check your connection and try again.'],
  'auth/popup-closed-by-user':   [null, 'The Google window was closed before it finished.'],
  'auth/cancelled-popup-request': [null, 'The Google window was closed before it finished.'],
  'auth/popup-blocked':          [null, 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.'],
  'auth/user-mismatch':          [null, 'That is a different account. Choose the one you use for Habitly.'],
  'auth/requires-recent-login':  [null, 'For your security, sign out and sign back in, then try this straight away.'],
  'auth/operation-not-supported-in-this-environment': [null, 'The Google window cannot open in this browser.'],
  'auth/web-storage-unsupported': [null, 'The Google window cannot open in this browser.'],
  'auth/operation-not-allowed':  [null, 'That change is not available for this account.'],
};
export function accountProblem(err) {
  const hit = PROBLEMS[(err && err.code) || ''];
  return hit ? { field: hit[0], message: hit[1] } : { field: null, message: 'Something went wrong. Please try again.' };
}

// ── The dialog ────────────────────────────────────────────
let ctx = null, mode = null, needs = 'nothing', wired = false, busy = false, confirmedAt = 0;
const FIELDS = { name: 'account-name', email: 'account-email', current: 'account-current', new: 'account-new' };
const SHOWN = { name: ['name'], email: ['email', 'current'], password: ['current', 'new'], delete: [] };

function note(message) { $('account-note').textContent = message || ''; }
function show(names) {
  for (const [name, id] of Object.entries(FIELDS)) {
    $(id + '-field').hidden = !names.includes(name);
    ctx.clearFieldError($(id));
  }
}
function close() { $('account-modal').classList.add('hidden'); }
function fail(err) {
  const { field, message } = accountProblem(err);
  const input = field && $(FIELDS[field]);
  if (input && !input.closest('[hidden]')) { ctx.setFieldError(input, message); input.focus(); note(''); }
  // Where the Google window cannot open at all (an in-app browser, some installed apps) there is still a way that
  // works: a fresh sign-in needs no second confirmation.
  else if (mode === 'delete' && /popup-blocked|operation-not-supported|web-storage-unsupported/.test((err && err.code) || ''))
    note('The Google window could not open here. Sign out, sign back in, then delete your account straight away. Nothing was deleted.');
  else note(mode === 'delete' && /popup|mismatch/.test((err && err.code) || '') ? message + ' Nothing was deleted.' : message);
  if (!PROBLEMS[(err && err.code) || '']) console.warn('Account change failed:', err && err.code);
}

// The current password, checked with Firebase. Throws what Firebase throws.
function confirmPassword() {
  return reauthenticateWithCredential(ctx.user, EmailAuthProvider.credential(ctx.user.email, $('account-current').value));
}

async function saveName() {
  const input = $('account-name'), name = input.value.replace(/\s+/g, ' ').trim();
  if (!name) { ctx.setFieldError(input, 'Enter a name.'); input.focus(); return; }
  if (name === (ctx.user.displayName || '')) { close(); return; }
  await updateProfile(ctx.user, { displayName: name });
  ctx.nameChanged(name);
  ctx.track('account_name_changed');
  close();
  ctx.toast('Name changed', 'success');
}

async function saveEmail() {
  const input = $('account-email'), email = input.value.trim(), old = ctx.user.email || '';
  if (!isEmail(email)) { ctx.setFieldError(input, "That email address doesn't look right."); input.focus(); return; }
  if (email.toLowerCase() === old.toLowerCase()) { ctx.setFieldError(input, 'That is already your address.'); input.focus(); return; }
  if (!$('account-current').value) { ctx.setFieldError($('account-current'), 'Enter your current password.'); $('account-current').focus(); return; }
  await confirmPassword();
  await verifyBeforeUpdateEmail(ctx.user, email);
  ctx.track('account_email_change_asked');
  // Nothing has changed yet, and the dialog says so until it is closed
  show([]);
  $('account-current').value = '';
  $('account-title').textContent = 'Check your new inbox';
  $('account-text').textContent = `We sent a confirmation to ${email}. Your address changes when you open the link in it, and you then sign in with the new one. Until then, keep signing in with ${old}.`;
  $('account-save').hidden = true;
  $('account-cancel').textContent = 'Done';
  $('account-cancel').focus();
}

async function savePassword() {
  const current = $('account-current'), next = $('account-new');
  if (!current.value) { ctx.setFieldError(current, 'Enter your current password.'); current.focus(); return; }
  if (next.value.length < PASSWORD_MIN) { ctx.setFieldError(next, `Choose a longer password: at least ${PASSWORD_MIN} characters.`); next.focus(); return; }
  if (next.value === current.value) { ctx.setFieldError(next, 'That is the password you already have.'); next.focus(); return; }
  await confirmPassword();
  await updatePassword(ctx.user, next.value);
  ctx.track('account_password_changed');
  close();
  ctx.toast('Password changed', 'success');
}

// Ask who this is, in the dialog, by whichever way the account signs in
function askIdentity() {
  const ways = signInWays(ctx.user), button = $('account-save');
  needs = ways.password ? 'password' : ways.google ? 'google' : 'signin';
  if (needs === 'password') {
    show(['current']);
    note('Enter your password to confirm it is you. If you sign in with an emailed link and never chose a password, sign out, sign in with a new link, and delete straight away.');
  } else if (needs === 'google') {
    button.textContent = 'Confirm with Google and delete';
    button.dataset.label = 'Confirm with Google and delete';
    note('Google will ask you to confirm it is you. Nothing is deleted until it has.');
  }
}

async function deleteAccount() {
  if (!navigator.onLine) { note('You are offline. Connect to the internet to delete your account.'); return; }
  // The dialog may have sat open, or a first try may have failed: whether the sign-in is still fresh is asked again
  // at the moment of the tap, so nothing is erased that the login itself would then refuse to follow.
  if (needs === 'nothing' && Date.now() - confirmedAt > FRESH_MS && !(await signedInRecently(ctx.user))) {
    askIdentity();
    if (needs === 'password') { $('account-current').focus(); return; }
    if (needs === 'google') return;
  }
  // Who you are is confirmed first, and before anything is erased. The Google window must open straight from the tap.
  if (needs === 'password') {
    if (!$('account-current').value) { ctx.setFieldError($('account-current'), 'Enter your password to confirm it is you.'); $('account-current').focus(); return; }
    await confirmPassword();
  } else if (needs === 'google') {
    await reauthenticateWithPopup(ctx.user, new GoogleAuthProvider());
  } else if (needs === 'signin') {
    note('For your security, sign out and sign back in, then delete your account straight away.');
    return;
  }
  if (needs !== 'nothing') confirmedAt = Date.now();
  needs = 'nothing';
  $('account-save').dataset.label = 'Delete my account';       // the label it goes back to if erasing fails
  const done = await ctx.erase(ctx.user);
  if (done) close();
  else { show([]); note('Could not finish deleting your account. Check your connection and tap Delete again.'); }
}

const SAVE = { name: [saveName, 'Saving'], email: [saveEmail, 'Sending'], password: [savePassword, 'Saving'], delete: [deleteAccount, 'Deleting'] };
async function submit(e) {
  e.preventDefault();
  if (busy || !ctx || !SAVE[mode]) return;
  const [run, label] = SAVE[mode], button = $('account-save');
  busy = true; note('');
  ctx.setBusy(button, label);
  try { await run(); }
  catch (err) { fail(err); }
  finally { busy = false; ctx.setBusy(button, null); }
}

async function sendReset() {
  const button = $('account-reset'), email = ctx.user.email;
  ctx.setBusy(button, 'Sending');
  try { await sendPasswordResetEmail(ctx.auth, email); note(`We sent a link to ${email}. Open it to choose a new password.`); ctx.track('account_password_reset_asked'); }
  catch (err) { fail(err); }
  finally { ctx.setBusy(button, null); }
}

function wire() {
  if (wired) return;
  wired = true;
  $('account-form').addEventListener('submit', submit);
  $('account-cancel').addEventListener('click', () => { if (!busy) close(); });
  $('account-reset').addEventListener('click', sendReset);
}

// How long ago this sign-in was made. Unknown (offline, or a browser that will not say) counts as old.
async function signedInRecently(user) {
  try { return Date.now() - new Date((await user.getIdTokenResult()).authTime).getTime() <= FRESH_MS; }
  catch (_) { return false; }
}

const TITLES = { name: 'Your name', email: 'Change your email address', password: 'Change your password', delete: 'Delete your account' };
const TEXTS = {
  name: 'The name shown on your profile and on your reports.',
  email: 'We send a confirmation to the new address. Nothing changes until you open the link in it.',
  password: `At least ${PASSWORD_MIN} characters. You stay signed in on this device.`,
  delete: 'This erases your account, every habit, every check-in and every note, for good. It cannot be undone.',
};
export async function open(what, context) {
  if (!TITLES[what] || !context || !context.user) return;
  ctx = context; mode = what; needs = 'nothing'; confirmedAt = 0;
  wire();
  const user = ctx.user, button = $('account-save');
  for (const id of Object.values(FIELDS)) $(id).value = '';
  $('account-name').value = user.displayName || '';
  $('account-name').maxLength = NAME_MAX;
  $('account-title').textContent = TITLES[what];
  $('account-text').textContent = TEXTS[what];
  $('account-cancel').textContent = 'Cancel';
  $('account-reset').hidden = what !== 'password';
  button.hidden = false;
  button.classList.toggle('btn-danger', what === 'delete');
  delete button.dataset.label;
  button.textContent = what === 'delete' ? 'Delete my account' : what === 'email' ? 'Send confirmation' : 'Save';
  note('');
  show(SHOWN[what]);
  if (what === 'delete' && !(await signedInRecently(user))) askIdentity();
  $('account-modal').classList.remove('hidden');
  const first = SHOWN[what].length ? $(FIELDS[SHOWN[what][0]]) : needs === 'password' ? $('account-current') : $('account-cancel');
  requestAnimationFrame(() => { first.focus(); if (what === 'name') first.select(); });
}
