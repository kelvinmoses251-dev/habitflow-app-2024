// Run with: node --test tests/sw-generations.test.js
// Loads the real service worker in a sandbox with an in-memory Cache Storage and a pretend site, and walks it
// through visits and deploys: which version a start gets, when a newer one is announced, and what a bad
// connection can and cannot do to the copy on the device.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ORIGIN = 'https://example.test';
const SOURCE = fs.readFileSync(path.join(ROOT, 'firebase-messaging-sw.js'), 'utf8');
const INDEX = v => `<!doctype html><html><head><link rel="stylesheet" href="style.css?v=${v}"><link rel="modulepreload" href="ui.js?v=8"></head><body><script type="module" src="app.js?v=${v}"></script><!-- ${v} --></body></html>`;

function world() {
  const stores = new Map();                                   // cache name -> Map(key -> Response)
  const keyOf = r => { const u = new URL(typeof r === 'string' ? r : r.url, ORIGIN); return u.origin === ORIGIN ? u.pathname + u.search : u.href; };
  const cacheOf = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      async match(r) { const hit = m.get(keyOf(r)); return hit ? hit.clone() : undefined; },
      async put(r, res) { m.set(keyOf(r), res); },
      async delete(r) { return m.delete(keyOf(r)); },
      async keys() { return [...m.keys()].map(k => ({ url: k.startsWith('http') ? k : ORIGIN + k })); },
      async add(r) { m.set(keyOf(r), await sandbox.fetch(r)); },
    };
  };
  const caches = { open: async name => cacheOf(name), keys: async () => [...stores.keys()], delete: async name => stores.delete(name) };
  const site = { index: INDEX(1), files: {}, down: new Set(), gone: new Set(), asked: [] };   // files: path -> body override
  const handlers = {}, posted = [], shown = [];
  let push = null, live = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener(type, fn) { handlers[type] = fn; },
    skipWaiting() {},
    registration: { showNotification: (title, options) => { shown.push({ title, ...options }); return Promise.resolve(); } },
    clients: { matchAll: async () => live.map(id => ({ id, postMessage: m => posted.push(m) })), claim: async () => {} },
  };
  const sandbox = {
    self, URL, Promise, Set, Map, console, setTimeout, Response, TextEncoder, crypto: globalThis.crypto, Date, JSON, Array, String, Number, Error,
    importScripts() {},
    firebase: { initializeApp() {}, messaging: () => ({ onBackgroundMessage: fn => { push = fn; } }) },
    caches, clients: self.clients,
    fetch: async r => {
      const key = keyOf(r), file = key.split('?')[0];
      site.asked.push(key);
      if (key.startsWith('http')) return new Response('cdn');
      if (site.down.has('*') || site.down.has(file)) throw new TypeError('network');
      if (file === '/index.html' || file === '/' || site.gone.has(file)) return new Response(site.index, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      const type = /\.js$/.test(file) ? 'text/javascript' : /\.css$/.test(file) ? 'text/css' : /\.json$/.test(file) ? 'application/json' : 'application/octet-stream';
      return new Response(site.files[file] ?? ('contents of ' + key), { headers: { 'Content-Type': type } });
    },
  };
  vm.runInNewContext(SOURCE, sandbox);
  const settle = async list => { for (let i = 0; i < list.length; i++) await list[i]; };
  const api = {
    site, stores, posted, shown,
    async install() { const w = []; handlers.install({ waitUntil: p => w.push(p) }); await settle(w); const a = []; handlers.activate({ waitUntil: p => a.push(p) }); await settle(a); },
    // Open the app in a tab; resolves with the page text once the background work is done too
    async open(tab = 'tab-1') {
      if (!live.includes(tab)) live.push(tab);
      const w = []; let answer;
      handlers.fetch({ request: { url: ORIGIN + '/', method: 'GET', mode: 'navigate' }, resultingClientId: tab, clientId: '', respondWith: p => { answer = p; }, waitUntil: p => w.push(p) });
      const text = await (await answer).text();
      await settle(w);
      return text;
    },
    async file(pathAndQuery, tab = 'tab-1') {
      let answer;
      handlers.fetch({ request: { url: ORIGIN + pathAndQuery, method: 'GET', mode: 'cors' }, clientId: tab, resultingClientId: '', respondWith: p => { answer = p; }, waitUntil() {} });
      return (await answer).text();
    },
    close(tab) { live = live.filter(t => t !== tab); },
    async meta(key) { const r = await cacheOf('habitly-meta').match('/__habitly-' + key); return r ? r.text() : ''; },
    async setMeta(key, value) { await cacheOf('habitly-meta').put('/__habitly-' + key, new Response(String(value))); },
    generations: () => [...stores.keys()].filter(n => n.startsWith('habitly-gen-')),
    filesIn: name => [...(stores.get(name) || new Map()).keys()],
    push: payload => push(payload),
  };
  return api;
}

test('a first visit keeps one whole version, with the files the page never names', async () => {
  const w = world();
  await w.install();
  const current = await w.meta('current');
  assert.ok(current, 'a version is in use');
  assert.deepEqual(w.generations(), ['habitly-gen-' + current]);
  const files = w.filesIn('habitly-gen-' + current);
  for (const f of ['/index.html', '/app.js?v=1', '/style.css?v=1', '/ui.js?v=8', '/firebase-config.js', '/stats-page.js?v=1', '/habit-page.js?v=1', '/palette.js?v=1'])
    assert.ok(files.includes(f), f + ' is kept');
  assert.equal(w.posted.length, 0, 'a first visit is told nothing');
});

test('every file the worker always keeps exists in the project', async () => {
  const w = world();
  await w.install();
  const files = w.filesIn('habitly-gen-' + await w.meta('current')).filter(f => !['/index.html', '/app.js?v=1', '/style.css?v=1', '/ui.js?v=8'].includes(f));
  for (const f of files) assert.ok(fs.existsSync(path.join(ROOT, f.split('?')[0])), f + ' exists');
});

test('the next start comes from the device, and with nothing newer nothing is announced', async () => {
  const w = world();
  await w.install();
  w.site.down.add('/app.js');                                 // even a bad connection does not matter for a start
  assert.match(await w.open(), /<!-- 1 -->/);
  assert.equal(await w.file('/app.js?v=1'), 'contents of /app.js?v=1');
  assert.equal(await w.meta('pending'), '');
  assert.equal(w.posted.length, 0);
});

test('a new release is fetched whole in the background, announced, and used from the next start', async () => {
  const w = world();
  await w.install();
  const first = await w.meta('current');
  w.site.index = INDEX(2);
  assert.match(await w.open(), /<!-- 1 -->/, 'this start is still the version on the device');
  assert.equal(JSON.stringify(w.posted), JSON.stringify([{ type: 'habitly-update' }]));
  assert.equal(await w.meta('current'), first, 'nothing changes under the open page');
  assert.equal(await w.file('/app.js?v=1'), 'contents of /app.js?v=1', 'the open tab keeps its own files');
  assert.match(await w.open(), /<!-- 2 -->/, 'the next start is the new one');
  assert.equal(await w.file('/app.js?v=2'), 'contents of /app.js?v=2');
  assert.deepEqual(w.generations(), ['habitly-gen-' + await w.meta('current')], 'and the old one is cleared away');
});

test('a release that cannot be fetched whole is not announced and never replaces the working copy', async () => {
  const w = world();
  await w.install();
  const first = await w.meta('current');
  w.site.index = INDEX(2);
  w.site.down.add('/style.css');                              // the connection drops part way through
  assert.match(await w.open(), /<!-- 1 -->/);
  assert.equal(w.posted.length, 0, 'no "new version is ready"');
  assert.equal(await w.meta('pending'), '');
  assert.deepEqual(w.generations(), ['habitly-gen-' + first], 'no half-built copy is left behind');
  w.site.down.add('*');                                       // now fully offline
  assert.match(await w.open(), /<!-- 1 -->/, 'the app still opens');
  assert.equal(await w.file('/style.css?v=1'), 'contents of /style.css?v=1', 'with its own stylesheet');
  w.site.down.clear();
  await w.open();
  assert.equal(JSON.stringify(w.posted), JSON.stringify([{ type: 'habitly-update' }]), 'once the connection is back the release is fetched and announced');
});

test('a first visit on a bad connection keeps nothing rather than half an app', async () => {
  const w = world();
  w.site.down.add('/app.js');
  await w.install();
  assert.equal(await w.meta('current'), '');
  assert.deepEqual(w.generations(), []);
});

test('a file the host does not have is left out, and does not stop the release', async () => {
  const w = world();
  w.site.gone.add('/templates.js');                           // the host answers a missing file with the page itself
  await w.install();
  const current = await w.meta('current');
  assert.ok(current);
  assert.ok(!w.filesIn('habitly-gen-' + current).includes('/templates.js?v=1'), 'a web page is never kept as a script');
});

test('a fix to a file the page does not name still arrives, checked at most twice a day', async () => {
  const w = world();
  await w.install();
  const first = await w.meta('current');
  await w.open();
  assert.equal(w.posted.length, 0);
  w.site.files['/stats-page.js'] = 'fixed';                   // deployed without touching index.html
  w.site.asked.length = 0;
  await w.open();
  assert.equal(w.posted.length, 0, 'checked a moment ago: not again yet');
  assert.ok(!w.site.asked.some(a => a.startsWith('/stats-page.js')), 'and nothing was fetched to find out');
  await w.setMeta('checked', Date.now() - 13 * 3600000);
  await w.open();
  assert.equal(JSON.stringify(w.posted), JSON.stringify([{ type: 'habitly-update' }]), 'half a day later the change is found and announced');
  assert.equal(await w.file('/stats-page.js?v=1'), 'contents of /stats-page.js?v=1', 'the open tab is left as it was');
  await w.open();
  assert.equal(await w.file('/stats-page.js?v=1'), 'fixed');
  assert.notEqual(await w.meta('current'), first);
  assert.equal(w.generations().length, 1);
});

test('when nothing has changed, the check leaves no second copy and announces nothing', async () => {
  const w = world();
  await w.install();
  await w.setMeta('checked', Date.now() - 13 * 3600000);
  await w.open();
  assert.equal(w.posted.length, 0);
  assert.equal(w.generations().length, 1);
  assert.equal(await w.meta('pending'), '');
});

test('a reminder shown while the app is closed is kept for the notification list', async () => {
  const w = world();
  await w.push({ data: { title: 'Habitly', body: 'Two habits left today.' } });
  await w.push({ data: { body: 'Still one to go.' } });
  assert.equal(w.shown.length, 2, 'both are still shown');
  const kept = JSON.parse(await w.meta('reminders'));
  assert.equal(kept.length, 2);
  assert.equal(kept[0].body, 'Two habits left today.');
  assert.ok(Number.isFinite(kept[1].at));
});
