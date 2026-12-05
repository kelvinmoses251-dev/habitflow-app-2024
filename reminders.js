// reminders.js: reminder settings. When to be reminded (up to three hours of the day), which weekdays to be left
// alone, and which devices get reminders. Fetched when reminders are first set up or Profile first shows them.
//
// All of it lives on the profile (users/{uid}), in optional fields the hourly job reads (scripts/reminder-logic.js):
//   remindAt   [7, 13, 21]                          absent: the morning and the evening, as before
//   quietDays  [0, 6]                               0 = Sunday
//   devices    { id: { token, label, seen } }       one entry per browser with reminders on
//   fcmToken   one of those tokens, kept so the job (and older copies of the app) still find the person
// A profile with none of the new fields behaves exactly as it always has.
//
// The first half is pure (unit tests: node --test tests/reminders.test.js); draw() further down is the page.

export const DEFAULT_HOURS = [8, 20];
export const MAX_HOURS = 3, MAX_DEVICES = 10;
const EARLIER = 'A device set up earlier';
const isHour = h => Number.isInteger(h) && h >= 0 && h <= 23;
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const numbers = list => (Array.isArray(list) ? list.filter(v => v !== '' && v !== null && typeof v !== 'boolean').map(Number) : []);

// One to three hours, in order; null when none is left (the field is then removed, and the default applies).
export function cleanHours(list) {
  const hours = [...new Set(numbers(list).filter(isHour))].slice(0, MAX_HOURS).sort((a, b) => a - b);
  return hours.length ? hours : null;
}
export const cleanQuiet = list => [...new Set(numbers(list).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
export const hoursShown = profile => cleanHours(profile && Array.isArray(profile.remindAt) ? profile.remindAt.filter(h => typeof h === 'number') : []) || DEFAULT_HOURS;

// "Chrome on Windows". Made from the browser's own description of itself; nothing a person typed.
export function deviceLabel(ua) {
  const s = String(ua || '');
  const browser = /Edg(e|A|iOS)?\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Firefox\/|FxiOS/.test(s) ? 'Firefox'
    : /Chrome\/|CriOS/.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : '';
  const system = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Macintosh|Mac OS X/.test(s) ? 'Mac'
    : /CrOS/.test(s) ? 'Chromebook' : /Linux/.test(s) ? 'Linux' : '';
  return browser && system ? `${browser} on ${system}` : browser || system || 'A browser';
}

export function newDeviceId() {
  const A = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(12);
  (globalThis.crypto && globalThis.crypto.getRandomValues ? globalThis.crypto.getRandomValues(bytes) : bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); }));
  return [...bytes].map(b => A[b % A.length]).join('');
}

const entries = profile => Object.entries(profile && profile.devices && typeof profile.devices === 'object' && !Array.isArray(profile.devices) ? profile.devices : {})
  .filter(([id, d]) => /^[\w-]{1,40}$/.test(id) && d && typeof d === 'object' && typeof d.token === 'string' && d.token !== '');
const newestFirst = list => list.sort(([, a], [, b]) => String(b.seen || '').localeCompare(String(a.seen || '')));

// True when a device that the server once had on the list is no longer anywhere on the profile: it was taken off
// from another device, and opening the app here must not quietly put it back.
export function removedElsewhere(profile, { id, token }) {
  const list = entries(profile);
  if (list.some(([k, d]) => k === id || d.token === token)) return false;
  return !(profile && typeof profile.fcmToken === 'string' && profile.fcmToken === token);
}

// The change to store when this device turns reminders on (or opens the app with them on). In a change, a device
// set to null is one to delete. The returned object is merged into the profile.
export function registerChange(profile, { id, token, label, today }) {
  const devices = { [id]: { token, label, seen: today } };
  const others = entries(profile).filter(([k]) => k !== id);
  for (const [k, d] of others) if (d.token === token) devices[k] = null;            // this device under an older name
  const kept = newestFirst(others.filter(([k]) => devices[k] !== null));
  // A token saved before there was a list belongs to some other device: it gets an entry, so it is not lost
  const old = profile && typeof profile.fcmToken === 'string' ? profile.fcmToken : '';
  if (old && old !== token && !kept.some(([, d]) => d.token === old) && !(profile.devices && profile.devices[id] && profile.devices[id].token === old)) {
    devices[newDeviceId()] = { token: old, label: EARLIER, seen: '' };
  }
  const total = kept.length + Object.values(devices).filter(Boolean).length;
  for (const [k] of kept.slice().reverse().slice(0, Math.max(0, total - MAX_DEVICES))) devices[k] = null;   // the ones not seen for longest
  return { fcmToken: token, devices };
}

// The change to store when a device is removed (id null: the single token of a profile from before the list).
// fcmToken null means delete it.
export function removeChange(profile, id) {
  const all = entries(profile), mine = all.find(([k]) => k === id);
  const token = id === null || id === undefined ? (profile && profile.fcmToken) || '' : mine ? mine[1].token : '';
  if (!token) return {};
  const change = {};
  const gone = all.filter(([, d]) => d.token === token);
  if (gone.length) change.devices = Object.fromEntries(gone.map(([k]) => [k, null]));
  if (profile.fcmToken === token) {
    const next = newestFirst(all.filter(([, d]) => d.token !== token))[0];
    change.fcmToken = next ? next[1].token : null;
  }
  return change;
}

// What the list shows: [{ id, label, seen, mine }], newest first. Never a token.
export function devicesShown(profile, myId) {
  const all = newestFirst(entries(profile));
  const out = all.map(([id, d]) => ({ id, label: String(d.label || 'A browser').slice(0, 40), seen: isDay(d.seen) ? d.seen : '', mine: id === myId }));
  const old = profile && typeof profile.fcmToken === 'string' ? profile.fcmToken : '';
  if (old && !all.some(([, d]) => d.token === old)) out.push({ id: null, label: EARLIER, seen: '', mine: false });
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function seenWords(seen, today) {
  if (!isDay(seen)) return '';
  const n = k => { const [y, m, d] = k.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
  const ago = isDay(today) ? n(today) - n(seen) : NaN;
  if (ago === 0) return 'Seen today';
  if (ago === 1) return 'Seen yesterday';
  const [y, m, d] = seen.split('-').map(Number);
  return `Seen ${d} ${MONTHS[m - 1]}${isDay(today) && y !== +today.slice(0, 4) ? ' ' + y : ''}`;
}

// ── The page ───────────────────────────────────────────────
// draw({ profile, deviceId, today, hourLabel, save(change, what), removeDevice(id, mine), track }) fills the three
// rows of the "reminders" group on Profile from the profile as it is now. It is called again whenever the profile
// changes, so every control shows what is stored, on this device and on the others.
const $ = id => document.getElementById(id);
let ctx = null, wired = false;

function drawTimes() {
  const hours = hoursShown(ctx.profile);
  [...document.querySelectorAll('#remind-times select')].forEach((select, i) => {
    if (!select.options.length) {
      if (i > 0) select.add(new Option('Off', ''));
      for (let h = 0; h < 24; h++) select.add(new Option(ctx.hourLabel(h), String(h)));
    }
    else [...select.options].forEach(o => { if (o.value !== '') o.textContent = ctx.hourLabel(+o.value); });   // the clock may have changed
    select.value = hours[i] === undefined ? '' : String(hours[i]);
  });
}
function drawQuiet() {
  const quiet = cleanQuiet(ctx.profile.quietDays);
  document.querySelectorAll('#quiet-days input').forEach(box => { box.checked = quiet.includes(+box.value); });
}
function drawDevices() {
  const list = $('remind-devices'), shown = devicesShown(ctx.profile, ctx.deviceId);
  list.textContent = '';
  for (const d of shown) {
    const li = document.createElement('li'), words = document.createElement('span'), name = document.createElement('strong'), when = document.createElement('span'), remove = document.createElement('button');
    name.textContent = d.label;
    when.textContent = [d.mine ? 'This device' : '', seenWords(d.seen, ctx.today)].filter(Boolean).join(' · ');
    words.className = 'remind-device'; words.append(name, when);
    remove.type = 'button'; remove.className = 'btn-link'; remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Stop reminders on ${d.label}${d.mine ? ' (this device)' : ''}`);
    remove.addEventListener('click', () => { ctx.removeDevice(d.id, d.mine); ctx.track('reminder_device_removed', { own: d.mine }); });
    li.append(words, remove);
    list.appendChild(li);
  }
  $('remind-devices-none').hidden = shown.length > 0;
}

function wire() {
  if (wired) return;
  wired = true;
  $('remind-times').addEventListener('change', () => {
    const hours = cleanHours([...document.querySelectorAll('#remind-times select')].map(s => s.value));
    ctx.save({ remindAt: hours || DEFAULT_HOURS }, 'save your reminder times');
    ctx.track('reminder_times_changed', { count: (hours || DEFAULT_HOURS).length });
  });
  $('quiet-days').addEventListener('change', () => {
    const quiet = cleanQuiet([...document.querySelectorAll('#quiet-days input:checked')].map(b => b.value));
    ctx.save({ quietDays: quiet }, 'save your quiet days');
    ctx.track('reminder_quiet_days_changed', { count: quiet.length });
  });
}

export function draw(context) {
  ctx = context;
  if (!$('remind-times')) return;
  wire();
  drawTimes(); drawQuiet(); drawDevices();
}
