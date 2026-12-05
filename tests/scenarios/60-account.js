// Roadmap batch 9, track C: account management (85), import and full export (86), reminder settings (84) and the
// privacy dashboard (89).
module.exports = (scenario, c) => {
  const { boot, ev, send, sleep, waitFor, signedIn, check, visible, noExceptions } = c;
  const H = (name, o = {}) => ({ userId: 'u-test', name, category: 'health', frequency: 'daily', completedDates: [], createdAt: '2025-01-05T10:00:00Z', order: 1, ...o });
  const PASSWORD = { providerData: [{ providerId: 'password' }], emailVerified: true };
  const GOOGLE = { providerData: [{ providerId: 'google.com' }] };
  const seed = (who = {}, { habits = { a: H('Read') }, profile = { xp: 300 }, extra = {} } = {}) =>
    ({ ...signedIn({ habitly_confirm: null, ...extra }), mock_fb_user: c.user(who), mock_fb_db: { habits, users: { 'u-test': profile } } });
  const ready = () => waitFor(`!document.getElementById('app').classList.contains('hidden') && document.getElementById('habits').getAttribute('aria-busy') !== 'true'`, 8000);
  const toProfile = async () => { await ready(); await ev(`location.hash = '#profile'`); await sleep(400); };
  const click = id => ev(`document.getElementById(${JSON.stringify(id)}).click()`);
  const fill = (id, value) => ev(`(() => { const i = document.getElementById(${JSON.stringify(id)}); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const text = sel => ev(`((document.querySelector(${JSON.stringify(sel)}) || {}).textContent || '').replace(/\\s+/g, ' ').trim()`);
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  const state = async () => JSON.parse(await ev(`JSON.stringify({ h: Object.keys(__mockDB.habits || {}), u: Object.keys(__mockDB.users || {}), user: !!__mockAuth.currentUser })`));
  const openAccount = async btn => { await click(btn); await waitFor(`!document.getElementById('account-modal').classList.contains('hidden')`, 6000); await sleep(350); };
  const problem = () => text('#account-modal .field-msg');
  const save = async (wait = 500) => { await click('account-save'); await sleep(wait); };

  // ── 85: account management ──────────────────────────────
  scenario('account: the display name can be changed from Profile', async () => {
    await boot({ seed: seed(PASSWORD) }); await toProfile();
    check('Profile has a row for the name', await visible('#account-name-btn'));
    await openAccount('account-name-btn');
    check('the dialog is named, with a handle and a way out', (await text('#account-title')) === 'Your name' && await ev(`!!document.querySelector('#account-modal .dialog > .sheet-handle') && !!document.querySelector('#account-modal [data-dismiss]')`), await text('#account-title'));
    check('it starts with the name as it is', (await ev(`document.getElementById('account-name').value`)) === 'Test User');
    check('only the name is asked for', (await visible('#account-name')) && !(await visible('#account-email')) && !(await visible('#account-current')) && !(await visible('#account-new')));
    await fill('account-name', '   '); await save();
    check('an empty name is refused, in words', /enter/i.test(await problem()) && await visible('#account-modal'), await problem());
    await fill('account-name', '  Ada <b>Lovelace</b>  '); await save(700);
    check('saving closes the dialog', !(await visible('#account-modal')));
    check('the new name is on the profile, as text', (await text('#profile-name')) === 'Ada <b>Lovelace</b>' && !(await ev(`!!document.querySelector('#profile-name b')`)), await text('#profile-name'));
    check('the sign-in itself carries it', (await ev(`__mockAuth.currentUser.displayName`)) === 'Ada <b>Lovelace</b>');
    check('and so does the stored profile', await waitFor(`(__mockDB.users['u-test'] || {}).displayName === 'Ada <b>Lovelace</b>'`, 4000));
    check('no analytics event carries the name', !(await ev(`JSON.stringify(window.__mockEvents || []).includes('Lovelace')`)));
    await openAccount('account-name-btn');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300);
    check('Escape closes the dialog', !(await visible('#account-modal')));
    noExceptions();
  });

  scenario('account: the email address changes only after the new one is confirmed', async () => {
    await boot({ seed: seed(PASSWORD) }); await toProfile();
    await openAccount('account-email-btn');
    check('it asks for the new address and the current password', (await visible('#account-email')) && (await visible('#account-current')) && !(await visible('#account-name')) && !(await visible('#account-new')));
    await fill('account-email', 'not-an-address'); await fill('account-current', 'right-pass'); await save();
    check('an address that is not one is refused', /look right/i.test(await problem()), await problem());
    await fill('account-email', 'test@example.com'); await save();
    check('the address already in use here is refused', /already your/i.test(await problem()), await problem());
    await fill('account-email', 'new@example.com'); await fill('account-current', 'wrong-pass'); await save();
    check('a wrong password is said plainly', /password is not right/i.test(await problem()), await problem());
    check('and nothing was sent', !(await ev(`(window.__mockEmails || []).length`)));
    await fill('account-email', 'taken@example.com'); await fill('account-current', 'right-pass'); await save();
    check('an address that belongs to another account is said plainly', /already has/i.test(await problem()), await problem());
    await fill('account-email', 'new@example.com'); await save(700);
    check('a confirmation goes to the new address', (await ev(`JSON.stringify(window.__mockEmails || [])`)) === JSON.stringify([{ type: 'change', email: 'new@example.com' }]), await ev(`JSON.stringify(window.__mockEmails || [])`));
    check('the dialog says what happens next, naming both addresses', /new@example\.com/.test(await text('#account-text')) && /test@example\.com/.test(await text('#account-text')) && await visible('#account-modal'), await text('#account-text'));
    check('nothing is left to fill in, only a way to close', !(await visible('#account-email')) && !(await visible('#account-save')) && await visible('#account-cancel'));
    check('the sign-in address has not changed yet', (await ev(`__mockAuth.currentUser.email`)) === 'test@example.com');
    await click('account-cancel'); await sleep(300);
    check('and it closes', !(await visible('#account-modal')));
    noExceptions();
  });

  scenario('account: changing the password asks for the current one', async () => {
    await boot({ seed: seed(PASSWORD) }); await toProfile();
    await openAccount('account-password-btn');
    check('it asks for the current and the new password', (await visible('#account-current')) && (await visible('#account-new')) && !(await visible('#account-email')) && !(await visible('#account-name')));
    await fill('account-current', ''); await fill('account-new', 'a-longer-one'); await save();
    check('the current password is required', /current password/i.test(await problem()), await problem());
    await fill('account-current', 'wrong-pass'); await save();
    check('a wrong current password is said plainly', /password is not right/i.test(await problem()), await problem());
    await fill('account-current', 'right-pass'); await fill('account-new', '123'); await save();
    check('a weak new password is refused, with what would do', /at least 6/i.test(await problem()), await problem());
    await ev(`window.__mockReauthFails = 'auth/too-many-requests'; 0`);
    await fill('account-new', 'a-longer-one'); await save();
    check('too many attempts is said plainly', /too many attempts/i.test(await problem()), await problem());
    check('the password is unchanged so far', !(await ev(`window.__mockPassword`)));
    await ev(`window.__mockReauthFails = null; 0`);
    await fill('account-current', 'right-pass'); await save(700);
    check('with the right one, it is changed and the dialog closes', (await ev(`window.__mockPassword`)) === 'a-longer-one' && !(await visible('#account-modal')));
    check('and says so', /password changed/i.test(await ev(`document.getElementById('toast-container').textContent`)));
    check('no password was sent to analytics', !(await ev(`/a-longer-one|right-pass/.test(JSON.stringify(window.__mockEvents || []))`)));
    await openAccount('account-password-btn');
    check('the fields are empty the next time', (await ev(`document.getElementById('account-current').value + document.getElementById('account-new').value`)) === '');
    await click('account-reset'); await sleep(500);
    check('a forgotten password can be reset by email instead', (await ev(`JSON.stringify(window.__mockResets || [])`)) === '["test@example.com"]' && /test@example\.com/.test(await text('#account-note')), await text('#account-note'));
    noExceptions();
  });

  scenario('account: an account that signs in with Google sees only what applies to it', async () => {
    await boot({ seed: seed(GOOGLE) }); await toProfile();
    check('the name can be changed', await visible('#account-name-btn'));
    check('there is no email or password row', !(await visible('#account-email-row')) && !(await visible('#account-password-row')));
    check('it says where those are managed', (await visible('#account-google-row')) && /Google/.test(await text('#account-google-row')));
    await boot({ seed: seed(PASSWORD) }); await toProfile();
    check('a password account has both rows, and no Google note', (await visible('#account-email-row')) && (await visible('#account-password-row')) && !(await visible('#account-google-row')));
    for (const w of [320, 1280]) {
      await size(w, 760); await sleep(300);
      check(`${w}px: the rows fit, with 44px targets on a phone`, await ev(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.settings-group[data-group="account"] button')].filter(b => b.getClientRects().length).every(b => { const r = b.getBoundingClientRect(); return r.right <= innerWidth + 1 && (innerWidth > 700 || (r.height >= 44 && r.width >= 44)); })`));
      await openAccount('account-password-btn');
      check(`${w}px: the dialog fits`, await ev(`(() => { const r = document.querySelector('#account-modal .dialog').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth; })()`));
      await click('account-cancel'); await sleep(300);
    }
    noExceptions();
  });

  scenario('account: deleting with an old sign-in confirms the password in the same dialog', async () => {
    const habits = { a: H('Read'), trashed: H('Old', { deletedAt: Date.now() }), other: H('Theirs', { userId: 'someone-else' }) };
    await boot({ seed: seed(PASSWORD, { habits }), initScript: 'window.__mockAuthAgeMs = 3600000;' }); await toProfile();
    await openAccount('delete-account-btn');
    check('the dialog says what is deleted and that it cannot be undone', /cannot be undone/i.test(await text('#account-text')), await text('#account-text'));
    check('and asks for the password, since the sign-in is old', await visible('#account-current'));
    await save();
    check('without the password nothing happens', /password/i.test(await problem()) && (await state()).h.length === 3, await problem());
    await fill('account-current', 'wrong-pass'); await save(700);
    check('a wrong password is said plainly and nothing is erased', /password is not right/i.test(await problem()) && (await state()).h.length === 3 && (await state()).user, await problem());
    await fill('account-current', 'right-pass'); await save(1400);
    const s = await state();
    check('with the right one the account is erased: habits, profile and sign-in', s.h.join() === 'other' && s.u.length === 0 && !s.user, JSON.stringify(s));
    check('nobody was told to sign out and in again', !(await ev(`/sign back in/i.test(document.body.innerText)`)));
    check('the dialog is gone', !(await visible('#account-modal')));
    noExceptions();
  });

  scenario('account: deleting a Google account with an old sign-in uses the Google prompt, in place', async () => {
    await boot({ seed: seed(GOOGLE), initScript: 'window.__mockAuthAgeMs = 3600000; window.__mockPopupError = "auth/popup-closed-by-user";' }); await toProfile();
    await openAccount('delete-account-btn');
    check('no password is asked for', !(await visible('#account-current')));
    check('the button says Google will ask', /Google/.test(await text('#account-save')), await text('#account-save'));
    await save(700);
    check('closing the Google window deletes nothing and says so', /nothing was deleted/i.test(await text('#account-note')) && (await state()).user && (await state()).h.length === 1, await text('#account-note'));
    await ev(`window.__mockPopupError = null; 0`);
    await save(1400);
    const s = await state();
    check('once Google confirms, the account is erased', !s.user && s.u.length === 0 && s.h.length === 0, JSON.stringify(s));
    check('and Google was asked once more, not a sign-out', (await ev(`window.__mockReauths`)) === 1, await ev(`window.__mockReauths`));
    await boot({ seed: seed(GOOGLE) }); await toProfile();
    await openAccount('delete-account-btn');
    check('a sign-in from a moment ago needs no second prompt', !(await visible('#account-current')) && /^Delete my account$/.test(await text('#account-save')), await text('#account-save'));
    await click('account-cancel'); await sleep(300);
    check('Cancel deletes nothing', (await state()).user && !(await visible('#account-modal')));
    noExceptions();
  });

  // ── 86: import and full export ──────────────────────────
  const day = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now() - n * 864e5);
  // Catch what would be downloaded: the file name from the link, and the bytes from the blob behind it.
  const spy = `window.__files = []; window.__blobs = [];
    const _make = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { if (b instanceof Blob) window.__blobs.push(b); return _make(b); };
    const _click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__files.push(this.download); return; } return _click.call(this); };`;
  const lastBlob = () => ev(`(async () => { const b = window.__blobs[window.__blobs.length - 1]; return b ? await b.text() : ''; })()`);
  // Hand the app a file as if it had been chosen. `content` is text, or { bytes: n } for a file of that many bytes.
  const choose = async (content, name = 'habits.csv') => {
    await click('import-btn'); await sleep(500);
    await ev(`(() => { const input = document.getElementById('import-file'), dt = new DataTransfer();
      const c = ${JSON.stringify(content)};
      dt.items.add(new File([typeof c === 'string' ? c : new Uint8Array(c.bytes).fill('fill' in c ? c.fill : 97)], ${JSON.stringify(name)}, { type: 'text/csv' }));
      input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await waitFor(`!document.getElementById('import-modal').classList.contains('hidden')`, 6000); await sleep(350);
  };
  const names = () => ev(`Object.values(__mockDB.habits || {}).map(h => h.name).sort().join(' | ')`);
  const adds = () => ev(`(window.__mockWrites || []).filter(w => w.op === 'add').length`);

  scenario('data: habits come in from a simple CSV, but only after a preview is confirmed', async () => {
    await boot({ seed: seed(PASSWORD) }); await toProfile();
    check('Profile offers to import habits', (await visible('#import-btn')) && /import/i.test(await text('.settings-group[data-group="data"]')));
    const csv = 'name,category,frequency\nread,reading,daily\nRun,fitness,weekly\n<img src=x onerror="window.__pwned=1">,mind,daily\n=SUM(A1),health,monthly\nSwim,knitting,daily\n,health,daily\n';
    await choose(csv);
    check('a preview opens, named, with a handle and a way out', (await text('#import-title')) === 'Import habits' && (await ev(`!!document.querySelector('#import-modal .dialog > .sheet-handle') && !!document.querySelector('#import-modal [data-dismiss]')`)) === true);
    check('it counts what would be added and says nothing is added yet', /3 habits to add/.test(await text('#import-summary')) && /until you say so/i.test(await text('#import-summary')), await text('#import-summary'));
    const lists = await text('#import-lists');
    check('it lists them, the one skipped as a duplicate, and each row with a problem by its line', /To add \(3\)/.test(lists) && /Skipped \(1\)/.test(lists) && /already have/.test(lists) && /Rows that cannot be used \(2\)/.test(lists) && /Line 6/.test(lists) && /knitting/.test(lists) && /Line 7/.test(lists), lists);
    check('names from the file are shown as text, never as a page', (await ev(`!document.querySelector('#import-modal img') && !window.__pwned`)) === true && /<img src=x/.test(lists));
    check('nothing has been stored yet', (await adds()) === 0 && (await names()) === 'Read', await names());
    await click('import-cancel'); await sleep(300);
    check('Cancel closes it and still nothing is stored', !(await visible('#import-modal')) && (await adds()) === 0);
    await choose(csv);
    check('the button says how many', (await text('#import-confirm')) === 'Add 3 habits', await text('#import-confirm'));
    await click('import-confirm'); await sleep(900);
    check('confirming adds exactly those', (await adds()) === 3 && (await names()) === '<img src=x onerror="window.__pwned=1"> | =SUM(A1) | Read | Run', await names());
    check('each is an ordinary habit of this account', (await ev(`Object.values(__mockDB.habits).every(h => h.userId === 'u-test' && Array.isArray(h.completedDates) && typeof h.createdAt === 'string') && Object.values(__mockDB.habits).find(h => h.name === 'Run').frequency === 'weekly' && Object.values(__mockDB.habits).find(h => h.name === 'Run').category === 'fitness'`)) === true);
    check('it says so and the dialog is gone', !(await visible('#import-modal')) && /3 habits added/.test(await ev(`document.getElementById('toast-container').textContent`)));
    await ev(`location.hash = '#home'`); await sleep(600);
    check('on Home the hostile name is plain text', (await ev(`!document.querySelector('#page-home img[src="x"]') && !window.__pwned && /<img src=x/.test(document.getElementById('page-home').textContent)`)) === true);
    check('analytics heard a count, never a name', (await ev(`(window.__mockEvents || []).some(e => e.name === 'import' && e.params.habits === 3) && !/Run|SUM|img/.test(JSON.stringify((window.__mockEvents || []).filter(e => e.name === 'import')))`)) === true);
    await toProfile(); await choose(csv);
    check('the same file again adds nothing: every name is already here', /nothing to add/i.test(await text('#import-summary')) && !(await visible('#import-confirm')), await text('#import-summary'));
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300);
    check('Escape closes the preview', !(await visible('#import-modal')));
    noExceptions();
  });

  scenario('data: the spreadsheet the app exports can be imported again, check-ins and all', async () => {
    const mine = {
      a: H('Read, "slowly"', { category: 'reading', completedDates: [day(2), day(1), day(0)], moods: { [day(1)]: 4 } }),
      b: H('Water', { order: 2, completedDates: [day(2)], target: { amount: 8, unit: 'glasses', step: 1 }, progress: { [day(2)]: 8 }, backfilled: { [day(2)]: true } }),
      c: H('Gym', { order: 3, category: 'fitness', frequency: 'weekly', schedule: { type: 'times', times: 3 }, completedDates: [day(3)] }),
    };
    await boot({ seed: seed(PASSWORD, { habits: mine }), initScript: spy }); await toProfile();
    await click('export-data-btn'); await sleep(400); await click('export-csv'); await sleep(700);
    const csv = await lastBlob();
    check('the app made its spreadsheet', csv.split('\r\n').length === 7, String(csv.split('\r\n').length));
    await boot({ seed: seed(PASSWORD, { habits: {} }), initScript: spy }); await toProfile();
    await choose(csv, 'habitly-check-ins.csv');
    check('on an empty account the preview counts its habits and check-ins', /3 habits to add, with 5 check-ins/.test(await text('#import-summary')) && !/cannot be used/.test(await text('#import-lists')), await text('#import-summary') + ' ' + await text('#import-lists'));
    await click('import-confirm'); await sleep(900);
    const got = JSON.parse(await ev(`JSON.stringify(Object.values(__mockDB.habits).sort((a, b) => a.name.localeCompare(b.name)))`));
    check('three habits came back', got.map(h => h.name).join(' | ') === 'Gym | Read, "slowly" | Water', got.map(h => h.name).join(' | '));
    check('with their days, moods, counts and schedule', JSON.stringify(got[1].completedDates) === JSON.stringify([day(2), day(1), day(0)]) && got[1].moods[day(1)] === 4 && got[1].category === 'reading'
      && got[2].target.amount === 8 && got[2].target.unit === 'glasses' && got[2].progress[day(2)] === 8 && got[2].backfilled[day(2)] === true
      && got[0].frequency === 'weekly' && got[0].schedule.times === 3 && got[0].category === 'fitness', JSON.stringify(got));
    await click('export-data-btn'); await sleep(400); await click('export-csv'); await sleep(700);
    check('and exporting again gives the very same file', (await lastBlob()) === csv);
    noExceptions();
  });

  scenario('data: a file that is too big, not a CSV or over the limit is refused in words', async () => {
    await boot({ seed: seed(PASSWORD) }); await toProfile();
    await choose({ bytes: 1024 * 1024 + 1 });
    check('more than 1 MB is refused', /larger than 1 MB/.test(await text('#import-summary')) && /nothing was added/i.test(await text('#import-summary')) && !(await visible('#import-confirm')), await text('#import-summary'));
    check('the only button closes', (await text('#import-cancel')) === 'Close');
    await click('import-cancel'); await sleep(300);
    await choose({ bytes: 4000, fill: 0 }, 'photo.csv');
    check('a file that is not text is refused', /does not look like a CSV/.test(await text('#import-summary')) && !(await visible('#import-confirm')), await text('#import-summary'));
    await click('import-cancel'); await sleep(300);
    await choose('name\n' + Array.from({ length: 501 }, (_, i) => 'Habit ' + i).join('\n'));
    check('more than 500 rows is refused', /501 rows/.test(await text('#import-summary')) && /500/.test(await text('#import-summary')) && !(await visible('#import-confirm')), await text('#import-summary'));
    await click('import-cancel'); await sleep(300);
    await choose('colour,size\nred,big');
    check('a file with no name column says what is expected', /first line must name the columns/i.test(await text('#import-summary')), await text('#import-summary'));
    await click('import-cancel'); await sleep(300);
    check('none of them stored anything', (await adds()) === 0 && (await names()) === 'Read');
    await size(320, 640); await sleep(300);
    await choose('name,category\n' + Array.from({ length: 40 }, (_, i) => `A fairly long habit name number ${i} to wrap,health`).join('\n') + '\nBad,knitting');
    check('320px: a long preview fits the screen and scrolls inside the sheet', (await ev(`(() => { const d = document.querySelector('#import-modal .dialog').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && d.left >= 0 && d.right <= innerWidth + 1 && d.bottom <= innerHeight + 1 && d.top >= 0; })()`)) === true);
    check('320px: both buttons are 44px targets', (await ev(`[...document.querySelectorAll('#import-modal .dialog-actions button')].filter(b => b.getClientRects().length).every(b => b.getBoundingClientRect().height >= 44)`)) === true);
    await click('import-cancel'); await sleep(300);
    noExceptions();
  });

  scenario('data: everything stored can be downloaded as one file', async () => {
    const habits = { a: H('Read', { completedDates: [day(1)], journals: [{ date: new Date().toISOString(), text: 'A good chapter.' }] }), trashed: H('Old', { deletedAt: Date.now() }), other: H('Theirs', { userId: 'someone-else' }) };
    await boot({ seed: seed(PASSWORD, { habits, profile: { xp: 300, fcmToken: 'tok-abcdefghijklmnop-SECRET9' }, extra: { theme: 'dark', habitly_sound: 'on' } }), initScript: spy }); await toProfile();
    check('Profile offers the whole of your data', await visible('#export-all-btn'));
    await click('export-all-btn'); await sleep(1200);
    const files = await ev(`window.__files`);
    check('one dated .json file is downloaded', files.length === 1 && files[0] === 'habitly-everything-' + day(0) + '.json', JSON.stringify(files));
    let all = {}; try { all = JSON.parse(await lastBlob()); } catch (_) {}
    check('it names itself and its version', all.format === 'habitly-export' && all.version === 1 && /sent nowhere/.test(all.about || ''));
    check('it holds the account', !!all.account && all.account.email === 'test@example.com' && all.account.name === 'Test User' && all.account.signInWith.join() === 'password', JSON.stringify(all.account));
    check('the stored profile', !!all.profile && all.profile.xp === 300);
    check('every habit of this account, deleted ones too, with notes, and nobody else\'s', !!all.habits && all.habits.map(h => h.name).sort().join() === 'Old,Read' && all.habits.find(h => h.name === 'Read').journals[0].text === 'A good chapter.', JSON.stringify((all.habits || []).map(h => h.name)));
    check('and what this device keeps', !!all.thisDevice && all.thisDevice.storage.theme === 'dark' && all.thisDevice.storage.habitly_sound === 'on' && Array.isArray(all.thisDevice.caches));
    check('the push token is not written out whole', !/SECRET9|abcdefghijklmnop/.test(JSON.stringify(all.profile || {})) && /ending in/.test(String((all.profile || {}).fcmToken)), String((all.profile || {}).fcmToken));
    check('it says it is done', /Your data was downloaded/.test(await ev(`document.getElementById('toast-container').textContent`)));
    check('analytics heard only the format', (await ev(`(window.__mockEvents || []).some(e => e.name === 'export' && e.params.format === 'json')`)) === true);
    for (const w of [320, 1280]) {
      await size(w, 760); await sleep(300);
      check(`${w}px: the data rows fit`, (await ev(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.settings-group[data-group="data"] button')].every(b => { const r = b.getBoundingClientRect(); return r.right <= innerWidth + 1 && (innerWidth > 700 || r.height >= 44); })`)) === true);
    }
    noExceptions();
  });

  // ── 84: reminder settings ───────────────────────────────
  const push = (perm, token = 'tok-A') => `(() => { window.__perm = ${JSON.stringify(perm)}; window.__mockFcmToken = ${JSON.stringify(token)};
    Object.defineProperty(Notification, 'permission', { get() { return window.__perm; }, configurable: true });
    Notification.requestPermission = async () => { window.__perm = 'granted'; return 'granted'; }; })();`;
  const stored = async () => JSON.parse(await ev(`JSON.stringify(__mockDB.users['u-test'] || {})`));
  const times = () => ev(`[...document.querySelectorAll('#remind-times select')].map(s => s.value).join(',')`);
  const pick = async (i, value) => { await ev(`(() => { const s = document.querySelectorAll('#remind-times select')[${i}]; s.value = ${JSON.stringify(String(value))}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(500); };
  const quiet = async (weekday, on) => { await ev(`(() => { const b = document.querySelector('#quiet-days input[value="${weekday}"]'); b.checked = ${on}; b.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(500); };
  const devices = () => ev(`[...document.querySelectorAll('#remind-devices li')].map(li => li.querySelector('.remind-device').textContent.replace(/\\s+/g, ' ').trim()).join(' | ')`);
  const remindersReady = () => waitFor(`document.querySelectorAll('#remind-times select')[0] && document.querySelectorAll('#remind-times select')[0].options.length === 24`, 8000);

  scenario('reminders: up to three reminder times can be chosen, to the hour', async () => {
    await boot({ seed: seed(PASSWORD, { profile: { xp: 300 }, extra: { habitly_reminders: 'off' } }) }); await toProfile();
    check('Profile has reminder settings', (await remindersReady()) && (await visible('#remind-times')));
    check('an account that never chose shows the morning and evening it already gets', (await times()) === '8,20,', await times());
    check('showing them stores nothing', !('remindAt' in await stored()), JSON.stringify(await stored()));
    check('three times at most: the first is always set, the others can be off', (await ev(`(() => { const s = [...document.querySelectorAll('#remind-times select')]; return s.length === 3 && s[0].options.length === 24 && s[1].options[0].value === '' && s[2].options[0].textContent === 'Off' && s.every(x => !!(x.getAttribute('aria-label') || x.labels.length)); })()`)) === true);
    await pick(0, 7);
    check('choosing an hour saves the list', JSON.stringify((await stored()).remindAt) === '[7,20]', JSON.stringify((await stored()).remindAt));
    await pick(2, 13);
    check('a third is kept in order', JSON.stringify((await stored()).remindAt) === '[7,13,20]' && (await times()) === '7,13,20', JSON.stringify((await stored()).remindAt) + ' ' + await times());
    await pick(1, 20);
    check('the same hour twice counts once', JSON.stringify((await stored()).remindAt) === '[7,20]' && (await times()) === '7,20,', JSON.stringify((await stored()).remindAt) + ' ' + await times());
    await pick(1, '');
    check('switching one off leaves the rest', JSON.stringify((await stored()).remindAt) === '[7]' && (await times()) === '7,,', await times());
    await ev(`window.__mockRemote('users', 'u-test', { remindAt: [6, 22] })`); await sleep(600);
    check('a change made on another device shows here', (await times()) === '6,22,', await times());
    check('analytics heard that times changed, and how many, not which', (await ev(`(window.__mockEvents || []).some(e => e.name === 'reminder_times_changed') && (window.__mockEvents || []).filter(e => e.name === 'reminder_times_changed').every(e => Object.keys(e.params).filter(k => !/^page_/.test(k)).join() === 'count')`)) === true);
    await ev(`location.reload()`); await sleep(800); await toProfile(); await remindersReady(); await sleep(400);
    check('and they are still there after a reload', (await times()) === '6,22,', await times());
    noExceptions();
  });

  scenario('reminders: quiet days can be chosen, and the settings fit a phone', async () => {
    await boot({ seed: seed(PASSWORD, { profile: { xp: 300, quietDays: [6] }, extra: { habitly_reminders: 'off' } }) }); await toProfile(); await remindersReady(); await sleep(300);
    check('seven days, each named, in a labelled group', (await ev(`(() => { const g = document.getElementById('quiet-days'), boxes = [...g.querySelectorAll('input[type="checkbox"]')]; return boxes.length === 7 && g.getAttribute('role') === 'group' && !!document.getElementById(g.getAttribute('aria-labelledby')) && boxes.map(b => b.value).sort().join('') === '0123456'; })()`)) === true);
    check('the stored quiet day is ticked', (await ev(`[...document.querySelectorAll('#quiet-days input:checked')].map(b => b.value).join()`)) === '6');
    await quiet(0, true);
    check('ticking another saves both, in order', JSON.stringify((await stored()).quietDays) === '[0,6]', JSON.stringify((await stored()).quietDays));
    await quiet(6, false);
    check('unticking saves what is left', JSON.stringify((await stored()).quietDays) === '[0]', JSON.stringify((await stored()).quietDays));
    await quiet(0, false);
    check('no quiet days is an empty list', JSON.stringify((await stored()).quietDays) === '[]');
    check('the rest of the profile is untouched', (await stored()).xp === 300 && !('remindAt' in await stored()) && !('devices' in await stored()), JSON.stringify(await stored()));
    for (const w of [320, 390, 1280]) {
      await size(w, 800); await sleep(300);
      check(`${w}px: the reminder settings fit, with 44px targets on a phone`, (await ev(`(() => { const g = document.querySelector('.settings-group[data-group="reminders"]'); if (document.documentElement.scrollWidth > innerWidth) return 'scrolls sideways';
        const bad = [...g.querySelectorAll('select, .day-chip, button')].filter(e => e.getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 1 || (innerWidth < 700 && r.height < 44); });
        return bad.length ? bad.map(e => e.tagName + ' ' + Math.round(e.getBoundingClientRect().height)).join() : true; })()`)) === true);
    }
    await boot({ seed: seed(PASSWORD, { profile: { xp: 300, quietDays: [6], remindAt: [7] }, extra: { habitly_reminders: 'off' } }), colorScheme: 'dark' }); await toProfile(); await remindersReady(); await sleep(300);
    check('dark: a ticked day stands out from an unticked one', (await ev(`(() => { const on = document.querySelector('#quiet-days input:checked').closest('.day-chip'), off = document.querySelector('#quiet-days input:not(:checked)').closest('.day-chip'); return getComputedStyle(on).backgroundColor !== getComputedStyle(off).backgroundColor; })()`)) === true);
    noExceptions();
  });

  scenario('reminders: each device registers itself, the list shows them, and any can be removed', async () => {
    const profile = { xp: 300, fcmToken: 'tok-B', devices: { phone0000001: { token: 'tok-B', label: 'Safari on iPhone', seen: day(12) } } };
    await boot({ seed: seed(PASSWORD, { profile }), initScript: push('granted') }); await toProfile(); await remindersReady();
    await waitFor(`Object.keys((__mockDB.users['u-test'] || {}).devices || {}).length === 2`, 6000); await sleep(400);
    let p = await stored();
    const mine = Object.keys(p.devices).find(k => k !== 'phone0000001');
    check('this device adds itself with its own token, a label and today', !!mine && p.devices[mine].token === 'tok-A' && / on /.test(p.devices[mine].label) && p.devices[mine].seen === day(0), JSON.stringify(p.devices));
    check('the other device is still registered', p.devices.phone0000001.token === 'tok-B');
    check('its name is a random one kept on this device', /^[a-z0-9]{12}$/.test(mine || '') && (await ev(`localStorage.getItem('habitly_device')`)) === mine, mine);
    check('the time zone is saved as before', p.tz === 'Africa/Lagos', p.tz);
    check('the list shows both, this one marked, newest first', /^[A-Za-z ]+ on [A-Za-z]+ ?This device · Seen today \| Safari on iPhone ?Seen \d+ [A-Z][a-z]{2}/.test(await devices()), await devices());
    check('no token is ever shown', !(await ev(`/tok-[AB]/.test(document.getElementById('page-profile').textContent)`)));
    check('each Remove says which device it stops', (await ev(`[...document.querySelectorAll('#remind-devices button')].map(b => b.getAttribute('aria-label')).join(' | ')`)).includes('Stop reminders on Safari on iPhone'));
    await ev(`[...document.querySelectorAll('#remind-devices li')].find(li => /iPhone/.test(li.textContent)).querySelector('button').click()`); await sleep(600);
    p = await stored();
    check('removing the other device takes it off the profile and the list', Object.keys(p.devices).join() === mine && !/iPhone/.test(await devices()), JSON.stringify(p.devices) + ' ' + await devices());
    check('and reminders still reach this one', p.fcmToken === 'tok-A' && (await ev(`document.getElementById('notif-toggle').checked`)) === true, p.fcmToken);
    await ev(`document.querySelector('#remind-devices button').click()`); await sleep(700);
    p = await stored();
    check('removing this device removes its token everywhere', !('fcmToken' in p) && Object.keys(p.devices || {}).length === 0, JSON.stringify(p));
    check('the switch goes off and stays off', (await ev(`document.getElementById('notif-toggle').checked`)) === false && (await ev(`localStorage.getItem('habitly_reminders')`)) === 'off');
    check('the list says no device has reminders', (await visible('#remind-devices-none')) && (await devices()) === '');
    await ev(`(() => { const t = document.getElementById('notif-toggle'); t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(900);
    p = await stored();
    check('switching reminders back on registers it again, under the same name', p.fcmToken === 'tok-A' && Object.keys(p.devices).join() === mine && !(await visible('#remind-devices-none')), JSON.stringify(p));
    noExceptions();
  });

  scenario('reminders: a profile from before the device list still works, and its one token can be removed', async () => {
    await boot({ seed: seed(PASSWORD, { profile: { xp: 300, fcmToken: 'tok-old' }, extra: { habitly_reminders: 'off' } }), initScript: push('granted') }); await toProfile(); await remindersReady(); await sleep(500);
    let p = await stored();
    check('a device with reminders off changes nothing on the profile', p.fcmToken === 'tok-old' && !('devices' in p) && !('remindAt' in p) && !('quietDays' in p), JSON.stringify(p));
    check('the list shows that one device, without a name', /A device set up earlier/.test(await devices()), await devices());
    await ev(`(() => { const t = document.getElementById('notif-toggle'); t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(900);
    p = await stored();
    check('turning reminders on here keeps the older device too', Object.values(p.devices || {}).map(d => d.token).sort().join() === 'tok-A,tok-old' && p.fcmToken === 'tok-A', JSON.stringify(p));
    await ev(`[...document.querySelectorAll('#remind-devices li')].find(li => /set up earlier/.test(li.textContent)).querySelector('button').click()`); await sleep(600);
    p = await stored();
    check('and the older one can be removed', Object.values(p.devices).map(d => d.token).join() === 'tok-A' && p.fcmToken === 'tok-A', JSON.stringify(p));
    await click('logout-btn'); await sleep(1200);
    p = await stored();
    check('signing out takes this device off the list', !('fcmToken' in p) && Object.keys(p.devices || {}).length === 0, JSON.stringify(p));
    noExceptions();
  });

  // ── 89: the privacy dashboard ───────────────────────────
  const fullHabits = () => ({
    a: H('Read', { completedDates: [day(1), day(0)], moods: { [day(1)]: 4 }, journals: [{ date: new Date().toISOString(), text: 'A private thought.' }] }),
    b: H('Run', { order: 2, archivedAt: Date.now(), archivedOn: day(3), completedDates: [day(5)] }),
    c: H('Old', { order: 3, deletedAt: Date.now() }),
  });
  const fullProfile = () => ({ xp: 300, streakShields: 1, tz: 'Africa/Lagos', remindAt: [7], fcmToken: 'tok-B-SECRET', devices: { phone0000001: { token: 'tok-B-SECRET', label: 'Safari on iPhone', seen: day(2) } } });
  const kept = { theme: 'dark', habitly_sound: 'on', 'habitly_notices_u-test': '[]', 'habitly_milestones_u-test': '{}', habitly_reminders: 'off' };
  const openPrivacy = async () => { await toProfile(); await click('privacy-open'); await waitFor(`!document.getElementById('privacy-modal').classList.contains('hidden') && !!document.querySelector('#privacy-body [data-part="device"]')`, 8000); await sleep(600); };
  const part = name => text(`#privacy-body [data-part="${name}"]`);

  scenario('privacy: one screen lists everything stored, in plain words', async () => {
    await boot({ seed: seed(PASSWORD, { habits: fullHabits(), profile: fullProfile(), extra: { ...kept, zz_stray: '1' } }) });
    check('Profile has a way in', (await toProfile(), await visible('#privacy-open')));
    await openPrivacy();
    check('the screen is a named dialog with a handle and a way out', (await text('#privacy-title')) === 'What Habitly stores' && (await ev(`!!document.querySelector('#privacy-modal .dialog > .sheet-handle') && !!document.querySelector('#privacy-modal [data-dismiss]') && document.getElementById('privacy-modal').getAttribute('aria-labelledby') === 'privacy-title'`)) === true);
    const account = await part('account');
    check('the account: name, address and how it signs in', /Test User/.test(account) && /test@example\.com/.test(account) && /password/i.test(account), account);
    check('and what is kept with it, in words', /Your XP/.test(account) && /Your streak shields/.test(account) && /Your time zone/.test(account) && /Your reminder times/.test(account) && !/remindAt|fcmToken|streakShields/.test(account), account);
    const habits = await part('habits');
    check('habits, check-ins, notes and moods as counts', /3 habits/.test(habits) && /1 archived/.test(habits) && /1 in Recently deleted/.test(habits) && /3 check-ins/.test(habits) && /1 note(?!s)/.test(habits) && /1 mood(?!s)/.test(habits), habits);
    check('never what a note says', !(await ev(`/private thought/i.test(document.getElementById('privacy-modal').textContent)`)));
    const device = await part('device');
    check('this device: each kind of thing kept, in plain words', /How the app looks and sounds/.test(device) && /Your notifications list/.test(device) && /What you have already been shown/.test(device) && /Reminders on this device/.test(device) && /The app itself/.test(device) && /for offline use/.test(device), device);
    check('with no storage names in it', !/habitly_|localStorage|theme\b/.test(device.replace(/zz_stray/g, '')), device);
    check('and anything it cannot describe is still listed, by name', /zz_stray/.test(device), device);
    const reminders = await part('reminders');
    check('the devices that get reminders, without their tokens', /Safari on iPhone/.test(reminders) && !(await ev(`/tok-B|SECRET/.test(document.getElementById('privacy-modal').textContent)`)), reminders);
    check('the choice about usage data, as it stands', (await ev(`document.getElementById('privacy-analytics').checked === document.getElementById('analytics-toggle').checked && document.getElementById('privacy-analytics').checked === true`)) === true && /never what you type/i.test(await part('analytics')));
    check('a control beside each part', (await ev(`['privacy-delete', 'privacy-download', 'privacy-clear', 'privacy-analytics'].every(id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; }) && !!document.querySelector('#privacy-body [data-part="reminders"] button')`)) === true);
    check('and a link to the privacy policy', (await ev(`(document.querySelector('#privacy-modal a[href="/privacy.html"]') || {}).textContent || ''`)).length > 5);
    check('headings are in order under the title', (await ev(`[...document.querySelectorAll('#privacy-modal h2, #privacy-modal h3')].map(h => h.tagName).join('')`)) === 'H2H3H3H3H3H3');
    for (const w of [320, 1280]) {
      await size(w, 700); await sleep(300);
      check(`${w}px: the screen fits and scrolls inside itself`, (await ev(`(() => { const d = document.querySelector('#privacy-modal .dialog').getBoundingClientRect(); const wide = [...document.querySelectorAll('#privacy-body *')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1); return document.documentElement.scrollWidth <= innerWidth && d.left >= 0 && d.right <= innerWidth + 1 && d.bottom <= innerHeight + 1 && !wide.length; })()`)) === true);
      check(`${w}px: every control is at least 44px tall on a phone`, (await ev(`innerWidth > 700 || [...document.querySelectorAll('#privacy-modal button, #privacy-modal .toggle')].filter(b => b.getClientRects().length).every(b => b.getBoundingClientRect().height >= 44 || b.closest('.toggle'))`)) === true);
    }
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300);
    check('Escape closes it', !(await visible('#privacy-modal')));
    noExceptions();
  });

  scenario('privacy: every key the app really writes is one the dashboard describes', async () => {
    await boot({ seed: { ...seed(PASSWORD, { habits: { a: H('Read'), b: H('Run', { order: 2 }) }, profile: { xp: 300 } }), habitly_recap: null }, initScript: push('granted') }); await ready();
    // Use the app the way a person would, so that it writes what it writes
    await ev(`document.querySelector('#page-home .habit-item .habit-check, #page-home .habit-item [data-action="toggle"]')?.click()`); await sleep(900);
    await ev(`location.hash = '#stats'`); await sleep(900);
    await ev(`document.querySelector('#stats-period [data-period="year"]')?.click()`); await sleep(400);
    await toProfile();
    for (const id of ['dark-mode-toggle', 'sound-toggle', 'haptics-toggle', 'mood-toggle', 'recap-toggle', 'confirm-toggle', 'analytics-toggle'])
      await ev(`(() => { const t = document.getElementById(${JSON.stringify(id)}); t.checked = !t.checked; t.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(500);
    await ev(`document.getElementById('notices-btn').click()`); await sleep(400);
    await ev(`document.querySelectorAll('.modal:not(.hidden) [data-dismiss]').forEach(b => b.click())`); await sleep(300);
    await ev(`location.hash = '#home'`); await sleep(500);
    const found = JSON.parse(await ev(`(async () => { const m = await import('/privacy.js?v=1'); const own = s => Object.keys(s).filter(k => !k.startsWith('mock_'));
      return JSON.stringify({ local: own(localStorage), session: own(sessionStorage), missing: [...own(localStorage).filter(k => !m.describeKey(k, 'local')), ...own(sessionStorage).filter(k => !m.describeKey(k, 'session'))] }); })()`));
    check('the app wrote a fair number of things', found.local.length >= 10, found.local.join(', '));
    check('and every one of them is described', found.missing.length === 0, found.missing.join(', '));
    await openPrivacy();
    check('so the dashboard has nothing of its own that it cannot name', (await ev(`[...document.querySelectorAll('#privacy-body [data-unknown]')].every(li => /mock_/.test(li.textContent))`)) === true, await part('device'));
    noExceptions();
  });

  scenario('privacy: the controls beside each part work from the dashboard', async () => {
    await boot({ seed: seed(PASSWORD, { habits: fullHabits(), profile: fullProfile(), extra: kept }), initScript: spy }); await openPrivacy();
    await ev(`(() => { const t = document.getElementById('privacy-analytics'); t.checked = false; t.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(400);
    check('usage data can be switched off here, and Settings agrees', (await ev(`localStorage.getItem('habitly_analytics')`)) === 'off' && (await ev(`document.getElementById('analytics-toggle').checked`)) === false);
    const before = await ev(`(window.__mockEvents || []).length`);
    await ev(`document.querySelector('#privacy-body [data-part="reminders"] button').click()`); await sleep(700);
    check('a reminder device can be removed here', !('fcmToken' in await stored()) && Object.keys((await stored()).devices || {}).length === 0 && /No device/i.test(await part('reminders')), JSON.stringify(await stored()) + ' ' + await part('reminders'));
    check('with usage data off, nothing more was recorded', (await ev(`(window.__mockEvents || []).length`)) === before);
    await click('privacy-download'); await sleep(1200);
    check('everything can be downloaded from here', (await ev(`window.__files.join()`)) === 'habitly-everything-' + day(0) + '.json', await ev(`window.__files.join()`));
    await click('privacy-delete'); await sleep(900);
    check('deleting the account leads to its own dialog, which asks first', (await visible('#account-modal')) && (await text('#account-title')) === 'Delete your account' && !(await visible('#privacy-modal')) && (await state()).user);
    await click('account-cancel'); await sleep(300);
    check('and cancelling there deletes nothing', (await state()).h.length === 3);
    noExceptions();
  });

  scenario('privacy: clearing this device signs out and removes what was kept here, not the account', async () => {
    // What the "server" held just before the device was wiped is passed across the reload in window.name
    const keep = `const _clear = Storage.prototype.clear; Storage.prototype.clear = function () { if (this === localStorage) window.name = localStorage.getItem('mock_fb_db') || ''; return _clear.call(this); };`;
    await boot({ seed: seed(PASSWORD, { habits: fullHabits(), profile: fullProfile(), extra: kept }), initScript: keep }); await openPrivacy();
    await ev(`caches.open('habitly-gen-test').then(c => c.put('/x', new Response('x')))`);
    await click('privacy-clear'); await sleep(300);
    check('it asks first, saying what goes and what stays', (await visible('#privacy-clear-yes')) && /signs you out/i.test(await part('device')) && /not deleted/i.test(await part('device')), await part('device'));
    await click('privacy-clear-no'); await sleep(300);
    check('Keep changes nothing', !(await visible('#privacy-clear-yes')) && (await ev(`localStorage.getItem('theme')`)) === 'dark' && (await state()).user);
    await click('privacy-clear'); await sleep(300);
    await click('privacy-clear-yes');
    check('after clearing, the sign-in screen is shown', await waitFor(`!!document.getElementById('auth-screen') && !document.getElementById('auth-screen').classList.contains('hidden') && !document.getElementById('loading-screen') && !window.__mockAuth?.currentUser`, 15000));
    await sleep(500);
    const left = await ev(`Object.keys(localStorage).filter(k => !k.startsWith('mock_')).join()`);
    check('nothing that was kept here is left', !/theme|habitly_sound|habitly_notices|habitly_milestones|habitly_reminders|habitly_device/.test(left), left);
    check('the offline copy of the app is gone too', (await ev(`caches.keys().then(k => k.includes('habitly-gen-test'))`)) === false);
    const server = JSON.parse((await ev(`window.name`)) || '{}');
    check('the account and its habits were not touched', Object.keys(server.habits || {}).length === 3 && !!(server.users || {})['u-test'] && server.users['u-test'].xp === 300, JSON.stringify(Object.keys(server.habits || {})));
    await ev(`window.name = ''`);
    noExceptions();
  });
  // ── Review of batch 9 ───────────────────────────────────
  scenario('review 9: a delete dialog left open until the sign-in is old asks who you are before erasing anything', async () => {
    const habits = { a: H('Read'), b: H('Run', { order: 2 }) };
    await boot({ seed: seed(PASSWORD, { habits }) }); await toProfile();
    await openAccount('delete-account-btn');
    check('with a sign-in from a moment ago, no password is asked for', !(await visible('#account-current')));
    await ev(`window.__mockAuthAgeMs = 3600000; 0`);                 // the dialog sat open: the sign-in is now old
    await save(900);
    let s = await state();
    check('pressing Delete then erases nothing', s.h.length === 2 && s.u.length === 1 && s.user, JSON.stringify(s));
    check('and the same dialog now asks for the password', (await visible('#account-modal')) && (await visible('#account-current')) && /confirm it is you/i.test(await text('#account-note')), await text('#account-note'));
    await fill('account-current', 'right-pass'); await save(1400);
    s = await state();
    check('with it, the account is erased', s.h.length === 0 && s.u.length === 0 && !s.user, JSON.stringify(s));
    noExceptions();
  });

  scenario('review 9: where the Google window cannot open, deleting says what to do instead and erases nothing', async () => {
    for (const code of ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment']) {
      await boot({ seed: seed(GOOGLE), initScript: `window.__mockAuthAgeMs = 3600000; window.__mockPopupError = ${JSON.stringify(code)};` }); await toProfile();
      await openAccount('delete-account-btn');
      await save(800);
      const said = await text('#account-note'), s = await state();
      check(`${code}: nothing is erased`, s.h.length === 1 && s.u.length === 1 && s.user, JSON.stringify(s));
      check(`${code}: it gives a way that works: sign out, sign in, delete straight away`, /sign out/i.test(said) && /sign back in/i.test(said) && /straight away/i.test(said) && /nothing was deleted/i.test(said), said);
    }
    noExceptions();
  });
  scenario('review 9: a device removed from the list on another device stays removed', async () => {
    const profile = { xp: 300, fcmToken: 'tok-B', devices: { phone0000001: { token: 'tok-B', label: 'Safari on iPhone', seen: day(1) } } };
    // This computer registered before (it has its name and the mark that the server had it), and is no longer listed
    await boot({ seed: seed(PASSWORD, { profile, extra: { habitly_device: 'thispc000001', habitly_device_on: '1' } }), initScript: push('granted') }); await toProfile(); await remindersReady(); await sleep(1500);
    let p = await stored();
    check('opening the app here does not put it back', Object.keys(p.devices).join() === 'phone0000001' && p.fcmToken === 'tok-B', JSON.stringify(p.devices));
    check('reminders show as off on this device', (await ev(`document.getElementById('notif-toggle').checked`)) === false && (await ev(`localStorage.getItem('habitly_reminders')`)) === 'off');
    await ev(`location.reload()`); await sleep(1500); await toProfile(); await remindersReady(); await sleep(1200);
    check('nor does the next start', Object.keys((await stored()).devices).join() === 'phone0000001');
    await ev(`(() => { const t = document.getElementById('notif-toggle'); t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await waitFor(`Object.keys((__mockDB.users['u-test'] || {}).devices || {}).length === 2`, 6000).catch(() => {});
    p = await stored();
    check('turning reminders on here again registers it, under the same name', !!p.devices.thispc000001 && p.devices.thispc000001.token === 'tok-A' && !!p.devices.phone0000001, JSON.stringify(p.devices));
    noExceptions();
  });

  scenario('review 9: clearing this device also stops reminders reaching it', async () => {
    // A stand-in for the browser's push subscription and service worker, which records what was done to it
    const sw = `(() => { const reg = { pushManager: { getSubscription: async () => ({ unsubscribe: async () => { window.name += 'unsubscribed,'; return true; } }) }, unregister: async () => { window.name += 'unregistered,'; return true; } };
      ServiceWorkerContainer.prototype.getRegistrations = async () => [reg]; })();`;
    await boot({ seed: seed(PASSWORD, { habits: fullHabits(), profile: fullProfile(), extra: kept }), initScript: sw }); await openPrivacy();
    await click('privacy-clear'); await sleep(300);
    check('the question says reminders stop here too', /reminders/i.test(await part('device')), await part('device'));
    await ev(`window.name = ''`);
    await click('privacy-clear-yes');
    await waitFor(`!!document.getElementById('auth-screen') && !document.getElementById('auth-screen').classList.contains('hidden') && !document.getElementById('loading-screen')`, 15000);
    const did = await ev(`window.name`);
    check('the push subscription is cancelled, so nothing can be shown here', /unsubscribed/.test(did), did);
    check('and the background worker is removed', /unregistered/.test(did), did);
    await ev(`window.name = ''`);
    noExceptions();
  });
  scenario('review 9: the merged settings sections are single cards, and reminder times follow the chosen clock', async () => {
    await boot({ seed: seed(PASSWORD, { profile: { xp: 300 }, extra: { habitly_reminders: 'off' } }) }); await toProfile(); await remindersReady(); await sleep(300);
    const groups = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#settings .settings-group:not(.is-empty)')].map(g => { const c = getComputedStyle(g), first = getComputedStyle(document.querySelector('#settings .settings-group[data-group="habits"]')); return { g: g.dataset.group, same: c.paddingTop === first.paddingTop && c.marginTop === first.marginTop && c.display === first.display && c.borderTopWidth === first.borderTopWidth, h3: g.querySelectorAll('h3').length }; }))`));
    check('every section is laid out the same way, with one heading', groups.length >= 8 && groups.every(g => g.same && g.h3 === 1), JSON.stringify(groups.filter(g => !g.same || g.h3 !== 1)));
    const label = () => ev(`document.querySelector('#remind-times select').options[7].textContent.trim()`);
    check('reminder times start on the 12 hour clock', /am$/i.test(await label()), await label());
    await ev(`(() => { const r = document.querySelector('input[name="time-format"][value="24"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(500);
    check('choosing the 24 hour clock rewrites them at once', /^\d\d:00$/.test(await label()), await label());
    for (const w of [320, 1280]) {
      await size(w, 800); await sleep(300);
      check(`${w}px: Profile with every section filled does not scroll sideways`, await ev(`document.documentElement.scrollWidth <= innerWidth`));
    }
    noExceptions();
  });
};
