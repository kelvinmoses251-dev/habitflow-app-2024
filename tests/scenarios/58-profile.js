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

  // ── 82: settings in sections, with search ────────────────
  const ORDER = ['appearance', 'reminders', 'habits', 'sound', 'region', 'accessibility', 'data', 'account', 'help'];
  const shownGroups = () => ev(`JSON.stringify([...document.querySelectorAll('#settings .settings-group')].filter(g => g.getClientRects().length).map(g => g.dataset.group))`).then(JSON.parse);
  const shownRows = () => ev(`JSON.stringify([...document.querySelectorAll('#settings .setting-row')].filter(r => r.getClientRects().length).map(r => r.querySelector('.setting-label').textContent.trim()))`).then(JSON.parse);
  const type = async q => { await ev(`(() => { const b = document.getElementById('settings-search'); b.focus(); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`); if (q) await send('Input.insertText', { text: q }); await sleep(250); };
  const press = async (k, vk) => { const base = { key: k, code: k, windowsVirtualKeyCode: vk }; await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await sleep(250); };

  scenario('settings: nine sections in order, the empty ones out of sight, every control still working', async () => {
    await boot({ seed: seed(record()), hash: '#profile' }); await profile(); await sleep(400);
    const all = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#settings .settings-group')].map(g => [g.dataset.group, g.firstElementChild.tagName, g.querySelectorAll('.setting-row').length]))`));
    check('nine sections, in the agreed order, each starting with an h3', all.map(g => g[0]).join() === ORDER.join() && all.every(g => g[1] === 'H3'), JSON.stringify(all));
    check('a section with no rows yet is hidden; the rest are shown', (await shownGroups()).join() === all.filter(g => g[2] > 0).map(g => g[0]).join() && (await shownGroups()).length >= 7, (await shownGroups()).join());
    check('headings go h1, h2, h3 without a gap', await ev(`(() => { const hs = [...document.querySelectorAll('#page-profile h1, #page-profile h2, #page-profile h3, #page-profile h4')].filter(h => h.getClientRects().length).map(h => Number(h.tagName[1])); return hs[0] === 1 && hs.every((n, i) => !i || n - hs[i - 1] <= 1); })()`));
    check('every section is labelled by its heading', await ev(`[...document.querySelectorAll('#settings .settings-group')].every(g => { const id = g.getAttribute('aria-labelledby'); return !!id && document.getElementById(id) === g.querySelector('h3'); })`));
    check('every row on show has a label, and the switches are named', await ev(`[...document.querySelectorAll('#settings .setting-row')].filter(r => r.getClientRects().length).every(r => r.querySelector('.setting-label').textContent.trim().length > 2 && [...r.querySelectorAll('input[type=checkbox]')].every(i => !!i.getAttribute('aria-label')))`));

    // The controls do what they did
    await ev(`document.getElementById('dark-mode-toggle').click()`); await sleep(300);
    check('Dark mode still switches the theme', (await ev(`document.body.getAttribute('data-theme')`)) === 'dark');
    await ev(`document.getElementById('dark-mode-toggle').click()`); await sleep(200);
    check('the sound theme row is hidden until sound is on', !(await visible('#sound-theme-row')));
    await ev(`document.getElementById('sound-toggle').click()`); await sleep(300);
    check('and appears when it is', await visible('#sound-theme-row'));
    await ev(`document.getElementById('sound-toggle').click()`); await sleep(200);
    await ev(`document.getElementById('open-archive-btn').click()`); await sleep(400);
    check('Archive opens', await visible('#archive-modal'));
    await ev(`document.getElementById('archive-close').click()`); await sleep(300);
    await ev(`document.getElementById('export-data-btn').click()`); await sleep(400);
    check('Export opens', await visible('#confirm-export-modal'));
    await ev(`document.getElementById('confirm-export-cancel').click()`); await sleep(300);
    await ev(`document.getElementById('shortcuts-open').click()`); await sleep(300);
    check('Keyboard shortcuts opens', await visible('#shortcuts-modal'));
    await ev(`document.getElementById('shortcuts-close').click()`); await sleep(300);
    check('the smart-sort switch that was never shown is still not shown', !(await visible('#smart-sort-toggle')));
    await ev(`document.getElementById('logout-btn').click()`);
    check('Sign out signs out', await waitFor(`!document.getElementById('auth-screen').classList.contains('hidden')`));
    noExceptions();
  });

  scenario('settings: search filters rows as you type, hides empty sections, and clears', async () => {
    await boot({ seed: seed(record()), hash: '#profile', mobile: false }); await profile(); await sleep(400);
    const before = { groups: await shownGroups(), rows: await shownRows() };
    check('the search box is above the sections and has a name', await ev(`(() => { const b = document.getElementById('settings-search'), g = document.querySelector('#settings .settings-group'); return !!b.getAttribute('aria-label') && b.getBoundingClientRect().bottom <= g.getBoundingClientRect().top; })()`));

    await type('recently del');
    check('typing filters by label', (await shownRows()).join() === 'Recently deleted' && (await shownGroups()).join() === 'habits', `${await shownRows()} / ${await shownGroups()}`);
    check('and says how many match, for a screen reader', /^1 setting matches$/.test(await text('#settings-count')), await text('#settings-count'));
    await type('summary of the day');
    check('by description', (await shownRows()).join() === 'Evening recap', (await shownRows()).join());
    await type('SOUND');
    check('a section name brings up its rows, whatever the case; a row the app has hidden stays hidden', (await shownGroups()).join() === 'sound' && (await shownRows()).includes('Vibration') && !(await shownRows()).includes('Sound theme'), (await shownRows()).join());
    await type('dark');
    check('one row can be used while filtered', (await shownRows()).join() === 'Dark mode');
    await ev(`document.getElementById('dark-mode-toggle').click()`); await sleep(250);
    check('and it works', (await ev(`document.body.getAttribute('data-theme')`)) === 'dark');
    await ev(`document.getElementById('dark-mode-toggle').click()`); await sleep(250);

    await type('<img src=x onerror=window.__pwned=1>');
    check('nothing found: it says so, with what was typed as text', (await visible('#settings-none')) && /No settings match/.test(await text('#settings-none')) && (await text('#settings-none-query')) === '<img src=x onerror=window.__pwned=1>' && !(await ev(`!!document.querySelector('#settings-none img') || !!window.__pwned`)), await text('#settings-none'));
    check('and every section is hidden', (await shownGroups()).length === 0);
    await ev(`document.getElementById('settings-clear').click()`); await sleep(250);
    check('Clear search brings everything back and returns to the box', (await shownRows()).join() === before.rows.join() && (await shownGroups()).join() === before.groups.join() && !(await visible('#settings-none')) && (await ev(`document.activeElement.id`)) === 'settings-search');

    await type('archive');
    check('filtered again', (await shownRows()).join() === 'Archive', (await shownRows()).join());
    await press('Escape', 27);
    check('Escape clears it', (await ev(`document.getElementById('settings-search').value`)) === '' && (await shownRows()).join() === before.rows.join());
    check('and the page is still Profile, with nothing else closed or opened', (await ev(`location.hash`)) === '#profile' && !(await ev(`!!document.querySelector('.modal:not(.hidden)')`)));

    // A row another part of the app adds later is searched too, with no extra wiring
    await ev(`(() => { const g = document.querySelector('#settings [data-group="region"]'); const r = document.createElement('div'); r.className = 'setting-row'; r.innerHTML = '<div class="setting-left"><span class="setting-text"><span class="setting-label">First day of the week</span><span class="setting-desc">Monday, Sunday or Saturday</span></span></div>'; g.appendChild(r); })()`);
    await ev(`location.hash = '#home'`); await sleep(300); await ev(`location.hash = '#profile'`); await sleep(400);
    check('a section that gains a row shows itself, in its place', (await shownGroups()).includes('region') && (await shownGroups()).indexOf('region') === (await shownGroups()).indexOf('sound') + 1, (await shownGroups()).join());
    await type('saturday');
    check('and the new row is found by search', (await shownRows()).join() === 'First day of the week');
    await type('');
    await ev(`document.getElementById('settings-search').blur()`);
    noExceptions();
  });

  scenario('settings: the sections fit every width, are easy to tap, and can be reached from search', async () => {
    await boot({ seed: seed(record()), hash: '#profile' }); await profile(); await sleep(400);
    const small = await ev(`JSON.stringify([...document.querySelectorAll('#settings button, #settings a, #settings input[type=search]')].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return [e.id || e.textContent.trim().slice(0, 20), Math.round(r.height)]; }).filter(x => x[1] < 44))`);
    check('phone: every button, link and field in settings is at least 44px tall', small === '[]', small);
    check('phone: a switch is a 44px target', await ev(`(() => { const e = document.getElementById('haptics-toggle'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2 + 21); return !!t && (t === e || t.closest('.toggle') === e.closest('.toggle')); })()`));
    for (const [w, h] of [[320, 640], [390, 844], [768, 900], [1280, 800]]) {
      await size(w, h); await sleep(300);
      check(`${w}px: no sideways scroll, and every row stays inside its section`, (await fits()) && (await inside('#settings .setting-row, #settings .setting-row *', '#settings')));
    }
    await type('zzzz'); await size(320, 640); await sleep(250);
    check('320px: the nothing-found message fits too', (await fits()) && (await inside('#settings-none *', '#settings')));
    await type('');

    await boot({ seed: seed(record()), mobile: false }); await waitFor(`!!document.querySelector('#page-home .habit-item')`);
    await ev(`document.getElementById('palette-open').click()`);
    await waitFor(`!document.getElementById('palette').classList.contains('hidden') && document.activeElement === document.getElementById('palette-input')`, 8000);
    await send('Input.insertText', { text: 'vibration' }); await sleep(500);
    check('search (Ctrl K) offers the section a setting is in', /Sound and vibration/.test(await text('#palette-list')), await text('#palette-list'));
    check('but not a section that is empty', !(await ev(`[...document.querySelectorAll('#palette-list [role=option]')].some(o => /^settings:(region|accessibility)$/.test(o.dataset.id))`)));
    await ev(`[...document.querySelectorAll('#palette-list [role=option]')].find(o => o.dataset.id === 'settings:sound').click()`); await sleep(700);
    check('choosing it opens Profile at that section', (await ev(`location.hash`)) === '#profile' && await ev(`(() => { const g = document.querySelector('#settings [data-group="sound"]'), r = g.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight && document.activeElement === g.querySelector('h3'); })()`));
    noExceptions();
  });

  // ── 90: the help centre ──────────────────────────────────
  const guides = () => ev(`JSON.stringify([...document.querySelectorAll('#help-list .help-guide')].map(g => g.dataset.id))`).then(JSON.parse);
  const helpOpen = () => waitFor(`!document.getElementById('help-modal').classList.contains('hidden') && document.querySelectorAll('#help-list .help-guide').length > 0`, 8000);
  const typeHelp = async q => { await ev(`(() => { const b = document.getElementById('help-search'); b.focus(); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`); if (q) await send('Input.insertText', { text: q }); await sleep(250); };

  scenario('help: the help centre opens from Profile, lists the guides, and each one opens to its text', async () => {
    await boot({ seed: seed(record()), hash: '#profile' }); await profile(); await sleep(400);
    check('the Help section has a Help centre row', (await visible('#settings [data-group="help"] #open-help')) && /Help centre/.test(await text('#settings [data-group="help"]')));
    await ev(`document.getElementById('open-help').focus(); document.getElementById('open-help').click()`);
    check('it opens', await helpOpen());
    check('as a dialog with a title, a handle and a way out', await ev(`(() => { const m = document.getElementById('help-modal'); return m.getAttribute('role') === 'dialog' && m.getAttribute('aria-modal') === 'true' && !!document.getElementById(m.getAttribute('aria-labelledby')) && !!m.querySelector('.dialog > .sheet-handle') && !!m.querySelector('[data-dismiss]'); })()`));
    const ids = await guides();
    check('at least twelve guides', ids.length >= 12, ids.length);
    check('covering what the roadmap asks for', ['add', 'schedule', 'streaks', 'shields', 'reminders', 'offline', 'install', 'export', 'delete-account', 'shortcuts'].every(i => ids.includes(i)), ids.join());
    check('every guide is a heading with a button, closed to begin with', await ev(`[...document.querySelectorAll('#help-list .help-guide')].every(g => { const b = g.querySelector('h3 > button'), a = g.querySelector('.help-a'); return !!b && b.getAttribute('aria-expanded') === 'false' && b.getAttribute('aria-controls') === a.id && a.hidden && a.getClientRects().length === 0; })`));
    await ev(`document.querySelector('#help-list [data-id="shields"] button').click()`); await sleep(250);
    check('pressing one shows its text', (await visible('#help-a-shields')) && /seven days later/.test(await text('#help-a-shields')) && (await ev(`document.getElementById('help-q-shields').getAttribute('aria-expanded')`)) === 'true');
    check('the others stay closed', (await ev(`[...document.querySelectorAll('#help-list .help-a')].filter(a => !a.hidden).length`)) === 1);
    await ev(`document.querySelector('#help-list [data-id="shields"] button').click()`); await sleep(200);
    check('pressing again closes it', !(await visible('#help-a-shields')));
    check('the guides are text, with no emoji', await ev(`!document.querySelector('#help-list .help-a *:not(p)') && !/\\p{Extended_Pictographic}/u.test(document.getElementById('help-list').textContent)`));
    const mail = await ev(`document.getElementById('help-contact').getAttribute('href')`);
    check('Contact us writes to the one published address', /^mailto:info\.habitly@gmail\.com(\?subject=[A-Za-z0-9%]+)?$/.test(mail) && /Contact us/.test(await text('#help-contact')), mail);
    check('and nothing about the person is in the link', !/test%40example|Test|u-test/.test(mail));
    await press('Escape', 27);
    check('Escape closes it', !(await visible('#help-modal')));
    check('and focus goes back to where it was opened from', (await ev(`document.activeElement.id`)) === 'open-help');
    noExceptions();
  });

  scenario('help: guides are searched by title and by text, and help is reached from search', async () => {
    await boot({ seed: seed(record()), hash: '#profile', mobile: false }); await profile(); await sleep(400);
    await ev(`document.getElementById('open-help').click()`); await helpOpen(); await sleep(300);
    check('the search field has the cursor and a name', (await ev(`document.activeElement.id`)) === 'help-search' && !!(await ev(`document.getElementById('help-search').getAttribute('aria-label')`)));
    const all = (await guides()).length;
    await typeHelp('streak');
    check('a word in a title brings that guide first', (await guides())[0] === 'streaks' && (await guides()).length < all, (await guides()).join());
    await typeHelp('seven days later');
    check('words found only in the text find the guide, and a single answer is opened', (await guides()).join() === 'shields' && (await visible('#help-a-shields')), (await guides()).join());
    check('how many matched is said for a screen reader', (await text('#help-count')) === '1 guide matches', await text('#help-count'));
    await typeHelp('<b>zzzz</b>');
    check('nothing found says so, and still offers the way to write to us', (await guides()).length === 0 && (await visible('#help-none')) && /No guides match/.test(await text('#help-none')) && (await visible('#help-contact')) && !(await ev(`!!document.querySelector('#help-modal b')`)));
    await ev(`document.getElementById('help-clear').click()`); await sleep(250);
    check('Clear brings every guide back', (await guides()).length === all && !(await visible('#help-none')));
    await typeHelp('export');
    await press('Escape', 27);
    check('Escape first empties the search', (await visible('#help-modal')) && (await ev(`document.getElementById('help-search').value`)) === '' && (await guides()).length === all);
    await press('Escape', 27);
    check('and then closes Help', !(await visible('#help-modal')));
    check('nothing typed into Help reaches analytics', !/streak|seven|zzzz/.test(await ev(`JSON.stringify(window.__mockEvents || [])`)));

    // From settings search: the Help centre row is found, and a search that finds no setting offers the guides
    await type('guides');
    check('settings search finds the Help centre', (await shownRows()).join() === 'Help centre', (await shownRows()).join());
    await type('shield');
    check('a search that matches no setting offers to search the guides', (await visible('#settings-none')) && (await visible('#settings-help')));
    await ev(`document.getElementById('settings-help').click()`); await helpOpen(); await sleep(300);
    check('which opens Help already searched for it', (await ev(`document.getElementById('help-search').value`)) === 'shield' && (await guides()).includes('shields'), (await guides()).join());
    await ev(`document.getElementById('help-close').click()`); await sleep(300);
    await type('');

    // From search (Ctrl K)
    await ev(`document.getElementById('settings-search').blur()`);
    await ev(`document.getElementById('palette-open').click()`);
    await waitFor(`!document.getElementById('palette').classList.contains('hidden') && document.activeElement === document.getElementById('palette-input')`, 8000);
    await send('Input.insertText', { text: 'help' }); await sleep(500);
    const opts = () => ev(`JSON.stringify([...document.querySelectorAll('#palette-list [role=option]')].map(o => o.dataset.id))`).then(JSON.parse);
    check('search offers the Help centre', (await opts()).includes('help'), (await opts()).join(' '));
    await ev(`(() => { const b = document.getElementById('palette-input'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await send('Input.insertText', { text: 'fill in a missed' }); await sleep(500);
    check('and each guide by its title', (await opts())[0] === 'guide:fill-in', (await opts()).join(' '));
    await ev(`document.querySelector('#palette-list [data-id="guide:fill-in"]').click()`);
    check('choosing a guide opens Help', await helpOpen());
    await sleep(300);
    check('with that guide open and in view', (await visible('#help-a-fill-in')) && await ev(`(() => { const r = document.querySelector('#help-list [data-id="fill-in"]').getBoundingClientRect(), d = document.querySelector('#help-modal .dialog').getBoundingClientRect(); return r.top >= d.top - 1 && r.top < d.bottom; })()`));
    await ev(`document.getElementById('help-close').click()`); await sleep(300);
    noExceptions();
  });

  scenario('help: it fits a small phone, is easy to tap, works in the dark, and its code is fetched only when wanted', async () => {
    await boot({ seed: seed(record(), undefined, { theme: 'dark' }), hash: '#profile', warm: false }); await profile(); await sleep(600);
    const fetched = () => ev(`performance.getEntriesByType('resource').some(r => /\\/help\\.js/.test(r.name))`);
    check('help.js is not fetched at start', !(await fetched()));
    await ev(`document.getElementById('open-help').click()`);
    check('opening Help fetches it and shows the guides', (await helpOpen()) && (await fetched()));
    check('the service worker keeps it for offline use with the rest of the version', await ev(`fetch('/firebase-messaging-sw.js').then(r => r.text()).then(t => /ON_DEMAND = \\[[^\\]]*'\\/help\\.js\\?v=1'/.test(t))`));
    const small = await ev(`JSON.stringify([...document.querySelectorAll('#help-modal button, #help-modal a, #help-modal input')].filter(e => e.getClientRects().length).map(e => [e.id || e.textContent.trim().slice(0, 20), Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44))`);
    check('phone: every guide, the search field, the contact link and Close are 44px targets', small === '[]', small);
    await ev(`document.querySelector('#help-list [data-id="offline"] button').click()`); await sleep(250);
    const ratio = sel => ev(`(() => {
      const rgb = s => s.match(/[0-9.]+/g).slice(0, 3).map(Number);
      const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const e = document.querySelector(${JSON.stringify(sel)}), a = lum(rgb(getComputedStyle(e).color)), b = lum(rgb(getComputedStyle(document.querySelector('#help-modal .dialog')).backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); })()`);
    for (const sel of ['#help-a-offline p', '#help-q-offline', '#help-contact']) check(`dark: ${sel} is readable (4.5:1)`, (await ratio(sel)) >= 4.5, await ratio(sel));
    for (const [w, h] of [[320, 568], [390, 844]]) {
      await size(w, h); await sleep(300);
      check(`${w}px: Help fits the screen with an open guide`, (await fits()) && (await inside('#help-modal .dialog *', '#help-modal .dialog')) && await ev(`document.querySelector('#help-modal .dialog').getBoundingClientRect().bottom <= innerHeight + 1`));
    }
    await ev(`document.getElementById('help-close').click()`); await sleep(300);
    await size(1280, 800); await sleep(200);
    await ev(`document.getElementById('open-help').click()`); await helpOpen(); await sleep(300);
    check('desktop: it is a centred dialog, no wider than the screen', (await fits()) && await ev(`(() => { const r = document.querySelector('#help-modal .dialog').getBoundingClientRect(); return r.width <= 720 && Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 4; })()`));
    await ev(`document.getElementById('help-close').click()`); await sleep(300);
    noExceptions();
  });

  scenario('help: when its code cannot be fetched it says so, and works on the next try', async () => {
    await boot({ seed: seed(record()), hash: '#profile', warm: false }); await profile(); await sleep(500);
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await ev(`document.getElementById('open-help').click()`);
    check('offline before Help was ever opened: a plain message, no dead dialog', (await waitFor(`/Could not load help/.test(document.getElementById('toast-container').textContent)`, 8000)) && !(await visible('#help-modal')));
    await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await ev(`document.getElementById('open-help').click()`);
    check('back online, it opens', await helpOpen());
    await ev(`document.getElementById('help-close').click()`); await sleep(300);
  });
};
