// personalise.js: how the app looks on this device (roadmap item 83). An accent colour, how tightly things are
// packed, and how big the text is.
//
// The three choices are kept in localStorage only (they describe a screen, not a person, so a phone and a desktop
// can differ) and are shown as attributes on <html>: data-accent, data-density, data-text. style.css does the
// rest. A default sets no attribute and keeps no value, so a device that never opened these settings looks exactly
// as it did before they existed. The short script in the head of index.html sets the same attributes before the
// first paint; tests/personalise.test.js runs it against this file so the two cannot drift apart.
//
// Unit tests: node --test tests/personalise.test.js

export const ACCENTS = [
  { id: 'indigo', name: 'Indigo' }, { id: 'blue', name: 'Blue' }, { id: 'teal', name: 'Teal' },
  { id: 'green', name: 'Green' }, { id: 'copper', name: 'Copper' }, { id: 'rose', name: 'Rose' },
];
export const DENSITIES = [{ id: 'comfortable', name: 'Comfortable' }, { id: 'compact', name: 'Compact' }];
export const TEXT_SIZES = [{ id: 'small', name: 'Small' }, { id: 'default', name: 'Default' }, { id: 'large', name: 'Large' }, { id: 'larger', name: 'Largest' }];
export const DEFAULTS = { accent: 'indigo', density: 'comfortable', text: 'default' };
export const KEYS = { accent: 'habitly_accent', density: 'habitly_density', text: 'habitly_text' };
const CHOICES = { accent: ACCENTS, density: DENSITIES, text: TEXT_SIZES };
const NAMES = Object.keys(DEFAULTS);

// Anything that is not one of the choices is the default
export function normalise(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(NAMES.map(n => [n, CHOICES[n].some(c => c.id === src[n]) ? src[n] : DEFAULTS[n]]));
}
export function readLook(storage) {
  const raw = {};
  for (const n of NAMES) { try { raw[n] = storage.getItem(KEYS[n]); } catch (_) { /* storage blocked: defaults */ } }
  return normalise(raw);
}
export function saveLook(storage, look) {
  const next = normalise(look);
  for (const n of NAMES) {
    try { next[n] === DEFAULTS[n] ? storage.removeItem(KEYS[n]) : storage.setItem(KEYS[n], next[n]); } catch (_) { /* the choice lasts for this visit */ }
  }
  return next;
}
// What goes on <html>: null means "no attribute"
export function attrsFor(look) {
  const l = normalise(look);
  return Object.fromEntries(NAMES.map(n => ['data-' + n, l[n] === DEFAULTS[n] ? null : l[n]]));
}
export function applyLook(look, root) {
  for (const [name, value] of Object.entries(attrsFor(look))) value === null ? root.removeAttribute(name) : root.setAttribute(name, value);
}

// ── Contrast (WCAG 2) ──────────────────────────────────────
export function luminance(hex) {
  const h = String(hex).replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + .05) / (lo + .05);
}

// ── The rows on Profile ────────────────────────────────────
// Radio buttons named accent, density and text. onChange(look, what) runs after a choice has been applied.
export function initLook({ doc = document, storage = localStorage, onChange = () => {} } = {}) {
  let look = readLook(storage);
  const show = () => NAMES.forEach(n => doc.querySelectorAll(`input[type="radio"][name="${n}"]`).forEach(r => { r.checked = r.value === look[n]; }));
  applyLook(look, doc.documentElement);
  show();
  NAMES.forEach(n => doc.querySelectorAll(`input[type="radio"][name="${n}"]`).forEach(r => r.addEventListener('change', () => {
    if (!r.checked) return;
    look = saveLook(storage, { ...look, [n]: r.value });
    applyLook(look, doc.documentElement);
    show();
    onChange(look, n);
  })));
  return { get: () => ({ ...look }), refresh: () => { look = readLook(storage); applyLook(look, doc.documentElement); show(); } };
}
