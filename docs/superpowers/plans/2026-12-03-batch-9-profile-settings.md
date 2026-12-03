# Batch 9: Profile, settings and trust — Implementation Plan

**Goal:** Ship roadmap items 81–90, one commit per item, each with its own tests.

**Spec:** `docs/superpowers/specs/2026-11-24-habitly-100-improvements-design.md` (Batch 9, "Builder's calls", anti-goals).

**How it is built:** three agents work at the same time, each in its own git worktree, on a track of items that mostly touch different files. The coordinator merges the tracks (A, then B, then C), runs the whole suite, has it reviewed, and publishes.

## Rules for every track

- Plain HTML, CSS and ES modules. No build step, no new dependencies, no external scripts or fonts.
- Test first: write the browser scenario or logic test, watch it fail, then build. One commit per roadmap item, message `Item NN: <what changed>` ending with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Stage files by name. Never `git add -A`.
- New behaviour goes in **new module files** (`?v=1`), with only small hooks in `app.js`, `index.html` and `style.css`. Put new CSS in one clearly commented block at the end of `style.css` for your track. A module fetched with `import()` must also be listed in `ON_DEMAND` in `firebase-messaging-sw.js` (a test enforces this).
- Do **not** touch: `IMPROVEMENTS.md`, `whats-new.html`, `privacy.html`, `.github/`, `tests/scenarios/98-gallery.js`, the `?v=` numbers of existing files, or anything untracked. Report instead: the privacy-policy wording your items need, new logic test files, and anything stored that was not stored before.
- Design guardrails (tests enforce them): no emoji, gradients, glow, blur, text-shadow or infinite animation; every border-radius is a token; touch targets are 44px on phones; every `.modal` needs `.dialog > .sheet-handle`, a `[data-dismiss]` button, an entry in `ESC_CLOSERS` and its own close handler; a `[hidden]` button needs an explicit `display:none`; no horizontal scroll from 320px up; works in light and dark.
- The UI never waits for a Firestore write (`backgroundWrite`). New stored fields are additive and optional; an account with none of them behaves exactly as today.
- Privacy: analytics events never contain text a person typed. The only published contact address is `info.habitly@gmail.com`; the operator is named only as "Habitly". Never put a real person's email anywhere.
- Text a person typed or imported is always inserted as text, never as HTML.
- Tests: `SMOKE_PORT=<p> SMOKE_DEBUG_PORT=<d> node tests/smoke.js --only "<substring of scenario name>"` (headless Edge, mocked Firebase in `tests/firebase-mock.js`). **Use only your track's ports, run one browser run at a time, and never kill processes on other ports.** Logic tests: `node --test scripts/reminder-logic.test.js tests/*.test.js`. Before finishing, run your own scenario file's scenarios plus every existing scenario whose name starts with `profile`, `prefs`, `a11y`, `layout`, `theme` and `guard`, and the logic tests; the coordinator runs the full suite after merging. Read an existing scenario file (for example `tests/scenarios/57-review-batch8.js`) for the helpers before writing yours.
- A run that hangs or says the browser did not start usually means a stale browser on your ports: find the listeners on your two ports only and stop them.
- Final report: commits made, tests run with their pass/fail counts, every decision you made that the plan did not, anything unfinished or unverified, and the items in the "Report instead" list above.

## Track A — structure (ports 8311 / 9611, scenarios in `tests/scenarios/58-profile.js`, prefix `profile:` / `settings:` / `help:`)

Do in this order: 81, 82, 90.

- **81 Profile identity header and summary.** Header: picture (existing upload and crop keep working), name, email, member since, level and rank. Summary tiles: active habits, best streak, total check-ins, XP, streak shields; the existing level and achievements openers stay reachable. Pure numbers come from a new `profile-summary.js` with a logic test `tests/profile-summary.test.js`.
- **82 Settings in sections, with search.** Sections, in this order, each a `<section class="settings-group" data-group="…">` with an `<h3>` and rows: `appearance`, `reminders`, `habits`, `sound`, `region`, `accessibility`, `data`, `account`, `help`. Every existing control keeps its `id` and behaviour. A search box above filters rows by their label and description as you type, hides empty sections, shows "No settings match" with a clear button, and Escape clears it. Create **all nine** sections now, even where empty for the moment (an empty one is hidden), because tracks B and C add rows to `appearance`, `region`, `accessibility`, `reminders`, `data` and `account`. Add the palette entries for the sections if the palette lists settings.
- **90 Help centre.** `help.js` (fetched on demand) with at least twelve short guides in the app's own voice covering adding habits, schedules, streaks and shields, reminders, offline use and sync, install, export, deleting the account, keyboard shortcuts. Opened from the `help` section and from search; a search field filters guides by title and body; "Contact us" is a `mailto:` to `info.habitly@gmail.com`. Guides must describe only what the app really does.

## Track B — look, region, access (ports 8321 / 9621, scenarios in `tests/scenarios/59-personal.js`, prefix `personal:` / `region:` / `access:`)

Do in this order: 83, 87, 88. Track A is restructuring Profile at the same time: add each of your settings as a self-contained row inside a new `<section class="settings-group" data-group="appearance|region|accessibility">` placed directly after the existing Settings card's last row, and say so in your report; the coordinator moves them into A's sections on merge.

- **83 Personalisation.** Six accent colours (each must reach 4.5:1 for text on its fill and 3:1 against the page in both themes; add a test that computes this), density `comfortable` (today) or `compact`, text size in four steps. Kept on the device (`localStorage`), applied before first paint by the existing early script in `index.html`, as `data-accent`, `data-density`, `data-text` on `<html>`. Logic in `personalise.js`.
- **87 Regional settings.** First day of the week (Monday, Sunday, Saturday; default from the browser's locale), date format (three choices), 12 or 24 hour time. Stored on the device and mirrored to the user document as an optional `region` field. Applied everywhere a week, date or time is drawn: Home week strip, month calendars, weekday charts, heatmaps, Stats ranges, reminder times, exports. Formatting lives in `region.js` with `tests/region.test.js`. Streaks and "this week" targets must give the same answer whatever the first day is unless the roadmap's weekly targets are defined per calendar week; check `habit-rules.js` and state what you found.
- **88 Second accessibility pass.** A high-contrast theme (`data-contrast="more"`, light and dark, 7:1 body text, visible 2px borders and focus rings, honours `prefers-contrast: more` by default), an in-app reduce-motion switch (`data-motion="reduce"`, same effect as the system setting, which still wins when on), and a screen-reader audit of Home, the habit sheet, Stats, Profile and every dialog: landmarks, heading order, names on every control, live regions for toasts and completion, focus return. Fix what you find, each fix with a check.

## Track C — account, data, reminders, privacy (ports 8331 / 9631, scenarios in `tests/scenarios/60-account.js`, prefix `account:` / `data:` / `reminders:` / `privacy:`)

Do in this order: 85, 86, 84, 89. Same placement rule as track B, with groups `account`, `data`, `reminders`. Only this track edits `tests/firebase-mock.js` and `scripts/`.

- **85 Account management.** Change display name; change email (confirmation sent to the new address before it takes effect); change password (asks for the current one); accounts that sign in with Google see what applies to them only. Deleting the account confirms identity in the same dialog (password, or the Google prompt) instead of failing with "sign in again". Clear messages for wrong password, address in use, weak password, too many attempts. Extend the mock for the auth calls you use.
- **86 Import and full export.** Import habits from a CSV file (the app's own CSV export must round-trip; also accept a simple `name,category,frequency` file): preview with counts, per-row problems listed, nothing written until confirmed, 500 rows and 1 MB at most, duplicates by name skipped, formula-looking cells treated as text. Full export: one JSON file with everything stored for the account and on the device. Parsing in `data-io.js` with `tests/data-io.test.js`.
- **84 Reminder settings.** Up to three reminder hours a day (to the hour), quiet days of the week, and reminders on more than one device (each device registers its own token with a label and last-seen date; the list shows them and any can be removed). The digest rule stays: the hourly job sends at most one notification per person per hour. Change `scripts/reminder-logic.js` and its tests in the same commit; a user document in the old shape (one time, one token) behaves exactly as today. Check `firestore.rules` allows the new optional fields and report if a rules change is needed rather than deploying anything.
- **89 Privacy dashboard.** A screen listing everything stored: account details, habits and notes (counts), what is kept on this device (each `localStorage` key group and cache in plain words), reminder devices, the analytics choice. Controls beside each: download everything, clear this device, turn analytics off, remove a reminder device, delete the account. Link to the privacy policy. It must list every key the app really writes: add a test that fails when the app writes a `localStorage` key the dashboard does not describe.

## Review focus (coordinator and reviewer)

1. Profile at 320px and at 1280px with every section filled after the merge.
2. Accent × theme × high contrast combinations: text contrast and focus rings.
3. Import of hostile CSV (HTML in names, formulas, huge files, wrong encoding).
4. Old user documents and old service-worker copies reading the new optional fields.
5. Region settings against streak and weekly-target arithmetic.
