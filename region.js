// region.js: regional settings (roadmap item 87). Which day a week starts on, how a date is written, and whether
// the clock is 12 or 24 hour. Every week, date and time the app draws is formatted here.
//
// The settings are kept on the device (localStorage) and mirrored to the account as an optional `region` field, so
// a second device picks them up. This module only holds and applies them: app.js does the reading and saving.
//
// The first day of the week changes how weeks are DRAWN (calendars, the year grids, lists of weekdays). It does not
// change how they are COUNTED: a "3 times a week" habit, weekly streaks, the weekly review and the reminder job
// all count Monday to Sunday (habit-rules.js weekIndex, scripts/reminder-logic.js), whatever is chosen here.
//
// Unit tests: node --test tests/region.test.js

export const WEEK_STARTS = [{ id: 1, name: 'Monday' }, { id: 0, name: 'Sunday' }, { id: 6, name: 'Saturday' }];   // 0 = Sunday … 6 = Saturday
export const DATE_FORMATS = ['dmy', 'mdy', 'ymd'];                 // 3 Dec 2026 · Dec 3, 2026 · 2026-12-03
export const DEFAULTS = Object.freeze({ weekStart: 1, dateFormat: 'dmy', hour12: true });   // how the app wrote things before there was a choice
export const KEY = 'habitly_region';

const okStart = v => v === 0 || v === 1 || v === 6;
const okFormat = v => DATE_FORMATS.includes(v);
// Keeps the fields that are valid; the rest come from `base`
export function normalise(raw, base = DEFAULTS) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    weekStart: okStart(r.weekStart) ? r.weekStart : base.weekStart,
    dateFormat: okFormat(r.dateFormat) ? r.dateFormat : base.dateFormat,
    hour12: typeof r.hour12 === 'boolean' ? r.hour12 : base.hour12,
  };
}
// A value that came from the account: used only when it is complete and valid
export function fromAccount(value) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  return v && okStart(v.weekStart) && okFormat(v.dateFormat) && typeof v.hour12 === 'boolean' ? normalise(v) : null;
}
export const sameRegion = (a, b) => !!a && !!b && a.weekStart === b.weekStart && a.dateFormat === b.dateFormat && a.hour12 === b.hour12;

// ── The first day of the week where the browser's language is from ──
// Asked of the browser where it knows (Intl.Locale week info); otherwise from the region in the language tag.
// Only Monday, Sunday and Saturday are offered, so anything else is Monday.
const SUNDAY_FIRST = new Set('AG AS AU BD BR BS BT BW BZ CA CN CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'.split(' '));
const SATURDAY_FIRST = new Set('AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' '));
export function localeWeekStart(locale, IntlRef = globalThis.Intl) {
  const tag = typeof locale === 'string' ? locale : '';
  try {
    const loc = new IntlRef.Locale(tag);
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    if (info && Number.isInteger(info.firstDay)) { const d = info.firstDay % 7; return okStart(d) ? d : 1; }   // 1 Monday … 7 Sunday
    const region = (loc.maximize ? loc.maximize() : loc).region;
    if (region) return SUNDAY_FIRST.has(region) ? 0 : SATURDAY_FIRST.has(region) ? 6 : 1;
  } catch (_) { /* no Intl.Locale, or not a language tag */ }
  const m = tag.match(/[-_]([A-Za-z]{2})\b/);
  const region = m ? m[1].toUpperCase() : '';
  return SUNDAY_FIRST.has(region) ? 0 : SATURDAY_FIRST.has(region) ? 6 : 1;
}

// ── Kept on the device ─────────────────────────────────────
// With nothing kept: the app's own date and time formats, and the week start of the browser's language.
// `chosen` says whether anything was ever picked here.
export function readRegion(storage, locale) {
  const base = { ...DEFAULTS, weekStart: localeWeekStart(locale) };
  let raw = null;
  try { raw = JSON.parse(storage.getItem(KEY) || 'null'); } catch (_) { /* blocked or not JSON: defaults */ }
  const chosen = !!raw && typeof raw === 'object' && !Array.isArray(raw);
  return { region: normalise(chosen ? raw : null, base), chosen };
}
export function saveRegion(storage, region) {
  const r = normalise(region);
  try { storage.setItem(KEY, JSON.stringify(r)); } catch (_) { /* the choice lasts for this visit */ }
  return r;
}

// ── The settings in force ──────────────────────────────────
// One copy for every module that draws a date (they all import this file), set by app.js.
let current = { ...DEFAULTS };
export const getRegion = () => ({ ...current });
export function setRegion(region) { current = normalise(region); return getRegion(); }

// ── Weeks ──────────────────────────────────────────────────
// The seven weekday numbers (0 = Sunday) in the order a week is drawn
export const weekOrder = (start = current.weekStart) => [0, 1, 2, 3, 4, 5, 6].map(i => (start + i) % 7);
// How many days into its week a weekday is: 0 for the first day
export const dayOfWeek = (weekday, start = current.weekStart) => (weekday - start + 7) % 7;

// ── Dates ──────────────────────────────────────────────────
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad2 = n => String(n).padStart(2, '0');
export const weekdayName = (weekday, style = 'long') => (style === 'narrow' ? WEEKDAYS[weekday][0] : style === 'short' ? WEEKDAYS[weekday].slice(0, 3) : WEEKDAYS[weekday]);
// A day as numbers, from a "YYYY-MM-DD" key (no time zone involved) or from a Date (its local calendar day)
function partsOf(v) {
  if (v instanceof Date) return { y: v.getFullYear(), m: v.getMonth() + 1, d: v.getDate(), wd: v.getDay() };
  const [y, m, d] = String(v).split('-').map(Number);
  return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}
// A date in words, in the chosen order.
//   weekday  'long' | 'short' | '' (none)      month  'long' | 'short'      year  true to include it
//   dmy  Thursday 3 December 2026 · Thu 3 Dec · 3 Dec 2026
//   mdy  Thursday, December 3, 2026 · Thu, Dec 3 · Dec 3, 2026
//   ymd  Thursday 2026-12-03 · Thu 12-03 · 2026-12-03
export function fmtDate(value, { weekday = '', month = 'short', year = false } = {}, region = current) {
  const { y, m, d, wd } = partsOf(value);
  const day = weekday ? weekdayName(wd, weekday) : '';
  const mon = month === 'long' ? MONTHS[m - 1] : MONTHS[m - 1].slice(0, 3);
  if (region.dateFormat === 'mdy') return `${day ? day + ', ' : ''}${mon} ${d}${year ? ', ' + y : ''}`;
  if (region.dateFormat === 'ymd') return `${day ? day + ' ' : ''}${year ? y + '-' : ''}${pad2(m)}-${pad2(d)}`;
  return `${day ? day + ' ' : ''}${d} ${mon}${year ? ' ' + y : ''}`;
}
// From one day to another, said once where the two share a month or a year: "19 – 25 Nov", "Nov 19 – 25"
export function fmtRange(from, to, region = current) {
  const a = partsOf(from), b = partsOf(to), sameYear = a.y === b.y, sameMonth = sameYear && a.m === b.m;
  if (region.dateFormat === 'ymd') return `${fmtDate(from, { year: true }, region)} – ${fmtDate(to, { year: true }, region)}`;
  if (!sameYear) return `${fmtDate(from, { year: true }, region)} – ${fmtDate(to, { year: true }, region)}`;
  if (!sameMonth) return `${fmtDate(from, {}, region)} – ${fmtDate(to, {}, region)}`;
  return region.dateFormat === 'mdy' ? `${fmtDate(from, {}, region)} – ${b.d}` : `${a.d} – ${fmtDate(to, {}, region)}`;
}

// ── Times ──────────────────────────────────────────────────
// An hour of the day: "7 am", "12 pm" or "07:00", "12:00"
export function fmtHour(hour, region = current) {
  return region.hour12 ? `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}` : `${pad2(hour)}:00`;
}
// A time of day, from a Date or from hours and minutes: "7:05 pm" or "19:05"
export function fmtTime(value, minutes, region = current) {
  const h = value instanceof Date ? value.getHours() : value, min = value instanceof Date ? value.getMinutes() : minutes;
  return region.hour12 ? `${h % 12 || 12}:${pad2(min)} ${h < 12 ? 'am' : 'pm'}` : `${pad2(h)}:${pad2(min)}`;
}
