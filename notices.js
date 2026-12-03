// notices.js: the in-app notification centre (roadmap batch 8).
//
// Things worth a second look are kept in a short list on this device: a milestone reached, a level gained, an
// achievement earned, a streak shield used, and a reminder that arrived while the app was open. Pure: the list is
// plain data, storage is passed in. app.js adds to it and draws it. Unit tests: node --test tests/notices.test.js

export const NOTICES_KEPT = 30;
export const KINDS = ['milestone', 'level', 'achievement', 'shield', 'reminder'];
const clean = n => n && typeof n === 'object' && typeof n.id === 'string' && n.id && KINDS.includes(n.kind) && typeof n.title === 'string' && n.title && Number.isFinite(n.at);
const tidy = n => ({ id: n.id, kind: n.kind, title: n.title.slice(0, 120), text: typeof n.text === 'string' ? n.text.slice(0, 240) : '', at: n.at, read: n.read === true });

// The list with one more notice at the top. The same id is never added twice (a milestone is reached once), and
// only the newest are kept.
export function addNotice(list, notice) {
  const kept = (Array.isArray(list) ? list : []).filter(clean).map(tidy);
  if (!clean(notice) || kept.some(n => n.id === notice.id)) return kept;
  return [tidy({ ...notice, read: false }), ...kept].sort((a, b) => b.at - a.at).slice(0, NOTICES_KEPT);
}
export const unreadCount = list => (Array.isArray(list) ? list : []).filter(n => clean(n) && n.read !== true).length;
export const markAllRead = list => (Array.isArray(list) ? list : []).filter(clean).map(n => ({ ...tidy(n), read: true }));

// Kept per account on this device.
export const noticesKey = uid => `habitly_notices_${uid || ''}`;
export function loadNotices(store, uid) {
  try { const v = JSON.parse(store.getItem(noticesKey(uid)) || '[]'); return (Array.isArray(v) ? v : []).filter(clean).map(tidy).sort((a, b) => b.at - a.at).slice(0, NOTICES_KEPT); } catch (_) { return []; }
}
export function saveNotices(store, uid, list) {
  try { store.setItem(noticesKey(uid), JSON.stringify((Array.isArray(list) ? list : []).filter(clean).map(tidy).slice(0, NOTICES_KEPT))); return true; } catch (_) { return false; }
}

// When it happened, briefly: "Today, 14:05", "Yesterday, 08:30", "12 Nov".
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// fmt (optional) says how to write a time and a date: the app passes the regional settings (region.js).
export function noticeWhen(at, now = Date.now(), fmt = null) {
  const d = new Date(at), n = new Date(now);
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const time = fmt ? fmt.time(d) : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const gap = Math.round((day(n) - day(d)) / 86400000);
  return gap <= 0 ? `Today, ${time}` : gap === 1 ? `Yesterday, ${time}` : fmt ? fmt.date(d, d.getFullYear() !== n.getFullYear()) : `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === n.getFullYear() ? '' : ' ' + d.getFullYear()}`;
}
