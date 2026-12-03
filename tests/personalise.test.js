// Run with: node --test tests/personalise.test.js
// How the app looks on this device (roadmap item 83): accent colour, density and text size. The choices, how they
// are kept, and the arithmetic that says every accent is readable in both themes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const load = () => import(pathToFileURL(path.join(ROOT, 'personalise.js')).href);
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const tokens = css.split(/\/\* ── Base/)[0];

// The value of a custom property inside the first block whose selector matches
const block = selector => { const at = tokens.indexOf(selector + ' {'); assert.ok(at >= 0, 'no block for ' + selector); return tokens.slice(at, tokens.indexOf('}', at)); };
const prop = (text, name) => { const m = text.match(new RegExp(name.replace(/[-]/g, '\\-') + ':\\s*(#[0-9A-Fa-f]{6})')); assert.ok(m, 'no ' + name); return m[1]; };
const ramp = accent => { const b = block(`[data-accent="${accent}"]`); return Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map(s => [s, prop(b, '--a-' + s)])); };
const neutral = n => prop(block(':root'), '--n-' + n);

test('there are six accents, two densities and four text sizes, each with a name', async () => {
  const p = await load();
  assert.deepEqual(p.ACCENTS.map(a => a.id), ['indigo', 'blue', 'teal', 'green', 'copper', 'rose']);
  assert.deepEqual(p.DENSITIES.map(d => d.id), ['comfortable', 'compact']);
  assert.deepEqual(p.TEXT_SIZES.map(t => t.id), ['small', 'default', 'large', 'larger']);
  for (const o of [...p.ACCENTS, ...p.DENSITIES, ...p.TEXT_SIZES]) assert.ok(o.name && /^[A-Z][a-z]+$/.test(o.name), o.id);
  assert.deepEqual(p.DEFAULTS, { accent: 'indigo', density: 'comfortable', text: 'default' });
});

test('contrast is the WCAG ratio', async () => {
  const { contrast } = await load();
  assert.equal(contrast('#000000', '#FFFFFF'), 21);
  assert.equal(contrast('#FFFFFF', '#000000'), 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  assert.ok(Math.abs(contrast('#767676', '#FFFFFF') - 4.54) < .01);
});

test('every accent is readable in both themes: text on its fill 4.5:1, the fill against the page 3:1', async () => {
  const { ACCENTS, contrast } = await load();
  const white = neutral(0), lightPage = neutral(50), lightCard = neutral(0), darkPage = neutral(950), darkCard = neutral(925);
  for (const { id } of ACCENTS) {
    const a = ramp(id);
    // Light: the fill is step 600 (white text on it); the same step is the accent used as text
    assert.ok(contrast(white, a[600]) >= 4.5, `${id} light: text on fill ${contrast(white, a[600]).toFixed(2)}`);
    assert.ok(contrast(white, a[700]) >= 4.5, `${id} light: text on the hover fill`);
    assert.ok(contrast(a[600], lightPage) >= 3, `${id} light: fill against the page ${contrast(a[600], lightPage).toFixed(2)}`);
    assert.ok(contrast(a[600], lightCard) >= 4.5, `${id} light: accent text on a card`);
    assert.ok(contrast(a[600], a[100]) >= 4.5, `${id} light: accent text on its soft fill`);
    // Dark: the fill is step 500 (white text on it); accent text is step 300
    assert.ok(contrast(white, a[500]) >= 4.5, `${id} dark: text on fill ${contrast(white, a[500]).toFixed(2)}`);
    assert.ok(contrast(a[500], darkPage) >= 3, `${id} dark: fill against the page ${contrast(a[500], darkPage).toFixed(2)}`);
    assert.ok(contrast(a[300], darkCard) >= 4.5, `${id} dark: accent text on a card`);
    assert.ok(contrast(a[300], a[900]) >= 4.5, `${id} dark: accent text on its soft fill`);
  }
});

test('the indigo choice is the ramp the app has always had', () => {
  const root = block(':root'), indigo = ramp('indigo');
  for (const s of Object.keys(indigo)) assert.equal(indigo[s].toUpperCase(), prop(root, '--a-' + s).toUpperCase(), '--a-' + s);
  assert.match(root, /--a-600:\s*#4A3AB8/i);
});

test('what is kept: only known values, and a default is not kept at all', async () => {
  const p = await load();
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
  const s = store();
  assert.deepEqual(p.readLook(s), p.DEFAULTS);
  p.saveLook(s, { accent: 'teal', density: 'compact', text: 'larger' });
  assert.deepEqual(Object.fromEntries(s.m), { habitly_accent: 'teal', habitly_density: 'compact', habitly_text: 'larger' });
  assert.deepEqual(p.readLook(s), { accent: 'teal', density: 'compact', text: 'larger' });
  p.saveLook(s, { accent: 'indigo', density: 'comfortable', text: 'default' });
  assert.equal(s.m.size, 0);
  s.setItem('habitly_accent', '<b>'); s.setItem('habitly_density', 'tiny'); s.setItem('habitly_text', '9000');
  assert.deepEqual(p.readLook(s), p.DEFAULTS);
  assert.deepEqual(p.readLook({ getItem() { throw new Error('blocked'); } }), p.DEFAULTS);
  assert.deepEqual(p.normalise(null), p.DEFAULTS);
  assert.deepEqual(p.normalise({ accent: 'rose' }), { accent: 'rose', density: 'comfortable', text: 'default' });
});

test('attributes: a default sets none, so an untouched device looks exactly as before', async () => {
  const p = await load();
  assert.deepEqual(p.attrsFor(p.DEFAULTS), { 'data-accent': null, 'data-density': null, 'data-text': null });
  assert.deepEqual(p.attrsFor({ accent: 'green', density: 'compact', text: 'small' }), { 'data-accent': 'green', 'data-density': 'compact', 'data-text': 'small' });
});

// The script in <head> runs before the stylesheet and cannot import the module, so it carries its own short list.
// Run it for every stored value and make sure it sets exactly what the module would.
test('the script in the page head applies the same attributes before first paint', async () => {
  const p = await load();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const early = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  assert.ok(html.indexOf('<script>') < html.indexOf('rel="stylesheet"'), 'it runs before the stylesheet');
  const run = stored => {
    const set = {};
    vm.runInNewContext(early, {
      localStorage: { getItem: k => (k in stored ? stored[k] : null) },
      document: { documentElement: { setAttribute: (k, v) => { set[k] = v; } } },
      window: {}, matchMedia: () => ({ matches: false }),
    });
    return set;
  };
  const pick = set => ({ 'data-accent': set['data-accent'] ?? null, 'data-density': set['data-density'] ?? null, 'data-text': set['data-text'] ?? null });
  assert.deepEqual(pick(run({})), p.attrsFor(p.DEFAULTS));
  for (const a of [...p.ACCENTS.map(x => x.id), 'nonsense'])
    for (const d of [...p.DENSITIES.map(x => x.id), 'nonsense'])
      for (const t of [...p.TEXT_SIZES.map(x => x.id), 'nonsense']) {
        const stored = { habitly_accent: a, habitly_density: d, habitly_text: t };
        assert.deepEqual(pick(run(stored)), p.attrsFor(p.normalise({ accent: a, density: d, text: t })), JSON.stringify(stored));
      }
});

test('the stylesheet has a rule for every choice', async () => {
  const p = await load();
  for (const a of p.ACCENTS) assert.ok(tokens.includes(`[data-accent="${a.id}"] {`), a.id);
  assert.ok(css.includes('[data-density="compact"]'));
  for (const t of p.TEXT_SIZES.filter(t => t.id !== 'default')) assert.ok(css.includes(`[data-text="${t.id}"]`), t.id);
});
