// privacy.js: the privacy dashboard. One screen that lists everything Habitly keeps: the account, the habits and
// notes (as counts), what is kept on this device (each kind in plain words), the devices that get reminders and
// the choice about usage data, with the control for each beside it. Fetched when the dashboard is first opened.
//
// The lists below are the single description of what is stored. tests/privacy.test.js reads the app's source and
// fails when a storage key or a profile field is written anywhere and described nowhere here.
// The first half is pure (node --test tests/privacy.test.js); open() further down is the screen.

import { devicesShown, seenWords } from './reminders.js?v=1';

// ── On this device ─────────────────────────────────────────
// Each group: the keys it covers (in local storage unless `session` says it lasts only until the tab closes).
export const STORED = [
  { id: 'look', title: 'How the app looks and sounds', what: 'Light or dark, accent colour, density and text size, high contrast and reduced motion, your week, date and time format, sounds, vibration, and how lists and Stats were last arranged.',
    keys: [/^theme$/, /^smartSort$/, /^habitly_(sound|sound_theme|haptics|summary|stats_period|accent|density|text|contrast|motion|region)$/] },
  { id: 'choices', title: 'Your choices', what: 'Whether to ask before completing, to ask how it felt, to offer an evening recap, and whether usage data is shared.',
    keys: [/^habitly_(confirm|mood|recap|analytics)$/] },
  { id: 'reminders', title: 'Reminders on this device', what: 'Whether reminders are on here, when you were last asked about them, and a random name for this device in your list of devices.',
    keys: [/^habitly_(reminders|notif_asked|device|device_on)$/] },
  { id: 'notices', title: 'Your notifications list', what: 'The reminders, milestones and shield messages shown under the bell.',
    keys: [/^habitly_notices_/] },
  { id: 'seen', title: 'What you have already been shown', what: 'So that a milestone, an achievement, a welcome back or a suggestion is not shown to you twice.',
    keys: [/^habitly_(milestones|achievements|perfect|comeback|shield_no|suggest|moment|verify_sent)_/, /^habitly_seen(_|$)/] },
  { id: 'signin', title: 'Signing in', what: 'That you have used Habitly here before, the address a sign-in link was sent to until it is used, and your sign-in session.',
    keys: [/^habitly_(returning|link_email)$/, /^firebase:/] },
  { id: 'demo', title: 'The try-it-out demo', what: 'The habits you ticked on the welcome page before signing in.',
    keys: [/^habitly_demo$/] },
  { id: 'visit', title: 'This visit only', what: 'Small notes that are forgotten when the tab closes, such as a banner you dismissed.', session: true,
    keys: [/^allDoneCelebrated$/, /^habitly_verify_hidden_/] },
];
export function describeKey(key, where = 'local') {
  const k = String(key);
  return STORED.find(g => !!g.session === (where === 'session') && g.keys.some(re => re.test(k)))
    || STORED.find(g => g.keys.some(re => re.test(k))) || null;
}
// { local: [keys], session: [keys] } → { groups: [{ id, title, what, count }] in the order above, unknown: [keys] }
export function deviceInventory({ local = [], session = [] } = {}) {
  const counts = new Map(), unknown = [];
  for (const [where, keys] of [['local', local], ['session', session]]) for (const key of keys) {
    const g = describeKey(key, where);
    if (g) counts.set(g.id, (counts.get(g.id) || 0) + 1); else unknown.push(String(key));
  }
  return { groups: STORED.filter(g => counts.has(g.id)).map(g => ({ id: g.id, title: g.title, what: g.what, count: counts.get(g.id) })), unknown };
}
// The other things a browser keeps for the app, which are not keys: said in words on the dashboard.
export const KEPT_ELSEWHERE = [
  { id: 'offline-app', title: 'The app itself', what: 'A copy of Habitly, so it opens quickly and works offline.' },
  { id: 'offline-data', title: 'Your habits, for offline use', what: 'A copy of your habits and profile in this browser, so they are here without a connection and changes made offline are sent later.' },
];

// ── With your account (the profile document) ───────────────
export const PROFILE_FIELDS = {
  displayName: 'Your name', email: 'Your email address', avatar: 'Your picture',
  xp: 'Your XP', streakShields: 'Your streak shields', frozenDates: 'Days a streak shield covered', shieldUsedAt: 'When a shield was last used',
  allDoneBonusDate: 'The last day you finished everything', reviews: 'Your weekly and monthly reviews',
  totalStreak: 'Your streaks added up', totalBadges: 'Your ranks added up', lastActive: 'When you last used Habitly',
  tz: 'Your time zone, so reminders come at your hour', reminderHours: 'The hours your habits ask to be reminded at',
  remindAt: 'Your reminder times', quietDays: 'Your quiet days', devices: 'The devices that get reminders', fcmToken: 'A push token, which lets reminders reach one of your devices',
  lastReminder: 'When you were last reminded', lastTimedReminder: 'When a habit last reminded you',
  region: 'Your first day of the week, date and time format',
};
export const describeField = name => PROFILE_FIELDS[name] || null;
// The profile as a list of what it holds, in words. A field with no description is still listed, by its name.
export const profileHolds = profile => Object.keys(profile && typeof profile === 'object' ? profile : {}).map(k => describeField(k) || `Something else ("${k}")`);

// Counts only: nothing a person wrote is read here beyond whether it is empty.
export function habitFacts(habits) {
  const list = Array.isArray(habits) ? habits.filter(h => h && typeof h === 'object') : [];
  const facts = { habits: list.length, active: 0, archived: 0, deleted: 0, checkins: 0, notes: 0, moods: 0 };
  for (const h of list) {
    if (h.deletedAt) facts.deleted++; else if (h.archivedAt) facts.archived++; else facts.active++;
    facts.checkins += Array.isArray(h.completedDates) ? new Set(h.completedDates).size : 0;
    facts.notes += Array.isArray(h.journals) ? h.journals.filter(j => j && typeof j.text === 'string' && j.text.trim()).length : 0;
    facts.moods += h.moods && typeof h.moods === 'object' ? Object.keys(h.moods).length : 0;
  }
  return facts;
}

// ── The screen ─────────────────────────────────────────────
// open({ user, habits(), profile(), stored(), deviceId(), today, toast, track, signOut(), db, removeDevice(id, mine),
//        deleteAccount(), downloadEverything() }) fills #privacy-body and shows the dialog. What this device has is
// shown at once; the full picture (deleted habits, the whole profile) follows from the server a moment later.

const FIRESTORE = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const $ = id => document.getElementById(id);
const count = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
let ctx = null, wired = false, asking = false, full = null, busy = false;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function button(id, label, cls = 'btn-secondary') { const b = el('button', cls, label); b.type = 'button'; if (id) b.id = id; return b; }
// One part of the screen: a heading, lines of [what, detail], and its controls.
function part(name, title, lines, controls = []) {
  const box = el('section', 'privacy-part'), list = el('ul', 'privacy-list');
  box.dataset.part = name;
  box.appendChild(el('h3', '', title));
  for (const line of lines) {
    const li = el('li');
    if (line.unknown) li.dataset.unknown = '';
    li.appendChild(el('strong', '', line.what));
    if (line.detail) li.appendChild(el('span', '', line.detail));
    if (line.control) li.appendChild(line.control);
    list.appendChild(li);
  }
  if (lines.length) box.appendChild(list);
  if (controls.length) { const row = el('div', 'privacy-controls'); row.append(...controls); box.appendChild(row); }
  return box;
}
const keysOf = store => { try { return Object.keys(store); } catch (_) { return []; } };

function render() {
  const body = $('privacy-body'), user = ctx.user;
  const profile = full ? full.profile : ctx.profile(), habits = full ? full.habits : ctx.habits();
  const focused = document.activeElement && body.contains(document.activeElement) ? document.activeElement.id : null;
  body.textContent = '';

  // 1. The account, and what is kept with it
  const ways = (Array.isArray(user.providerData) ? user.providerData : []).map(p => (p && p.providerId === 'google.com' ? 'Google' : p && p.providerId === 'password' ? 'an email address and a password or emailed link' : '')).filter(Boolean);
  const since = new Date(user.metadata && user.metadata.creationTime);
  const holds = profileHolds(profile);
  body.appendChild(part('account', 'Your account', [
    { what: 'Name', detail: user.displayName || 'Not set' },
    { what: 'Email address', detail: user.email || 'Not set' },
    ...(ways.length ? [{ what: 'You sign in with', detail: ways.join(' and ') }] : []),
    ...(isNaN(since) ? [] : [{ what: 'Member since', detail: since.toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' }) }]),
    ...(holds.length ? [{ what: 'Kept with your account', detail: holds.join('\n') }] : []),
  ], [button('privacy-delete', 'Delete account', 'btn-secondary privacy-danger')]));

  // 2. Habits and notes, as counts
  const f = habitFacts(habits);
  const split = [f.archived ? `${f.archived} archived` : '', f.deleted ? `${f.deleted} in Recently deleted` : ''].filter(Boolean).join(', ');
  body.appendChild(part('habits', 'Your habits and notes', [
    { what: count(f.habits, 'habit') + (split ? ` (${split})` : ''), detail: 'Each with its name, schedule, goal, reminder time and history.' },
    { what: count(f.checkins, 'check-in'), detail: 'The days you completed a habit.' },
    { what: count(f.notes, 'note'), detail: 'What you wrote about a habit. Only you can read them.' },
    { what: count(f.moods, 'mood'), detail: 'How a completion felt, when you said.' },
  ], [button('privacy-download', 'Download everything')]));

  // 3. This device
  const inv = deviceInventory({ local: keysOf(localStorage), session: keysOf(sessionStorage) });
  const clear = asking
    ? [el('p', 'privacy-ask', 'This signs you out on this device, stops reminders reaching it, and removes everything listed here from it. Your account, habits and notes are not deleted: sign in again and they are back. Changes not yet saved to your account would be lost.'),
       button('privacy-clear-no', 'Keep'), button('privacy-clear-yes', 'Clear and sign out', 'btn-primary btn-danger')]
    : [button('privacy-clear', 'Clear this device')];
  body.appendChild(part('device', 'On this device', [
    ...inv.groups.map(g => ({ what: g.title, detail: g.what })),
    ...KEPT_ELSEWHERE.map(g => ({ what: g.title, detail: g.what })),
    ...inv.unknown.map(k => ({ what: 'Something not described here', detail: k, unknown: true })),
  ], clear));

  // 4. Devices that get reminders
  const devices = devicesShown(profile, ctx.deviceId());
  body.appendChild(part('reminders', 'Reminder devices', devices.length ? devices.map(d => {
    const remove = button(null, 'Remove', 'btn-link');
    remove.setAttribute('aria-label', `Stop reminders on ${d.label}${d.mine ? ' (this device)' : ''}`);
    remove.addEventListener('click', () => ctx.removeDevice(d.id, d.mine));
    return { what: d.label, detail: [d.mine ? 'This device' : '', seenWords(d.seen, ctx.today)].filter(Boolean).join(' · '), control: remove };
  }) : [{ what: 'No device gets reminders', detail: 'Switch on Daily reminders in Settings to add this one.' }]));

  // 5. Usage data
  const on = (() => { try { return localStorage.getItem('habitly_analytics') !== 'off'; } catch (_) { return false; } })();
  const toggle = el('label', 'toggle'), box = el('input'), track = el('span', 'toggle-track');
  box.type = 'checkbox'; box.id = 'privacy-analytics'; box.checked = on; box.setAttribute('aria-label', 'Share anonymous usage data');
  toggle.append(box, track);
  body.appendChild(part('analytics', 'Usage data', [
    { what: on ? 'Shared' : 'Not shared', detail: 'Anonymous counts of which parts of the app are used, never what you type. When this is off, nothing is sent.', control: toggle },
  ]));

  const back = focused && $(focused);
  if (back) back.focus(); else if (focused !== null || asking) ($('privacy-clear-yes') ? $('privacy-clear-no') : $('privacy-close')).focus();
}

// Signs out here and removes what this browser keeps for the app. The account itself is untouched.
async function clearDevice() {
  if (busy) return;
  busy = true;
  try { await ctx.signOut(); } catch (_) { /* cleared all the same */ }
  // Signing out takes this device off the list when the network allows. Cancelling the browser's own push
  // subscription works offline too, and makes sure nothing naming a habit can be shown here afterwards.
  try {
    for (const reg of await navigator.serviceWorker.getRegistrations()) {
      try { const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (_) { /* no subscription */ }
      try { await reg.unregister(); } catch (_) { /* it is replaced on the next visit anyway */ }
    }
  } catch (_) { /* no service worker in this browser */ }
  try { localStorage.clear(); } catch (_) { /* storage blocked: nothing was kept */ }
  try { sessionStorage.clear(); } catch (_) { /* as above */ }
  try { for (const name of await caches.keys()) await caches.delete(name); } catch (_) { /* no caches here */ }
  try { const fs = await import(FIRESTORE); await fs.terminate(ctx.db); await fs.clearIndexedDbPersistence(ctx.db); } catch (_) { /* another tab has it open, so the offline copy of the data stays until this is done again with that tab closed */ }
  location.reload();
}

function wire() {
  if (wired) return;
  wired = true;
  $('privacy-close').addEventListener('click', () => { asking = false; $('privacy-modal').classList.add('hidden'); });
  $('privacy-body').addEventListener('click', e => {
    const id = e.target instanceof Element && e.target.closest('button') ? e.target.closest('button').id : '';
    if (id === 'privacy-delete') { $('privacy-close').click(); ctx.deleteAccount(); }
    else if (id === 'privacy-download') ctx.downloadEverything();
    else if (id === 'privacy-clear') { asking = true; render(); }
    else if (id === 'privacy-clear-no') { asking = false; render(); $('privacy-clear').focus(); }
    else if (id === 'privacy-clear-yes') { e.target.closest('button').disabled = true; clearDevice(); }
  });
  $('privacy-body').addEventListener('change', e => {
    if (!(e.target instanceof Element) || e.target.id !== 'privacy-analytics') return;
    const main = $('analytics-toggle');                 // the switch in Settings is the one that stores the choice
    if (main) { main.checked = e.target.checked; main.dispatchEvent(new Event('change', { bubbles: true })); }
    render();
  });
}

const isOpen = () => !!ctx && !$('privacy-modal').classList.contains('hidden');
async function load() {
  try { const got = await ctx.stored(); if (isOpen()) { full = got; render(); } }
  catch (_) { /* offline: what this device has is already shown */ }
}
// Called by app.js when the profile changes (a device removed, here or elsewhere) while the screen is open.
export function refresh() { if (isOpen()) load(); }

export function open(context) {
  ctx = context; asking = false; full = null;
  wire();
  render();
  $('privacy-modal').classList.remove('hidden');
  ctx.track('privacy_opened');
  load();
}
