// Roadmap batch 9, track B: how the app looks (item 83), regional settings (item 87) and the second accessibility
// pass (item 88).
module.exports = (scenario, c) => {
  const { boot, ev, send, sleep, waitFor, signedIn, check, visible, noExceptions } = c;
  const day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now() - n * 864e5);
  const run = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(day(n)); return out; };
  const H = (name, o = {}) => ({ userId: 'u-test', name, category: 'health', frequency: 'daily', completedDates: [], createdAt: '2025-01-05T10:00:00Z', order: 1, ...o });
  const two = () => ({ a: H('Read', { completedDates: run(1, 16) }), b: H('Run', { order: 2, completedDates: run(8, 12) }) });
  const seed = (extra = {}, habits = two(), profile = {}) => signedIn({ habitly_confirm: null, mock_fb_db: { habits, users: { 'u-test': { xp: 300, streakShields: 0, frozenDates: [], shieldUsedAt: Date.now(), ...profile } } }, ...extra });
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  const text = sel => ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
  const rows = () => waitFor(`!!document.querySelector('#page-home .habit-item')`);
  const go = async (page, wait = 500) => { await ev(`location.hash = '#${page}'`); await sleep(wait); };
  const attr = name => ev(`document.documentElement.getAttribute(${JSON.stringify(name)})`);
  const stored = key => ev(`localStorage.getItem(${JSON.stringify(key)})`);
  const pick = async (name, value) => { await ev(`document.querySelector('#page-profile input[name="${name}"][value="${value}"]').click()`); await sleep(250); };
  const picked = name => ev(`(document.querySelector('#page-profile input[name="${name}"]:checked') || {}).value || ''`);
  const fits = () => ev(`document.documentElement.scrollWidth <= innerWidth`);
  // The colour a token resolves to where the app uses it (the body), as "rgb(r, g, b)"
  const tokenColours = names => ev(`JSON.stringify(Object.fromEntries(${JSON.stringify(names)}.map(n => { const d = document.createElement('i'); d.style.color = 'var(' + n + ')'; document.body.appendChild(d); const col = getComputedStyle(d).color; d.remove(); return [n, col]; })))`).then(JSON.parse);
  const lum = col => { const [r, g, b] = col.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const setTheme = dark => ev(`[document.documentElement, document.body].forEach(el => ${dark} ? el.setAttribute('data-theme', 'dark') : el.removeAttribute('data-theme'))`);
  const ACCENTS = ['indigo', 'blue', 'teal', 'green', 'copper', 'rose'];

  // ── Item 83: accent, density, text size ────────────────────
  scenario('personal: an untouched device looks as it always did, and the three choices sit in Appearance', async () => {
    await boot({ seed: seed() }); await rows();
    check('no accent, density or text size is set', (await attr('data-accent')) === null && (await attr('data-density')) === null && (await attr('data-text')) === null);
    check('the page text is still 16px at its root', (await ev(`getComputedStyle(document.documentElement).fontSize`)) === '16px');
    await go('profile');
    check('Appearance is a settings group inside the Settings card, straight after its last row', await ev(`(() => { const s = document.querySelector('#page-profile section.settings-group[data-group="appearance"]'); return !!s && !!s.closest('.card') && /Settings/.test(s.closest('.card').querySelector('.card-title').textContent) && s.previousElementSibling.matches('.setting-row, .settings-group') && !!s.querySelector('h3'); })()`));
    check('it has a row each for accent, density and text size', await ev(`['accent', 'density', 'text'].every(n => { const r = document.querySelector('.settings-group[data-group="appearance"] input[name="' + n + '"]'); return !!r && !!r.closest('.setting-row') && !!r.closest('.setting-row').querySelector('.setting-label'); })`));
    check('each is a named group of radio buttons, every choice with a name', await ev(`['accent', 'density', 'text'].every(n => { const g = document.querySelector('input[name="' + n + '"]').closest('[role="radiogroup"]'); return !!g && !!document.getElementById(g.getAttribute('aria-labelledby')) && [...g.querySelectorAll('input')].every(i => i.closest('label').textContent.trim().length > 2); })`));
    check('the defaults are shown as chosen', (await picked('accent')) === 'indigo' && (await picked('density')) === 'comfortable' && (await picked('text')) === 'default');
    check('six accents, two densities, four text sizes', await ev(`[['accent', 6], ['density', 2], ['text', 4]].every(([n, k]) => document.querySelectorAll('#page-profile input[name="' + n + '"]').length === k)`));
    for (const w of [390, 320]) {
      await size(w, 800); await sleep(250);
      const small = await ev(`[...document.querySelectorAll('.settings-group[data-group="appearance"] label:has(input)')].map(l => l.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length`);
      check(`${w}px: every choice is a 44px target and the page does not scroll sideways`, small === 0 && await fits(), small);
    }
    noExceptions();
  });

  scenario('personal: an accent colour is applied at once, kept on this device, and there before first paint', async () => {
    await boot({ seed: seed() }); await rows(); await go('profile');
    const before = (await tokenColours(['--primary']))['--primary'];
    await pick('accent', 'teal');
    check('choosing Teal marks the page', (await attr('data-accent')) === 'teal');
    check('and is kept on this device', (await stored('habitly_accent')) === 'teal');
    const after = (await tokenColours(['--primary']))['--primary'];
    check('the accent really changes colour', after !== before && (() => { const [r, g, b] = after.match(/\d+/g).map(Number); return g > r && b > r; })(), `${before} -> ${after}`);
    check('buttons, toggles and links follow it', await ev(`(() => { const p = document.createElement('i'); p.style.color = 'var(--primary)'; document.body.appendChild(p); const col = getComputedStyle(p).color; p.remove(); const track = document.querySelector('#haptics-toggle + .toggle-track'); return getComputedStyle(track).backgroundColor === col; })()`));
    check('nothing about it is sent to the account', !/accent|teal/.test(await ev(`JSON.stringify(JSON.parse(localStorage.getItem('mock_fb_db')).users)`)));
    await ev(`location.reload()`); await sleep(1500); await rows();
    check('after a reload it is still Teal', (await attr('data-accent')) === 'teal');
    await go('profile');
    check('and Profile shows Teal as chosen', (await picked('accent')) === 'teal');
    await pick('accent', 'indigo');
    check('going back to Indigo removes the mark and the saved value', (await attr('data-accent')) === null && (await stored('habitly_accent')) === null);
    // Before first paint: the attribute must already be there when the first element of <body> is parsed
    await boot({ seed: seed({ habitly_accent: 'rose', habitly_density: 'compact', habitly_text: 'large' }), initScript: `new MutationObserver((_, o) => { if (document.body) { window.__lookAtBody = ['data-accent', 'data-density', 'data-text'].map(a => document.documentElement.getAttribute(a)).join(','); o.disconnect(); } }).observe(document, { childList: true, subtree: true });` });
    await rows();
    check('saved choices are on the page before the body is drawn', (await ev(`window.__lookAtBody`)) === 'rose,compact,large', await ev(`window.__lookAtBody`));
    noExceptions();
  });

  scenario('personal: all six accents are readable in light and dark, as the browser computes them', async () => {
    await boot({ seed: seed() }); await rows();
    for (const dark of [false, true]) {
      await setTheme(dark);
      for (const a of ACCENTS) {
        await ev(`document.documentElement.${a === 'indigo' ? `removeAttribute('data-accent')` : `setAttribute('data-accent', '${a}')`}`);
        const v = await tokenColours(['--primary', '--primary-hover', '--on-primary', '--primary-ink', '--primary-soft', '--bg', '--surface', '--heat-1', '--heat-4']);
        const worst = { fill: ratio(v['--on-primary'], v['--primary']), page: ratio(v['--primary'], v['--bg']), ink: ratio(v['--primary-ink'], v['--surface']), soft: ratio(v['--primary-ink'], v['--primary-soft']) };
        check(`${a}, ${dark ? 'dark' : 'light'}: text on the fill ${worst.fill.toFixed(1)}, fill on the page ${worst.page.toFixed(1)}, accent text ${worst.ink.toFixed(1)} and ${worst.soft.toFixed(1)}`, worst.fill >= 4.5 && worst.page >= 3 && worst.ink >= 4.5 && worst.soft >= 4.5);
        if (a !== 'indigo') check(`${a}, ${dark ? 'dark' : 'light'}: the heatmap takes the accent, lightest to strongest`, v['--heat-4'] === (dark ? (await tokenColours(['--a-300']))['--a-300'] : v['--primary']) && v['--heat-1'] !== v['--heat-4'], `${v['--heat-1']} ${v['--heat-4']}`);
      }
    }
    await ev(`document.documentElement.removeAttribute('data-accent')`); await setTheme(false);
    await go('profile');
    const sw = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#page-profile input[name="accent"]')].map(i => getComputedStyle(i.closest('label').querySelector('.accent-dot')).backgroundColor))`));
    check('each swatch shows its own colour, all different', new Set(sw).size === 6, sw.join(' '));
    const card = (await tokenColours(['--surface']))['--surface'];
    check('and each stands out from the card by 3:1', sw.every(col => ratio(col, card) >= 3), sw.map(col => ratio(col, card).toFixed(1)).join(' '));
    noExceptions();
  });

  scenario('personal: compact density fits more on the screen without shrinking what you tap', async () => {
    await boot({ seed: seed() }); await rows();
    const measure = () => ev(`JSON.stringify((() => { const r = document.querySelector('#page-home .habit-item').getBoundingClientRect(), card = document.querySelector('#page-home .habit-item').closest('.card'); return { row: r.height, top: r.top, pad: parseFloat(getComputedStyle(card).paddingLeft), gap: parseFloat(getComputedStyle(document.querySelector('#page-home .page-content')).rowGap) }; })())`).then(JSON.parse);
    const roomy = await measure();
    await go('profile');
    const settingRoomy = await ev(`document.querySelector('#page-profile .setting-row').getBoundingClientRect().height`);
    await pick('density', 'compact');
    check('choosing Compact marks the page and is kept', (await attr('data-density')) === 'compact' && (await stored('habitly_density')) === 'compact');
    const settingTight = await ev(`document.querySelector('#page-profile .setting-row').getBoundingClientRect().height`);
    check('settings rows are shorter, and still 44px', settingTight < settingRoomy && settingTight >= 44, `${settingRoomy} -> ${settingTight}`);
    await go('home'); await rows();
    const tight = await measure();
    check('habit rows are shorter', tight.row < roomy.row - 6, `${roomy.row} -> ${tight.row}`);
    check('but still at least 44px tall', tight.row >= 44, tight.row);
    check('cards have less padding', tight.pad < roomy.pad, `${roomy.pad} -> ${tight.pad}`);
    check('the first habit starts no lower than before', tight.top <= roomy.top, `${roomy.top} -> ${tight.top}`);
    check('the tick box, the row menu and the bottom bar keep their 44px', await ev(`(() => { const big = e => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }; const more = document.querySelector('#page-home .habit-item .row-more'); const chk = document.querySelector('#page-home .habit-item .habit-check'), cs = getComputedStyle(chk, '::before'), cr = chk.getBoundingClientRect(); const hit = cr.height - parseFloat(cs.top) - parseFloat(cs.bottom); return big(more) && hit >= 44 && [...document.querySelectorAll('.bn-item')].every(big); })()`));
    for (const w of [390, 320]) { await size(w, 700); await sleep(250); check(`${w}px: nothing scrolls sideways in compact`, await fits()); }
    await go('profile'); await pick('density', 'comfortable');
    check('Comfortable removes the mark and the saved value', (await attr('data-density')) === null && (await stored('habitly_density')) === null);
    noExceptions();
  });

  scenario('personal: text size has four steps and nothing breaks at the largest', async () => {
    await boot({ seed: seed() }); await rows(); await go('profile');
    const root = () => ev(`parseFloat(getComputedStyle(document.documentElement).fontSize)`);
    const sizes = {};
    for (const t of ['small', 'default', 'large', 'larger']) { await pick('text', t); sizes[t] = await root(); }
    check('four different sizes, smallest to largest', sizes.small < sizes.default && sizes.default === 16 && sizes.default < sizes.large && sizes.large < sizes.larger, JSON.stringify(sizes));
    check('the largest is kept on this device and marks the page', (await stored('habitly_text')) === 'larger' && (await attr('data-text')) === 'larger');
    check('body text grows with it', await ev(`parseFloat(getComputedStyle(document.querySelector('#page-profile .setting-label')).fontSize) > 17`));
    for (const w of [390, 320]) {
      await size(w, 800); await sleep(250);
      check(`${w}px, largest text: Profile does not scroll sideways`, await fits());
      await go('home'); await rows();
      check(`${w}px, largest text: Home does not scroll sideways and habit names are not cut to nothing`, await fits() && await ev(`document.querySelector('#page-home .habit-item .habit-name').getBoundingClientRect().width > 60`));
      await ev(`document.querySelector('#page-home .habit-item [data-action="edit"]').click()`); await sleep(500);
      check(`${w}px, largest text: the habit sheet fits`, await visible('#habit-sheet') && await ev(`(() => { const d = document.querySelector('#habit-sheet .dialog'); return d.scrollWidth <= d.clientWidth + 1; })()`));
      await ev(`document.getElementById('habit-cancel').click()`); await sleep(400);
      await go('stats', 1800);
      check(`${w}px, largest text: Stats does not scroll sideways`, await fits());
      await go('profile');
    }
    await pick('text', 'default');
    check('Default removes the mark and the saved value', (await attr('data-text')) === null && (await stored('habitly_text')) === null && (await root()) === 16);
    noExceptions();
  });
};
