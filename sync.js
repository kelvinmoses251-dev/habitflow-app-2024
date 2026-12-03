// sync.js: is everything saved? (roadmap batch 8)
//
// The app never waits for a write: a change shows at once and is sent in the background. This keeps count of what
// has been sent and not yet acknowledged, and says so honestly. Pure: app.js feeds it and draws the result.
// Unit tests: node --test tests/sync.test.js

export const SLOW_MS = 5000;                                   // a write unanswered for this long is "waiting", not "saving"

// "just now", "2 minutes ago", "3 hours ago", else the time of day or the date.
export function agoWords(then, now = Date.now()) {
  if (!Number.isFinite(then)) return '';
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 45) return 'just now';
  if (s < 90) return 'a minute ago';
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  if (s < 5400) return 'an hour ago';
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  const d = new Date(then);
  return `on ${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
}

const changes = n => `${n} ${n === 1 ? 'change' : 'changes'}`;

// What to say. s: { online, pending, failed, oldest (ms the longest-waiting write has waited), lastSynced, now }.
//   saved     nothing waiting                         saving   sent, answer expected any moment
//   waiting   sent a while ago, or offline: kept on this device and will go when it can (retry is offered)
//   offline   offline with nothing waiting            problem  the server refused something (it will not retry)
// It never says "Saved" while anything is waiting or was refused.
export function syncState(s = {}) {
  const pending = Math.max(0, s.pending | 0), failed = Math.max(0, s.failed | 0), online = s.online !== false;
  const last = Number.isFinite(s.lastSynced) ? `Last synced ${agoWords(s.lastSynced, s.now)}.` : 'Not synced yet in this visit.';
  if (failed) return { kind: 'problem', label: `${changes(failed)} not saved`, detail: `The server refused ${failed === 1 ? 'a change' : changes(failed)}. Check what you changed last and make it again; you may need to sign in again.${pending ? ` ${changes(pending)} more ${pending === 1 ? 'is' : 'are'} still waiting.` : ''}`, retry: pending > 0, dismiss: true };
  const older = Number.isFinite(s.older) && s.older >= 0;         // changes sent in an earlier visit or another tab are still unanswered
  if (!online && !pending && older) return { kind: 'waiting', label: 'Changes waiting', detail: `You are offline. Changes made earlier are saved on this device and will be sent when you are back online. ${last}`, retry: true, dismiss: false };
  if (!online) return pending
    ? { kind: 'waiting', label: `${changes(pending)} waiting`, detail: `You are offline. ${pending === 1 ? 'It is' : 'They are'} saved on this device and will be sent when you are back online. ${last}`, retry: true, dismiss: false }
    : { kind: 'offline', label: 'Offline', detail: `You are offline. Anything you change is kept on this device and sent when you are back online. ${last}`, retry: true, dismiss: false };
  if (pending && (s.oldest || 0) >= SLOW_MS) return { kind: 'waiting', label: `${changes(pending)} waiting`, detail: `${pending === 1 ? 'A change has' : 'Some changes have'} not reached the server yet. ${pending === 1 ? 'It is' : 'They are'} saved on this device and will keep trying. ${last}`, retry: true, dismiss: false };
  if (pending) return { kind: 'saving', label: 'Saving', detail: `Sending ${changes(pending)}. ${last}`, retry: false, dismiss: false };
  if (older) return s.older >= SLOW_MS
    ? { kind: 'waiting', label: 'Changes waiting', detail: `Changes made earlier have not reached the server yet. They are saved on this device and will be sent as soon as it answers. ${last}`, retry: true, dismiss: false }
    : { kind: 'saving', label: 'Saving', detail: `Sending changes made earlier. ${last}`, retry: false, dismiss: false };
  return { kind: 'saved', label: 'Saved', detail: `Everything is saved. ${last}`, retry: false, dismiss: false };
}

// The counter. begin() when a write is sent; the function it returns is called with true (acknowledged) or false
// (refused). onChange fires on every change so the page can redraw.
export function createSync(onChange = () => {}, now = () => Date.now()) {
  const sent = new Set();                                       // start times of writes still unanswered
  let failed = 0, lastSynced = NaN, older = null;              // older: a check for earlier, uncounted writes is still out
  const api = {
    begin() {
      const mark = { at: now() };
      sent.add(mark); onChange();
      return ok => {
        if (!sent.delete(mark)) return;                        // answered once only
        if (ok) lastSynced = now(); else failed++;
        onChange();
      };
    },
    // Writes this page did not make (an earlier visit, another tab) may still be queued. Call when asking the
    // database whether any are; call what it returns when it says none are left. Only the latest check counts.
    earlier() {
      const mark = { at: now() };
      older = mark; onChange();
      return () => { if (older !== mark) return; older = null; lastSynced = now(); onChange(); };
    },
    synced() { lastSynced = now(); onChange(); },              // the server has answered a read
    clearFailed() { failed = 0; onChange(); },
    reset() { sent.clear(); failed = 0; lastSynced = NaN; older = null; onChange(); },
    snapshot(online = true) {
      let oldest = 0;
      for (const m of sent) oldest = Math.max(oldest, now() - m.at);
      return { online, pending: sent.size, failed, oldest, lastSynced, older: older ? now() - older.at : -1, now: now() };
    },
  };
  return api;
}
