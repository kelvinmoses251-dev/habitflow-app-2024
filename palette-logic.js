// palette-logic.js: the command palette's decisions. What can be done from it, and which results a query brings
// up, in what order. Pure: no page, no Firebase. Unit tests: node --test tests/palette.test.js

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
    { id: 'whats-new', group: 'Actions', title: 'What’s new', keywords: 'changes updates news' },
    { id: 'signout', group: 'Actions', title: 'Sign out', keywords: 'log out leave' },
    ...habits.filter(canComplete).map(h => ({ id: 'done:' + h.id, group: 'Complete today', title: name(h), sub: 'Mark as done', keywords: 'complete done tick check' })),
    ...habits.map(h => ({ id: 'open:' + h.id, group: 'Habits', title: name(h), sub: 'Open its page' })),
  ];
}
