// palette.js: the command palette (roadmap batch 8). Loaded the first time it is opened.
//
// It only draws and listens. What can be done and how results are ranked is palette-logic.js; what each command
// does is app.js, which passes `ctx`: { items(): the commands and content results for a query, run(id) }.
// Everything from a person is set as text, never as markup.

const MAX = 40;
const $ = id => document.getElementById(id);
let ctx = null, shown = [], at = 0, wired = false;

function draw() {
  const list = $('palette-list'), input = $('palette-input');
  shown = ctx.items(input.value).slice(0, MAX);
  at = Math.min(at, Math.max(0, shown.length - 1));
  list.textContent = '';
  let group = '';
  shown.forEach((it, i) => {
    if (it.group !== group) {
      group = it.group;
      const head = document.createElement('li');
      head.className = 'palette-group'; head.setAttribute('role', 'presentation'); head.textContent = group;
      list.appendChild(head);
    }
    const li = document.createElement('li');
    li.className = 'palette-item'; li.id = 'palette-opt-' + i; li.dataset.id = it.id; li.dataset.i = String(i);
    li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(i === at));
    const title = document.createElement('span'); title.className = 'palette-title';
    // parts: [{ text, hit }] marks what matched (content search); otherwise the plain title
    (it.parts || [{ text: it.title, hit: false }]).forEach(p => { const el = document.createElement(p.hit ? 'mark' : 'span'); el.textContent = p.text; title.appendChild(el); });
    li.appendChild(title);
    if (it.sub) { const sub = document.createElement('span'); sub.className = 'palette-sub'; sub.textContent = it.sub; li.appendChild(sub); }
    list.appendChild(li);
  });
  $('palette-empty').hidden = shown.length > 0;
  if (shown.length) input.setAttribute('aria-activedescendant', 'palette-opt-' + at); else input.removeAttribute('aria-activedescendant');
}
function move(to) {
  if (!shown.length) return;
  at = (to + shown.length) % shown.length;
  $('palette-list').querySelectorAll('[role="option"]').forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
  const el = $('palette-opt-' + at);
  $('palette-input').setAttribute('aria-activedescendant', el.id);
  el.scrollIntoView({ block: 'nearest' });
}
export function closePalette() { $('palette').classList.add('hidden'); }
function choose(i) {
  const it = shown[i];
  if (!it) return;
  const typed = $('palette-input').value;
  closePalette();
  ctx.run(it.id, typed);
}

export function openPalette(context) {
  ctx = context;
  if (!wired) {
    wired = true;
    $('palette-input').addEventListener('input', () => { at = 0; draw(); });
    $('palette-input').addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(at + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(at - 1); }
      else if (e.key === 'Home' && shown.length) { e.preventDefault(); move(0); }
      else if (e.key === 'End' && shown.length) { e.preventDefault(); move(shown.length - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(at); }
    });
    $('palette-list').addEventListener('click', e => { const o = e.target instanceof Element ? e.target.closest('[role="option"]') : null; if (o) choose(Number(o.dataset.i)); });
    $('palette-close').addEventListener('click', closePalette);
  }
  const input = $('palette-input');
  input.value = ''; at = 0;
  draw();
  $('palette').classList.remove('hidden');
  input.focus();
}
