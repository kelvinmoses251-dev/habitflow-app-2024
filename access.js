// access.js: accessibility settings kept on this device (roadmap item 88). A high-contrast theme and a switch
// that reduces motion.
//
// Both are shown as attributes on <html>, which style.css reads:
//   data-contrast="more"   the high-contrast theme. With nothing chosen it follows the system's "more contrast"
//                          setting; a choice made here (on or off) wins, as with the dark theme.
//   data-motion="reduce"   the in-app switch. It does what the system's "reduce motion" setting does. When the system
//                          setting is on, motion is reduced whatever the switch says: the system wins.
// The short script in the head of index.html sets the same attributes before the first paint;
// tests/access.test.js runs it against this file so the two cannot drift apart.
//
// Unit tests: node --test tests/access.test.js

export const KEYS = { contrast: 'habitly_contrast', motion: 'habitly_motion' };

// stored: 'more' | 'off' | anything else (nothing chosen). system: does the device ask for more contrast?
export const wantsContrast = (stored, system) => stored === 'more' || (stored !== 'off' && !!system);
// stored: 'reduce' | anything else. The in-app switch on its own (the system setting is read by CSS and by reducedMotion()).
export const wantsLessMotion = stored => stored === 'reduce';

export function readAccess(storage) {
  const get = k => { try { return storage.getItem(k); } catch (_) { return null; } };
  const c = get(KEYS.contrast), m = get(KEYS.motion);
  return { contrast: c === 'more' || c === 'off' ? c : null, motion: m === 'reduce' ? 'reduce' : null };
}
// What goes on <html>: null means "no attribute"
export function attrsFor(access, system = {}) {
  return { 'data-contrast': wantsContrast(access.contrast, system.contrast) ? 'more' : null, 'data-motion': wantsLessMotion(access.motion) ? 'reduce' : null };
}
export function applyAccess(access, system, root) {
  for (const [name, value] of Object.entries(attrsFor(access, system))) value === null ? root.removeAttribute(name) : root.setAttribute(name, value);
}
// A choice of contrast is always kept, on or off, so it holds whatever the system says later
export function saveContrast(storage, on) {
  try { storage.setItem(KEYS.contrast, on ? 'more' : 'off'); } catch (_) { /* the choice lasts for this visit */ }
  return on ? 'more' : 'off';
}
// The motion switch is kept only while it is on
export function saveMotion(storage, reduce) {
  try { reduce ? storage.setItem(KEYS.motion, 'reduce') : storage.removeItem(KEYS.motion); } catch (_) { /* the choice lasts for this visit */ }
  return reduce ? 'reduce' : null;
}

// ── In the page ────────────────────────────────────────────
const media = q => (typeof matchMedia === 'function' ? matchMedia(q) : { matches: false });
export const systemContrast = () => media('(prefers-contrast: more)').matches;
export const systemLessMotion = () => media('(prefers-reduced-motion: reduce)').matches;
// Should this animation be skipped? True when either the system setting or the in-app switch asks for less motion.
export const reducedMotion = () => systemLessMotion() || (typeof document !== 'undefined' && document.documentElement.getAttribute('data-motion') === 'reduce');

// The two switches on Profile (#contrast-toggle, #motion-toggle). onChange(what) runs after a change has been applied.
export function initAccess({ doc = document, storage = localStorage, onChange = () => {} } = {}) {
  let access = readAccess(storage);
  const contrast = doc.getElementById('contrast-toggle'), motion = doc.getElementById('motion-toggle'), hint = doc.getElementById('motion-hint');
  const draw = () => {
    applyAccess(access, { contrast: systemContrast() }, doc.documentElement);
    if (contrast) contrast.checked = wantsContrast(access.contrast, systemContrast());
    if (motion) {
      const system = systemLessMotion();
      motion.checked = system || wantsLessMotion(access.motion);
      motion.disabled = system;                                 // the device already asks for it: nothing to switch
      if (hint) hint.hidden = !system;
    }
  };
  draw();
  if (contrast) contrast.addEventListener('change', () => { access = { ...access, contrast: saveContrast(storage, contrast.checked) }; draw(); onChange('contrast'); });
  if (motion) motion.addEventListener('change', () => { access = { ...access, motion: saveMotion(storage, motion.checked) }; draw(); onChange('motion'); });
  // The system settings can change while the app is open
  for (const q of ['(prefers-contrast: more)', '(prefers-reduced-motion: reduce)']) {
    const m = media(q);
    if (m.addEventListener) m.addEventListener('change', () => { draw(); onChange(q.includes('contrast') ? 'contrast' : 'motion'); });
  }
  return { get: () => ({ ...access }), refresh: () => { access = readAccess(storage); draw(); } };
}

// ── What a screen reader meets ─────────────────────────────
// The audit of Home, the habit sheet, Stats, Profile and every dialog found three gaps, closed here so that the
// page's own markup is left as it is:
//   no way past the navigation   a "Skip to content" link, the first Tab stop in the app
//   a change of page was silent  a polite live region that names the page arrived at
//   the profile picture          it opened the file picker on a tap only; it is now a button with a name
// (The fourth, a dialog that focuses its own field not handing focus back, is fixed in ui.js.)
// Returns { announce(text) }.
export function initScreenReaderHelp({ doc = document } = {}) {
  const app = doc.getElementById('app'), main = doc.querySelector('main');
  let status = null;
  if (app && main) {
    if (!main.id) main.id = 'main';
    main.tabIndex = -1;                                          // can take focus from the link, but is not a Tab stop
    const skip = doc.createElement('a');
    skip.className = 'skip-link'; skip.href = '#' + main.id; skip.textContent = 'Skip to content';
    // The address holds the app's route, so the link moves focus itself and leaves the address alone
    skip.addEventListener('click', e => { e.preventDefault(); main.focus(); });
    app.prepend(skip);
    status = doc.createElement('p');
    status.id = 'route-status'; status.className = 'sr-only';
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    app.append(status);
  }
  const picture = doc.getElementById('ava-upload-trigger');
  if (picture && !/^(BUTTON|A)$/.test(picture.tagName)) {
    picture.setAttribute('role', 'button'); picture.tabIndex = 0;
    if (!picture.getAttribute('aria-label')) picture.setAttribute('aria-label', 'Change profile picture');
    picture.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();                                        // Space would scroll the page
      picture.click();
    });
  }
  return { announce: text => { if (status) status.textContent = text; } };
}
