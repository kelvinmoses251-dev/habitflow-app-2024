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
};
