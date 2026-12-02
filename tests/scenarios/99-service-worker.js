// Real service worker, real offline. Runs LAST because it registers/unregisters a worker and needs the real network once.
module.exports = (scenario, c) => {
  const { ev, send, waitFor, boot, check, visible, sleep } = c;
  const net = off => send('Network.emulateNetworkConditions', { offline: off, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  scenario('service worker: after one visit the app shell and landing demo load with NO network', async () => {
    await send('Fetch.disable');                                        // use the real Firebase SDK; the worker fetches it itself
    await send('Network.setBypassServiceWorker', { bypass: false });
    try {
      await boot({ seed: {} });
      check('service worker activates', await waitFor(`navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))`, 20000));
      check('app shell is cached', await waitFor(`caches.keys().then(ks => caches.open(ks.find(k => k.startsWith('habitly-gen-')) || 'none')).then(ch => ch.keys()).then(k => k.some(r => r.url.includes('/app.js')) && k.some(r => r.url.includes('/style.css')))`, 20000));
      check('Firebase SDK is cached', await waitFor(`caches.open('habitly-cdn-v1').then(ch => ch.keys()).then(k => k.some(r => r.url.includes('firebase-auth.js')) && k.some(r => r.url.includes('firebase-app.js')))`, 20000));

      await ev(`location.reload()`);
      await sleep(2500);
      check('page is controlled by the worker', await waitFor(`!!navigator.serviceWorker.controller`, 10000));

      await net(true);                                                  // airplane mode
      await send('Page.navigate', { url: (await ev('location.origin')) + '/index.html' });
      check('landing page renders offline', await waitFor(`!!document.getElementById('auth-screen') && !document.getElementById('auth-screen').classList.contains('hidden') && !document.getElementById('loading-screen')`, 25000));
      check('hero is visible', await visible('#landing-hero'));
      check('demo is interactive offline', (await ev(`document.querySelectorAll('.demo-habit').length`)) === 3);
      await ev(`document.querySelector('.demo-habit').click()`); await sleep(300);
      check('ticking works offline', (await ev(`document.getElementById('demo-streak-n').textContent`)) === '7');
    } finally {
      await net(false);
      await ev(`navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))).then(() => caches.keys()).then(ks => Promise.all(ks.map(k => caches.delete(k))))`).catch(() => {});
      await send('Network.setBypassServiceWorker', { bypass: true });
      await send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.gstatic.com/firebasejs/*' }] });
    }
  });
  scenario('service worker: the next start comes from the device, and a newer version waits to be asked for', async () => {
    await send('Fetch.disable');
    await send('Network.setBypassServiceWorker', { bypass: false });
    const landing = () => waitFor(`!!document.getElementById('auth-screen') && !document.getElementById('auth-screen').classList.contains('hidden') && !document.getElementById('loading-screen')`, 25000);
    const current = () => ev(`(async () => { const r = await (await caches.open('habitly-meta')).match('/__habitly-current'); return r ? r.text() : ''; })()`);
    const reload = async () => { await ev(`location.reload()`); await sleep(2500); await landing(); };
    try {
      await boot({ seed: {} });
      check('after a first visit the whole app is kept on the device as one version', await waitFor(`(async () => { if (!navigator.serviceWorker.controller) return false; const r = await (await caches.open('habitly-meta')).match('/__habitly-current'); if (!r) return false; const c = await caches.open('habitly-gen-' + await r.text()); const k = (await c.keys()).map(q => q.url); return !!(await c.match('/index.html')) && k.some(u => u.includes('/app.js')) && k.some(u => u.includes('/style.css')) && k.some(u => u.includes('/palette.js')); })()`, 30000));
      check('a first visit is not told about a new version', await ev(`document.getElementById('update-bar').hidden`));
      await reload();
      const nav = JSON.parse(await ev(`JSON.stringify((() => { const n = performance.getEntriesByType('navigation')[0]; return { worker: n.workerStart > 0, size: n.transferSize }; })())`));
      check('the next start is served from the device, not the network', nav.worker && nav.size === 0, JSON.stringify(nav));
      await sleep(2500);
      check('with nothing newer, no prompt appears', await ev(`document.getElementById('update-bar').hidden`));
      // Make the version on the device an older one: the same files, a page with a marker, under another name.
      const first = await current();
      await ev(`(async () => { const html = await (await fetch('/index.html', { cache: 'no-store' })).text(); const meta = await caches.open('habitly-meta'); const cur = await (await meta.match('/__habitly-current')).text(); const from = await caches.open('habitly-gen-' + cur), old = await caches.open('habitly-gen-older'); for (const k of await from.keys()) await old.put(k, await from.match(k)); await old.put('/index.html', new Response(html.replace('</body>', '<i id="older-mark" hidden></i></body>'), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })); await meta.put('/__habitly-current', new Response('older')); })()`);
      await reload();
      check('the page that opens is the version on the device', await ev(`!!document.getElementById('older-mark')`));
      check('the newer one is fetched in the background and announced', await waitFor(`!document.getElementById('update-bar').hidden`, 25000));
      await sleep(2500);
      check('nothing reloads by itself, and the version in use has not changed under the page', (await ev(`!!document.getElementById('older-mark')`)) && (await current()) === 'older');
      await ev(`document.getElementById('update-reload').click()`); await sleep(2500); await landing();
      check('Reload opens the new version', !(await ev(`!!document.getElementById('older-mark')`)) && (await ev(`document.getElementById('update-bar').hidden`)) && (await current()) === first, await current());
      await reload(); await sleep(1500);
      check('and the old one is cleared away', !(await ev(`(async () => (await caches.keys()).includes('habitly-gen-older'))()`)));
    } finally {
      await ev(`navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))).then(() => caches.keys()).then(ks => Promise.all(ks.map(k => caches.delete(k))))`).catch(() => {});
      await send('Network.setBypassServiceWorker', { bypass: true });
      await send('Fetch.enable', { patterns: [{ urlPattern: 'https://www.gstatic.com/firebasejs/*' }] });
    }
  });
};
