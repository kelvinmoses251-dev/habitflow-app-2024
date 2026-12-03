// habit-history.js: what a habit's own page says about it. The summary figures, the month calendar, the charts,
// the year, the notes search, the insights.
//
// Everything is worked out from the one habit. Nothing is stored, nothing touches the page or Firebase; the page
// is drawn by habit-page.js. Unit tests: node --test tests/habit-history.test.js
//
// Days are local calendar days as "YYYY-MM-DD" keys, as in habit-rules.js, which decides what was due and done.
// History is never re-judged: each past day is judged by the schedule that was in force on that day.
import * as rules from './habit-rules.js?v=7';
import * as region from './region.js?v=1';

const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const pad2 = n => String(n).padStart(2, '0');
const asHabit = h => (h && typeof h === 'object' ? h : {});
const days = frozen => (Array.isArray(frozen) ? frozen.filter(isDay) : []);

// A habit's done days as a Set, and the local day it was created, each worked out once per habit object (the app
// makes fresh objects whenever the data changes, so nothing here goes stale).
const doneCache = new WeakMap(), createdCache = new WeakMap();
export function doneSet(h) {
  let set = doneCache.get(h);
  if (!set) { set = new Set(Array.isArray(h.completedDates) ? h.completedDates.filter(isDay) : []); doneCache.set(h, set); }
  return set;
}
export function createdDay(h) {
  if (createdCache.has(h)) return createdCache.get(h);
  const d = h.createdAt ? new Date(h.createdAt) : null;
  const day = d && !isNaN(d) ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` : '';
  createdCache.set(h, day);
  return day;
}
// A habit's current and longest streak, worked out once per habit object, day and set of shield days.
const streakCache = new WeakMap();
function streaksOf(h, today, frozen) {
  const key = today + '|' + frozen.join(','), kept = streakCache.get(h);
  if (kept && kept.key === key) return kept;
  let streak = 0, longest = 0;
  try { streak = rules.habitStreak(h, today, frozen); longest = rules.habitLongestStreak(h, today, frozen); } catch (_) { /* junk dates: no streak */ }
  const fresh = { key, streak, longest };
  streakCache.set(h, fresh);
  return fresh;
}
// Was it a day-by-day habit on that day (rather than a weekly or monthly one)?
const isDailyOn = (h, day) => { const t = rules.scheduleOn(h, day).type; return t === 'daily' || t === 'days'; };
// Was it owed that day: already created, a daily habit then, due by its schedule, and not paused, ended or archived.
export const owedOn = (h, day) => createdDay(h) <= day && isDailyOn(h, day) && rules.isDueOn(h, day);

// ── The figures at the top of the page ─────────────────────
// streak and longest are in the habit's own unit (days, weeks or months). The 30-day figure is the share of owed
// days that were done; a weekly habit is judged over its last four weeks instead, a monthly one has none.
export function habitSummary(habit, today, frozen = []) {
  const h = asHabit(habit), done = doneSet(h), freq = rules.baseFreq(h);
  const { streak, longest } = streaksOf(h, today, days(frozen));
  let due30 = 0, done30 = 0, rate30 = null;
  // A day (or week) that is still open is not held against the figure: until today is done, the thirty days end
  // yesterday; until this week's target is met, the four weeks end last week.
  if (freq === 'daily') {
    const from = done.has(today) ? 0 : 1;
    for (let n = from; n < from + 30; n++) { const day = rules.shiftDay(today, -n); if (owedOn(h, day)) { due30++; if (done.has(day)) done30++; } }
    rate30 = due30 ? Math.round((done30 / due30) * 100) : null;
  } else if (freq === 'weekly') {
    let met = false;
    try { const now = rules.periodProgress(h, today); met = now.done >= now.target; } catch (_) { /* junk dates */ }
    for (let w = met ? 0 : 1; w < (met ? 4 : 5); w++) {
      const day = w === 0 ? today : rules.shiftDay(rules.shiftDay(today, -((rules.weekdayOf(today) + 6) % 7)), -7 * (w - 1) - 1);   // the Sunday that closed that week
      if (createdDay(h) > day) continue;
      const p = rules.periodProgress(h, day);
      due30++; if (p.done >= p.target) done30++;
    }
    rate30 = due30 ? Math.round((done30 / due30) * 100) : null;
  }
  return { streak, longest, total: done.size, due30, done30, rate30 };
}

// ── One day of a habit's history ───────────────────────────
// 'done'    completed that day
// 'shield'  missed, but covered by a streak shield
// 'open'    today, owed and not done yet
// 'missed'  owed and not done
// 'paused'  the habit was paused
// 'rest'    nothing was owed (a rest day, a weekly or monthly habit, after its end date)
// 'before'  the habit did not exist yet
// 'future'  a day that has not come
export function dayState(habit, day, today, frozenSet) {
  if (day > today) return 'future';
  if (doneSet(habit).has(day)) return 'done';
  if (createdDay(habit) > day) return 'before';
  if (rules.isPausedOn(habit, day)) return 'paused';
  if (!owedOn(habit, day)) return 'rest';
  if (frozenSet && frozenSet.has(day)) return 'shield';
  return day === today ? 'open' : 'missed';
}
const isLate = (h, day) => !!(h.backfilled && typeof h.backfilled === 'object' && h.backfilled[day] === true) && doneSet(h).has(day);
// Done days and shield days next to each other make a run, drawn as one band.
const inRun = state => state === 'done' || state === 'shield';
function runPart(habit, day, state, today, frozenSet) {
  if (!inRun(state)) return null;
  const before = inRun(dayState(habit, rules.shiftDay(day, -1), today, frozenSet));
  const after = inRun(dayState(habit, rules.shiftDay(day, 1), today, frozenSet));
  return before && after ? 'mid' : after ? 'start' : before ? 'end' : 'single';
}
const cellOf = (h, day, today, frozenSet) => {
  const state = dayState(h, day, today, frozenSet);
  return { day, state, owed: owedOn(h, day), late: isLate(h, day), run: runPart(h, day, state, today, frozenSet), today: day === today };
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isMonth = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const stepMonth = (month, by) => { const [y, m] = month.split('-').map(Number); const n = y * 12 + (m - 1) + by; return `${Math.floor(n / 12)}-${pad2((n % 12) + 1)}`; };
// The first month the habit has anything to show: the month it was created, or of its first completion if earlier.
export function firstMonth(habit, today) {
  const h = asHabit(habit);
  const firsts = [createdDay(h), [...doneSet(h)].sort()[0] || ''].filter(isDay).sort();
  return (firsts[0] || today).slice(0, 7);
}

// ── The month calendar ─────────────────────────────────────
// Weeks start on the day chosen in the regional settings (Monday unless changed). Days of the neighbouring months
// fill the first and last week (inMonth: false).
// prev / next are the months the arrows lead to, or null where there is nothing to show (before the habit began,
// or after this month).
export function monthGrid(habit, month, today, frozen = []) {
  const h = asHabit(habit), frozenSet = new Set(days(frozen));
  const thisMonth = today.slice(0, 7), first = firstMonth(h, today);
  let m = isMonth(month) ? month : thisMonth;
  if (m > thisMonth) m = thisMonth;
  if (m < first) m = first;
  const start = `${m}-01`, lead = region.dayOfWeek(rules.weekdayOf(start));   // how far into its week the 1st falls
  const weeks = [];
  for (let day = rules.shiftDay(start, -lead); day.slice(0, 7) <= m; ) {
    const week = [];
    for (let i = 0; i < 7; i++, day = rules.shiftDay(day, 1)) week.push({ ...cellOf(h, day, today, frozenSet), inMonth: day.slice(0, 7) === m });
    weeks.push(week);
  }
  const [y, mo] = m.split('-').map(Number);
  const inMonth = weeks.flat().filter(c => c.inMonth);
  return {
    month: m, label: `${MONTHS[mo - 1]} ${y}`, weeks,
    prev: m > first ? stepMonth(m, -1) : null, next: m < thisMonth ? stepMonth(m, 1) : null,
    // done: every day it was done. owed: the days it was due. doneOwed: done on a day it was due. (A weekly habit
    // is never "owed" on a day, and a day done on a rest day is a bonus: neither belongs in "N of M days".)
    done: inMonth.filter(c => c.state === 'done').length,
    owed: inMonth.filter(c => c.owed && c.state !== 'future' && c.state !== 'before' && c.state !== 'paused').length,
    doneOwed: inMonth.filter(c => c.state === 'done' && c.owed).length,
  };
}

// ── Charts: twelve weeks, and the days of the week ─────────
// Weeks are COUNTED Monday to Sunday whatever the regional settings say (as habit-rules.js counts weekly targets);
// only the order things are drawn in follows the chosen first day.
const mondayOf = day => rules.shiftDay(day, -((rules.weekdayOf(day) + 6) % 7));

// The last twelve weeks, oldest first. For a day-by-day habit, `due` is the days it was owed that week (up to
// today) and `done` how many of those were done. For a habit counted by the week ("3 times a week"), `due` is its
// weekly target and `done` how far it got. A monthly habit has no weekly figures (rate null throughout).
export function weeklyRates(habit, today) {
  const h = asHabit(habit), done = doneSet(h), thisMonday = mondayOf(today), out = [];
  for (let w = 11; w >= 0; w--) {
    const start = rules.shiftDay(thisMonday, -7 * w), end = rules.shiftDay(start, 6), last = end > today ? today : end;
    let due = 0, got = 0;
    const type = rules.scheduleOn(h, last).type;
    if (type === 'times') {
      if (createdDay(h) <= last && !rules.isPausedOn(h, last) && rules.isActiveOn(h, last)) { const p = rules.periodProgress(h, last); due = p.target; got = Math.min(p.done, p.target); }
    } else if (type !== 'monthly') {
      for (let day = start; day <= last; day = rules.shiftDay(day, 1)) if (owedOn(h, day)) { due++; if (done.has(day)) got++; }
    }
    out.push({ start, due, done: got, rate: due ? Math.round((got / due) * 100) : null, current: w === 0 });
  }
  return out;
}

// The days of the week over the last twelve weeks (84 days), in the order of the chosen first day. For a
// day-by-day habit, each has the days it was owed and done, and a rate; `best` marks the highest rate among days
// owed at least three times (in a tie the day nearest Monday wins, so the answer does not depend on the order). For other habits there is no "owed": `done` counts completions and `best` is the busiest day.
export function weekdayRates(habit, today) {
  const h = asHabit(habit), done = doneSet(h);
  const out = region.weekOrder().map(wd => ({ weekday: wd || 7, label: region.weekdayName(wd), due: 0, done: 0, rate: null, best: false }));   // weekday: 1 Monday … 7 Sunday
  const daily = rules.baseFreq(h) === 'daily';
  for (let n = 0; n < 84; n++) {
    const day = rules.shiftDay(today, -n), slot = out[region.dayOfWeek(rules.weekdayOf(day))];
    if (daily) { if (owedOn(h, day)) { slot.due++; if (done.has(day)) slot.done++; } }
    else if (done.has(day)) slot.done++;
  }
  out.forEach(s => { s.rate = daily && s.due ? Math.round((s.done / s.due) * 100) : null; });
  const score = s => (daily ? (s.due >= 3 ? s.done / s.due : -1) : (s.done > 0 ? s.done : -1));
  const mondayFirst = [...out].sort((a, b) => a.weekday - b.weekday);
  const top = mondayFirst.reduce((best, s) => (score(s) > score(best) ? s : best), mondayFirst[0]);
  if (score(top) > 0) top.best = true;
  return out;
}

// ── The last year, day by day ──────────────────────────────
// 53 columns of seven days (each starting on the chosen first day of the week), ending with this week. `months` says where each month's label goes.
export function yearCells(habit, today, frozen = []) {
  const h = asHabit(habit), frozenSet = new Set(days(frozen));
  const first = rules.shiftDay(today, -region.dayOfWeek(rules.weekdayOf(today)) - 7 * 52), weeks = [], months = [];
  let done = 0, due = 0, doneDue = 0, lastMonth = '';
  for (let w = 0; w < 53; w++) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const day = rules.shiftDay(first, w * 7 + i), state = dayState(h, day, today, frozenSet);
      const owed = state === 'missed' || state === 'shield' || state === 'open' || (state === 'done' && owedOn(h, day));
      if (state === 'done') done++;
      if (owed) due++;
      if (owed && state === 'done') doneDue++;
      col.push({ day, state, today: day === today });
    }
    const month = col[0].day.slice(0, 7);
    if (month !== lastMonth) { months.push({ col: w, label: MONTHS[Number(month.slice(5)) - 1].slice(0, 3) }); lastMonth = month; }
    weeks.push(col);
  }
  // A month with fewer than three columns before the next label has no room for its own: its label is left out
  const roomy = months.filter((m, i) => i === months.length - 1 || months[i + 1].col - m.col >= 3);
  return { weeks, months: roomy, done, due, doneDue };
}

// ── Notes: a timeline that can be searched ─────────────────
// Folding makes "Café" match "cafe": lower case, accents removed. foldMap also remembers, for every folded
// character, which character of the original it came from, so a match can be marked in the text as it was typed.
const PLAIN = /^[\x00-\x7f]*$/;
function foldMap(text) {
  if (PLAIN.test(text)) return { folded: text.toLowerCase(), from: null };     // one for one: no map needed
  let folded = '';
  const from = [];
  const lower = text.toLowerCase();
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) < 128 && lower.length === text.length) { folded += lower[i]; from.push(i); continue; }   // plain characters need no unpicking
    const f = text[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (let k = 0; k < f.length; k++) { folded += f[k]; from.push(i); }
  }
  return { folded, from };
}
export const foldText = text => foldMap(String(text == null ? '' : text)).folded;
// The notes that contain every word of the query, newest first. Each comes with `parts`: the text cut into pieces,
// the matching ones flagged `hit`, which always join back into the exact text. Entries that are not notes are dropped.
export function searchNotes(journals, query = '') {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  const notes = (Array.isArray(journals) ? journals : [])
    .filter(j => j && typeof j === 'object' && typeof j.text === 'string' && j.text.trim() && typeof j.date === 'string' && !isNaN(new Date(j.date)))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const out = [];
  for (const j of notes) {
    let parts = [{ text: j.text, hit: false }];
    if (words.length) {
      const { folded, from } = foldMap(j.text);
      if (!words.every(w => folded.includes(w))) continue;
      const marked = new Uint8Array(j.text.length);
      for (const w of words) for (let at = folded.indexOf(w); at !== -1; at = folded.indexOf(w, at + 1)) for (let k = at; k < at + w.length; k++) marked[from ? from[k] : k] = 1;
      parts = [];
      for (let i = 0, start = 0; i <= j.text.length; i++) {       // cut where "marked" changes
        if (i === j.text.length || marked[i] !== marked[start]) { parts.push({ text: j.text.slice(start, i), hit: marked[start] === 1 }); start = i; }
      }
      parts = parts.filter(p => p.text.length);
    }
    const d = new Date(j.date);
    out.push({ date: j.date, day: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, text: j.text, parts });
  }
  return out;
}

// ── Plain-language insights for one habit ──────────────────
const MOOD_WORDS = ['awful', 'hard', 'okay', 'good', 'great'];
const PARTS_OF_DAY = [[12, 'in the morning'], [17, 'in the afternoon'], [21, 'in the evening'], [24, 'at night']];
// At most four sentences, each with its numbers, and only when there is enough behind it. A habit with too little
// history gets one line saying what will appear here (placeholder: true).
export function habitInsights(habit, today, frozen = []) {
  const h = asHabit(habit), done = doneSet(h), out = [];
  const waiting = [{ icon: 'info', text: 'Keep at it for a week or two, and what stands out about this habit will be said here.', placeholder: true }];
  if (done.size < 3) return waiting;                          // nothing worth saying about a habit barely begun
  const daily = rules.baseFreq(h) === 'daily';
  const span = (from, to) => { let due = 0, got = 0; for (let n = from; n <= to; n++) { const day = rules.shiftDay(today, -n); if (owedOn(h, day)) { due++; if (done.has(day)) got++; } } return { due, got }; };

  if (daily) {
    const from = done.has(today) ? 0 : 1;                     // a day still open is not counted
    const now = span(from, from + 29), before = span(from + 30, from + 59);
    if (now.due >= 10) {
      const pNow = now.got / now.due, pBefore = before.due >= 10 ? before.got / before.due : null;
      const head = `Done on ${now.got} of the last ${now.due} days it was due`;
      if (pBefore === null) out.push({ icon: 'calendar', text: `${head} (${Math.round(pNow * 100)}%).` });
      else if (pNow - pBefore >= 0.05) out.push({ icon: 'trend-up', text: `${head}, up from ${before.got} of ${before.due} the month before.` });
      else if (pBefore - pNow >= 0.05) out.push({ icon: 'trend-down', text: `${head}, down from ${before.got} of ${before.due} the month before.` });
      else out.push({ icon: 'minus', text: `${head}, about the same as the month before.` });
    }
    const byDay = weekdayRates(h, today).filter(d => d.due >= 3);
    if (byDay.length >= 2) {
      const best = byDay.reduce((a, b) => (b.rate > a.rate ? b : a)), worst = byDay.reduce((a, b) => (b.rate < a.rate ? b : a));
      if (best.rate - worst.rate >= 25) out.push({ icon: 'calendar', text: `Strongest on ${best.label}s (${best.done} of ${best.due}), hardest on ${worst.label}s (${worst.done} of ${worst.due}).` });
    }
  }

  // When in the day it gets done (days filled in late are left out: the tap was not when it happened)
  const stamps = h.completedTimestamps && typeof h.completedTimestamps === 'object' ? h.completedTimestamps : {};
  const late = h.backfilled && typeof h.backfilled === 'object' ? h.backfilled : {};
  const hours = Object.keys(stamps).filter(d => done.has(d) && late[d] !== true && Number.isFinite(stamps[d]) && stamps[d] > 0).map(d => new Date(stamps[d]).getHours());
  if (hours.length >= 5) {
    const counts = PARTS_OF_DAY.map(() => 0);
    hours.forEach(hr => { counts[PARTS_OF_DAY.findIndex(([end]) => hr < end)]++; });
    const top = counts.indexOf(Math.max(...counts));
    if (counts[top] / hours.length >= 0.6) out.push({ icon: 'clock', text: `Usually done ${PARTS_OF_DAY[top][1]} (${counts[top]} of ${hours.length} times).` });
  }

  const { streak, longest } = streaksOf(h, today, days(frozen));
  const unit = { daily: 'days', weekly: 'weeks', monthly: 'months' }[rules.baseFreq(h)];
  const enough = daily ? 7 : 4;
  if (longest >= enough) out.push({ icon: 'flame', text: streak >= longest ? `You are on your longest run yet: ${streak} ${unit}.` : `Your longest run is ${longest} ${unit}. You are at ${streak} now.` });

  const moods = h.moods && typeof h.moods === 'object' ? Object.keys(h.moods).filter(d => done.has(d) && Number.isInteger(h.moods[d]) && h.moods[d] >= 1 && h.moods[d] <= 5).map(d => h.moods[d]) : [];
  if (moods.length >= 3) {
    const avg = moods.reduce((a, b) => a + b, 0) / moods.length;
    out.push({ icon: 'mood-' + Math.round(avg), text: `It usually feels ${MOOD_WORDS[Math.round(avg) - 1]} (${Math.round(avg * 10) / 10} out of 5 over ${moods.length} notes).` });
  }

  if (!out.length) return waiting;
  return out.slice(0, 4);
}

// ── Focus sessions ─────────────────────────────────────────
// habit.sessions = [{ at: ms, minutes: n }]. Only real entries count (a time, and 1 to 600 minutes). The newest
// SESSIONS_KEPT are stored; withSession is the list to save after one more.
export const SESSIONS_KEPT = 60;
const realSessions = list => (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object' && Number.isFinite(s.at) && s.at > 0 && s.at < 8e12 && Number.isFinite(s.minutes) && s.minutes >= 1 && s.minutes <= 600)
  .map(s => ({ at: s.at, minutes: Math.round(s.minutes) }));
export function withSession(list, at, minutes) {
  const next = realSessions([...realSessions(list), { at, minutes }]).sort((a, b) => a.at - b.at);
  return next.slice(-SESSIONS_KEPT);
}
// Only the newest sessions are stored, so the totals come from two running counters kept on the habit
// (focusCount, focusMinutes) once they exist. Counters that make no sense, or lag what is stored, are ignored.
export function sessionTotals(list, counters = null) {
  const all = realSessions(list).sort((a, b) => b.at - a.at);
  const stored = { count: all.length, minutes: all.reduce((sum, s) => sum + s.minutes, 0) };
  const ok = counters && Number.isFinite(counters.count) && Number.isFinite(counters.minutes) && counters.count >= stored.count && counters.minutes >= stored.minutes;
  return { count: ok ? Math.round(counters.count) : stored.count, minutes: ok ? Math.round(counters.minutes) : stored.minutes, recent: all.slice(0, 5) };
}
