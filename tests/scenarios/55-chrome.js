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
};
