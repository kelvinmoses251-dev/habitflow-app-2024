// Findings from the independent review of roadmap batch 8 (navigation, speed and power use), each pinned here.
module.exports = (scenario, c) => {
  const { boot, ev, send, sleep, waitFor, signedIn, check, visible, noExceptions } = c;
  const day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now() - n * 864e5);
  const run = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(day(n)); return out; };
  const H = (name, o = {}) => ({ userId: 'u-test', name, category: 'health', frequency: 'daily', completedDates: [], createdAt: '2025-01-05T10:00:00Z', order: 1, ...o });
  const seed = habits => signedIn({ habitly_confirm: null, mock_fb_db: { habits, users: { 'u-test': { xp: 300, streakShields: 0, frozenDates: [], shieldUsedAt: Date.now() } } } });
  const two = () => ({ a: H('Read', { completedDates: run(1, 16) }), b: H('Run', { order: 2, completedDates: run(8, 12) }) });
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  const text = sel => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
  const rows = () => waitFor(`!!document.querySelector('#page-home .habit-item')`);
  const key = async (k, opts = {}) => { const base = { key: k, code: opts.code || (k.length === 1 ? 'Key' + k.toUpperCase() : k), windowsVirtualKeyCode: opts.vk || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0), modifiers: opts.mod || 0 }; await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(opts.text ? { text: opts.text } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await sleep(opts.wait || 250); };
  const kind = () => ev(`document.getElementById('sync-btn').dataset.kind`);

  scenario('review: Ctrl+K does not open search over an open form', async () => {
    await boot({ seed: seed(two()), mobile: false }); await rows();
    await ev(`document.getElementById('topnav-new').click()`); await sleep(500);
    await ev(`(() => { const i = document.getElementById('habit-input'); i.focus(); i.value = 'Half typed'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await key('k', { mod: 2 });
    check('with the habit form open, Ctrl+K leaves it alone', !(await visible('#palette')) && (await visible('#habit-sheet')));
    check('and what was typed is still there', (await ev(`document.getElementById('habit-input').value`)) === 'Half typed');
    await ev(`document.getElementById('habit-cancel').click()`); await sleep(500);
    await ev(`document.querySelectorAll('.modal:not(.hidden) .btn-danger, .modal:not(.hidden) [data-confirm]').forEach(b => b.click())`); await sleep(400);
    await ev(`document.activeElement && document.activeElement.blur()`);
    await key('k', { mod: 2 });
    check('with nothing open, Ctrl+K opens search as before', await visible('#palette'));
    noExceptions();
  });

  scenario('review: Weekly review from search works before Stats has ever been opened, even on a slow connection', async () => {
    await boot({ seed: seed(two()), mobile: false, warm: false }); await rows();
    await send('Network.emulateNetworkConditions', { offline: false, latency: 350, downloadThroughput: -1, uploadThroughput: -1 });
    await ev(`document.getElementById('palette-open').click()`);
    await waitFor(`!document.getElementById('palette').classList.contains('hidden') && document.activeElement === document.getElementById('palette-input')`, 8000);
    await send('Input.insertText', { text: 'weekly review' }); await sleep(600);
    await key('Enter', { code: 'Enter', vk: 13, text: '\r' });
    check('the review opens once its code has arrived', await waitFor(`!document.getElementById('review-modal').classList.contains('hidden')`, 10000));
    check('on the Stats page', await ev(`location.hash === '#stats'`));
    await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    noExceptions();
  });

  scenario('review: the sync status never says Saved while something is waiting, and is easy to tap', async () => {
    await boot({ seed: seed(two()), initScript: `Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false });` }); await rows(); await sleep(400);
    check('starting offline, it says Offline at once', (await kind()) === 'offline', await kind());
    await boot({ seed: seed(two()), initScript: `window.__mockEarlier = true;` }); await rows(); await sleep(400);
    check('with changes from an earlier visit still unsent, it does not say Saved', ['saving', 'waiting'].includes(await kind()), await kind());
    await ev(`document.getElementById('sync-btn').click()`); await sleep(300);
    check('and the details say they are from earlier', /earlier/i.test(await text('#sync-detail')), await text('#sync-detail'));
    await ev(`document.getElementById('sync-close').click()`); await sleep(200);
    await ev(`window.__mockEarlierDone()`); await sleep(400);
    check('once the server has them, it says Saved', (await kind()) === 'saved', await kind());
    for (const w of [390, 320]) {
      await size(w, 700); await sleep(300);
      const b = JSON.parse(await ev(`JSON.stringify((() => { const r = document.getElementById('sync-btn').getBoundingClientRect(); return { w: r.width, h: r.height }; })())`));
      check(`${w}px: the status is a 44px target and the bar still fits`, b.w >= 44 && b.h >= 44 && await ev(`document.documentElement.scrollWidth <= innerWidth`) && await ev(`[...document.querySelectorAll('.topnav-right > *')].filter(e => e.getClientRects().length).every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; })`), JSON.stringify(b));
    }
    await size(375, 667); await sleep(300);
    check('and the first habit is still within 320px of the top', await ev(`document.querySelector('#page-home .habit-item').getBoundingClientRect().top <= 320`));
    noExceptions();
  });

  scenario('review: reminders that came while the app was closed are in the notification list', async () => {
    const leave = body => ev(`(async () => { const c = await caches.open('habitly-meta'); await c.put('/__habitly-reminders', new Response(JSON.stringify([{ title: 'Habitly', body: ${JSON.stringify(body)}, at: Date.now() - 3600000 }]))); })()`);
    const bell = () => ev(`document.getElementById('notices-count').hidden ? '' : document.getElementById('notices-count').textContent.trim()`);
    await boot({ seed: seed(two()) }); await rows();
    await ev(`localStorage.removeItem('habitly_notices_u-test')`);
    await leave('Two habits left <b>today</b>.');
    await ev(`location.reload()`); await sleep(1500); await rows();
    check('one left by the service worker is counted on the bell at the next start', await waitFor(`!document.getElementById('notices-count').hidden`, 5000) && (await bell()) === '1', await bell());
    await ev(`document.getElementById('notices-btn').click()`); await sleep(350);
    check('and listed with its words, as text', /Two habits left <b>today<\/b>\./.test(await text('#notices-list')) && !(await ev(`!!document.querySelector('#notices-list b')`)), await text('#notices-list'));
    check('it is collected once', !(await ev(`(async () => !!(await (await caches.open('habitly-meta')).match('/__habitly-reminders')))()`)));
    await ev(`document.getElementById('notices-close').click()`); await sleep(300);
    await leave('Still one to go.');
    await ev(`document.dispatchEvent(new Event('visibilitychange'))`);
    check('coming back to an open tab collects them too', await waitFor(`!document.getElementById('notices-count').hidden`, 5000));
    await ev(`(async () => { for (const k of await caches.keys()) if (k === 'habitly-meta') await caches.delete(k); })()`);
    noExceptions();
  });
};
