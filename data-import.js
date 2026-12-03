// data-import.js: the two "your data" actions on Profile. Fetched when one is first used.
//   Import habits   choose a CSV, see exactly what would happen (to add, skipped, rows with a problem), and only
//                   then add them. Nothing is stored before "Add" is pressed. The reading is done by data-io.js.
//   All your data   one JSON file with the account, the stored profile, every habit and what this device keeps.
// Both happen on this device. Text from a file is shown and stored as text only.
import { tooBig, decodeBytes, readImport, habitDoc, fullExport } from './data-io.js?v=1';

const $ = id => document.getElementById(id);
const SHOWN = 100;                         // rows listed per group; the rest are counted
const plural = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
let ctx = null, plan = null, wired = false;

function close() { $('import-modal').classList.add('hidden'); plan = null; }

function group(title, lines) {
  const box = document.createElement('section'), h = document.createElement('h3'), ul = document.createElement('ul');
  box.className = 'import-group';
  h.textContent = `${title} (${lines.length.toLocaleString('en')})`;
  for (const [main, detail] of lines.slice(0, SHOWN)) {
    const li = document.createElement('li'), a = document.createElement('span');
    a.textContent = main; li.appendChild(a);
    if (detail) { const b = document.createElement('span'); b.className = 'import-detail'; b.textContent = detail; li.appendChild(b); }
    ul.appendChild(li);
  }
  if (lines.length > SHOWN) { const li = document.createElement('li'); li.className = 'import-detail'; li.textContent = `and ${(lines.length - SHOWN).toLocaleString('en')} more`; ul.appendChild(li); }
  box.append(h, ul);
  return box;
}

// Show what a file would do. `result` is readImport()'s answer, or { error } for a file that could not be read.
function preview(result, note = '') {
  plan = result.error ? null : result;
  const lists = $('import-lists'), confirm = $('import-confirm');
  lists.textContent = '';
  $('import-note').textContent = note;
  if (result.error) {
    $('import-summary').textContent = result.error + ' Nothing was added.';
  } else {
    const { habits, checkins, skipped, problems } = result.counts;
    const label = c => (ctx.cats.find(x => x.key === c) || {}).label || c;
    $('import-summary').textContent = habits
      ? `${plural(habits, 'habit')} to add${checkins ? `, with ${plural(checkins, 'check-in')}` : ''}. Nothing is added until you say so.`
      : 'There is nothing to add from this file.';
    if (habits) lists.appendChild(group('To add', result.habits.map(h => [h.name, [label(h.category), h.frequency, h.completedDates.length ? plural(h.completedDates.length, 'check-in') : ''].filter(Boolean).join(' · ')])));
    if (skipped) lists.appendChild(group('Skipped', result.skipped.map(s => [s.name, s.reason])));
    if (problems) lists.appendChild(group('Rows that cannot be used', result.problems.map(p => [`Line ${p.line}`, p.message])));
  }
  const n = plan ? plan.counts.habits : 0;
  confirm.hidden = !n;
  confirm.textContent = n ? `Add ${plural(n, 'habit')}` : 'Add';
  $('import-cancel').textContent = n ? 'Cancel' : 'Close';
  $('import-modal').classList.remove('hidden');
}

async function picked(file) {
  if (!file || !ctx) return;
  if (tooBig(file.size)) { preview({ error: 'This file is larger than 1 MB, which is more than a list of habits needs.' }); return; }
  let decoded;
  try { decoded = decodeBytes(new Uint8Array(await file.arrayBuffer())); }
  catch (_) { preview({ error: 'This file could not be read.' }); return; }
  if (decoded.text === null) { preview({ error: 'This does not look like a CSV file. In your spreadsheet, choose "Save as" or "Download" and pick CSV.' }); return; }
  const existing = ctx.habits().filter(h => h && !h.deletedAt).map(h => h.name);
  preview(readImport(decoded.text, { cats: ctx.cats, existing, today: ctx.today }), decoded.note);
}

function add() {
  if (!plan || !ctx.user) return;
  const { habits, kind } = plan, base = Date.now();
  habits.forEach((h, i) => ctx.add(habitDoc(h, { userId: ctx.user.uid, now: base, order: base + i })));
  ctx.track('import', { kind, habits: habits.length });       // counts only: never a name
  close();
  ctx.toast(`${plural(habits.length, 'habit')} added`, 'success');
}

function wire() {
  if (wired) return;
  wired = true;
  $('import-file').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; picked(f); });
  $('import-cancel').addEventListener('click', close);
  $('import-confirm').addEventListener('click', add);
}

export function chooseFile(context) {
  ctx = context;
  wire();
  $('import-file').click();
}

// Everything, in one file. The profile and the habits are asked from the server, so habits in "Recently deleted"
// and anything changed on another device are in it; offline, what this device has is used instead.
export async function downloadEverything(context) {
  ctx = context;
  const storage = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); storage[k] = localStorage.getItem(k); } } catch (_) { /* storage blocked: nothing is kept there */ }
  const kept = [];
  try { for (const name of await caches.keys()) kept.push({ name, files: (await (await caches.open(name)).keys()).length }); } catch (_) { /* no caches here */ }
  let stored = { profile: {}, habits: context.habits() };
  try { stored = await context.stored(); } catch (_) { context.toast('You are offline, so this file holds what this device has.', 'info', 5000); }
  try {
    const all = fullExport({ user: context.user, profile: stored.profile, habits: stored.habits, storage, caches: kept });
    context.download(`habitly-everything-${context.today}.json`, JSON.stringify(all, null, 2), 'application/json');
    context.track('export', { format: 'json' });
    context.toast('Your data was downloaded', 'success');
  } catch (err) {
    console.error('Full export failed:', err);
    context.toast('Could not make the file. Try again.', 'error');
  }
}
