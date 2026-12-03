// settings.js: Settings in sections, with search (roadmap item 82).
//
// Profile's settings are nine sections, each a <section class="settings-group" data-group="…"> holding an <h3>
// and rows (.setting-row, with a .setting-label and usually a .setting-desc). The box above them filters the rows
// as you type. A section with nothing to show is hidden, which is also how a section that has no rows yet stays
// out of sight. Nothing is stored and nothing typed here leaves the page.
//
// The decisions (which rows a search keeps) are pure and tested: node --test tests/settings.test.js

export const GROUPS = [
  { id: 'appearance', title: 'Appearance' },
  { id: 'reminders', title: 'Reminders' },
  { id: 'habits', title: 'Habits' },
  { id: 'sound', title: 'Sound and vibration' },
  { id: 'region', title: 'Region' },
  { id: 'accessibility', title: 'Accessibility' },
  { id: 'data', title: 'Your data' },
  { id: 'account', title: 'Account' },
  { id: 'help', title: 'Help' },
];

// Lower case, accents removed, punctuation to spaces: "Café" and "cafe" match.
const fold = text => String(text == null ? '' : text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Does a row (its label, description and keywords, as one string) answer the search? Every word typed must be
// found somewhere in it. Nothing typed matches everything.
export function settingMatches(query, text) {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = fold(text);
  return !!hay && words.every(w => hay.includes(w));
}

// groups: [{ id, title, rows: [{ text, off }] }], where `off` marks a row the app itself is not showing just now
// (the sound theme while sound is off). Returns, for each row, whether the search keeps it, for each section
// whether it is left with nothing on show, and how many rows are on show in all. A section's own name counts
// for every row in it, so "sound" brings up the whole Sound section.
export function filterSettings(query, groups) {
  const searching = fold(query).length > 0;
  let total = 0;
  const out = (Array.isArray(groups) ? groups : []).map(g => {
    const rows = (Array.isArray(g.rows) ? g.rows : []).map(r => ({ show: settingMatches(query, `${r.text || ''} ${g.title || ''}`), off: !!r.off }));
    const visible = rows.filter(r => r.show && !r.off).length;
    total += visible;
    return { id: g.id, empty: visible === 0, rows: rows.map(r => ({ show: r.show })) };
  });
  return { groups: out, total, searching };
}

// ── The page ───────────────────────────────────────────────
const $ = id => document.getElementById(id);
const groupsOnPage = () => [...document.querySelectorAll('#settings .settings-group[data-group]')];
// A section's rows: its .setting-row elements, or (for a section built another way) whatever sits under its heading.
function rowsOf(group) {
  const rows = [...group.querySelectorAll('.setting-row')];
  return rows.length ? rows : [...group.children].filter(el => !/^H[1-6]$/.test(el.tagName));
}
const titleOf = group => ((group.querySelector('h3') || {}).textContent || '').trim();
function textOf(row) {
  const label = row.querySelector('.setting-label'), desc = row.querySelector('.setting-desc');
  const said = label ? `${label.textContent} ${desc ? desc.textContent : ''}` : row.textContent;
  return `${said} ${row.dataset.keywords || ''}`;
}

// Show what the search keeps. Safe to call at any time; called again whenever Profile is drawn, because rows
// come and go (the sound theme row, rows other parts of the app add).
export function applySettingsSearch() {
  const box = $('settings-search');
  if (!box) return;
  const query = box.value;
  const groups = groupsOnPage().map(el => {
    const rows = rowsOf(el);
    rows.forEach(r => r.classList.remove('is-miss'));                  // judged as the app left them, not as the last search did
    el.classList.remove('is-empty');
    return { el, rows, id: el.dataset.group, title: titleOf(el) };
  });
  const model = groups.map(g => ({ id: g.id, title: g.title, rows: g.rows.map(r => ({ text: textOf(r), off: getComputedStyle(r).display === 'none' })) }));
  const result = filterSettings(query, model);
  result.groups.forEach((g, i) => {
    g.rows.forEach((r, j) => groups[i].rows[j].classList.toggle('is-miss', !r.show));
    groups[i].el.classList.toggle('is-empty', g.empty);
  });
  const none = $('settings-none'), count = $('settings-count');
  if (none) {
    none.hidden = !(result.searching && result.total === 0);
    const said = $('settings-none-query');
    if (said) said.textContent = query.trim();                         // what was typed, as text
  }
  if (count) count.textContent = !result.searching ? '' : result.total === 0 ? 'No settings match' : `${result.total} ${result.total === 1 ? 'setting matches' : 'settings match'}`;
}

export function clearSettingsSearch({ focus = false } = {}) {
  const box = $('settings-search');
  if (!box) return;
  box.value = '';
  applySettingsSearch();
  if (focus) box.focus();
}

let wired = false;
export function initSettings() {
  const box = $('settings-search');
  if (!box || wired) return;
  wired = true;
  box.addEventListener('input', applySettingsSearch);
  box.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !box.value) return;                      // with nothing typed, Escape is left to the page
    e.preventDefault(); e.stopPropagation();
    clearSettingsSearch();
  });
  $('settings-clear')?.addEventListener('click', () => clearSettingsSearch({ focus: true }));
  applySettingsSearch();
}

// ── For the command palette ────────────────────────────────
// One entry per section that has something in it. A section is found by its name and by the names of its rows.
export function settingsCommands() {
  return groupsOnPage().map(el => {
    const rows = rowsOf(el).filter(r => { const miss = r.classList.contains('is-miss'); r.classList.remove('is-miss'); const off = getComputedStyle(r).display === 'none'; r.classList.toggle('is-miss', miss); return !off; });
    if (!rows.length) return null;
    const labels = rows.map(r => ((r.querySelector('.setting-label') || {}).textContent || '').trim()).filter(Boolean);
    return { id: 'settings:' + el.dataset.group, group: 'Settings', title: titleOf(el), sub: labels.slice(0, 3).join(', '), keywords: 'settings preferences options ' + labels.join(' ') };
  }).filter(Boolean);
}
// Bring a section into view (Profile must be the page on show) and put focus on its heading.
export function showSettingsGroup(id) {
  clearSettingsSearch();
  const el = groupsOnPage().find(g => g.dataset.group === id);
  if (!el) return false;
  const head = el.querySelector('h3');
  el.scrollIntoView({ block: 'start', behavior: 'auto' });
  if (head) { head.setAttribute('tabindex', '-1'); head.focus({ preventScroll: true }); }
  return true;
}
