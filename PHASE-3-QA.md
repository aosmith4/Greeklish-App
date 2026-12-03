# Phase 3 Regression Checklist

Current checklist for persistence, resume, statistics, reset, and vocabulary refresh/fallback. [PHASE-2.4-QA.md](PHASE-2.4-QA.md) is kept as history.

Legend: **A** = verified by the automated suite (`npm test`), **E** = verified in emulated Chromium (Playwright against `npm run preview`; 360x740, 393x852, 412x915; light, dark, system), **R** = still needs a real device. Emulation is not a device result.

Gate before release: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` all pass.

## Persistence
- [x] A Settings, progress, saved session and vocabulary cache are separate localStorage records; one invalid record never hides the others (`localState.test.ts`).
- [x] A Each answered prompt writes one progress record, once (duplicate attempt ID ignored).
- [x] A Typed draft text is never saved.
- [ ] R Data survives closing and reopening the installed PWA and the browser.

## Resume
- [x] A Remount restores the same prompt, multiple-choice order, queue and feedback, even with a different random source.
- [x] A Leaving a review (Exercises, Statistics, Settings) keeps the saved session; Resume review restores it; Begin review replaces it.
- [x] A A saved session is judged only by session validity and entry IDs. Changing a filter or level after leaving the review does not discard it; launch still opens the review; Resume still works.
- [x] A A session that uses a removed or edited row is discarded.
- [x] E Exercises with Resume at all three viewports and appearances: no overflow, tap targets >= 2.5rem.

## Statistics
- [x] A Aggregation, thresholds, rounding, exclusion of unknown entries.
- [x] E Statistics with data and empty: no overflow, legible in light and dark.

## Reset
- [x] A Two-step confirm; Cancel/Escape delete nothing; confirmed reset removes progress only (settings, saved session, cache kept); failure message.
- [x] E Reset panel layout in all viewports and appearances.

## Refresh and fallback
- [x] A Valid fetched CSV is used at once and replaces the cache.
- [x] A Offline, HTTP error, malformed CSV, invalid header, duplicate ID, invalid row and header-only CSV each fall back to a valid cache, leaving it byte-identical, and leave progress and the saved session untouched.
- [x] A With no cache, each of those shows "Vocabulary unavailable" and writes nothing.
- [x] A Added rows become selectable after a valid refresh and never enter a restored queue.
- [x] A Removed IDs lose their progress; an edited row counts as removed plus added.
- [x] A Settings shows current/cached, the reason (offline, HTTP status, invalid file) and the cache time; the banner shows the reason.
- [x] E Banner and Settings status at all viewports and appearances (fetch aborted in the browser to simulate offline).
- [ ] R Real offline launch from the installed PWA with a cached vocabulary.
- [ ] R A real bad CSV deployed to GitHub Pages (note the service worker precaches the CSV; see README).

## Device-only
- [ ] R Greek keyboard: `lang="el"` brings up the Greek layout; the switch hint behaves as expected.
- [ ] R Installed PWA: icon, standalone display, launch restore.
- [ ] R Touch comfort, safe areas and on-screen keyboard overlap in Review on iPhone and Pixel.

## Emulation findings fixed in Phase 3.4
- Header: at 393 and 412 px the nav overflowed the viewport (Settings clipped). The header now stacks below 520 px.
- Dark mode: the info banner and "Answer in" note kept light backgrounds with light text. Fixed.
- Exercises: the Resume/Begin row touched the eligible count. Spacing added.
