// Run with: node --test tests/region.test.js
// Regional settings (roadmap item 87): the first day of the week, the date format, the clock. And the promise that
// goes with them: weeks are drawn differently, never counted differently.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const mod = f => import(pathToFileURL(path.join(ROOT, f)).href);
// The other modules import './region.js?v=N'. Loaded here under the same address, so this test sets the one copy they read.
const V = (fs.readFileSync(path.join(ROOT, 'stats.js'), 'utf8').match(/region\.js(\?v=\d+)/) || ['', ''])[1];
const load = () => import(pathToFileURL(path.join(ROOT, 'region.js')).href + V);
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
const R = (weekStart, dateFormat, hour12) => ({ weekStart, dateFormat, hour12 });

test('the defaults are how the app wrote things before there was a choice', async () => {
  const r = await load();
  assert.deepEqual({ ...r.DEFAULTS }, { weekStart: 1, dateFormat: 'dmy', hour12: true });
  assert.deepEqual(r.getRegion(), { weekStart: 1, dateFormat: 'dmy', hour12: true });
  assert.deepEqual(r.WEEK_STARTS.map(w => [w.id, w.name]), [[1, 'Monday'], [0, 'Sunday'], [6, 'Saturday']]);
  assert.deepEqual(r.DATE_FORMATS, ['dmy', 'mdy', 'ymd']);
});

test('normalise keeps what is valid and fills the rest', async () => {
  const { normalise, DEFAULTS } = await load();
  assert.deepEqual(normalise(null), { ...DEFAULTS });
  assert.deepEqual(normalise({ weekStart: 0, dateFormat: 'mdy', hour12: false }), R(0, 'mdy', false));
  assert.deepEqual(normalise({ weekStart: 3, dateFormat: '<b>', hour12: 'yes' }), { ...DEFAULTS });
  assert.deepEqual(normalise({ weekStart: '0' }), { ...DEFAULTS });
  assert.deepEqual(normalise({ dateFormat: 'ymd' }, R(6, 'dmy', false)), R(6, 'ymd', false));
  assert.deepEqual(normalise([1, 2, 3]), { ...DEFAULTS });
});

test('a value from the account is used only when it is whole and valid', async () => {
  const { fromAccount } = await load();
  assert.deepEqual(fromAccount({ weekStart: 6, dateFormat: 'ymd', hour12: false }), R(6, 'ymd', false));
  assert.deepEqual(fromAccount({ weekStart: 6, dateFormat: 'ymd', hour12: false, extra: '<script>' }), R(6, 'ymd', false));
  for (const bad of [undefined, null, 'mdy', 7, [], {}, { weekStart: 0 }, { weekStart: 2, dateFormat: 'dmy', hour12: true }, { weekStart: 0, dateFormat: 'dmy', hour12: 1 }])
    assert.equal(fromAccount(bad), null, JSON.stringify(bad));
});

test('the first day of the week follows the language of the browser', async () => {
  const { localeWeekStart } = await load();
  assert.equal(localeWeekStart('en-GB'), 1);
  assert.equal(localeWeekStart('de-DE'), 1);
  assert.equal(localeWeekStart('fr'), 1);
  assert.equal(localeWeekStart('en-US'), 0);
  assert.equal(localeWeekStart('pt-BR'), 0);
  assert.equal(localeWeekStart('ja-JP'), 0);
  assert.equal(localeWeekStart('ar-EG'), 6);
  assert.equal(localeWeekStart('fa-IR'), 6);
  assert.equal(localeWeekStart(''), 1);
  assert.equal(localeWeekStart(undefined), 1);
  assert.equal(localeWeekStart('not a language'), 1);
});

test('where the browser cannot say, the region in the language tag decides; a day we do not offer is Monday', async () => {
  const { localeWeekStart } = await load();
  const noInfo = { Locale: class { constructor(tag) { if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(tag)) throw new RangeError('bad'); this.region = tag.split('-')[1]; } maximize() { return this; } } };
  assert.equal(localeWeekStart('en-US', noInfo), 0);
  assert.equal(localeWeekStart('ar-EG', noInfo), 6);
  assert.equal(localeWeekStart('en-GB', noInfo), 1);
  assert.equal(localeWeekStart('en', noInfo), 1);
  assert.equal(localeWeekStart('en-US', {}), 0, 'no Intl.Locale at all');
  assert.equal(localeWeekStart('en_US', {}), 0);
  assert.equal(localeWeekStart('dv-MV', { Locale: class { getWeekInfo() { return { firstDay: 5 }; } } }), 1, 'Friday is not offered');
  assert.equal(localeWeekStart('x', { Locale: class { get weekInfo() { return { firstDay: 7 }; } } }), 0, 'the older weekInfo property');
});

test('kept on the device as one value; with nothing kept, only the week start comes from the language', async () => {
  const r = await load();
  const s = store();
  assert.deepEqual(r.readRegion(s, 'en-US'), { region: R(0, 'dmy', true), chosen: false });
  assert.deepEqual(r.readRegion(s, 'en-GB'), { region: R(1, 'dmy', true), chosen: false });
  r.saveRegion(s, R(6, 'ymd', false));
  assert.deepEqual(JSON.parse(s.m.get('habitly_region')), R(6, 'ymd', false));
  assert.deepEqual(r.readRegion(s, 'en-US'), { region: R(6, 'ymd', false), chosen: true });
  assert.deepEqual(r.readRegion(store({ habitly_region: '{"weekStart":1}' }), 'en-US'), { region: R(1, 'dmy', true), chosen: true }, 'a pinned Monday beats the language');
  assert.deepEqual(r.readRegion(store({ habitly_region: 'not json' }), 'en-GB'), { region: R(1, 'dmy', true), chosen: false });
  assert.deepEqual(r.readRegion({ getItem() { throw new Error('blocked'); } }, 'en-US'), { region: R(0, 'dmy', true), chosen: false });
});

test('the order of the week', async () => {
  const { weekOrder, dayOfWeek, weekdayName } = await load();
  assert.deepEqual(weekOrder(1), [1, 2, 3, 4, 5, 6, 0]);
  assert.deepEqual(weekOrder(0), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(weekOrder(6), [6, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual([0, 1, 6].map(d => dayOfWeek(d, 1)), [6, 0, 5]);
  assert.deepEqual([0, 1, 6].map(d => dayOfWeek(d, 0)), [0, 1, 6]);
  assert.deepEqual([0, 1, 6].map(d => dayOfWeek(d, 6)), [1, 2, 0]);
  assert.deepEqual([weekdayName(4), weekdayName(4, 'short'), weekdayName(4, 'narrow')], ['Thursday', 'Thu', 'T']);
});

test('dates in the three orders', async () => {
  const { fmtDate } = await load();
  const day = '2026-12-03';                                   // a Thursday
  const all = (opts) => ['dmy', 'mdy', 'ymd'].map(f => fmtDate(day, opts, R(1, f, true)));
  assert.deepEqual(all({}), ['3 Dec', 'Dec 3', '12-03']);
  assert.deepEqual(all({ year: true }), ['3 Dec 2026', 'Dec 3, 2026', '2026-12-03']);
  assert.deepEqual(all({ weekday: 'short' }), ['Thu 3 Dec', 'Thu, Dec 3', 'Thu 12-03']);
  assert.deepEqual(all({ weekday: 'long', month: 'long' }), ['Thursday 3 December', 'Thursday, December 3', 'Thursday 12-03']);
  assert.deepEqual(all({ weekday: 'long', month: 'long', year: true }), ['Thursday 3 December 2026', 'Thursday, December 3, 2026', 'Thursday 2026-12-03']);
  assert.equal(fmtDate(new Date(2026, 11, 3, 23, 59), { weekday: 'short', year: true }, R(1, 'mdy', true)), 'Thu, Dec 3, 2026', 'a Date is read as its local day');
  assert.equal(fmtDate('2026-01-09', { year: true }, R(1, 'ymd', true)), '2026-01-09');
});

test('a span of days says the shared month or year once', async () => {
  const { fmtRange } = await load();
  const f = (a, b) => ['dmy', 'mdy', 'ymd'].map(x => fmtRange(a, b, R(1, x, true)));
  assert.deepEqual(f('2026-11-19', '2026-11-25'), ['19 – 25 Nov', 'Nov 19 – 25', '2026-11-19 – 2026-11-25']);
  assert.deepEqual(f('2026-10-27', '2026-11-25'), ['27 Oct – 25 Nov', 'Oct 27 – Nov 25', '2026-10-27 – 2026-11-25']);
  assert.deepEqual(f('2025-12-01', '2026-11-25'), ['1 Dec 2025 – 25 Nov 2026', 'Dec 1, 2025 – Nov 25, 2026', '2025-12-01 – 2026-11-25']);
});

test('times on a 12 or 24 hour clock', async () => {
  const { fmtHour, fmtTime } = await load();
  const h12 = R(1, 'dmy', true), h24 = R(1, 'dmy', false);
  assert.deepEqual([0, 7, 12, 21].map(h => fmtHour(h, h12)), ['12 am', '7 am', '12 pm', '9 pm']);
  assert.deepEqual([0, 7, 12, 21].map(h => fmtHour(h, h24)), ['00:00', '07:00', '12:00', '21:00']);
  assert.deepEqual([fmtTime(19, 5, h12), fmtTime(0, 0, h12), fmtTime(12, 30, h12)], ['7:05 pm', '12:00 am', '12:30 pm']);
  assert.deepEqual([fmtTime(19, 5, h24), fmtTime(0, 0, h24), fmtTime(7, 9, h24)], ['19:05', '00:00', '07:09']);
  assert.equal(fmtTime(new Date(2026, 0, 1, 14, 5), undefined, h24), '14:05');
});

test('setting the region changes what every formatter says by default', async () => {
  const r = await load();
  try {
    r.setRegion(R(0, 'mdy', false));
    assert.deepEqual(r.getRegion(), R(0, 'mdy', false));
    assert.equal(r.fmtDate('2026-12-03', { year: true }), 'Dec 3, 2026');
    assert.equal(r.fmtHour(19), '19:00');
    assert.deepEqual(r.weekOrder(), [0, 1, 2, 3, 4, 5, 6]);
    r.setRegion({ weekStart: 9 });
    assert.deepEqual(r.getRegion(), { ...r.DEFAULTS }, 'junk falls back to the defaults');
  } finally { r.setRegion(r.DEFAULTS); }
});

// ── Drawn differently, counted the same ────────────────────
const TODAY = '2026-11-25';                                   // a Wednesday
const num = k => { const [y, m, d] = k.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const key = n => { const d = new Date(n * 86400000); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
const ago = n => key(num(TODAY) - n);
const H = (name, days = [], o = {}) => ({ id: name.toLowerCase(), name, category: 'health', frequency: 'daily', completedDates: days.map(ago), createdAt: '2020-01-05T10:00:00Z', ...o });

test('streaks and weekly targets give the same answer whatever the first day of the week is', async () => {
  const r = await load(), rules = await mod('habit-rules.js'), history = await mod('habit-history.js');
  const habits = [
    H('Daily', [0, 1, 2, 3, 5, 6, 7, 8, 9]),
    H('Thrice', [0, 2, 3, 8, 9, 10, 15, 16, 18, 23], { frequency: 'weekly', schedule: { type: 'times', times: 3 } }),
    H('Weekly', [1, 9, 15, 22], { frequency: 'weekly' }),
    H('Weekdays', [0, 1, 2, 5, 6, 7, 8, 9], { schedule: { type: 'days', days: [1, 2, 3, 4, 5] } }),
  ];
  const answers = () => JSON.stringify(habits.map(h => [rules.habitStreak(h, TODAY, []), rules.habitLongestStreak(h, TODAY, []), rules.periodProgress(h, TODAY), history.habitSummary(h, TODAY, []), history.weeklyRates(h, TODAY)]));
  try {
    r.setRegion(R(1, 'dmy', true)); const monday = answers();
    r.setRegion(R(0, 'mdy', false)); const sunday = answers();
    r.setRegion(R(6, 'ymd', false)); const saturday = answers();
    assert.equal(sunday, monday);
    assert.equal(saturday, monday);
  } finally { r.setRegion(r.DEFAULTS); }
});

test('the rules never read the regional settings (weeks are counted Monday to Sunday)', () => {
  for (const f of ['habit-rules.js', 'home.js', 'motivation.js', 'scripts/reminder-logic.js'])
    assert.ok(!/region\.js/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
  assert.match(fs.readFileSync(path.join(ROOT, 'habit-rules.js'), 'utf8'), /weeks run Monday to Sunday/);
});

test('a month calendar starts its weeks on the chosen day and still holds the same days', async () => {
  const r = await load(), history = await mod('habit-history.js');
  const h = H('Daily', [0, 1, 2]);
  try {
    const grids = [1, 0, 6].map(ws => { r.setRegion(R(ws, 'dmy', true)); return history.monthGrid(h, '2026-11', TODAY, []); });
    const firstWeekday = g => new Date(g.weeks[0][0].day + 'T00:00:00Z').getUTCDay();
    assert.deepEqual(grids.map(firstWeekday), [1, 0, 6]);
    assert.deepEqual(grids.map(g => g.weeks[0][0].day), ['2026-10-26', '2026-11-01', '2026-10-31']);
    for (const g of grids) {
      assert.ok(g.weeks.every(w => w.length === 7));
      assert.deepEqual(g.weeks.flat().filter(c => c.inMonth).map(c => c.day), grids[0].weeks.flat().filter(c => c.inMonth).map(c => c.day));
      assert.deepEqual([g.done, g.owed, g.doneOwed], [grids[0].done, grids[0].owed, grids[0].doneOwed]);
    }
  } finally { r.setRegion(r.DEFAULTS); }
});

test('the weekday chart lists the days from the chosen first day, with the same figures for each day', async () => {
  const r = await load(), history = await mod('habit-history.js');
  const h = H('Daily', [0, 1, 2, 3, 5, 6, 7, 8, 9, 14, 21]);
  try {
    const by = [1, 0, 6].map(ws => { r.setRegion(R(ws, 'dmy', true)); return history.weekdayRates(h, TODAY); });
    assert.deepEqual(by.map(d => d[0].label), ['Monday', 'Sunday', 'Saturday']);
    const flat = d => Object.fromEntries(d.map(x => [x.label, [x.due, x.done, x.rate, x.best]]));
    assert.deepEqual(flat(by[1]), flat(by[0]));
    assert.deepEqual(flat(by[2]), flat(by[0]));
  } finally { r.setRegion(r.DEFAULTS); }
});

test('the year grids start their columns on the chosen day, end with this week, and count the same', async () => {
  const r = await load(), history = await mod('habit-history.js'), stats = await mod('stats.js');
  const h = H('Daily', [0, 1, 2, 3, 5, 6, 7, 8, 9, 14, 21, 200, 364]);
  const wd = k => new Date(k + 'T00:00:00Z').getUTCDay();
  try {
    const base = {};
    for (const ws of [1, 0, 6]) {
      r.setRegion(R(ws, 'dmy', true));
      const own = history.yearCells(h, TODAY, []), all = stats.heatYear([h], TODAY);
      for (const grid of [own, all]) {
        assert.equal(grid.weeks.length, 53);
        assert.ok(grid.weeks.every(col => wd(col[0].day) === ws), 'every column starts on day ' + ws);
        assert.ok(grid.weeks[52].some(c => c.day === TODAY), 'the last column holds today');
      }
      // The figures that describe the same days must not move. (The grid itself covers a few days more or fewer.)
      const last = n => all.weeks.flat().filter(c => !c.future && c.day > ago(n)).map(c => [c.day, c.level]);
      if (ws === 1) base.last = JSON.stringify(last(360)); else assert.equal(JSON.stringify(last(360)), base.last);
    }
  } finally { r.setRegion(r.DEFAULTS); }
});

test('stats write their dates in the chosen format, and say exactly what they said before by default', async () => {
  const r = await load(), stats = await mod('stats.js');
  try {
    assert.equal(stats.periodRange('week', TODAY, []).span, '19 – 25 Nov');
    assert.equal(stats.shortDay(TODAY, true), '25 Nov 2026');
    assert.equal(stats.longDay(TODAY), 'Wed 25 Nov');
    r.setRegion(R(0, 'mdy', true));
    assert.equal(stats.periodRange('week', TODAY, []).span, 'Nov 19 – 25');
    assert.equal(stats.periodRange('month', TODAY, []).span, 'Oct 27 – Nov 25');
    assert.equal(stats.shortDay(TODAY, true), 'Nov 25, 2026');
    assert.equal(stats.longDay(TODAY), 'Wed, Nov 25');
    r.setRegion(R(0, 'ymd', true));
    assert.equal(stats.periodRange('week', TODAY, []).span, '2026-11-19 – 2026-11-25');
    assert.equal(stats.shortDay(TODAY, true), '2026-11-25');
  } finally { r.setRegion(r.DEFAULTS); }
});

test('the export: the CSV keeps plain YYYY-MM-DD dates in every format, the report is dated in the chosen one', async () => {
  const r = await load(), ex = await mod('stats-export.js');
  const h = H('Daily', [0, 1], { schedule: { type: 'days', days: [0, 1, 3, 6] } });
  try {
    const csv = ex.toCsv([h]);
    assert.equal(ex.reportModel([h], TODAY).made, 'Wed 25 Nov 2026');
    assert.equal(ex.scheduleWords({ type: 'days', days: [0, 1, 3, 6] }), 'Mon, Wed, Sat, Sun');
    r.setRegion(R(0, 'mdy', false));
    assert.equal(ex.toCsv([h]), csv, 'the CSV does not change');
    assert.match(csv, /2026-11-25,Daily/);
    assert.equal(ex.reportModel([h], TODAY).made, 'Wed, Nov 25, 2026');
    assert.equal(ex.scheduleWords({ type: 'days', days: [0, 1, 3, 6] }), 'Sun, Mon, Wed, Sat');
    r.setRegion(R(6, 'dmy', true));
    assert.equal(ex.scheduleWords({ type: 'days', days: [0, 1, 3, 6] }), 'Sat, Sun, Mon, Wed');
  } finally { r.setRegion(r.DEFAULTS); }
});

test('every module that draws dates loads the same copy of region.js as the app', () => {
  const v = f => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/region\.js\?v=(\d+)/) || [])[1];
  const app = v('app.js');
  assert.ok(app, 'app.js imports region.js');
  for (const f of ['habit-history.js', 'habit-page.js', 'stats.js', 'stats-export.js', 'moments.js', 'sync.js']) assert.equal(v(f), app, f);
  assert.match(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), new RegExp('modulepreload" href="region\\.js\\?v=' + app + '"'));
});
