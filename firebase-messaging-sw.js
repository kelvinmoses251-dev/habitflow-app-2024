// firebase-messaging-sw.js: push notifications + offline app shell.
//
// How the app's own files are served:
//  - The app itself        -> FROM THE DEVICE, AT ONCE. Each published version of index.html, with every file it
//                             asks for, is kept together as one "generation". Opening the app serves the current
//                             generation without waiting for the network, then checks for a newer index.html in
//                             the background. If there is one it is fetched whole into a new generation, the open
//                             page is told ("a new version is ready"), and the next load uses it. Each open tab
//                             keeps getting the files of the generation it started with, so a page never runs a
//                             mix of two versions, and nothing reloads by itself.
//  - Other files of ours   -> NETWORK-FIRST, the cache only when the network fails or crawls (>4s).
//  - Versioned CDN files   -> stale-while-revalidate (Firebase SDK, Chart.js, jsPDF). Their URLs are immutable.
//  - Everything else (Firestore, Auth, Analytics, FCM APIs, non-GET) is NOT touched: it goes straight to the network.
//
// Bump CACHE_VERSION to force every client to drop its old caches.

importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

// Config inlined directly: importScripts cannot load ES modules, so firebase-config.js (an ES module) can't be used here.
const firebaseConfig = {
  apiKey:            "AIzaSyDG0cS8uxLPMNc76Rws4NMuIeQBO85p04w",
  authDomain:        "habit-tracker-demo-34c0a.firebaseapp.com",
  projectId:         "habit-tracker-demo-34c0a",
  storageBucket:     "habit-tracker-demo-34c0a.firebasestorage.app",
  messagingSenderId: "1011289539803",
  appId:             "1:1011289539803:web:a2e9fe1d07e72d6b35f8fe",
  measurementId:     "G-Y7M3MN6ZZN"
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

// Reminders are sent data-only (scripts/reminder-logic.js) and shown here, once. A message that carries a
// `notification` block has already been displayed by the Firebase SDK, so showing it again made two.
messaging.onBackgroundMessage((payload) => {
  if (payload.notification) return;
  const data = payload.data || {};
  const kept = keepReminder(data);                                  // for the notification list in the app
  return Promise.all([kept, self.registration.showNotification(data.title || 'Habitly', {
    body: data.body || 'You still have habits to complete today.',
    icon: '/icon-192.png',          // was '/icons/icon-192.png', which does not exist
    badge: '/icon-192.png',
    tag: 'habitly-reminder',        // one reminder at a time, not a pile
    data: { url: data.url || '/' }
  })]);
});

// A reminder shown while the app is closed is also kept (the newest thirty, on this device) so the app can list it
// in its notification centre the next time it is opened. Best effort: showing the reminder never waits on it.
async function keepReminder(data) {
  try {
    const c = await caches.open('habitly-meta'), at = '/__habitly-reminders';
    const r = await c.match(at), list = r ? await r.json() : [];
    list.push({ title: String(data.title || 'Habitly').slice(0, 80), body: String(data.body || 'You still have habits to complete today.').slice(0, 240), at: Date.now() });
    await c.put(at, new Response(JSON.stringify(list.slice(-30))));
  } catch (_) { /* no cache storage: the reminder is still shown */ }
}

// Tapping a reminder should open (or focus) the app. There was no handler, so taps did nothing.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) { await c.focus(); return; }
    }
    await clients.openWindow(target);
  })());
});

// ── Offline app shell ─────────────────────────────────────
const CACHE_VERSION = 'v1';
const SHELL_CACHE = `habitly-shell-${CACHE_VERSION}`;
const CDN_CACHE = `habitly-cdn-${CACHE_VERSION}`;
const CDN_HOSTS = ['www.gstatic.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com'];
// Imported by app.js at startup but not referenced from index.html, so list them for first-offline readiness
const EXTRA_PRECACHE = [
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-analytics.js',
];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(precache());
});

// ── Generations ───────────────────────────────────────────
const GEN_PREFIX = 'habitly-gen-', META_CACHE = 'habitly-meta';
// Loaded by app.js on demand, so index.html does not mention them; they belong to a generation all the same.
const ON_DEMAND = ['/palette.js?v=1', '/palette-logic.js?v=2', '/templates.js?v=1', '/coach.js?v=2',
  '/stats.js?v=2', '/stats-page.js?v=2', '/stats-review.js?v=2', '/stats-export.js?v=2', '/habit-history.js?v=2', '/habit-page.js?v=2', '/help.js?v=1',
  '/account.js?v=1', '/data-import.js?v=1', '/data-io.js?v=1', '/reminders.js?v=1', '/privacy.js?v=1'];
const LAZY = /^\/shot-[\w-]+\.(webp|png)$/;       // landing pictures: fetched when scrolled to, never in advance
async function meta(key, value) {
  const c = await caches.open(META_CACHE), at = '/__habitly-' + key;
  if (value === undefined) { const r = await c.match(at); return r ? r.text() : ''; }
  if (value === null) { await c.delete(at); return ''; }
  await c.put(at, new Response(String(value)));
  return String(value);
}
async function hashOf(text) {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
}
// The files an index.html asks for: ours (with their ?v=), and the CDN ones.
function filesOf(html) {
  const local = new Set(['/manifest.json', '/favicon.png', '/icon-192.png', '/icon-512.png',
    '/fonts/inter-var-latin.woff2', '/fonts/instrument-serif-latin.woff2', '/fonts/instrument-serif-italic-latin.woff2', '/firebase-config.js', ...ON_DEMAND]);
  const remote = new Set(EXTRA_PRECACHE);
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    let u;
    try { u = new URL(m[1], self.location.origin); } catch (_) { continue; }
    if (LAZY.test(u.pathname) || /\.html$/.test(u.pathname)) continue;   // lazy pictures; other pages are not part of the app
    if (u.origin === self.location.origin) { if (u.pathname !== '/') local.add(u.pathname + u.search); }
    else if (CDN_HOSTS.includes(u.hostname)) remote.add(u.href);
  }
  return { local, remote };
}
// A file of ours that comes back as a web page is one the host does not have (it answers anything with the page).
const isPage = (u, r) => !/\.html?(\?|$)/.test(u) && /text\/html/.test(r.headers.get('Content-Type') || '');
// Fetch one version of the app, whole, into its own cache. All or nothing: if the connection fails part way the
// copy is thrown away, so a half-fetched version can never be started. A file the host does not have is left out.
// The page itself is stored last (that marks the copy as whole), as the server sent it, headers included.
async function buildGeneration(res, name) {
  const html = await res.clone().text();
  const gen = name || await hashOf(html), cache = await caches.open(GEN_PREFIX + gen), cdn = await caches.open(CDN_CACHE);
  if (await cache.match('/index.html')) return gen;                  // already whole
  const { local, remote } = filesOf(html);
  const got = await Promise.all([...local].map(u => fetch(u, { cache: 'no-cache' })
    .then(r => { if (!r || !r.ok) return false; return isPage(u, r) ? true : cache.put(u, r).then(() => true); })
    .catch(() => false)));
  await Promise.all([...remote].map(u => cdn.add(u).catch(() => {})));
  if (got.includes(false)) { await caches.delete(GEN_PREFIX + gen); return ''; }
  await cache.put('/index.html', res);
  return gen;
}
// A generation is named "<hash of its page>", or "<hash>.<when>" when it was fetched again for a changed file.
const baseOf = gen => String(gen || '').split('.')[0];
// force: build and use a version even though one is recorded (its copy has gone missing).
async function precache(force) {
  const res = await fetch('/index.html', { cache: 'no-cache' });
  if (!res.ok) return;
  const current = force ? '' : await meta('current');
  if (current && baseOf(current) === await hashOf(await res.clone().text())) return;
  const gen = await buildGeneration(res);
  if (!gen) return;                                                  // a bad connection: nothing is kept rather than half an app
  if (!current) { await meta('current', gen); await meta('checked', Date.now()); }   // the first visit: this is the version in use
  else await meta('pending', gen);
}
// Which generations must be kept: the one in use, one waiting, and any an open tab started with.
const tabGen = new Map();                                            // client id -> generation (also kept in the meta cache)
async function keepers(alsoClient) {
  const keep = new Set([GEN_PREFIX + (await meta('current')), GEN_PREFIX + (await meta('pending'))]);
  const live = new Set((await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).map(c => c.id));
  if (alsoClient) live.add(alsoClient);
  const c = await caches.open(META_CACHE);
  for (const req of await c.keys()) {
    const m = new URL(req.url).pathname.match(/^\/__habitly-tab-(.+)$/);
    if (!m) continue;
    if (live.has(m[1])) keep.add(GEN_PREFIX + await (await c.match(req)).text());
    else { await c.delete(req); tabGen.delete(m[1]); }
  }
  return keep;
}
async function tidy(alsoClient) {
  const keep = await keepers(alsoClient);
  await Promise.all((await caches.keys()).filter(n => n.startsWith(GEN_PREFIX) && !keep.has(n)).map(n => caches.delete(n)));
}
// Opening the app: the current generation, at once. A newer one that is ready takes over here, never mid-visit.
async function shell(event) {
  let current = await meta('current');
  const pending = await meta('pending');
  if (pending && pending !== current && await (await caches.open(GEN_PREFIX + pending)).match('/index.html')) current = await meta('current', pending);
  if (pending) await meta('pending', null);                          // used now, or its copy has gone: either way it is no longer waiting
  const hit = current ? await (await caches.open(GEN_PREFIX + current)).match('/index.html') : null;
  if (!hit) {                                                        // a first visit on a bad connection, or the copy was cleared
    event.waitUntil(precache(true).catch(() => {}));                 // fetch a whole one for next time
    return networkFirst(event.request);
  }
  const tab = event.resultingClientId || '';
  if (tab) { tabGen.set(tab, current); await meta('tab-' + tab, current); }
  event.waitUntil(lookForNewer(current).then(() => tidy(tab)).catch(() => {}));
  return hit;
}
const CHECK_EVERY_MS = 12 * 3600000;
async function announce() {
  (await self.clients.matchAll({ type: 'window' })).forEach(c => c.postMessage({ type: 'habitly-update' }));
}
async function lookForNewer(current) {
  try {
    const res = await fetch('/index.html', { cache: 'no-store' });
    if (!res.ok) return;
    const base = await hashOf(await res.clone().text()), pending = await meta('pending');
    if (base !== baseOf(current)) {                                  // a new page: a new release
      if (pending && baseOf(pending) === base) return;               // already fetched, waiting for the next start
      const gen = await buildGeneration(res);
      if (!gen) return;                                              // could not be fetched whole: try again at the next start
      await meta('pending', gen);
      await meta('checked', Date.now());
      return announce();
    }
    // The page is the same, but files it does not name by version may have changed (a fix to one screen's code).
    // Twice a day at most, fetch the lot again (the browser revalidates, so unchanged files cost almost nothing)
    // and compare. Only a real difference becomes a new version.
    if (pending || Date.now() - Number((await meta('checked')) || 0) < CHECK_EVERY_MS) return;
    await meta('checked', Date.now());
    const again = await buildGeneration(res, base + '.' + Date.now().toString(36));
    if (!again) return;
    if (await sameFiles(current, again)) { await caches.delete(GEN_PREFIX + again); return; }
    await meta('pending', again);
    return announce();
  } catch (_) { /* offline: nothing newer to be had */ }
}
async function sameFiles(a, b) {
  const ca = await caches.open(GEN_PREFIX + a), cb = await caches.open(GEN_PREFIX + b);
  const ka = (await ca.keys()).map(r => r.url).sort(), kb = (await cb.keys()).map(r => r.url).sort();
  if (ka.length !== kb.length || ka.some((u, i) => u !== kb[i])) return false;
  for (const u of kb) {
    const x = new Uint8Array(await (await ca.match(u)).arrayBuffer()), y = new Uint8Array(await (await cb.match(u)).arrayBuffer());
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
}
// One of the app's files: the copy that belongs to the version this tab started with, else the network.
async function ownFile(event) {
  const req = event.request, tab = event.clientId || '';
  let gen = tab ? tabGen.get(tab) : '';
  if (!gen && tab) { gen = await meta('tab-' + tab); if (gen) tabGen.set(tab, gen); }
  if (!gen) gen = await meta('current');
  const hit = gen ? await (await caches.open(GEN_PREFIX + gen)).match(req) : null;
  return hit || networkFirst(req);
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = await keepers();
    [SHELL_CACHE, CDN_CACHE, META_CACHE].forEach(n => keep.add(n));
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('habitly-') && !keep.has(n)).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !CDN_HOSTS.includes(url.hostname)) return;    // Firestore / Auth / FCM / Analytics: untouched
  if (sameOrigin && url.pathname === '/firebase-messaging-sw.js') return;
  if (sameOrigin && url.pathname.startsWith('/__/')) return;      // Firebase Hosting helpers (auth redirect handler, init.json)
  if (!sameOrigin) { event.respondWith(staleWhileRevalidate(req)); return; }
  const isApp = req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html');
  event.respondWith(isApp ? shell(event) : ownFile(event));
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  const net = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; });
  net.catch(() => {});                                              // a late failure after we returned the cache is fine
  try {
    return await Promise.race([net, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS))]);
  } catch (err) {
    // Exact copy only on a slow network (avoids mixing a new index.html with an old app.js).
    const exact = await cache.match(req);
    if (exact) return exact;
    if (err.message === 'timeout') return net;                      // nothing cached: keep waiting for the network
    // Fully offline: any copy of the same file, or the app shell for page navigations
    return (await cache.match(req, { ignoreSearch: true }))
      || (req.mode === 'navigate' ? (await cache.match('/index.html')) || (await cache.match('/')) || (await (await caches.open(GEN_PREFIX + (await meta('current')))).match('/index.html')) : undefined)
      || Response.error();
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CDN_CACHE);
  const hit = await cache.match(req, { ignoreVary: true });   // fonts CSS varies by User-Agent, gstatic by encoding
  const net = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}
