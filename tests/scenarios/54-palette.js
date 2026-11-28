// The command palette, search and keyboard shortcuts (roadmap batch 8).
module.exports = (scenario, c) => {
  const { boot, ev, send, sleep, waitFor, signedIn, check, visible, noExceptions } = c;
  const day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now() - n * 864e5);
  const H = (name, o = {}) => ({ userId: 'u-test', name, category: 'health', frequency: 'daily', completedDates: [], createdAt: '2025-01-05T10:00:00Z', order: 1, ...o });
  const seed = (habits, extra = {}) => signedIn({ habitly_confirm: null, ...extra, mock_fb_db: { habits, users: { 'u-test': { xp: 300, streakShields: 0, frozenDates: [], shieldUsedAt: Date.now() } } } });
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  const text = sel => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
  const rows = () => waitFor(`!!document.querySelector('#page-home .habit-item')`);
  const key = async (k, opts = {}) => { const base = { key: k, code: opts.code || (k.length === 1 ? 'Key' + k.toUpperCase() : k), windowsVirtualKeyCode: opts.vk || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0), modifiers: opts.mod || 0 }; await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(opts.text ? { text: opts.text } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await sleep(opts.wait || 250); };
  const typeIn = async s => { await send('Input.insertText', { text: s }); await sleep(300); };
  const openPalette = async () => { await key('k', { mod: 2 }); await waitFor(`!document.getElementById('palette').classList.contains('hidden')`, 4000); await sleep(200); };
  const options = () => ev(`JSON.stringify([...document.querySelectorAll('#palette-list [role="option"]')].map(o => o.dataset.id))`).then(JSON.parse);
  const active = () => ev(`(document.querySelector('#palette-list [role="option"][aria-selected="true"]') || { dataset: {} }).dataset.id || ''`);
  const three = () => ({
    a: H('Read 10 pages', { completedDates: [day(1)], journals: [{ date: new Date(Date.now() - 2 * 864e5).toISOString(), text: 'My knee felt fine after the long run.' }] }),
    b: H('Run <b>far</b>', { order: 2, cue: 'After work' }),
    w: H('Call home', { order: 3, frequency: 'weekly' }),
  });

  // ── 71: a command palette ────────────────────────────────
  scenario('palette: Ctrl+K opens it, typing narrows it, Enter does it', async () => {
    await boot({ seed: seed(three()), mobile: false }); await rows();
    await openPalette();
    check('Ctrl+K opens the palette with the cursor in its box', (await visible('#palette')) && (await ev(`document.activeElement.id`)) === 'palette-input');
    check('it is a dialog with a combobox and a list of options', await ev(`(() => { const p = document.getElementById('palette'), i = document.getElementById('palette-input'), l = document.getElementById('palette-list'); return p.getAttribute('role') === 'dialog' && i.getAttribute('role') === 'combobox' && i.getAttribute('aria-controls') === 'palette-list' && l.getAttribute('role') === 'listbox' && !!p.querySelector('.dialog > .sheet-handle') && !!p.querySelector('[data-dismiss]'); })()`));
    const all = await options();
    check('before typing it offers the places, the actions and each habit', ['go:stats', 'new', 'theme', 'open:a', 'open:b', 'done:a'].every(i => all.includes(i)), all.join(' '));
    check('the first option is ready to choose, and the box says which', (await active()) === all[0] && (await ev(`document.getElementById('palette-input').getAttribute('aria-activedescendant')`)) === await ev(`document.querySelector('#palette-list [aria-selected="true"]').id`));
    await typeIn('stat');
    check('typing narrows the list, best match first', (await options())[0] === 'go:stats' && (await options()).length < all.length, (await options()).join(' '));
    await key('Enter', { code: 'Enter', vk: 13, text: '\r' });
    check('Enter goes there and closes the palette', (await ev(`location.hash`)) === '#stats' && !(await visible('#palette')));
    await openPalette(); await typeIn('zzzz');
    check('nothing found says so', (await options()).length === 0 && /Nothing matches/.test(await text('#palette-empty')) && (await visible('#palette-empty')));
    await key('Escape', { code: 'Escape', vk: 27 });
    check('Escape closes it', !(await visible('#palette')));
    await openPalette();
    check('it opens empty again', (await ev(`document.getElementById('palette-input').value`)) === '');
    await key('ArrowDown', { code: 'ArrowDown', vk: 40 }); await key('ArrowDown', { code: 'ArrowDown', vk: 40 });
    check('Down moves the choice', (await active()) === all[2], await active());
    await key('ArrowUp', { code: 'ArrowUp', vk: 38 });
    check('Up moves it back', (await active()) === all[1]);
    await key('Escape', { code: 'Escape', vk: 27 });
    noExceptions();
  });

  scenario('palette: it opens a habit, completes one, and never shows a name as markup', async () => {
    await boot({ seed: seed(three()), mobile: false }); await rows();
    await openPalette(); await typeIn('run');
    check('a habit is found by name, shown as text', (await options()).includes('open:b') && /Run <b>far<\/b>/.test(await text('#palette-list')) && !(await ev(`!!document.querySelector('#palette-list b')`)));
    await ev(`document.querySelector('#palette-list [data-id="open:b"]').click()`); await sleep(500);
    check('choosing it opens that habit\'s page', (await ev(`location.hash`)) === '#habit/b' && !(await visible('#palette')));
    await openPalette(); await typeIn('done read');
    check('"Complete today" offers a habit that is still open', (await options())[0] === 'done:a', (await options()).join(' '));
    await key('Enter', { code: 'Enter', vk: 13, text: '\r' }); await sleep(1200);
    check('and choosing it completes that habit, and only that one', await ev(`__mockDB.habits.a.completedDates.includes(${JSON.stringify(day(0))}) && !__mockDB.habits.b.completedDates.length`), await ev(`JSON.stringify(__mockDB.habits.a.completedDates)`));
    await openPalette();
    check('once done it is no longer offered for completing', !(await options()).includes('done:a'));
    await key('Escape', { code: 'Escape', vk: 27 });
    await ev(`document.getElementById('palette-open').click()`); await sleep(500);
    check('a button in the top bar opens it too, named for screen readers', (await visible('#palette')) && /search/i.test(await ev(`document.getElementById('palette-open').getAttribute('aria-label')`)));
    noExceptions();
  });

  scenario('palette: it stays out of the way of typing, and fits a phone', async () => {
    await boot({ seed: seed(three()) }); await rows();
    await ev(`document.getElementById('habit-search') && document.getElementById('habit-search').focus()`);
    await key('k', { mod: 2 });
    check('Ctrl+K works from inside a field too (it is not a letter being typed)', await waitFor(`!document.getElementById('palette').classList.contains('hidden')`, 4000));
    await key('Escape', { code: 'Escape', vk: 27 });
    await size(320, 640); await sleep(300);
    await ev(`document.getElementById('palette-open').click()`); await sleep(500);
    check('on a 320px phone it fits, and each result is thumb-sized', (await ev(`document.documentElement.scrollWidth <= innerWidth`)) && await ev(`[...document.querySelectorAll('#palette-list [role="option"]')].slice(0, 6).every(o => o.getBoundingClientRect().height >= 44)`));
    check('the search button does not push the first habit down', await ev(`document.getElementById('palette-open').getBoundingClientRect().height <= 56`));
    noExceptions();
  });
  // ── 75: search across habits and notes ───────────────────
  scenario('search: notes and cues are found from the same box, and open where they live', async () => {
    await boot({ seed: seed(three()), mobile: false }); await rows();
    await openPalette(); await typeIn('knee');
    const found = await options();
    check('a note is found by a word in it', found.length === 1 && found[0].startsWith('note:a:'), found.join(' '));
    check('under a Notes heading, with the habit and the date beside it', /Notes/.test(await text('#palette-list .palette-group')) && /Read 10 pages/.test(await text('#palette-list .palette-sub')), await text('#palette-list'));
    check('the matching word is marked, and the note is shown as text', (await ev(`[...document.querySelectorAll('#palette-list mark')].map(m => m.textContent).join()`)) === 'knee' && /My knee felt fine/.test(await text('#palette-list .palette-title')));
    await key('Enter', { code: 'Enter', vk: 13, text: '\r' }); await sleep(900);
    check('choosing it opens that habit\'s page', (await ev(`location.hash`)) === '#habit/a');
    check('with its notes searched for the same word, so the note is on screen', (await ev(`document.getElementById('notes-search').value`)) === 'knee' && await ev(`(() => { const n = document.querySelector('#details-journal-list .journal-entry'); if (!n) return false; const r = n.getBoundingClientRect(); return /knee/.test(n.textContent) && r.top >= 0 && r.bottom <= innerHeight; })()`));
    await openPalette(); await typeIn('after work');
    check('a habit is found by its cue', (await options()).join() === 'open:b' && /Cue: After work/.test(await text('#palette-list .palette-sub')), (await options()).join(' '));
    await key('Escape', { code: 'Escape', vk: 27 });
    await openPalette(); await typeIn('k');
    check('one letter does not search notes (too many would match)', !(await options()).some(i => i.startsWith('note:')));
    check('nothing typed into the box ever reaches analytics', !(await ev(`JSON.stringify(window.__mockEvents || [])`)).includes('knee'));
    noExceptions();
  });
  // ── 72: keyboard shortcuts, with a cheat sheet on "?" ────
  scenario('shortcuts: ? lists them, g goes places, j and k walk the habits', async () => {
    await boot({ seed: seed(three()), mobile: false }); await rows(); await sleep(300);
    await key('?', { code: 'Slash', vk: 191, mod: 8, text: '?' });
    check('? opens the list of shortcuts', (await visible('#shortcuts-modal')) && /Keyboard shortcuts/.test(await text('#shortcuts-title')));
    const listed = await ev(`[...document.querySelectorAll('#shortcuts-list .sc-row')].length`);
    check('every shortcut is listed with its keys and what it does', listed >= 10 && await ev(`[...document.querySelectorAll('#shortcuts-list .sc-row')].every(r => r.querySelector('kbd') && r.querySelector('.sc-does').textContent.trim().length > 3)`), String(listed));
    check('the dialog has a handle and a way out', await ev(`!!document.querySelector('#shortcuts-modal .dialog > .sheet-handle') && !!document.querySelector('#shortcuts-modal [data-dismiss]')`));
    await key('g'); await key('s');
    check('with a dialog open, keys do not act behind it', (await ev(`location.hash`)) !== '#stats' && (await visible('#shortcuts-modal')));
    await key('Escape', { code: 'Escape', vk: 27 });
    check('Escape closes it', !(await visible('#shortcuts-modal')));
    await key('g'); await key('s');
    check('g then s goes to Stats', (await ev(`location.hash`)) === '#stats');
    await key('g'); await key('p');
    check('g then p goes to Profile', (await ev(`location.hash`)) === '#profile');
    await key('g'); await key('h'); await sleep(300);
    check('g then h goes Home', (await ev(`location.hash`)) === '#home');
    await key('j');
    check('j puts the focus on the first habit', (await ev(`(document.activeElement.closest('.habit-item') || { dataset: {} }).dataset.id`)) === 'a' && (await ev(`document.activeElement.classList.contains('habit-check')`)));
    await key('j');
    check('j again moves to the next', (await ev(`(document.activeElement.closest('.habit-item') || { dataset: {} }).dataset.id`)) === 'b');
    await key('k');
    check('k moves back', (await ev(`(document.activeElement.closest('.habit-item') || { dataset: {} }).dataset.id`)) === 'a');
    await key('e'); await sleep(500);
    check('e opens the habit in focus for editing', (await visible('#habit-sheet')) && (await ev(`document.getElementById('habit-input').value`)) === 'Read 10 pages');
    await typeIn('gs');
    check('typing in a field is just typing', (await ev(`location.hash`)) === '#home' && /gs/.test(await ev(`document.getElementById('habit-input').value`)));
    await ev(`document.getElementById('habit-cancel').click()`); await sleep(400);
    await key('/', { code: 'Slash', vk: 191, text: '/' });
    check('/ opens search', await waitFor(`!document.getElementById('palette').classList.contains('hidden')`, 4000));
    check('and the slash is not typed into it', (await ev(`document.getElementById('palette-input').value`)) === '');
    await typeIn('shortcut');
    check('the list of shortcuts can be found from search', (await options()).includes('shortcuts'));
    await key('Escape', { code: 'Escape', vk: 27 });
    await key('n'); await sleep(500);
    check('n still starts a new habit', await visible('#habit-sheet'));
    noExceptions();
  });
};
