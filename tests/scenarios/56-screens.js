// Screen sizes (roadmap batch 8): the desktop sidebar and three-column Home from 1280px, the tablet layout below it.
module.exports = (scenario, c) => {
  const { boot, ev, send, sleep, waitFor, signedIn, check, visible, noExceptions } = c;
  const H = (name, o = {}) => ({ userId: 'u-test', name, category: 'health', frequency: 'daily', completedDates: [], createdAt: '2025-01-05T10:00:00Z', order: 1, ...o });
  const seed = habits => signedIn({ habitly_confirm: null, mock_fb_db: { habits, users: { 'u-test': { xp: 300, streakShields: 0, frozenDates: [], shieldUsedAt: Date.now() } } } });
  const size = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 }); await sleep(350); };
  const rows = () => waitFor(`!!document.querySelector('#page-home .habit-item')`);
  // The box of the element an expression gives, or null when it is not shown
  const box = expr => ev(`JSON.stringify((() => { const e = ${expr}; if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; })())`).then(JSON.parse);
  const q = sel => `document.querySelector(${JSON.stringify(sel)})`;
  const LIST = `document.querySelector('#page-home .day-header').closest('.card')`;
  const fits = () => ev(`document.documentElement.scrollWidth <= innerWidth`);
  const LONG = 'Practise the Rachmaninoff piano concerto number three in D minor, slowly, hands apart and then together, Pneumonoultramicroscopicsilicovolcanoconiosis';
  const mixed = () => ({ a: H('Read'), b: H(LONG, { order: 2 }), w: H('Call home', { frequency: 'weekly', order: 3 }), m: H('Review the household budget and savings', { frequency: 'monthly', order: 4 }) });

  scenario('wide screens: from 1280px a sidebar replaces the top bar and Home has three columns', async () => {
    await boot({ seed: seed(mixed()) }); await rows();
    await size(1280, 800);
    const bar = await box(q('.topnav')), win = await ev(`innerHeight`);
    check('the bar stands down the left edge, full height', bar && bar.l === 0 && bar.t === 0 && bar.w >= 180 && bar.w <= 240 && bar.h >= win - 1, JSON.stringify(bar));
    const links = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.topnav-links .nav-link')].map(a => { const r = a.getBoundingClientRect(); return { t: Math.round(r.top), l: Math.round(r.left) }; }))`));
    check('Home, Stats and Profile are listed one under another', links.length === 3 && links[0].t < links[1].t && links[1].t < links[2].t && links[0].l === links[2].l, JSON.stringify(links));
    const inside = JSON.parse(await ev(`JSON.stringify(['#topnav-new', '#palette-open', '#sync-btn', '#notices-btn', '#help-btn', '.avatar-wrap'].map(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return { s, ok: e.getClientRects().length > 0 && r.left >= 0 && r.right <= ${bar ? bar.r : 0} && r.bottom <= innerHeight }; }).filter(x => !x.ok))`));
    check('New habit, search, sync, notifications, the tour and the account are all in it', inside.length === 0, JSON.stringify(inside));
    const names = JSON.parse(await ev(`JSON.stringify(['#palette-open', '#notices-btn', '#help-btn', '#sync-btn'].map(s => { const l = document.querySelector(s + ' .side-label, ' + s + ' .sync-label'); return l && l.getClientRects().length ? l.textContent.trim() : ''; }))`));
    check('each is named in words, not only an icon', names.every(n => n.length > 2) && names[0] === 'Search' && names[1] === 'Notifications', JSON.stringify(names));
    const page = await box(q('#page-home .page-content'));
    check('the page starts to the right of it, and nothing scrolls sideways', page && page.l >= bar.r - 1 && await fits(), JSON.stringify(page));
    check('the bottom bar is not shown as well', !(await visible('.bottomnav')));
    const list = await box(LIST), week = await box(q('#week-card')), month = await box(q('#month-card')), sum = await box(q('#summary'));
    check('Home is three columns: today, this week and month, progress', list && week && month && sum && list.r <= week.l && week.r <= sum.l && month.l === week.l && month.t >= week.b && sum.r <= 1280, JSON.stringify({ list, week, month, sum }));
    check('in the narrow middle column a name wraps instead of being cut short', await ev(`[...document.querySelectorAll('.period-col .habit-name')].every(n => n.scrollWidth <= n.clientWidth + 1)`) && (await ev(`document.querySelector('#habits-month .habit-name').getBoundingClientRect().height`)) > 30);
    check('the today column keeps a workable width', list && list.w >= 360, JSON.stringify(list));
    check('the columns start level with each other', week && sum && Math.abs(week.t - sum.t) <= 2 && week.t <= 80, JSON.stringify({ week, sum }));
    check('a very long habit name stays inside its row', await ev(`[...document.querySelectorAll('#page-home .habit-item')].every(li => { const r = li.getBoundingClientRect(), p = li.closest('.card').getBoundingClientRect(); return r.left >= p.left - 1 && r.right <= p.right + 1 && li.scrollWidth <= li.clientWidth + 1; })`));
    await ev(`document.getElementById('palette-open').click()`); await sleep(400);
    check('Search in the sidebar opens the palette', await visible('#palette'));
    await ev(`document.getElementById('palette-close').click()`); await sleep(300);
    await ev(`location.hash = '#stats'`); await sleep(700);
    const stats = await box(q('#page-stats .page-content'));
    check('Stats and the other places sit beside the sidebar too', stats && stats.l >= bar.r - 1 && await fits() && await ev(`document.querySelector('.topnav-links .nav-link.active').dataset.page === 'stats'`), JSON.stringify(stats));
    await ev(`location.hash = '#home'`); await sleep(600);
    await size(1280, 560);
    check('on a short window the sidebar scrolls instead of losing its last items', await ev(`(() => { const n = document.querySelector('.topnav'); return n.scrollHeight <= n.clientHeight + 1 || getComputedStyle(n).overflowY === 'auto'; })()`));
    await size(1279, 800);
    const top = await box(q('.topnav'));
    check('one pixel narrower, it is the top bar again', top && top.w === (await ev(`document.documentElement.clientWidth`)) && top.h <= 64 && !(await visible('#palette-open .side-label')) && await fits(), JSON.stringify(top));
    noExceptions();
  });

  scenario('wide screens: with only daily habits Home is two columns, with no empty one', async () => {
    await boot({ seed: seed({ a: H('Read'), b: H('Run', { order: 2 }) }) }); await rows();
    await size(1440, 900);
    const list = await box(LIST), sum = await box(q('#summary'));
    check('today and progress sit side by side', list && sum && list.r <= sum.l && sum.l - list.r <= 48 && list.w >= 520, JSON.stringify({ list, sum }));
    check('the week and month cards are not shown', !(await visible('#week-card')) && !(await visible('#month-card')));
    check('nothing scrolls sideways', await fits());
    noExceptions();
  });
  // ── 79: tablets ──────────────────────────────────────────
  scenario('tablets: from 768px Home and Stats use two columns, and dialogs are centred cards', async () => {
    await boot({ seed: seed(mixed()) }); await rows();
    const bar = () => ev(`(() => { const [a, b, c] = ['.topnav-brand', '.topnav-links', '.topnav-right'].map(s => document.querySelector(s).getBoundingClientRect()); return a.right <= b.left - 8 && b.right <= c.left - 8 && c.right <= document.documentElement.clientWidth + 1 && a.left >= 0 && document.getElementById('topnav-new').getBoundingClientRect().height <= 44; })()`);
    const whole = () => ev(`(() => { const s = document.getElementById('summary'), r = s.getBoundingClientRect(); return [...s.querySelectorAll('*')].filter(e => e.getClientRects().length).every(e => e.getBoundingClientRect().right <= r.right + 1 && e.scrollWidth <= e.clientWidth + 1); })()`);
    for (const [w, h] of [[768, 1024], [820, 1180], [1023, 768]]) {
      await size(w, h);
      const list = await box(LIST), sum = await box(q('#summary')), week = await box(q('#week-card'));
      check(`${w}px: today and progress sit side by side, progress the narrower`, list && sum && list.r <= sum.l && sum.w >= 260 && sum.w <= 320 && list.w >= 360 && Math.abs(sum.t - (await box(q('#page-home .new-habit'))).t) <= 2, JSON.stringify({ list, sum }));
      check(`${w}px: this week stays under today, in the same column`, week && week.l === list.l && week.t >= list.b && week.r <= sum.l, JSON.stringify(week));
      check(`${w}px: nothing scrolls sideways and the top bar's parts do not collide`, (await fits()) && await bar());
      check(`${w}px: nothing in the progress card is clipped or cut short`, await whole());
      check(`${w}px: the bottom bar is not shown`, !(await visible('.bottomnav')));
    }
    await size(1024, 768);
    const wide = await box(q('#summary'));
    check('from 1024px the progress column has its full width', wide && wide.w >= 360 && await fits() && await bar(), JSON.stringify(wide));
    await size(767, 1024);
    const one = await box(LIST), oneSum = await box(q('#summary'));
    check('one pixel under 768 it is a single column with the bottom bar', one && oneSum && oneSum.b <= one.t && (await visible('.bottomnav')) && await fits(), JSON.stringify({ one, oneSum }));
    await size(768, 1024);
    await ev(`location.hash = '#stats'`); await sleep(900);
    const cards = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#page-stats .stats-body > .card')].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right) }; }))`));
    check('Stats is two columns at 768px', cards.some(a => cards.some(b => a.t === b.t && a.l < b.l)) && cards.every(k => k.r <= 768) && await fits(), JSON.stringify(cards.slice(0, 6)));
    check('and no chart or table spills out of its card', await ev(`[...document.querySelectorAll('#page-stats .stats-body > .card')].filter(e => e.getClientRects().length).every(e => e.scrollWidth <= e.clientWidth + 1)`));
    await ev(`location.hash = '#home'`); await sleep(600);
    await size(820, 1180);
    await ev(`document.getElementById('topnav-new').click()`); await sleep(600);
    const dlg = await box(`document.querySelector('.modal:not(.hidden) .dialog')`), vw = await ev(`document.documentElement.clientWidth`), vh = await ev(`innerHeight`);
    check('a dialog is a centred card, not a sheet from the bottom', dlg && Math.abs((dlg.l + dlg.r) / 2 - vw / 2) <= 2 && dlg.t >= 16 && dlg.b <= vh - 16 && dlg.w <= 680 && !(await ev(`(() => { const h = document.querySelector('.modal:not(.hidden) .sheet-handle'); return !!h && h.getClientRects().length > 0; })()`)), JSON.stringify({ dlg, vw, vh }));
    await ev(`document.getElementById('habit-cancel').click()`); await sleep(300);
    noExceptions();
  });
};
