// The app's frame (roadmap batch 8): transitions between places, the sync indicator, notifications, new versions.
module.exports = (scenario, c) => {
  const { boot, ev, send, sleep, waitFor, signedIn, check, visible, noExceptions } = c;
  const day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now() - n * 864e5);
  const H = (name, o = {}) => ({ userId: 'u-test', name, category: 'health', frequency: 'daily', completedDates: [], createdAt: '2025-01-05T10:00:00Z', order: 1, ...o });
  const seed = (habits, extra = {}, user = {}) => signedIn({ habitly_confirm: null, ...extra, mock_fb_db: { habits, users: { 'u-test': { xp: 300, streakShields: 0, frozenDates: [], shieldUsedAt: Date.now(), ...user } } } });
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  const text = sel => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
  const rows = () => waitFor(`!!document.querySelector('#page-home .habit-item')`);
  // Record every transition class a page is given (the motion lasts 160ms, too brief to catch by looking afterwards)
  const watch = () => ev(`(() => { window.__moves = []; if (window.__mo) window.__mo.disconnect(); window.__mo = new MutationObserver(recs => recs.forEach(r => { const c = [...r.target.classList].find(x => x.startsWith('page-in')); if (c) { const st = getComputedStyle(r.target); window.__moves.push({ page: r.target.id, cls: c, name: st.animationName, dur: parseFloat(st.animationDuration), count: st.animationIterationCount, active: r.target.classList.contains('active') }); } })); document.querySelectorAll('.page').forEach(p => window.__mo.observe(p, { attributes: true, attributeFilter: ['class'] })); })()`);
  const go = async (hash, wait = 500) => { await ev(`window.__moves = []; location.hash = '#${hash}'`); await sleep(wait); };
  const moved = page => ev(`JSON.stringify((window.__moves || []).filter(m => m.page === 'page-${page}')[0] || { cls: '' })`).then(JSON.parse);
  const settled = page => ev(`(() => { const p = document.getElementById('page-${page}'); return p.classList.contains('active') && ![...p.classList].some(c => c.startsWith('page-in')) && getComputedStyle(p).transform === 'none'; })()`);
  const two = () => ({ a: H('Read'), b: H('Run', { order: 2 }) });

  // ── 73: transitions between Home, Stats and Profile ──────
  scenario('transitions: moving between places is a short slide in the direction of travel', async () => {
    await boot({ seed: seed(two()) }); await rows(); await sleep(400); await watch();
    check('the first screen simply appears', await settled('home'));
    await ev(`window.__t0 = performance.now(); addEventListener('hashchange', () => setTimeout(() => { window.__shownAfter = document.getElementById('page-stats').classList.contains('active') ? performance.now() - window.__t0 : -1; }, 0), { once: true })`);
    await go('stats');
    let a = await moved('stats');
    check('Stats is shown at once: the tap is not held up', (await ev(`window.__shownAfter`)) >= 0 && a.active);
    check('it arrives from the right, briefly, once', a.cls === 'page-in-fwd' && a.name === 'page-in-fwd' && a.dur > 0 && a.dur <= 0.2 && a.count === '1', JSON.stringify(a));
    check('and then the page is left alone', await settled('stats'));
    await go('profile');
    check('Profile is further right still', (await moved('profile')).cls === 'page-in-fwd');
    await go('home');
    check('going back to Home arrives from the left', (await moved('home')).cls === 'page-in-back');
    await go('home');
    check('staying where you are moves nothing', (await moved('home')).cls === '');
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await go('stats');
    check('with reduced motion there is no movement at all', (await moved('stats')).cls === '' && await settled('stats'));
    await send('Emulation.setEmulatedMedia', { features: [] });
    check('nothing loops', await ev(`[...document.querySelectorAll('.page')].every(p => getComputedStyle(p).animationIterationCount !== 'infinite')`));
    noExceptions();
  });
  // ── 74: is everything saved? ─────────────────────────────
  const syncSays = () => ev(`document.getElementById('sync-btn').dataset.kind + ':' + document.getElementById('sync-btn').getAttribute('aria-label')`);
  const tick = id => ev(`document.querySelector('#page-home .habit-check[data-id="${id}"]').click()`);
  scenario('sync: the top bar says whether everything is saved, and opens to the detail', async () => {
    await boot({ seed: seed(two()), mobile: false }); await rows(); await sleep(500);
    check('with nothing waiting it says Saved', /^saved:Saved\./.test(await syncSays()), await syncSays());
    await ev(`document.getElementById('sync-btn').click()`); await sleep(350);
    check('it opens to the detail: everything saved, and when the server last answered', (await visible('#sync-modal')) && /Everything is saved\. Last synced just now\./.test(await text('#sync-detail')) && !(await visible('#sync-retry')), await text('#sync-detail'));
    check('the dialog has a handle and a way out', await ev(`!!document.querySelector('#sync-modal .dialog > .sheet-handle') && !!document.querySelector('#sync-modal [data-dismiss]')`));
    await ev(`document.getElementById('sync-close').click()`); await sleep(300);
    await ev(`window.__mockOffline = true`);
    await tick('a'); await sleep(900);
    check('a change the server has not answered yet reads Saving, never Saved', /^saving:Saving\./.test(await syncSays()), await syncSays());
    check('the habit itself was ticked at once: nothing waits on the status', await ev(`document.querySelector('#page-home .habit-check[data-id="a"]').checked`));
    await sleep(6000);
    check('unanswered for a while, it says how many changes are waiting', /^waiting:\d+ changes? waiting\./.test(await syncSays()), await syncSays());
    await ev(`document.getElementById('sync-btn').click()`); await sleep(350);
    check('and the detail offers to try again', (await visible('#sync-retry')) && /saved on this device/.test(await text('#sync-detail')), await text('#sync-detail'));
    await ev(`window.__mockOffline = false; document.getElementById('sync-retry').click()`); await sleep(700);
    check('Try again now reconnects, the change goes through, and it says Saved again', (await ev(`window.__mockRetries`)) === 1 && /^saved:/.test(await syncSays()) && /Everything is saved/.test(await text('#sync-detail')), await syncSays());
    noExceptions();
  });

  scenario('sync: offline and refused changes are said plainly, on a phone too', async () => {
    await boot({ seed: seed(two()) }); await rows(); await sleep(400);
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await ev(`window.__mockOffline = true; window.dispatchEvent(new Event('offline'))`); await sleep(300);
    check('offline with nothing waiting says Offline', /^offline:Offline\./.test(await syncSays()), await syncSays());
    await tick('a'); await sleep(900);
    check('a change made offline is counted as waiting at once', /^waiting:[0-9]+ changes? waiting\./.test(await syncSays()), await syncSays());
    await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await ev(`window.__mockOffline = false; window.__mockFlush(); window.dispatchEvent(new Event('online'))`); await sleep(600);
    check('back online and answered, it is Saved', /^saved:/.test(await syncSays()), await syncSays());
    await ev(`window.__mockRefuse = true`);
    await tick('b'); await sleep(1200);
    check('a change the server refuses is not called saved', /^problem:1 change not saved\./.test(await syncSays()), await syncSays());
    await ev(`document.getElementById('sync-btn').click()`); await sleep(350);
    check('the detail says what to do, and can be cleared', /refused/.test(await text('#sync-detail')) && (await visible('#sync-clear')));
    await ev(`document.getElementById('sync-clear').click()`); await sleep(300);
    check('clearing it returns to Saved', /^saved:/.test(await syncSays()));
    await ev(`document.getElementById('sync-close').click()`); await sleep(300);
    await size(320, 640); await sleep(300);
    check('on a 320px phone the status is a small mark that does not crowd the bar', await ev(`(() => { const b = document.getElementById('sync-btn').getBoundingClientRect(); return b.width >= 44 && b.width <= 48 && b.height >= 44 && document.documentElement.scrollWidth <= innerWidth && getComputedStyle(document.getElementById('sync-label')).display === 'none'; })()`));
    check('each state has its own shape, not only its own colour', await ev(`(() => { const b = document.getElementById('sync-btn'), d = b.querySelector('.sync-dot'); const look = k => { b.dataset.kind = k; const s = getComputedStyle(d); return s.borderTopWidth + '|' + s.borderTopLeftRadius + '|' + (s.backgroundColor === 'rgba(0, 0, 0, 0)' ? 'hollow' : 'solid'); }; const seen = ['saved', 'saving', 'problem'].map(look); b.dataset.kind = 'saved'; return new Set(seen).size === 3; })()`));
    noExceptions();
  });
  // ── 80: an in-app notification centre ────────────────────
  const run = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(day(n)); return out; };
  const bell = () => ev(`JSON.stringify({ label: document.getElementById('notices-btn').getAttribute('aria-label'), count: document.getElementById('notices-count').hidden ? '' : document.getElementById('notices-count').textContent.trim() })`).then(JSON.parse);
  scenario('notices: a milestone is kept after its card has gone, and the bell counts what is new', async () => {
    await boot({ seed: seed({ a: H('Read <b>10</b> pages', { completedDates: run(1, 6) }), b: H('Run', { order: 2 }) }) }); await rows(); await sleep(400);
    check('with nothing to show, the bell is quiet', (await bell()).count === '' && (await bell()).label === 'Notifications');
    await ev(`document.getElementById('notices-btn').click()`); await sleep(350);
    check('and its list says what will be kept here', (await visible('#notices-modal')) && (await visible('#notices-empty')) && /on this device/.test(await text('#notices-empty')) && !(await visible('#notices-clear')));
    check('the dialog has a handle and a way out', await ev(`!!document.querySelector('#notices-modal .dialog > .sheet-handle') && !!document.querySelector('#notices-modal [data-dismiss]')`));
    await ev(`document.getElementById('notices-close').click()`); await sleep(300);
    await tick('a'); await sleep(2500);
    check('reaching seven days in a row is counted on the bell', (await bell()).count !== '' && /new/.test((await bell()).label), JSON.stringify(await bell()));
    await ev(`document.querySelectorAll('.modal:not(.hidden) [data-dismiss], .modal:not(.hidden) .btn-primary').forEach(b => b.click())`); await sleep(600);
    await ev(`document.querySelectorAll('.modal:not(.hidden) [data-dismiss]').forEach(b => b.click())`); await sleep(400);
    await ev(`document.getElementById('notices-btn').click()`); await sleep(350);
    const items = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#notices-list .notice')].map(n => ({ t: n.querySelector('strong').textContent, s: (n.querySelector('.notice-text span') || {}).textContent || '', w: n.querySelector('time').textContent.replace('New. ', '').trim(), isNew: n.classList.contains('is-new') })))`));
    check('the list keeps the milestone, with the habit and the time', items.some(i => i.t === '7 days in a row' && i.s === 'Read <b>10</b> pages' && /^Today, \d\d?:\d\d (am|pm)$/.test(i.w) && i.isNew), JSON.stringify(items));
    check('a habit name is shown as text', !(await ev(`!!document.querySelector('#notices-list b')`)));
    check('opening the list clears the count', (await bell()).count === '' && (await bell()).label === 'Notifications');
    check('it is stored on this device, not in the account', (await ev(`(JSON.parse(localStorage.getItem('habitly_notices_u-test') || '[]')).length`)) >= 1 && !(await ev(`JSON.stringify(__mockDB)`)).includes('7 days in a row'));
    await ev(`location.reload()`); await sleep(1500); await rows();
    await ev(`document.getElementById('notices-btn').click()`); await sleep(350);
    check('it is still there after a reload, no longer marked new', await ev(`(() => { const n = [...document.querySelectorAll('#notices-list .notice')].find(x => /7 days in a row/.test(x.textContent)); return !!n && !n.classList.contains('is-new'); })()`));
    await ev(`document.getElementById('notices-clear').click()`); await sleep(300);
    check('Clear all empties it', (await ev(`document.querySelectorAll('#notices-list .notice').length`)) === 0 && (await visible('#notices-empty')) && (await ev(`localStorage.getItem('habitly_notices_u-test')`)) === '[]');
    noExceptions();
  });

  scenario('notices: shield use is recorded, another account sees nothing, and the bar fits small phones', async () => {
    await boot({ seed: seed({ a: H('Read', { completedDates: run(2, 8) }) }, {}, { streakShields: 1, shieldUsedAt: 0 }) }); await rows(); await sleep(600);
    await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /use (the |a |your )?shield/i.test(x.textContent) && x.getClientRects().length); if (b) b.click(); })()`); await sleep(800);
    await ev(`document.querySelectorAll('.modal:not(.hidden) [data-dismiss]').forEach(b => b.click())`); await sleep(300);
    const stored = JSON.parse(await ev(`localStorage.getItem('habitly_notices_u-test') || '[]'`));
    check('using a streak shield is recorded, with the day it covered', stored.some(n => n.kind === 'shield' && /covered/.test(n.text)), JSON.stringify(stored));
    await ev(`localStorage.setItem('habitly_notices_someone-else', JSON.stringify([{ id: 'x', kind: 'level', title: 'Level 9 reached', text: '', at: Date.now(), read: false }]))`);
    await ev(`location.reload()`); await sleep(1500); await rows();
    await ev(`document.getElementById('notices-btn').click()`); await sleep(350);
    check('one account never sees another account\'s list', !/Level 9/.test(await text('#notices-list')));
    await ev(`document.getElementById('notices-close').click()`); await sleep(300);
    await size(320, 640); await sleep(300);
    check('at 320px the top bar still fits, and the first habit is not pushed down', (await ev(`document.documentElement.scrollWidth <= innerWidth`)) && await ev(`(() => { const r = document.querySelector('.topnav').getBoundingClientRect(); return [...document.querySelectorAll('.topnav-right > *')].filter(e => e.getClientRects().length).every(e => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && b.bottom <= r.bottom + 1; }); })()`));
    await size(375, 667); await sleep(300);
    check('at 375px the first habit row is still within 320px of the top', await ev(`document.querySelector('#page-home .habit-item').getBoundingClientRect().top <= 320`), String(await ev(`document.querySelector('#page-home .habit-item').getBoundingClientRect().top`)));
    noExceptions();
  });
  // ── 77: a "new version" prompt (the worker's side of it is in 99-service-worker.js) ─
  const announce = () => ev(`navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'habitly-update' } }))`);
  scenario('update: a new version is offered, never forced, and never over an open form', async () => {
    await boot({ seed: seed(two()) }); await rows();
    check('with nothing newer, no prompt is shown', !(await visible('#update-bar')));
    await ev(`window.__stay = 1`);
    await announce(); await sleep(400);
    check('when one has been fetched, a line under the top bar says so', (await visible('#update-bar')) && /new version/i.test(await text('#update-bar')) && await ev(`document.getElementById('update-bar').getBoundingClientRect().top >= document.querySelector('.topnav').getBoundingClientRect().bottom - 1`));
    await sleep(1500);
    check('nothing reloads by itself', await ev(`window.__stay === 1`));
    await ev(`document.getElementById('topnav-new').click()`); await sleep(500);
    await ev(`document.getElementById('update-reload').click()`); await sleep(700);
    check('Reload is held back while a form is open, and says why', (await ev(`window.__stay === 1`)) && await ev(`[...document.querySelectorAll('.toast')].some(t => /open first/.test(t.textContent))`));
    await ev(`document.getElementById('habit-cancel').click()`); await sleep(400);
    await size(320, 640); await sleep(300);
    check('on the narrowest phone the line fits and its buttons are easy to hit', (await ev(`document.documentElement.scrollWidth <= innerWidth`)) && await ev(`[...document.querySelectorAll('#update-bar button')].every(b => b.getBoundingClientRect().height >= 44)`));
    await ev(`document.getElementById('update-later').click()`); await sleep(200);
    check('Later puts it away', !(await visible('#update-bar')) && await ev(`window.__stay === 1`));
    await announce(); await sleep(300);
    await ev(`document.getElementById('update-reload').click()`);
    check('Reload, with nothing open, reloads', await waitFor(`window.__stay !== 1`, 8000));
    await rows();
    check('and the app comes back without the prompt', !(await visible('#update-bar')));
    noExceptions();
  });
  // ── 76: the code for a screen is fetched when the screen is first opened ─
  const LAZY_FILES = ['stats.js', 'stats-page.js', 'stats-review.js', 'stats-export.js', 'habit-history.js', 'habit-page.js'];
  const fetched = () => ev(`JSON.stringify([...new Set(performance.getEntriesByType('resource').map(r => new URL(r.name).pathname.slice(1)))].filter(p => ${JSON.stringify(LAZY_FILES)}.includes(p)))`).then(JSON.parse);
  const statsDrawn = () => waitFor(`!!document.querySelector('#stats-period [data-period]') && document.getElementById('stats-range').textContent.trim().length > 0`, 8000);
  const habitDrawn = () => waitFor(`!document.getElementById('habit-body').hidden && document.getElementById('page-habit').classList.contains('active') && /Read/.test(document.getElementById('habit-body').textContent)`, 8000);
  scenario('load: Home does not fetch the Stats or habit-page code until one is opened', async () => {
    await boot({ seed: seed({ a: H('Read', { completedDates: [day(0), day(1), day(2)] }), b: H('Run', { order: 2 }) }), warm: false }); await rows(); await sleep(1200);
    check('opening Home fetches none of it', (await fetched()).length === 0, JSON.stringify(await fetched()));
    check('and the page does not ask for it in advance', await ev(`![...document.querySelectorAll('link[rel="modulepreload"]')].some(l => /stats|habit-page|habit-history/.test(l.getAttribute('href')))`));
    await ev(`location.hash = '#stats'`);
    check('opening Stats fetches its code and draws the page', await statsDrawn());
    const afterStats = await fetched();
    check('only what Stats needs: the habit page is still not fetched', ['stats.js', 'stats-page.js'].every(f => afterStats.includes(f)) && !afterStats.includes('habit-page.js'), JSON.stringify(afterStats));
    await ev(`location.hash = '#habit/a'`);
    check('opening a habit fetches its page and draws it', await habitDrawn());
    const all = await fetched();
    check('by then both of its files have arrived', ['habit-history.js', 'habit-page.js'].every(f => all.includes(f)), JSON.stringify(all));
    await ev(`location.hash = '#home'`); await sleep(500);
    check('Home still works afterwards', await visible('#page-home .habit-item'));
    noExceptions();
  });

  scenario('load: a direct link to Stats or to a habit still opens, and a failed fetch says so and can be retried', async () => {
    await boot({ seed: seed({ a: H('Read', { completedDates: [day(0), day(1)] }) }), hash: '#stats' });
    check('starting on Stats draws it', await statsDrawn());
    await boot({ seed: seed({ a: H('Read', { completedDates: [day(0), day(1)] }) }), hash: '#habit/a' });
    check('starting on a habit page draws it', await habitDrawn());
    await send('Network.setBlockedURLs', { urls: ['*stats-page.js*'] });
    try {
      await boot({ seed: seed({ a: H('Read', { completedDates: [day(0)] }) }), warm: false }); await rows();
      await ev(`location.hash = '#stats'`);
      check('if the code cannot be fetched, the app says so instead of showing a broken page', await waitFor(`[...document.querySelectorAll('.toast')].some(t => /Could not load Stats/.test(t.textContent))`, 8000));
      check('and Home is unharmed', await ev(`(location.hash = '#home', true)`) && await waitFor(`document.getElementById('page-home').classList.contains('active') && !!document.querySelector('#page-home .habit-item')`, 4000));
    } finally { await send('Network.setBlockedURLs', { urls: [] }); }
    await ev(`location.hash = '#stats'`);
    check('once it can be fetched, opening Stats again works', await statsDrawn());
    noExceptions();
  });

  scenario('load: every file fetched on demand is also kept for offline use', async () => {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', '..');
    const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sw = fs.readFileSync(path.join(root, 'firebase-messaging-sw.js'), 'utf8');
    const lazy = [...new Set([...src.matchAll(/import\('\.\/([a-z-]+\.js\?v=[0-9]+)'\)/g)].map(m => '/' + m[1]))];
    const missing = lazy.filter(f => !sw.includes(`'${f}'`));
    check('app.js fetches its screens on demand', ['/stats-page.js?v=1', '/habit-page.js?v=1', '/palette.js?v=1'].every(f => lazy.includes(f)), JSON.stringify(lazy));
    check('and the service worker keeps each of them with the version it belongs to', missing.length === 0, JSON.stringify(missing));
    check('none of them is imported at start as well', !/^import [^\n]*(stats|habit-page|habit-history)[^\n]*$/m.test(src));
  });
  scenario('update: a version that finished downloading before the page was listening is still offered', async () => {
    await boot({ seed: seed(two()) }); await rows();
    check('with nothing waiting, no prompt', !(await visible('#update-bar')));
    await ev(`(async () => { const c = await caches.open('habitly-meta'); await c.put('/__habitly-pending', new Response('newer')); })()`);
    await ev(`document.dispatchEvent(new Event('visibilitychange'))`);
    check('coming back to the tab finds the waiting version and offers it', await waitFor(`!document.getElementById('update-bar').hidden`, 4000));
    await ev(`document.getElementById('update-later').click()`);
    await ev(`location.reload()`); await sleep(1500); await rows();
    check('and so does a start, a moment after the page has drawn', await waitFor(`!document.getElementById('update-bar').hidden`, 8000));
    await ev(`(async () => { await caches.delete('habitly-meta'); })()`);
    noExceptions();
  });
};
