// profile-summary.js: the numbers on Profile (roadmap item 81). Who the account is and what it has done so far,
// worked out from the habits it already has. Pure: no page, no Firebase. Nothing here is stored.
// Unit tests: node --test tests/profile-summary.test.js
import * as rules from './habit-rules.js?v=7';
import { levelInfo } from './motivation.js?v=2';

const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const whole = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// habits: the account's habits (archived ones included, deleted ones not). today: the local day as YYYY-MM-DD.
// frozen: the days a streak shield covered. xp and shields: as saved on the account.
//   active      habits in play today (not archived, not finished, not paused)
//   paused      in play, but paused today
//   archived    put away, or past their end date
//   checkIns    every completed day of every habit, archived ones included
//   bestStreak  the longest run of days any daily habit has had (a record stays a record after archiving), and
//               bestStreakHabit, the name of the habit it belongs to. Weekly and monthly habits count their
//               streaks in weeks and months, so they are left out of a figure given in days.
export function profileSummary(habits, { today = '', frozen = [], xp = 0, shields = 0 } = {}) {
  const list = (Array.isArray(habits) ? habits : []).filter(h => h && typeof h === 'object' && !h.deletedAt)
    .map(h => ({ ...h, completedDates: [...new Set((Array.isArray(h.completedDates) ? h.completedDates : []).filter(isDay))] }));
  const day = isDay(today) ? today : '';
  const shieldDays = (Array.isArray(frozen) ? frozen : []).filter(isDay);
  let active = 0, paused = 0, archived = 0, checkIns = 0, bestStreak = 0, bestStreakHabit = '';
  for (const h of list) {
    checkIns += h.completedDates.length;
    if (h.archivedAt || (day && rules.hasEndedOn(h, day))) archived++;
    else if (day && rules.isPausedOn(h, day)) paused++;
    else active++;
    if (day && rules.baseFreq(h) === 'daily') {
      const n = rules.habitLongestStreak(h, day, shieldDays);
      if (n > bestStreak) { bestStreak = n; bestStreakHabit = typeof h.name === 'string' ? h.name : ''; }
    }
  }
  const info = levelInfo(xp);
  return {
    active, paused, archived, checkIns, bestStreak, bestStreakHabit,
    xp: info.totalXP, level: info.level, rank: info.title, toGo: info.toGo, nextRank: info.nextTitle, isTop: info.isTop,
    shields: whole(shields),
  };
}

// "January 2026" from the account's creation time; nothing when it is missing or unreadable.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function memberSince(creationTime) {
  if (typeof creationTime !== 'string' || !creationTime) return '';
  const d = new Date(creationTime);
  return Number.isNaN(d.getTime()) ? '' : `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// The letters shown when there is no picture: two from a name, one from an email address, "?" from neither.
export function initials(name, email) {
  const parts = String(name == null ? '' : name).trim().split(/\s+/).filter(Boolean);
  const from = parts.length ? (parts[0][0] || '') + (parts[1] ? parts[1][0] : '') : String(email == null ? '' : email).trim().slice(0, 1);
  return from.toUpperCase() || '?';
}
