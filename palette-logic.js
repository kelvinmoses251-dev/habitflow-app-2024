// palette-logic.js: the command palette's decisions. What can be done from it, and which results a query brings
// up, in what order. Pure: no page, no Firebase. Unit tests: node --test tests/palette.test.js
import { searchNotes } from './habit-history.js?v=1';

// Lower case, accents removed, punctuation to spaces: "Café" and "cafe" match.
export const fold = text => String(text == null ? '' : text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// How well one word of the query matches an item: 4 the title starts with it, 3 a word of the title starts with
// it, 2 it is somewhere in the title, 1 it is only in the keywords or sub-line, 0 not found.
function wordScore(word, title, rest) {
  if (title.startsWith(word)) return 4;
  if (title.includes(' ' + word)) return 3;
  if (title.includes(word)) return 2;
  return rest.includes(word) ? 1 : 0;
}
// The letters of `q` appear in `text` in that order (a last resort, so "wkrv" still finds "Weekly review").
function inOrder(q, text) {
  let at = 0;
  for (const ch of text) { if (ch === q[at]) at++; if (at === q.length) return true; }
  return false;
}

// Items that match the query, best first. Every word typed must be found. With nothing typed, everything is
// offered in the order given. Equal matches keep that order.
export function rank(query, items) {
  const list = (Array.isArray(items) ? items : []).filter(i => i && typeof i.title === 'string' && i.title);
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return list;
  const squeezed = words.join('');
  const scored = [];
  list.forEach((it, order) => {
    const title = fold(it.title), rest = fold(`${it.keywords || ''} ${it.sub || ''} ${it.group || ''}`);
    let total = 0;
    for (const w of words) { const s = wordScore(w, title, rest); if (!s) { total = 0; break; } total += s; }
    if (!total && squeezed.length >= 3 && inOrder(squeezed, title.replace(/ /g, ''))) total = 0.5;
    if (total) scored.push({ it, score: total / words.length, order });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map(s => s.it);
}

// Everything the palette can do, before any search. ctx: { habits, canComplete(habit) }.
export function buildCommands(ctx = {}) {
  const habits = (Array.isArray(ctx.habits) ? ctx.habits : []).filter(h => h && typeof h === 'object' && !h.archivedAt);
  const canComplete = typeof ctx.canComplete === 'function' ? ctx.canComplete : () => false;
  const name = h => String(h.name == null || h.name === '' ? 'Habit' : h.name);
  return [
    { id: 'go:home', group: 'Go to', title: 'Home', sub: 'Today’s habits', keywords: 'today list' },
    { id: 'go:stats', group: 'Go to', title: 'Stats', sub: 'Statistics', keywords: 'statistics charts numbers' },
    { id: 'go:profile', group: 'Go to', title: 'Profile', sub: 'Settings and account', keywords: 'settings account' },
    { id: 'new', group: 'Actions', title: 'New habit', keywords: 'add create' },
    { id: 'ideas', group: 'Actions', title: 'Browse habit ideas', keywords: 'library templates suggestions' },
    { id: 'review', group: 'Actions', title: 'Weekly review', keywords: 'look back last week' },
    { id: 'theme', group: 'Actions', title: 'Switch between light and dark', keywords: 'theme appearance night mode' },
    { id: 'export', group: 'Actions', title: 'Export your data', keywords: 'download pdf csv spreadsheet report' },
    { id: 'install', group: 'Actions', title: 'Install the app', keywords: 'home screen add' },
    { id: 'tour', group: 'Actions', title: 'Take the guided tour', keywords: 'help how to guide' },
    { id: 'notices', group: 'Actions', title: 'Notifications', keywords: 'bell alerts milestones' },
    { id: 'shortcuts', group: 'Actions', title: 'Keyboard shortcuts', keywords: 'keys help cheat sheet' },
    { id: 'whats-new', group: 'Actions', title: 'What’s new', keywords: 'changes updates news' },
    { id: 'signout', group: 'Actions', title: 'Sign out', keywords: 'log out leave' },
    ...habits.filter(canComplete).map(h => ({ id: 'done:' + h.id, group: 'Complete today', title: name(h), sub: 'Mark as done', keywords: 'complete done tick check' })),
    ...habits.map(h => ({ id: 'open:' + h.id, group: 'Habits', title: name(h), sub: 'Open its page' })),
  ];
}

// ── Search across habits and notes ─────────────────────────
// What a query finds beyond names: habits by their cue or category, and notes by their text. A note comes back as
// an excerpt cut around the first match, with the matching pieces flagged (parts always join into the title), and
// says which habit and day it belongs to. Needs at least two characters; archived habits are left out.
export const CONTENT_MAX = 20, EXCERPT = 110;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sayDay = day => { const [y, m, d] = day.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
function excerpt(parts) {
  const full = parts.map(p => p.text).join('');
  if (full.length <= EXCERPT + 10) return parts;
  let hitAt = 0, seen = 0;
  for (const p of parts) { if (p.hit) { hitAt = seen; break; } seen += p.text.length; }
  const start = Math.max(0, hitAt - 30), end = Math.min(full.length, start + EXCERPT);
  const out = [];
  let pos = 0;
  for (const p of parts) {
    const a = Math.max(start, pos), b = Math.min(end, pos + p.text.length);
    if (b > a) out.push({ text: p.text.slice(a - pos, b - pos), hit: p.hit });
    pos += p.text.length;
  }
  if (start > 0) out.unshift({ text: '…', hit: false });
  if (end < full.length) out.push({ text: '…', hit: false });
  return out;
}
export function searchContent(habits, query, catLabel = k => k) {
  const words = fold(query).split(' ').filter(Boolean);
  if (words.join('').length < 2) return [];
  const list = (Array.isArray(habits) ? habits : []).filter(h => h && typeof h === 'object' && !h.archivedAt);
  const has = text => { const t = fold(text); return !!t && words.every(w => t.includes(w)); };
  const name = h => String(h.name == null || h.name === '' ? 'Habit' : h.name);
  const found = [], notes = [];
  for (const h of list) {
    if (!has(name(h))) {                                             // found by name is already offered as "open"
      if (typeof h.cue === 'string' && has(h.cue)) found.push({ id: 'open:' + h.id, group: 'Habits', title: name(h), sub: 'Cue: ' + h.cue });
      else if (has(catLabel(h.category) || '')) found.push({ id: 'open:' + h.id, group: 'Habits', title: name(h), sub: String(catLabel(h.category)) });
    }
    for (const n of searchNotes(h.journals, query)) {
      const parts = excerpt(n.parts);
      notes.push({ id: `note:${h.id}:${n.date}`, group: 'Notes', title: parts.map(p => p.text).join(''), parts, sub: `${name(h)} · ${sayDay(n.day)}`, when: new Date(n.date).getTime() });
    }
  }
  notes.sort((a, b) => b.when - a.when);
  return [...found, ...notes.slice(0, CONTENT_MAX).map(({ when, ...rest }) => rest)];
}
