// help.js: the help centre (roadmap item 90). Fetched the first time Help is opened.
//
// Short guides in the app's own words, a box that searches their titles and their text, and a way to write to
// us. Every guide describes what the app does today; when a feature changes, its guide changes with it.
// Nothing typed here is stored or sent anywhere. Guides are set as text, never as markup.
// Unit tests: node --test tests/help.test.js

export const CONTACT_EMAIL = 'info.habitly@gmail.com';

// id: stable name. title: what a person would look for. body: short paragraphs. keywords: other words for it.
export const GUIDES = [
  { id: 'add', title: 'Add a habit', keywords: 'new create start first ideas library starter',
    body: [
      'On Home, choose New habit. With a keyboard, press N. Give the habit a name, pick a category and how often you want to do it, then choose Add habit.',
      'Not sure what to add? Browse ideas, at the top of the form, has ready-made habits sorted by goal.',
      'To change a habit later, open its page and choose Edit.',
    ] },
  { id: 'schedule', title: 'Choose the days and how often', keywords: 'schedule frequency daily weekly monthly rest days weekdays weekend start end date times a week',
    body: [
      'A daily habit does not have to be every day. In the habit form, untick the days you rest. A rest day never counts against you.',
      'A weekly habit is done a set number of times a week, from once to seven times, on whichever days suit you. A monthly habit is done once a month.',
      'Under Start and end you can give a habit a first day and a last day, or run it for 30 or 66 days.',
    ] },
  { id: 'goal', title: 'Habits you count, like glasses of water', keywords: 'goal target amount unit number counter measure progress steps',
    body: [
      'Give a habit a goal in the habit form, for example 8 glasses, and it gets a counter instead of a single tick. Each tap adds one step. Count by sets how big a step is.',
      'The habit is done for the day when the count reaches the goal. Until then it shows as progress and does not add to a streak.',
    ] },
  { id: 'complete', title: 'Tick off a habit, and take it back', keywords: 'complete done check undo mistake untick locked confirm ask before completing',
    body: [
      'Tick the box beside a habit to complete it. You earn 25 XP, and Undo appears for a few seconds in case it was a slip.',
      'A tick can be taken back for one hour. After that it is locked.',
      'If you would rather be asked before each tick, switch on Ask before completing in Profile, under Habits.',
    ] },
  { id: 'streaks', title: 'How streaks work', keywords: 'streak days in a row chain broken lost reset weeks months tier',
    body: [
      'A streak counts how many times in a row you did a habit when it was due. Daily habits count days, weekly habits count weeks and monthly habits count months.',
      'Rest days and paused days are skipped. They neither break a streak nor add to it. Today only counts against you once it is over.',
      'The streak at the top of Home is the longest one running among your daily habits.',
    ] },
  { id: 'shields', title: 'Streak shields', keywords: 'shield protect save missed day freeze recharge safety net',
    body: [
      'A streak shield covers one missed day, so a streak carries on as if you had not missed it.',
      'If you miss a day while a streak is running, Habitly asks the next day whether to use your shield. It is your choice: a shield is never spent unless you say so.',
      'A used shield comes back seven days later. Profile shows how many you have.',
    ] },
  { id: 'fill-in', title: 'Fill in a missed day', keywords: 'forgot yesterday backfill late past day missed catch up',
    body: [
      'Did the habit but forgot to tick it? Yesterday can be filled in until midnight tonight. Open the habit’s page and choose Fill in yesterday.',
      'Only yesterday can be filled in, and only for habits that are done day by day. Anything older stays as it was.',
    ] },
  { id: 'pause', title: 'Pause, archive or remove a habit', keywords: 'pause resume holiday break archive restore delete remove recently deleted bring back trash',
    body: [
      'Open a habit’s page to pause or archive it. A paused habit keeps its streak safe until you resume it.',
      'Archive puts a habit away without deleting anything. Its history still counts in Stats, and you can bring it back from Profile, under Archive.',
      'Removing a habit takes it off your list. It waits in Profile, under Recently deleted, for one hour and can be restored from there. After that it is gone for good.',
    ] },
  { id: 'reminders', title: 'Reminders', keywords: 'notification notify remind alert bell time hour push',
    body: [
      'Switch on Daily reminders in Profile and allow notifications when your browser asks. Habitly then sends a notification when habits are still open, and stays quiet once everything is done.',
      'A habit can have a reminder hour of its own. Open the habit form and look under Reminder.',
      'Under Reminders in Profile you can choose up to three times a day, pick quiet days with no reminders at all, and see every device that gets them. Any device can be removed from that list.',
      'You will never get more than one reminder in an hour. Switching Daily reminders off stops them on the device you are using.',
    ] },
  { id: 'offline', title: 'Using Habitly offline, and sync', keywords: 'offline no connection internet sync saved saving waiting devices phone computer lost signal',
    body: [
      'Once Habitly has been opened on a device, it works there without a connection. Tick, add and edit as usual. Changes are kept on the device and sent to your account when you are back online.',
      'The status in the top bar says where things stand: Saved, Saving, changes waiting, or Offline. Tap it for the details, or to try sending again.',
      'Sign in with the same account on another device and your habits are there too.',
    ] },
  { id: 'install', title: 'Install Habitly on your phone or computer', keywords: 'install app home screen add download iphone android safari chrome desktop pwa',
    body: [
      'Habitly can sit on your home screen and open full screen like any other app. In Profile, under Help, choose Install app to see the steps for your device.',
      'On an iPhone or iPad, open Habitly in Safari, tap Share, then Add to Home Screen. In Chrome or Edge, look for Install app or Add to Home screen in the browser’s menu.',
    ] },
  { id: 'export', title: 'Export your data', keywords: 'export download pdf csv spreadsheet excel report backup copy print',
    body: [
      'In Profile, under Your data, choose Export data. Pick PDF report to read or print, or Spreadsheet (CSV) for every check-in as a row.',
      'All your data downloads one file with everything stored for your account. Import habits brings habits in from a CSV file, after showing you what it found.',
      'All of these are made or read on your device. Nothing is sent anywhere.',
    ] },
  { id: 'delete-account', title: 'Delete your account', keywords: 'delete account close erase remove everything leave cancel',
    body: [
      'In Profile, under Account, choose Delete account. You need to be online, and for security you may be asked to confirm it is you.',
      'Deleting removes your habits, your notes, your profile and your sign-in. It cannot be undone, so export your data first if you want a copy.',
    ] },
  { id: 'shortcuts', title: 'Keyboard shortcuts', keywords: 'keyboard keys shortcut hotkey fast',
    body: [
      'With a keyboard: N starts a new habit, / or Ctrl K opens search, and G then H, S or P goes to Home, Stats or Profile.',
      'On Home, J and K move between habits, Space completes the one in focus and E edits it. Esc closes a dialog.',
      'Press ? at any time to see the full list.',
    ] },
  { id: 'xp', title: 'XP and levels', keywords: 'xp points level rank score bonus achievements earn',
    body: [
      'Every habit you complete earns 25 XP. Finish everything that is due in a day and you earn 100 more.',
      'XP adds up to ten levels, from Starter to Grandmaster. Tap your level in Profile to see what comes next and where your XP came from.',
    ] },
  { id: 'notes', title: 'Notes, and how it felt', keywords: 'note journal diary write mood feeling faces reflection',
    body: [
      'Every habit has its own page with room for notes. Open the habit, write a note for the day and save it. Notes can be searched on that page and from search in the top bar.',
      'After you complete a habit, Habitly can ask how it felt, with five faces to choose from. Switch this on or off in Profile, under Habits.',
    ] },
  { id: 'stats', title: 'Stats and the weekly review', keywords: 'statistics charts numbers completion rate records review look back heatmap year progress',
    body: [
      'Stats shows your completion rate, check-ins, perfect days and streak for the week, the month, the year or all time, with charts, the whole year at a glance and your personal records.',
      'Under Look back, the weekly review goes over last week and lets you pick one habit to focus on.',
    ] },
  { id: 'search', title: 'Find anything with search', keywords: 'search find palette command look up quick',
    body: [
      'The magnifying glass in the top bar opens search. With a keyboard, press Ctrl K (Cmd K on a Mac) or /.',
      'Type to find a habit, a note, a section of settings or an action such as Export your data, then press Enter.',
    ] },
  { id: 'privacy', title: 'Who can see my habits', keywords: 'privacy private data stored secure safe analytics usage tracking',
    body: [
      'Your habits and notes are stored in your own account, and only you can read them.',
      'Habitly counts events such as a habit being added or completed, so the app can be improved. Those counts never include your name, your email address or the text of your habits. You can switch this off in Profile, under Your data.',
    ] },
];

// Lower case, accents removed, punctuation to spaces.
const fold = text => String(text == null ? '' : text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// The guides a search brings up: every word typed must be in the title, the text or the keywords. Guides whose
// title has the words come first; otherwise the order they are written in. Nothing typed gives every guide.
export function searchGuides(query, guides = GUIDES) {
  const list = (Array.isArray(guides) ? guides : []).filter(g => g && typeof g.title === 'string' && g.title);
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return list;
  const found = [];
  list.forEach((g, order) => {
    const title = fold(g.title), rest = fold(`${(Array.isArray(g.body) ? g.body : []).join(' ')} ${g.keywords || ''}`);
    if (!words.every(w => title.includes(w) || rest.includes(w))) return;
    found.push({ g, order, inTitle: words.every(w => title.includes(w)) });
  });
  return found.sort((a, b) => Number(b.inTitle) - Number(a.inTitle) || a.order - b.order).map(f => f.g);
}

// The address a "Contact us" link opens: an email to us with a subject, and nothing about the person in it.
export const contactHref = () => `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Habitly help')}`;

// ── The dialog ─────────────────────────────────────────────
const $ = id => document.getElementById(id);
let wired = false, opened = new Set();

function draw() {
  const box = $('help-search'), list = $('help-list');
  const found = searchGuides(box.value), searching = fold(box.value).length > 0;
  list.textContent = '';
  for (const g of found) {
    // A guide is a heading that is a button, and its text beneath, shown when the button is pressed.
    const open = opened.has(g.id) || (searching && found.length === 1);         // one answer: show it straight away
    const item = document.createElement('div');
    item.className = 'help-guide'; item.dataset.id = g.id;
    const head = document.createElement('h3');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'help-q'; btn.id = 'help-q-' + g.id;
    btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-controls', 'help-a-' + g.id);
    const title = document.createElement('span'); title.textContent = g.title;
    btn.appendChild(title);
    btn.insertAdjacentHTML('beforeend', '<svg class="icon help-chev" aria-hidden="true"><use href="#i-chevron-down"/></svg>');
    head.appendChild(btn);
    const body = document.createElement('div');
    body.className = 'help-a'; body.id = 'help-a-' + g.id; body.hidden = !open;
    body.setAttribute('role', 'region'); body.setAttribute('aria-labelledby', btn.id);
    for (const para of g.body) { const p = document.createElement('p'); p.textContent = para; body.appendChild(p); }
    btn.addEventListener('click', () => {
      const now = body.hidden;
      body.hidden = !now; btn.setAttribute('aria-expanded', String(now));
      if (now) opened.add(g.id); else opened.delete(g.id);
    });
    item.append(head, body);
    list.appendChild(item);
  }
  $('help-none').hidden = found.length > 0;
  $('help-count').textContent = !searching ? '' : found.length === 0 ? 'No guides match' : `${found.length} ${found.length === 1 ? 'guide matches' : 'guides match'}`;
}

export function closeHelp() { $('help-modal').classList.add('hidden'); }

// For the command palette: every guide, found by its title and its keywords.
export const helpCommands = () => GUIDES.map(g => ({ id: 'guide:' + g.id, group: 'Help', title: g.title, sub: 'Guide', keywords: g.keywords }));

// query: start with the guides searched for this (what was typed into settings search, say).
// guide: start with this guide open and in view.
export function openHelp({ query = '', guide = '' } = {}) {
  const box = $('help-search');
  if (!wired) {
    wired = true;
    box.addEventListener('input', draw);
    box.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !box.value) return;                    // first Escape empties the box, the next closes Help
      e.preventDefault(); e.stopPropagation();
      box.value = ''; draw();
    });
    $('help-clear').addEventListener('click', () => { box.value = ''; draw(); box.focus(); });
    $('help-close').addEventListener('click', closeHelp);
    $('help-contact').setAttribute('href', contactHref());
  }
  opened = new Set(GUIDES.some(g => g.id === guide) ? [guide] : []);
  box.value = String(query || '').slice(0, 80);
  draw();
  $('help-modal').classList.remove('hidden');
  const at = guide && $('help-list').querySelector(`[data-id="${CSS.escape(guide)}"]`);
  if (at) requestAnimationFrame(() => at.scrollIntoView({ block: 'start' }));
}
