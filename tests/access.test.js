// Run with: node --test tests/access.test.js
// The second accessibility pass (roadmap item 88): the high-contrast theme and the reduce-motion switch. What is
// kept, what goes on the page, and the arithmetic that says high contrast really is: body text at 7:1 for every
// accent in both themes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const load = () => import(pathToFileURL(path.join(ROOT, 'access.js')).href);
const look = () => import(pathToFileURL(path.join(ROOT, 'personalise.js')).href);
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8').replace(/\r\n/g, '\n');
const tokens = css.split(/\/\* ── Base/)[0], rules = css.split(/\/\* ── Base/)[1];
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };

test('high contrast: on when chosen, off when refused, otherwise as the device asks', async () => {
  const { wantsContrast } = await load();
  assert.equal(wantsContrast('more', false), true);
  assert.equal(wantsContrast('more', true), true);
  assert.equal(wantsContrast('off', true), false, 'a choice made in the app beats the device');
  assert.equal(wantsContrast('off', false), false);
  assert.equal(wantsContrast(null, true), true, 'with nothing chosen it follows the device');
  assert.equal(wantsContrast(null, false), false);
  assert.equal(wantsContrast('<b>', false), false);
});

test('what is kept, and what goes on the page', async () => {
  const a = await load();
  const s = store();
  assert.deepEqual(a.readAccess(s), { contrast: null, motion: null });
  assert.deepEqual(a.attrsFor(a.readAccess(s), { contrast: false }), { 'data-contrast': null, 'data-motion': null }, 'an untouched device sets nothing');
  assert.deepEqual(a.attrsFor(a.readAccess(s), { contrast: true }), { 'data-contrast': 'more', 'data-motion': null });
  a.saveContrast(s, true); a.saveMotion(s, true);
  assert.deepEqual(Object.fromEntries(s.m), { habitly_contrast: 'more', habitly_motion: 'reduce' });
  assert.deepEqual(a.attrsFor(a.readAccess(s), { contrast: false }), { 'data-contrast': 'more', 'data-motion': 'reduce' });
  a.saveContrast(s, false); a.saveMotion(s, false);
  assert.deepEqual(Object.fromEntries(s.m), { habitly_contrast: 'off' }, 'turning contrast off is remembered; the motion switch is simply forgotten');
  assert.deepEqual(a.attrsFor(a.readAccess(s), { contrast: true }), { 'data-contrast': null, 'data-motion': null });
  assert.deepEqual(a.readAccess(store({ habitly_contrast: 'max', habitly_motion: 'yes' })), { contrast: null, motion: null });
  assert.deepEqual(a.readAccess({ getItem() { throw new Error('blocked'); } }), { contrast: null, motion: null });
});

test('the script in the page head applies the same attributes before first paint', async () => {
  const a = await load();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const early = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  const run = (stored, system) => {
    const set = {};
    const mm = q => ({ matches: /prefers-contrast: more/.test(q) ? system.contrast : /prefers-reduced-motion/.test(q) ? system.motion : false });
    vm.runInNewContext(early, { localStorage: { getItem: k => (k in stored ? stored[k] : null) }, document: { documentElement: { setAttribute: (k, v) => { set[k] = v; } } }, window: { matchMedia: mm }, matchMedia: mm });
    return { 'data-contrast': set['data-contrast'] ?? null, 'data-motion': set['data-motion'] ?? null };
  };
  for (const c of ['more', 'off', null, 'junk']) for (const m of ['reduce', null, 'junk']) for (const sysC of [true, false]) for (const sysM of [true, false]) {
    const stored = { ...(c ? { habitly_contrast: c } : {}), ...(m ? { habitly_motion: m } : {}) };
    assert.deepEqual(run(stored, { contrast: sysC, motion: sysM }), a.attrsFor(a.readAccess(store(stored)), { contrast: sysC }), JSON.stringify({ stored, sysC, sysM }));
  }
});

// ── The high-contrast theme, worked out from the stylesheet ──
const decl = selector => {
  const at = tokens.indexOf(selector + ' {');
  assert.ok(at >= 0, 'no block for ' + selector);
  return Object.fromEntries([...tokens.slice(at, tokens.indexOf('}', at)).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
};
const HC_LIGHT = 'html[data-contrast="more"], html[data-contrast="more"] body';
const HC_DARK = 'html[data-contrast="more"][data-theme="dark"], html[data-contrast="more"] body[data-theme="dark"]';
// The tokens in force for a theme and an accent with high contrast on, in the order the browser applies them
const inForce = (dark, accent) => ({ ...decl(':root'), ...(dark ? decl('[data-theme="dark"]') : {}), ...decl(`[data-accent="${accent}"]`), ...decl(HC_LIGHT), ...(dark ? decl(HC_DARK) : {}) });
const resolve = (map, name, depth = 0) => {
  const v = map[name];
  assert.ok(v !== undefined && depth < 8, 'cannot resolve ' + name);
  const m = v.match(/^var\((--[\w-]+)\)$/);
  return m ? resolve(map, m[1], depth + 1) : v;
};

test('high contrast is written for both themes, and the dark block answers everything the light one sets', () => {
  const light = decl(HC_LIGHT), dark = decl(HC_DARK);
  for (const need of ['--bg', '--surface', '--surface-2', '--surface-3', '--border', '--border-strong', '--text', '--text-2', '--muted', '--primary', '--primary-hover', '--primary-ink', '--on-primary', '--success', '--warning', '--danger'])
    assert.ok(need in light && need in dark, need);
  // The body carries the theme, so a light value left unanswered would leak into dark
  assert.deepEqual(Object.keys(light).filter(k => !(k in dark)), []);
});

test('high contrast: text is at least 7:1, for every accent, in light and dark', async () => {
  const { contrast } = await look(), { ACCENTS } = await look();
  for (const dark of [false, true]) for (const { id } of ACCENTS) {
    const t = inForce(dark, id), c = n => resolve(t, n), where = `${id}, ${dark ? 'dark' : 'light'}`;
    const ok = (fg, bg, min) => { const r = contrast(c(fg), c(bg)); assert.ok(r >= min, `${where}: ${fg} on ${bg} is ${r.toFixed(2)}, needs ${min}`); };
    for (const bg of ['--bg', '--surface', '--surface-2', '--surface-3']) {
      for (const fg of ['--text', '--text-2', '--muted', '--primary-ink', '--success', '--warning', '--danger', '--streak']) ok(fg, bg, 7);
      ok('--border-strong', bg, 4.5);                          // the edge of a field or a button
      ok('--border', bg, 3);                                   // card edges and dividers
    }
    ok('--on-primary', '--primary', 7);
    ok('--on-primary', '--primary-hover', 7);
    ok('--primary', '--bg', 3);
    ok('--primary-ink', '--primary-soft', 7);
    ok('--danger', '--danger-soft', 7);
    ok('--success', '--success-soft', 7);
    ok('--warning', '--warning-soft', 7);
  }
});

test('high contrast: borders and focus rings are at least 2px, and the tick stays visible on a light fill', () => {
  assert.match(rules, /html\[data-contrast="more"\] :focus-visible \{ outline-width: 3px; \}/);
  const borders = rules.match(/html\[data-contrast="more"\] :where\(([^)]+)\) \{ border-width: 2px; \}/);
  assert.ok(borders, 'a 2px border rule');
  for (const part of ['.card', '.dialog', '.btn-secondary', '.day-chip', 'input', '.select-btn', '.toast']) assert.ok(borders[1].includes(part), part);
  assert.match(rules, /html\[data-contrast="more"\]\[data-theme="dark"\] \.habit-check:checked/);
});

// ── Reduce motion ──────────────────────────────────────────
test('the in-app switch does what the system setting does', () => {
  // The blanket rule: the same declarations, once for the system setting and once for the switch
  const body = '*, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }';
  assert.ok(rules.includes('@media (prefers-reduced-motion: reduce) {\n  ' + body), 'the system rule is unchanged');
  assert.ok(rules.includes('html[data-motion="reduce"] *, html[data-motion="reduce"] *::before, html[data-motion="reduce"] *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }'), 'the same for the switch');
  // Every other rule written for the system setting has a twin for the switch
  const media = [...rules.matchAll(/@media \(prefers-reduced-motion: reduce\) \{ ([^\n]+) \}\n/g)].map(m => m[1]);
  assert.ok(media.length >= 6, 'found the one-line reduced-motion rules: ' + media.length);
  for (const line of media) for (const rule of line.split('} ').map(r => r.trim()).filter(Boolean)) {
    const [sel, decls] = rule.replace(/\}$/, '').split('{').map(x => x.trim());
    const twin = sel.split(',').map(s => 'html[data-motion="reduce"] ' + s.trim()).join(', ') + ' { ' + decls + ' }';
    assert.ok(rules.includes(twin), 'no twin for: ' + rule + '\n  wanted: ' + twin);
  }
  // Motion that only starts when nothing asks for less is also held back by the switch
  const starts = [...rules.matchAll(/@media \(prefers-reduced-motion: no-preference\) \{\n([\s\S]*?)\n\}/g)].map(m => m[1]);
  assert.ok(starts.length >= 2);
  for (const blockText of starts) for (const line of blockText.split('\n').filter(l => l.includes('{')))
    assert.ok(line.trim().startsWith('html:not([data-motion="reduce"]) '), 'not held back by the switch: ' + line.trim().slice(0, 80));
});

test('scripts that move things ask one question: reducedMotion()', async () => {
  const { reducedMotion } = await load();
  assert.equal(typeof reducedMotion, 'function');
  assert.equal(reducedMotion(), false, 'outside a browser nothing asks for less motion');
  for (const f of ['app.js', 'ui.js', 'coach.js', 'landing.js', 'landing-demo.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const direct = (src.match(/matchMedia\('\(prefers-reduced-motion: reduce\)'\)/g) || []).length;
    const guarded = (src.match(/data-motion|dataset\.motion|reducedMotion\(\)/g) || []).length;
    assert.ok(direct === 0 || guarded >= direct, `${f} reads the system setting ${direct} time(s) without the in-app switch`);
  }
});
