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
    check('the three choices sit in the Appearance section of Settings, under dark mode', await ev(`(() => { const all = document.querySelectorAll('#page-profile section.settings-group[data-group="appearance"]'); const s = all[0]; return all.length === 1 && !!s.closest('#settings') && s.querySelector('h3').textContent.trim() === 'Appearance' && !!s.querySelector('#dark-mode-toggle') && ['accent-row'].every(id => s.contains(document.getElementById(id))) && ['accent', 'density', 'text'].every(n => s.contains(document.querySelector('input[name="' + n + '"]'))); })()`));
    check('it has a row each for accent, density and text size', await ev(`['accent', 'density', 'text'].every(n => { const r = document.querySelector('.settings-group[data-group="appearance"] input[name="' + n + '"]'); return !!r && !!r.closest('.setting-row') && !!r.closest('.setting-row').querySelector('.setting-label'); })`));
    check('each is a named group of radio buttons, every choice with a name', await ev(`['accent', 'density', 'text'].every(n => { const g = document.querySelector('input[name="' + n + '"]').closest('[role="radiogroup"]'); return !!g && !!document.getElementById(g.getAttribute('aria-labelledby')) && [...g.querySelectorAll('input')].every(i => i.closest('label').textContent.trim().length > 2); })`));
    check('the defaults are shown as chosen', (await picked('accent')) === 'indigo' && (await picked('density')) === 'comfortable' && (await picked('text')) === 'default');
    check('six accents, two densities, four text sizes', await ev(`[['accent', 6], ['density', 2], ['text', 4]].every(([n, k]) => document.querySelectorAll('#page-profile input[name="' + n + '"]').length === k)`));
    for (const w of [390, 320]) {
      await size(w, 800); await sleep(250);
      const small = await ev(`[...document.querySelectorAll('.settings-group[data-group="appearance"] label:has(input[type="radio"])')].map(l => l.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length`);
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
  // ── Item 87: regional settings ─────────────────────────────
  const wdOf = key => new Date(key + 'T00:00:00Z').getUTCDay();
  const noteAt = (n, text) => ({ date: new Date(Date.now() - n * 864e5).toISOString(), text });
  const regionHabits = () => ({
    a: H('Read', { completedDates: run(1, 16), journals: [noteAt(1, 'Two chapters')] }),
    b: H('Run', { order: 2, completedDates: run(8, 12), reminderHour: 19 }),
    w: H('Gym', { order: 3, frequency: 'weekly', schedule: { type: 'times', times: 3 }, completedDates: [day(0)] }),
  });
  const R = (weekStart, dateFormat, hour12) => JSON.stringify({ weekStart, dateFormat, hour12 });
  const lang = l => `Object.defineProperty(Navigator.prototype, 'language', { get: () => '${l}' }); Object.defineProperty(Navigator.prototype, 'languages', { get: () => ['${l}'] });`;
  const account = () => ev(`JSON.stringify(JSON.parse(localStorage.getItem('mock_fb_db')).users['u-test'].region || null)`);
  const openHabit = async id => { await ev(`location.hash = '#habit/${id}'`); await waitFor(`!!document.querySelector('#hp-calendar table')`, 8000); await sleep(400); };
  const calHeads = () => ev(`[...document.querySelectorAll('#hp-calendar thead th .sr-only')].map(e => e.textContent).join(',')`);
  const rowsText = () => ev(`JSON.stringify([...document.querySelectorAll('#page-home .habit-item')].map(r => r.innerText.replace(/\\s+/g, ' ').trim()))`);

  scenario('region: with nothing chosen the week starts where the browser\'s language says; three settings sit in Region', async () => {
    await boot({ seed: seed({ habitly_region: null }, regionHabits()), initScript: lang('en-US') }); await rows(); await go('profile');
    check('Region is a settings group in the Settings card with a row each for week start, date format and time format', await ev(`(() => { const s = document.querySelector('#page-profile section.settings-group[data-group="region"]'); return !!s && !!s.querySelector('h3') && /Settings/.test(s.closest('.card').querySelector('.card-title').textContent) && ['week-start', 'date-format', 'time-format'].every(n => { const r = s.querySelector('input[name="' + n + '"]'); return !!r && !!r.closest('.setting-row').querySelector('.setting-label') && !!document.getElementById(r.closest('[role="radiogroup"]').getAttribute('aria-labelledby')); }); })()`));
    check('three week starts, three date formats, two clocks', await ev(`[['week-start', 3], ['date-format', 3], ['time-format', 2]].every(([n, k]) => document.querySelectorAll('#page-profile input[name="' + n + '"]').length === k)`));
    check('an American browser starts the week on Sunday', (await picked('week-start')) === '0', await picked('week-start'));
    check('dates and the clock stay as the app has always written them', (await picked('date-format')) === 'dmy' && (await picked('time-format')) === '12');
    check('the date formats are shown as today\'s date', await ev(`(() => { const t = [...document.querySelectorAll('[data-date-example]')].map(e => e.textContent); const y = new Date().getFullYear(); return t.length === 3 && /^\\d{1,2} [A-Z][a-z]{2} \\d{4}$/.test(t[0]) && /^[A-Z][a-z]{2} \\d{1,2}, \\d{4}$/.test(t[1]) && /^\\d{4}-\\d\\d-\\d\\d$/.test(t[2]) && t.every(x => x.includes(String(y))); })()`));
    check('nothing is kept or sent until something is chosen', (await stored('habitly_region')) === null && (await account()) === 'null');
    await openHabit('a');
    check('so a month calendar starts on Sunday', (await calHeads()).startsWith('Sunday,Monday'), await calHeads());
    await boot({ seed: seed({ habitly_region: null }, regionHabits()), initScript: lang('en-GB') }); await rows(); await go('profile');
    check('a British browser starts the week on Monday', (await picked('week-start')) === '1', await picked('week-start'));
    for (const w of [390, 320]) {
      await size(w, 800); await sleep(250);
      const small = await ev(`[...document.querySelectorAll('.settings-group[data-group="region"] label:has(input)')].map(l => l.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length`);
      check(`${w}px: every choice is a 44px target and the page does not scroll sideways`, small === 0 && await fits(), small);
    }
    noExceptions();
  });

  scenario('region: the first day of the week changes how weeks are drawn, never how they are counted', async () => {
    await boot({ seed: seed({}, regionHabits()) }); await rows(); await sleep(300);
    const before = await rowsText();
    check('the rows show a streak and a weekly target to compare', /16/.test(before) && /Gym/.test(before), before);
    await openHabit('a');
    const sumBefore = await text('#cal-sum'), streakBefore = await ev(`document.querySelector('#habit-body dl').innerText.replace(/\\s+/g, ' ')`);
    check('by default a calendar runs Monday to Sunday', (await calHeads()) === 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday', await calHeads());
    await go('profile'); await pick('week-start', '0');
    check('choosing Sunday is kept on this device', JSON.parse(await stored('habitly_region')).weekStart === 0, await stored('habitly_region'));
    check('and mirrored to the account as an optional field', (await account()) === R(0, 'dmy', true), await account());
    await go('home'); await rows();
    check('streaks and this week\'s target read exactly as before', (await rowsText()) === before, await rowsText());
    await openHabit('a');
    check('the calendar now runs Sunday to Saturday', (await calHeads()) === 'Sunday,Monday,Tuesday,Wednesday,Thursday,Friday,Saturday', await calHeads());
    check('and each column really is that day', await ev(`[...document.querySelectorAll('#hp-calendar tbody tr')].every(tr => [...tr.children].every((td, i) => !td.dataset.day || new Date(td.dataset.day + 'T00:00:00Z').getUTCDay() === i))`));
    check('with the same count for the month and the same figures', (await text('#cal-sum')) === sumBefore && (await ev(`document.querySelector('#habit-body dl').innerText.replace(/\\s+/g, ' ')`)) === streakBefore, await text('#cal-sum'));
    check('the weekday chart starts on Sunday', await ev(`(() => { const l = [...document.querySelectorAll('#hp-weekdays .bar-lbl')].map(e => e.textContent).join(''); return l === 'SMTWTFS'; })()`), await ev(`[...document.querySelectorAll('#hp-weekdays .bar-lbl')].map(e => e.textContent).join('')`));
    const yearFirst = await ev(`document.querySelector('#hp-year .yc').dataset.day`);
    check('the habit\'s year grid starts its columns on Sunday and ends with today\'s week', wdOf(yearFirst) === 0 && await ev(`[...document.querySelectorAll('#hp-year .year-col')].pop().querySelector('.is-today') !== null`), yearFirst);
    await go('stats', 2000);
    const heatFirst = await ev(`(document.querySelector('#heat .hc[data-day]') || { dataset: {} }).dataset.day || ''`);
    check('the Stats year grid starts on Sunday too, and its rows are named to match', wdOf(heatFirst) === 0 && (await ev(`[...document.querySelectorAll('#heat .heat-days span')].map(s => s.textContent).filter(Boolean).join(',')`)) === 'Sun,Tue,Thu', heatFirst);
    await go('home'); await rows();
    await ev(`document.querySelector('#page-home .habit-item [data-action="edit"]').click()`); await sleep(500);
    check('the weekday chips of the habit form start on Sunday', (await ev(`[...document.querySelectorAll('#schedule-days .day-chip span')].map(s => s.textContent).join(',')`)) === 'Sun,Mon,Tue,Wed,Thu,Fri,Sat');
    await ev(`document.getElementById('habit-cancel').click()`); await sleep(400);
    await go('profile'); await pick('week-start', '6');
    await openHabit('a');
    check('Saturday first works the same way', (await calHeads()).startsWith('Saturday,Sunday,Monday') && (await text('#cal-sum')) === sumBefore, await calHeads());
    await go('home'); await rows();
    check('and still nothing is counted differently', (await rowsText()) === before);
    noExceptions();
  });

  scenario('region: dates are written in the chosen format, on Home, Stats and a habit\'s page', async () => {
    await boot({ seed: seed({}, regionHabits()) }); await rows();
    const D = new Date(day(0) + 'T12:00:00Z'), mon = D.toLocaleDateString('en', { month: 'short', timeZone: 'UTC' }), dd = D.getUTCDate(), wk = D.toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' });
    const iso = day(0);
    check('by default: day then month', (await text('#today-date')).trim() === `${wk} ${dd} ${mon}`, await text('#today-date'));
    await go('profile'); await pick('date-format', 'mdy');
    check('the choice is kept and mirrored', JSON.parse(await stored('habitly_region')).dateFormat === 'mdy' && (await account()) === R(1, 'mdy', true), await account());
    await go('home'); await rows();
    check('Home writes month then day', (await text('#today-date')).trim() === `${wk}, ${mon} ${dd}`, await text('#today-date'));
    check('and the week strip says its days that way', await ev(`document.querySelector('#week-strip .wk-day.is-today').getAttribute('aria-label').startsWith(${JSON.stringify(D.toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' }) + ', ' + mon + ' ' + dd + ':')})`), await ev(`document.querySelector('#week-strip .wk-day.is-today').getAttribute('aria-label')`));
    await go('stats', 2000);
    const from = new Date(day(6) + 'T12:00:00Z'), fm = from.toLocaleDateString('en', { month: 'short', timeZone: 'UTC' });
    const want = fm === mon ? `${mon} ${from.getUTCDate()} – ${dd}` : `${fm} ${from.getUTCDate()} – ${mon} ${dd}`;
    check('Stats writes its range that way', (await text('#stats-range')).includes(want), `${await text('#stats-range')} / ${want}`);
    await openHabit('a');
    check('a calendar day is read out that way', await ev(`document.querySelector('#hp-calendar td.is-today').getAttribute('aria-label').startsWith(${JSON.stringify(D.toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' }) + ', ' + D.toLocaleDateString('en', { month: 'long', timeZone: 'UTC' }) + ' ' + dd)})`), await ev(`document.querySelector('#hp-calendar td.is-today').getAttribute('aria-label')`));
    check('and a note is dated that way', /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d\d (am|pm)$/.test((await text('#details-journal-list time')).trim()), await text('#details-journal-list time'));
    await go('profile'); await pick('date-format', 'ymd');
    await go('home'); await rows();
    check('year-month-day is written with numbers', (await text('#today-date')).trim() === `${wk} ${iso.slice(5)}`, await text('#today-date'));
    await go('stats', 2000);
    check('and in full where a range is given', (await text('#stats-range')).includes(`${day(6)} – ${iso}`), await text('#stats-range'));
    noExceptions();
  });

  scenario('region: a 12 or 24 hour clock for reminder times, notes and notifications', async () => {
    const notices = [{ id: 'n1', kind: 'reminder', title: 'Reminder', text: 'One habit left today.', at: Date.now() - 60000, read: true }];
    await boot({ seed: seed({ 'habitly_notices_u-test': notices }, regionHabits()) }); await rows();
    const badge = () => ev(`document.querySelector('.habit-item[data-id="b"] .remind-badge').textContent.replace(/\\s+/g, ' ').trim()`);
    check('by default a reminder reads 7 pm', (await badge()) === 'Reminder at 7 pm', await badge());
    await go('profile'); await pick('time-format', '24');
    check('the choice is kept and mirrored', JSON.parse(await stored('habitly_region')).hour12 === false && (await account()) === R(1, 'dmy', false), await account());
    await go('home'); await rows();
    check('with a 24 hour clock it reads 19:00', (await badge()) === 'Reminder at 19:00', await badge());
    await ev(`document.querySelector('.habit-item[data-id="b"] [data-action="edit"]').click()`); await sleep(500);
    check('the form lists the hours that way', await ev(`(() => { const o = [...document.getElementById('habit-reminder').options].map(x => x.textContent.trim()); return o.length === 25 && o[0] === 'No reminder' && o[1] === '00:00' && o[8] === '07:00' && o[24] === '23:00'; })()`));
    check('and shows the one chosen', (await text('#habit-remind-val')).trim() === '19:00' && /19:00/.test(await ev(`document.getElementById('habit-preview').innerText`)) && /19:00/.test(await ev(`document.getElementById('habit-reminder').nextElementSibling.textContent`)), await text('#habit-remind-val'));
    await ev(`document.getElementById('habit-cancel').click()`); await sleep(400);
    await ev(`document.getElementById('notices-btn').click()`); await sleep(400);
    check('a notification is timed that way', /^Today, \d\d:\d\d$/.test((await text('#notices-list .notice-when')).trim()), await text('#notices-list .notice-when'));
    await ev(`document.getElementById('notices-close').click()`); await sleep(300);
    await openHabit('a');
    check('and so is a note', /, \d\d:\d\d$/.test((await text('#details-journal-list time')).trim()), await text('#details-journal-list time'));
    await go('profile'); await pick('time-format', '12');
    await ev(`document.getElementById('notices-btn').click()`); await sleep(400);
    check('back on a 12 hour clock a notification says am or pm', /^Today, \d{1,2}:\d\d (am|pm)$/.test((await text('#notices-list .notice-when')).trim()), await text('#notices-list .notice-when'));
    await ev(`document.getElementById('notices-close').click()`); await sleep(300);
    noExceptions();
  });

  scenario('region: the choice follows the account to another device; an old account is left alone', async () => {
    await boot({ seed: seed({ habitly_region: null }, regionHabits(), { region: { weekStart: 0, dateFormat: 'mdy', hour12: false } }), initScript: lang('en-GB') }); await rows(); await sleep(400);
    check('a device with nothing kept takes the account\'s settings', (await stored('habitly_region')) === R(0, 'mdy', false), await stored('habitly_region'));
    check('and draws with them', (await ev(`document.querySelector('.habit-item[data-id="b"] .remind-badge').textContent`)).includes('19:00') && /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d/.test((await text('#today-date')).trim()), await text('#today-date'));
    await go('profile');
    check('Profile shows them as chosen', (await picked('week-start')) === '0' && (await picked('date-format')) === 'mdy' && (await picked('time-format')) === '24');
    await ev(`window.__mockRemote('users', 'u-test', { region: { weekStart: 6, dateFormat: 'ymd', hour12: true } })`); await sleep(600);
    check('a change made on another device arrives here', (await picked('week-start')) === '6' && (await picked('date-format')) === 'ymd' && (await picked('time-format')) === '12' && (await stored('habitly_region')) === R(6, 'ymd', true), await stored('habitly_region'));
    await ev(`window.__mockRemote('users', 'u-test', { region: { weekStart: 4, dateFormat: '<img src=x onerror=window.__x=1>', hour12: 'no' } })`); await sleep(600);
    check('a value that is not one of the choices is ignored', (await stored('habitly_region')) === R(6, 'ymd', true) && !(await ev(`!!window.__x`)), await stored('habitly_region'));
    await boot({ seed: seed({}, regionHabits()) }); await rows(); await sleep(400);
    check('an account that has never chosen is not written to', (await account()) === 'null', await account());
    check('and keeps what this device had', JSON.parse(await stored('habitly_region')).weekStart === 1);
    noExceptions();
  });
  // ── Item 88: high contrast, reduce motion, and what a screen reader meets ──
  const media = features => send('Emulation.setEmulatedMedia', { features });
  const flip = async id => { await ev(`document.getElementById('${id}').click()`); await sleep(250); };
  const on = id => ev(`document.getElementById('${id}').checked`);
  const tab = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await sleep(120); };
  const HC_TEXT = ['--text', '--text-2', '--muted', '--primary-ink', '--success', '--warning', '--danger', '--streak'];
  const HC_SURFACES = ['--bg', '--surface', '--surface-2', '--surface-3'];
  // The lowest contrast between any text colour and any surface, as the page resolves them
  const lowest = async () => {
    const t = await tokenColours([...HC_TEXT, ...HC_SURFACES, '--border', '--border-strong', '--primary', '--on-primary']);
    let worst = { r: 99 };
    for (const fg of HC_TEXT) for (const bg of HC_SURFACES) { const r = ratio(t[fg], t[bg]); if (r < worst.r) worst = { r, fg, bg }; }
    return { worst, border: Math.min(...HC_SURFACES.map(bg => ratio(t['--border'], t[bg]))), button: ratio(t['--on-primary'], t['--primary']) };
  };

  scenario('access: high contrast is a switch in Accessibility, in light and dark, for every accent', async () => {
    await boot({ seed: seed() }); await rows();
    check('an untouched device has no high contrast', (await attr('data-contrast')) === null);
    await go('profile');
    const group = `#page-profile section.settings-group[data-group="accessibility"]`;
    check('Profile has an Accessibility group', await visible(group) && (await text(`${group} h3`)).trim() === 'Accessibility');
    check('with two named switches', await ev(`['contrast-toggle', 'motion-toggle'].every(id => { const el = document.getElementById(id); return el && el.type === 'checkbox' && el.closest(${JSON.stringify(group)}) && (el.getAttribute('aria-label') || '').length > 3; })`));
    check('both off', !(await on('contrast-toggle')) && !(await on('motion-toggle')));
    const before = await lowest();
    await flip('contrast-toggle');
    check('switching it on marks the page and is kept', (await attr('data-contrast')) === 'more' && (await stored('habitly_contrast')) === 'more', await stored('habitly_contrast'));
    for (const dark of [false, true]) for (const accent of ACCENTS) {
      await setTheme(dark); await ev(`document.documentElement.setAttribute('data-accent', ${JSON.stringify(accent)})`);
      const l = await lowest(), where = `${accent}, ${dark ? 'dark' : 'light'}`;
      check(`text is at least 7:1 on every surface (${where})`, l.worst.r >= 7, JSON.stringify(l.worst));
      check(`borders are at least 3:1 and buttons 7:1 (${where})`, l.border >= 3 && l.button >= 7, JSON.stringify(l));
    }
    await setTheme(false); await ev(`document.documentElement.removeAttribute('data-accent')`);
    check('which the ordinary theme does not manage (so the check means something)', before.worst.r < 7 && before.border < 3, JSON.stringify(before));
    const px = (sel, prop) => ev(`getComputedStyle(document.querySelector(${JSON.stringify(sel)}))[${JSON.stringify(prop)}]`);
    check('cards, buttons and chips have 2px borders', (await px('#page-profile .card', 'borderTopWidth')) === '2px' && (await px('#page-profile .btn-secondary', 'borderTopWidth')) === '2px' && (await px('#page-profile .day-chip', 'borderTopWidth')) === '2px', await px('#page-profile .card', 'borderTopWidth'));
    await ev(`document.activeElement.blur()`); await tab(); await tab();
    const ring = await ev(`(() => { const cs = getComputedStyle(document.activeElement); return document.activeElement.tagName + ' ' + cs.outlineStyle + ' ' + cs.outlineWidth; })()`);
    check('the focus ring is 3px', / solid 3px$/.test(ring), ring);
    check('a switch that is off still shows its edge', (await px('#motion-toggle + .toggle-track', 'borderTopWidth')) === '2px');
    await size(320, 700); await sleep(200);
    check('nothing spills sideways at 320px', await fits());
    await go('home'); await sleep(200);
    check('nor on Home', await fits());
    noExceptions();

    await boot({ seed: seed({ habitly_contrast: 'more', theme: 'dark' }, { a: H('Read', { completedDates: run(0, 3) }), b: H('Run', { order: 2 }) }) }); await rows();
    check('it is still on after a reload, in dark too', (await attr('data-contrast')) === 'more' && (await attr('data-theme')) === 'dark');
    await sleep(300);
    const tick = await ev(`getComputedStyle(document.querySelector('#page-home .habit-check:checked')).backgroundImage`);
    check('on a light fill the tick is drawn dark', /stroke='black'/.test(decodeURIComponent(tick)) || /stroke=%27black%27|stroke='black'/.test(tick), tick.slice(0, 160));
    const fills = JSON.parse(await ev(`JSON.stringify(['.new-habit-toggle .plus', '.avatar-initials'].map(sel => { const e = document.querySelector(sel); if (!e || !e.getClientRects().length) return null; const cs = getComputedStyle(e); return [sel, cs.color, cs.backgroundColor]; }).filter(Boolean))`));
    check('what is written on an accent fill is dark too', fills.length === 2 && fills.every(f => ratio(f[1], f[2]) >= 7), JSON.stringify(fills));
    await go('profile');
    check('Profile shows it on', await on('contrast-toggle'));
    await flip('contrast-toggle');
    check('switching it off is kept as a choice', (await attr('data-contrast')) === null && (await stored('habitly_contrast')) === 'off');
    noExceptions();
  });

  scenario('access: high contrast follows the device until a choice is made here', async () => {
    await boot({ seed: seed() }); await rows(); await go('profile');
    await media([{ name: 'prefers-contrast', value: 'more' }]); await sleep(300);
    try {
      check('a device that asks for more contrast gets it', (await attr('data-contrast')) === 'more' && await on('contrast-toggle'));
      check('without anything being stored', (await stored('habitly_contrast')) === null);
      await flip('contrast-toggle');
      check('switching it off here wins over the device', (await attr('data-contrast')) === null && (await stored('habitly_contrast')) === 'off' && !(await on('contrast-toggle')));
    } finally { await media([]); }
    noExceptions();
  });

  scenario('access: the reduce-motion switch does what the system setting does', async () => {
    await boot({ seed: seed({}, { a: H('Read'), b: H('Run', { order: 2 }) }) }); await rows(); await sleep(300);
    await ev(`window.__slid = []; new MutationObserver(rs => rs.forEach(r => { const c = String(r.target.className); if (/page-in-/.test(c)) window.__slid.push(c); })).observe(document.getElementById('app'), { attributes: true, attributeFilter: ['class'], subtree: true })`);
    const tapAndLook = id => ev(`(() => { const row = document.querySelector('.habit-item[data-id="${id}"]'), cb = row.querySelector('.habit-check'); cb.click(); return new Promise(r => setTimeout(() => { const fx = row.querySelector('.tick-fx'); r(JSON.stringify({ fx: !!fx && getComputedStyle(fx).display !== 'none', own: getComputedStyle(cb).backgroundImage !== 'none', checked: cb.checked })); }, 60)); })()`).then(JSON.parse);
    const withMotion = await tapAndLook('a');
    await sleep(900);
    await go('stats', 400);
    check('with the switch off, completing draws its effect and pages slide (so the checks mean something)', withMotion.fx && (await ev(`window.__slid.length`)) > 0, JSON.stringify(withMotion));
    await go('profile', 400);
    await flip('motion-toggle');
    check('switching it on marks the page and is kept', (await attr('data-motion')) === 'reduce' && (await stored('habitly_motion')) === 'reduce');
    check('transitions and animations are cut to nothing', await ev(`(() => { const t = getComputedStyle(document.querySelector('#page-profile .toggle-track')); return parseFloat(t.transitionDuration) < 0.001; })()`));
    await ev(`window.__slid = []`);
    await go('home', 400);
    check('pages no longer slide', (await ev(`window.__slid.length`)) === 0 && (await ev(`getComputedStyle(document.getElementById('page-home')).animationName`)) === 'none', await ev(`JSON.stringify(window.__slid)`));
    const still = await tapAndLook('b');
    check('completing simply ticks the box', !still.fx && still.own && still.checked, JSON.stringify(still));
    await sleep(500);
    check('and it is saved', await ev(`__mockDB.habits.b.completedDates.length === 1`));
    await ev(`document.getElementById('notices-btn').click()`); await sleep(300);
    check('a dialog opens without its entrance', (await ev(`getComputedStyle(document.querySelector('#notices-modal .dialog')).animationName`)) === 'none');
    await ev(`document.getElementById('notices-close').click()`); await sleep(300);
    await go('profile', 400);
    await flip('motion-toggle');
    check('switching it off forgets the choice', (await attr('data-motion')) === null && (await stored('habitly_motion')) === null);
    await media([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await sleep(300);
    try {
      check('when the device asks for less motion the switch shows on and cannot be turned off', await on('motion-toggle') && await ev(`document.getElementById('motion-toggle').disabled`));
      check('and says why', await visible('#motion-hint') && /device/i.test(await text('#motion-hint')), await text('#motion-hint'));
      check('nothing is stored for it', (await stored('habitly_motion')) === null);
    } finally { await media([]); }
    await sleep(300);
    check('and it is a switch again when the device stops asking', !(await on('motion-toggle')) && !(await ev(`document.getElementById('motion-toggle').disabled`)));
    noExceptions();

    await boot({ seed: seed({ habitly_motion: 'reduce' }) }); await rows();
    check('it is still on after a reload', (await attr('data-motion')) === 'reduce');
    await go('profile');
    check('and Profile shows it', await on('motion-toggle'));
    noExceptions();
  });
  // ── Item 88: the screen-reader audit, kept as checks ───────
  // What a screen reader would find under a root: controls it cannot name, pictures without a text, and the headings
  const AUDIT = `(rootSel => {
    const root = document.querySelector(rootSel); if (!root) return { missing: rootSel };
    const vis = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const txt = e => (e.textContent || '').replace(/\\s+/g, ' ').trim();
    const id = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
    const name = e => {
      const lb = e.getAttribute('aria-labelledby');
      if (lb) { const t = lb.split(/\\s+/).map(i => document.getElementById(i)).filter(Boolean).map(txt).join(' '); if (t) return t; }
      if (e.getAttribute('aria-label')) return e.getAttribute('aria-label');
      if (e.labels && e.labels.length) { const t = [...e.labels].map(txt).join(' '); if (t) return t; }
      if (/^(BUTTON|A|SUMMARY)$/.test(e.tagName) || e.getAttribute('role')) { const t = txt(e) || [...e.querySelectorAll('img[alt]')].map(i => i.alt).join(' '); if (t) return t; }
      return e.getAttribute('title') || e.getAttribute('placeholder') || '';
    };
    const controls = [...root.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="combobox"], [role="slider"], [tabindex]:not([tabindex="-1"])')].filter(vis);
    return {
      controls: controls.length,
      unnamed: controls.filter(e => !name(e).trim()).map(id),
      imgs: [...root.querySelectorAll('img')].filter(vis).filter(i => !i.hasAttribute('alt')).map(id),
      groups: [...root.querySelectorAll('[role="radiogroup"], [role="tablist"], [role="listbox"]')].filter(vis).filter(e => !name(e).trim()).map(id),
      heads: [...root.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(vis).map(h => Number(h.tagName[1])),
    };
  })`;
  const audit = sel => ev(`JSON.stringify(${AUDIT}(${JSON.stringify(sel)}))`).then(JSON.parse);
  const inOrder = heads => heads[0] === 1 && heads.filter(h => h === 1).length === 1 && heads.every((h, i) => i === 0 || h <= heads[i - 1] + 1);
  const key = async (k, code, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, ...(text ? { text } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); await sleep(150); };
  const focused = () => ev(`(() => { const a = document.activeElement; return a ? a.tagName + '#' + a.id + '.' + String(a.className).split(' ')[0] : ''; })()`);
  const auditHabits = () => ({
    a: H('Read', { completedDates: run(1, 16), reminderHour: 19, journals: [{ date: new Date(Date.now() - 864e5).toISOString(), text: 'Two chapters' }] }),
    b: H('Run', { order: 2, completedDates: run(8, 12) }),
    w: H('Gym', { order: 3, frequency: 'weekly', schedule: { type: 'times', times: 3 }, completedDates: [day(0)] }),
    t: H('Water', { order: 4, target: { amount: 8, unit: 'glasses' } }),
  });

  scenario('access: a screen reader finds landmarks, ordered headings and a name on every control', async () => {
    for (const mobile of [true, false]) {
      const on = mobile ? 'phone' : 'desktop';
      await boot({ seed: seed({}, auditHabits()), mobile }); await rows(); await sleep(500);
      const marks = JSON.parse(await ev(`JSON.stringify({ main: document.querySelectorAll('main').length, header: [...document.querySelectorAll('#app > header')].filter(e => e.getClientRects().length).length, navs: [...document.querySelectorAll('#app nav')].filter(e => e.getClientRects().length).map(n => n.getAttribute('aria-label') || '') , lang: document.documentElement.lang })`));
      check(`there is one main area, a header, and navigation with a name (${on})`, marks.main === 1 && marks.header === 1 && marks.navs.length >= 1 && marks.navs.every(Boolean) && marks.lang === 'en', JSON.stringify(marks));
      // The first stop is a way past the navigation
      await ev(`document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0)`);
      await key('Tab', 9);
      const skip = JSON.parse(await ev(`JSON.stringify((() => { const a = document.activeElement, r = a.getBoundingClientRect(); return { cls: a.className, text: a.textContent.trim(), seen: r.top >= 0 && r.bottom <= innerHeight && r.width > 40 }; })())`));
      check(`the first Tab stop is "Skip to content", and it is shown when focused (${on})`, skip.cls === 'skip-link' && skip.text === 'Skip to content' && skip.seen, JSON.stringify(skip));
      const hashBefore = await ev(`location.hash`);
      await key('Enter', 13, '\r');
      check(`it moves focus to the main area and leaves the address alone (${on})`, (await ev(`document.activeElement.tagName`)) === 'MAIN' && (await ev(`location.hash`)) === hashBefore, await focused());
      for (const [page, sel, wait, says] of [['stats', '#page-stats', 2000, 'Statistics'], ['profile', '#page-profile', 600, 'Profile'], ['habit/a', 'section.page.active', 1600, 'Habit'], ['home', '#page-home', 600, 'Home']]) {
        await go(page, wait);
        const a = await audit(sel);
        check(`${page}: every control has a name (${on})`, a.controls > 3 && a.unnamed.length === 0 && a.imgs.length === 0 && a.groups.length === 0, JSON.stringify(a));
        check(`${page}: one h1, and no heading level is skipped (${on})`, inOrder(a.heads), a.heads.join(' '));
        check(`${page}: arriving there is announced (${on})`, (await text('#route-status')).trim() === says && await ev(`(() => { const s = document.getElementById('route-status'); return s.getAttribute('role') === 'status' && s.classList.contains('sr-only'); })()`), await text('#route-status'));
      }
      noExceptions();
    }
  });

  scenario('access: completion and toasts are announced, and the picture on Profile works from the keyboard', async () => {
    await boot({ seed: seed({}, auditHabits()) }); await rows(); await sleep(400);
    check('toasts sit in a live region', await ev(`(() => { const t = document.getElementById('toast-container'); return t.getAttribute('role') === 'status' && t.getAttribute('aria-live') === 'polite'; })()`));
    check('nothing has been announced about a page yet', (await text('#route-status')) === '');
    await ev(`document.querySelector('#page-home .habit-item[data-id="b"] .habit-check').click()`); await sleep(1200);
    check('completing a habit is said there', /Completed/.test(await text('#toast-container')), await text('#toast-container'));
    check('and the box itself says what it is and that it is ticked', await ev(`(() => { const cb = document.querySelector('#page-home .habit-item[data-id="b"] .habit-check'); return cb.checked && /Run/.test(cb.getAttribute('aria-label') || [...(cb.labels || [])].map(l => l.textContent).join(' ')); })()`));
    await go('profile');
    const ava = JSON.parse(await ev(`JSON.stringify((() => { const a = document.getElementById('ava-upload-trigger'); return { role: a.getAttribute('role') || a.tagName, tab: a.tabIndex, name: a.getAttribute('aria-label') || '' }; })())`));
    check('the profile picture is a button with a name', /^button$/i.test(ava.role) && ava.tab === 0 && /picture/i.test(ava.name), JSON.stringify(ava));
    await ev(`window.__picks = 0; document.getElementById('ava-upload-input').click = () => { window.__picks++; }; document.getElementById('ava-upload-trigger').focus()`);
    await key('Enter', 13, '\r');
    await key(' ', 32, ' ');
    check('Enter and Space open the file picker, as a tap does', (await ev(`window.__picks`)) === 2, String(await ev(`window.__picks`)));
    check('Space did not scroll the page instead', (await ev(`document.activeElement.id`)) === 'ava-upload-trigger');
    noExceptions();
  });

  scenario('access: every dialog has a name and named controls, and gives focus back when it closes', async () => {
    await boot({ seed: seed({}, auditHabits()), mobile: false }); await rows(); await sleep(400);
    const dialogs = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.modal')].map(m => { const lb = m.getAttribute('aria-labelledby'); return { id: m.id, role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), named: lb ? !!document.getElementById(lb) : !!m.getAttribute('aria-label') }; }))`));
    check('there are dialogs to look at', dialogs.length >= 20, String(dialogs.length));
    check('each is a modal dialog with a name', dialogs.every(d => d.role === 'dialog' && d.modal === 'true' && d.named), JSON.stringify(dialogs.filter(d => !(d.role === 'dialog' && d.modal === 'true' && d.named))));
    const bad = [];
    for (const d of dialogs) {
      await ev(`document.getElementById(${JSON.stringify(d.id)}).classList.remove('hidden')`); await sleep(120);
      const a = await audit('#' + d.id);
      if (a.unnamed.length || a.imgs.length || a.groups.length) bad.push({ id: d.id, ...a });
      if (a.heads.length > 1 && !a.heads.every((h, i) => i === 0 || h <= a.heads[i - 1] + 1)) bad.push({ id: d.id, heads: a.heads });
      await ev(`document.getElementById(${JSON.stringify(d.id)}).classList.add('hidden')`);
    }
    check('no dialog has a control without a name, or a heading out of order', bad.length === 0, JSON.stringify(bad).slice(0, 600));
    // Opened the way a person opens them: focus goes in, and comes back to what opened it
    const back = [];
    const round = async (opener, modal, close) => {
      await ev(`document.querySelector(${JSON.stringify(opener)}).focus(); document.querySelector(${JSON.stringify(opener)}).click()`); await sleep(600);
      const open = await ev(`!document.getElementById('${modal}').classList.contains('hidden')`), inside = await ev(`document.getElementById('${modal}').contains(document.activeElement)`);
      await ev(`document.getElementById('${close}').click()`); await sleep(500);
      const returned = await ev(`document.activeElement === document.querySelector(${JSON.stringify(opener)})`);
      if (!(open && inside && returned)) back.push({ opener, open, inside, returned, now: await focused() });
    };
    await round('#notices-btn', 'notices-modal', 'notices-close');
    await round('#sync-btn', 'sync-modal', 'sync-close');
    await round('#palette-open', 'palette', 'palette-close');
    await round('#page-home .habit-item[data-id="a"] [data-action="edit"]', 'habit-sheet', 'habit-cancel');
    await go('profile');
    for (const [btn, modal, close] of [['open-level-profile', 'level-modal', 'level-close'], ['open-achievements', 'achievements-modal', 'achievements-close'], ['open-archive-btn', 'archive-modal', 'archive-close'], ['open-recovery-btn', 'recovery-modal', 'recovery-close'], ['export-data-btn', 'confirm-export-modal', 'confirm-export-cancel']])
      await round('#' + btn, modal, close);
    check('nine dialogs take focus and hand it back', back.length === 0, JSON.stringify(back));
    await ev(`document.querySelector('#page-profile #open-archive-btn').focus(); document.querySelector('#page-profile #open-archive-btn').click()`); await sleep(500);
    await key('Escape', 27);
    check('Escape closes a dialog and hands focus back too', (await ev(`document.getElementById('archive-modal').classList.contains('hidden')`)) && (await ev(`document.activeElement.id`)) === 'open-archive-btn', await focused());
    noExceptions();
  });
};
