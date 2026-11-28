# Batch 8: Navigation, speed and power use Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Getting around Habitly becomes fast with a keyboard and comfortable on every screen size, the app starts instantly and says honestly whether your changes are saved.

**Architecture:** Each new feature is its own small module, loaded only when first used (`palette.js`, `shortcuts.js`, `notices.js`, `sync.js`), with the decisions in pure functions that are unit-tested (`palette-logic.js`). `app.js` hands each a small context object (habits, navigate, actions) instead of sharing its internals. The last task moves the Stats and habit-page wiring behind dynamic imports, so the first load no longer pays for screens that are not open.

**Tech stack:** Plain ES modules, CSS, the View Transitions API where the browser has it (plain CSS otherwise), the existing service worker.

**Spec:** `docs/superpowers/specs/2026-11-24-habitly-100-improvements-design.md` (Batch 8, items 71-80)

## Global Constraints

- No emoji, gradients, glow, blur, text-shadow or infinite animation; every border-radius a token; 44px touch targets on phones; dialogs have a handle, a `[data-dismiss]` button and close on Escape.
- The crowded-Home rule holds: with habits, the first habit row starts within 320px of the top at 375x667 and 390x844. Nothing added to the top bar may push it down.
- Shortcuts never fire while typing in a field, while a dialog is open (except its own keys), or with Ctrl/Cmd/Alt held (except Ctrl/Cmd+K). Every shortcut has a visible, pointer-operable equivalent.
- Motion is short (under 200ms), never delays a tap, and is absent under reduced motion.
- The UI never awaits a write. The sync indicator reports; it does not block.
- Nothing a person typed reaches analytics. New device-only storage is named in `privacy.html`.
- Each change: failing test first, its scenarios plus neighbours and logic tests green, a row in `IMPROVEMENTS.md` (from R78), one commit in its own command. Full suite on a snapshot after tasks 3 and 7, and on the real tree after task 10 and after the fix pass.
- In tests, set a custom screen size after `boot()`, and press real keys through CDP for keyboard behaviour.

## Review Focus

1. Keyboard: a shortcut firing while typing in a field or a contenteditable, inside an open dialog, on a non-US layout where "?" needs Shift, or while a habit row has focus (Space and Enter already mean something there).
2. The command palette with hundreds of habits and long notes: ranking stays instant, names and notes are shown as text, and "Complete" never completes the wrong habit or one that is locked.
3. The sync indicator when offline for a long time, when a write is rejected for good, and with two tabs open: it must never say "Saved" while something is still waiting.
4. The new-version prompt: never reloads by itself, never appears on a first visit, and a reload never loses an open form.
5. Layouts between the breakpoints (767/768, 1023/1024, 1279/1280) and with a very long habit name: no sideways scroll, no overlap of sidebar and content, the bottom bar and the sidebar never both shown.

---

## Tasks (build order)

1. **(71) Command palette.** `palette-logic.js` (`rank(query, items)`, `buildCommands(ctx)`), `palette.js` (dialog: input as combobox, listbox, arrows, Enter, Escape), a search button in the top bar. Ctrl/Cmd+K opens it anywhere in the app.
2. **(75) Search across habits and notes.** `searchContent(habits, query)` in `palette-logic.js`: habits by name, cue and category; notes by text with the matching part marked. Results appear in the palette under "Habits" and "Notes" and open the habit's page (a note scrolls into view).
3. **(72) Keyboard shortcuts and a cheat sheet.** `shortcuts.js`: `?` cheat sheet; `g` then `h`/`s`/`p`; `n`; `/`; `j`/`k` between habit rows; `e` edit the focused habit. One table drives both the handler and the sheet.
4. **(73) Transitions between Home, Stats and Profile.** A short cross-fade with a few pixels of travel in the direction of the tab; View Transitions where available, a CSS class otherwise; none under reduced motion.
5. **(74) Sync indicator.** `sync.js`: counts writes in flight, knows online/offline and when everything last reached the server; a small status in the top bar that opens to "Last synced", the number waiting and "Try again now".
6. **(80) Notification centre.** `notices.js`: a bell with an unread count; reminders that arrive while the app is open, milestones, level-ups, achievements and shield use are kept (this device, newest 30) and listed with their time; mark all read, clear.
7. **(77) Instant start and a "new version" prompt.** The service worker serves the app shell from cache at once and refreshes it in the background; when a newer shell has been fetched the app shows "A new version is ready" with Reload. It never reloads by itself.
8. **(78) Desktop layout.** From 1280px: a left sidebar (brand, the three places, New habit, search, sync, notifications) in place of the top bar, and Home in three columns (today, this week and month, progress).
9. **(79) Tablet layout.** 768 to 1279px: Home in two columns with a narrower progress column from 768px (today it is one column until 1024px), Stats in two columns, dialogs as centred cards.
10. **(76) Load per screen.** The Stats screen and the habit page (and their modules) load when first opened; the first load of Home no longer downloads them. Measured by a test that counts what Home fetches.

### After the tenth change
Gallery `b8-*`, independent review, one fix pass, merge, deploy, live check, push, pictures, report.
