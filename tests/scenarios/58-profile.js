// Roadmap batch 9, track A: Profile's identity header and summary (81), settings in sections with search (82),
// and the help centre (90).
module.exports = (scenario, c) => {
  const { boot, ev, send, sleep, waitFor, signedIn, user, check, visible, noExceptions } = c;
  const day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now() - n * 864e5);
  const run = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(day(n)); return out; };
  const H = (name, o = {}) => ({ userId: 'u-test', name, category: 'health', frequency: 'daily', completedDates: [], createdAt: '2025-01-05T10:00:00Z', order: 1, ...o });
  const seed = (habits, profile = { xp: 300, streakShields: 2, frozenDates: [], shieldUsedAt: Date.now() }, extra = {}) =>
    signedIn({ habitly_confirm: null, ...extra, mock_fb_db: { habits, users: profile ? { 'u-test': profile } : {} } });
  const record = () => ({
    a: H('Read', { completedDates: run(1, 16) }),
    b: H('Run', { order: 2, completedDates: run(8, 12) }),
    c: H('<b>Old</b>', { order: 3, completedDates: run(40, 60), archivedAt: Date.now() - 39 * 864e5, archivedOn: day(39) }),
    d: H('Rest', { order: 4, pauses: [{ from: day(2) }] }),
  });
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  const text = sel => ev(`((document.querySelector(${JSON.stringify(sel)}) || {}).textContent || '').replace(/\\s+/g, ' ').trim()`);
  const profile = () => waitFor(`document.getElementById('page-profile').classList.contains('active') && document.getElementById('profile-name').textContent !== 'Loading'`);
  const fits = () => ev(`document.documentElement.scrollWidth <= innerWidth`);
  const inside = (sel, box) => ev(`(() => { const b = document.querySelector(${JSON.stringify(box)}).getBoundingClientRect(); return [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.getClientRects().length).every(e => { const r = e.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1; }); })()`);

  // ── 81: the identity header and the summary ──────────────
  scenario('profile: the header says who you are and the summary counts what you have done', async () => {
    await boot({ seed: seed(record()), hash: '#profile' }); await profile(); await sleep(500);
    check('the header has the name and the email', (await text('.profile-hero #profile-name')) === 'Test User' && (await text('.profile-hero #profile-email')) === 'test@example.com');
    check('with no picture, the initials stand in', (await visible('#profile-initials')) && (await text('#profile-initials')) === 'TU');
    check('member since, by month and year', (await text('.profile-hero #profile-since')) === 'Member since January 2026', await text('.profile-hero #profile-since'));
    check('level and rank', (await text('.profile-hero #s-level-rank')) === 'Level 3 · Steady', await text('.profile-hero #s-level-rank'));
    check('the picture is changed with a real button that has a name', await ev(`(() => { const b = document.getElementById('ava-upload-trigger'); return b.tagName === 'BUTTON' && !!b.getAttribute('aria-label') && !!document.getElementById('ava-upload-input'); })()`));

    check('five summary tiles', (await ev(`[...document.querySelectorAll('#profile-summary .ps-tile')].filter(e => e.getClientRects().length).length`)) === 5);
    check('active habits leave out archived and paused ones', (await text('#ps-active')) === '2' && /1 paused/.test(await text('#ps-active-sub')), `${await text('#ps-active')} / ${await text('#ps-active-sub')}`);
    check('best streak is the longest run any habit has had', (await text('#ps-best')) === '21', await text('#ps-best'));
    check('and names the habit, as text', /<b>Old<\/b>/.test(await text('#ps-best-sub')) && !(await ev(`!!document.querySelector('#profile-summary b')`)), await text('#ps-best-sub'));
    check('total check-ins count every completed day', (await text('#ps-checkins')) === '42', await text('#ps-checkins'));
    check('XP', (await text('#ps-xp')) === '300' && /150 to Level 4/.test(await text('#ps-xp-sub')), `${await text('#ps-xp')} / ${await text('#ps-xp-sub')}`);
    check('streak shields', (await text('#ps-shields')) === '2', await text('#ps-shields'));
    check('every tile has a label', await ev(`[...document.querySelectorAll('#profile-summary .ps-tile')].every(t => (t.querySelector('.ps-label') || {}).textContent.trim().length >= 2)`));

    await ev(`window.__mockRemote('users', 'u-test', { xp: 700, streakShields: 0 })`); await sleep(500);
    check('a change from another device shows without leaving the page', (await text('#ps-xp')) === '700' && (await text('#s-level-rank')) === 'Level 5 · Dedicated' && (await text('#ps-shields')) === '0', `${await text('#ps-xp')} / ${await text('#s-level-rank')} / ${await text('#ps-shields')}`);
    check('with no shield left, it says when the next one comes', /Recharges in \d+ days?/.test(await text('#s-streak-shields')), await text('#s-streak-shields'));

    await ev(`document.getElementById('open-level-profile').click()`); await sleep(400);
    check('the level opens the level page', await visible('#level-modal'));
    await ev(`document.getElementById('level-close').click()`); await sleep(300);
    check('achievements are counted', /^\d+ of 18$/.test(await text('#s-achievements')), await text('#s-achievements'));
    await ev(`document.getElementById('open-achievements').click()`); await sleep(400);
    check('and open the gallery', await visible('#achievements-modal'));
    await ev(`document.getElementById('achievements-close').click()`); await sleep(300);
    noExceptions();
  });

  scenario('profile: the header and summary fit every width, in both themes, and are easy to tap', async () => {
    const long = { displayName: 'Bartholomew Featherstonehaugh-Montgomery the Third', email: 'a.very.long.address.for.testing.the.layout@example-of-a-long-domain.com' };
    await boot({ seed: { ...seed(record()), mock_fb_user: user(long) }, hash: '#profile' }); await profile(); await sleep(400);
    const tall = sel => ev(`document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().height`);
    check('phone: the level and achievements openers are 44px targets', (await tall('#open-level-profile')) >= 44 && (await tall('#open-achievements')) >= 44, `${await tall('#open-level-profile')} / ${await tall('#open-achievements')}`);
    check('phone: so is the picture button', await ev(`(() => { const r = document.getElementById('ava-upload-trigger').getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })()`));
    for (const [w, h] of [[320, 640], [390, 844], [768, 900], [1280, 800]]) {
      await size(w, h); await sleep(300);
      check(`${w}px: no sideways scroll, and a long name and email stay inside the header`, (await fits()) && (await inside('.profile-hero *', '.profile-hero')) && (await inside('#profile-summary *', '#profile-summary')));
    }
    const cols = () => ev(`new Set([...document.querySelectorAll('#profile-summary .ps-tile')].map(t => Math.round(t.getBoundingClientRect().left))).size`);
    check('desktop: the five tiles sit in one line', (await cols()) === 5, await cols());
    await size(320, 640); await sleep(300);
    check('320px: they wrap instead of squeezing', (await cols()) <= 3 && (await ev(`[...document.querySelectorAll('#profile-summary .ps-tile')].every(t => t.getBoundingClientRect().width >= 100)`)), await cols());

    await boot({ seed: seed(record(), undefined, { theme: 'dark' }), hash: '#profile' }); await profile(); await sleep(400);
    // Contrast of the summary's small text against the card, worked out from the computed colours.
    const ratio = sel => ev(`(() => {
      const rgb = s => s.match(/[0-9.]+/g).slice(0, 3).map(Number);
      const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const e = document.querySelector(${JSON.stringify(sel)}), a = lum(rgb(getComputedStyle(e).color)), b = lum(rgb(getComputedStyle(document.getElementById('profile-summary')).backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); })()`);
    check('dark: the page is dark', (await ev(`document.body.getAttribute('data-theme')`)) === 'dark');
    for (const sel of ['#profile-summary .ps-label', '#ps-active-sub', '#ps-best', '.profile-hero #profile-since']) check(`dark: ${sel} is readable (4.5:1)`, (await ratio(sel)) >= 4.5, await ratio(sel));
    await boot({ seed: seed(record()), hash: '#profile' }); await profile(); await sleep(400);
    for (const sel of ['#profile-summary .ps-label', '#ps-active-sub', '#ps-best', '.profile-hero #profile-since']) check(`light: ${sel} is readable (4.5:1)`, (await ratio(sel)) >= 4.5, await ratio(sel));
    noExceptions();
  });

  scenario('profile: a brand new account shows zeros, not blanks or errors', async () => {
    await boot({ seed: seed({}, null), hash: '#profile' }); await profile(); await sleep(500);
    const got = [];
    for (const id of ['ps-active', 'ps-best', 'ps-checkins', 'ps-xp']) got.push(await text('#' + id));
    check('the tiles read 0', got.every(v => v === '0'), got.join());
    check('one shield, as every account starts with', (await text('#ps-shields')) === '1', await text('#ps-shields'));
    check('the best streak says how to start one', /No streak yet/.test(await text('#ps-best-sub')), await text('#ps-best-sub'));
    check('level 1', (await text('#s-level-rank')) === 'Level 1 · Starter');
    check('the streak tier is shown beside it', /Starter streak tier/.test(await text('#profile-badge-name')), await text('#profile-badge-name'));
    noExceptions();
  });
};
