// shortcuts.js: keyboard shortcuts (roadmap batch 8). One table says which keys do what; it drives both the
// handler and the cheat sheet, so the sheet can never list a key that does nothing.
//
// Pure: createKeys() turns key presses into action names. app.js carries the actions out and decides whether the
// person is typing or a dialog is open. Unit tests: node --test tests/shortcuts.test.js

export const SEQUENCE_MS = 1200;                              // how long "g" waits for its second key

// keys: what to show (one key, or two pressed one after the other). id: the action.
export const SHORTCUTS = [
  { group: 'Anywhere', keys: ['?'], id: 'help', does: 'Show this list' },
  { group: 'Anywhere', keys: ['Ctrl', 'K'], id: 'palette', does: 'Search and commands (Cmd K on a Mac)' },
  { group: 'Anywhere', keys: ['/'], id: 'palette', does: 'Search and commands' },
  { group: 'Anywhere', keys: ['N'], id: 'new', does: 'New habit' },
  { group: 'Go to', keys: ['G', 'H'], id: 'go:home', does: 'Home' },
  { group: 'Go to', keys: ['G', 'S'], id: 'go:stats', does: 'Stats' },
  { group: 'Go to', keys: ['G', 'P'], id: 'go:profile', does: 'Profile' },
  { group: 'On Home', keys: ['J'], id: 'next', does: 'Next habit' },
  { group: 'On Home', keys: ['K'], id: 'prev', does: 'Previous habit' },
  { group: 'On Home', keys: ['Space'], id: 'toggle', does: 'Complete the habit in focus' },
  { group: 'On Home', keys: ['E'], id: 'edit', does: 'Edit the habit in focus' },
  { group: 'In a dialog', keys: ['Esc'], id: 'close', does: 'Close it' },
];

const SINGLE = { '?': 'help', '/': 'palette', n: 'new', j: 'next', k: 'prev', e: 'edit' };
const AFTER_G = { h: 'go:home', s: 'go:stats', p: 'go:profile' };

// feed(press) -> an action name, or null. press: { key, ctrlKey, metaKey, altKey, typing, dialog }.
// Nothing fires while typing in a field, while a dialog is open, or with Ctrl, Cmd or Alt held.
export function createKeys(now = () => Date.now()) {
  let waitingSince = -Infinity;
  return {
    feed(press) {
      if (!press || typeof press.key !== 'string') return null;
      if (press.typing || press.dialog || press.ctrlKey || press.metaKey || press.altKey) { waitingSince = -Infinity; return null; }
      const key = press.key.length === 1 ? press.key.toLowerCase() : press.key;
      if (now() - waitingSince <= SEQUENCE_MS) {              // the second key of "g ..."
        waitingSince = -Infinity;
        return AFTER_G[key] || null;
      }
      if (key === 'g') { waitingSince = now(); return null; }
      return SINGLE[key] || null;
    },
  };
}
