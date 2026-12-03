# Phase 2.4 Functional Review QA

> Historical. The current Phase 3 regression checklist is [PHASE-3-QA.md](PHASE-3-QA.md).

## Automated verification

Run the following before release:

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The behavioural suite covers vocabulary loading and cached fallback, independent and combined filters (including an empty result), all three challenge levels, fixed and random directions, typed and choice answer evaluation, answer feedback semantics, fresh session creation, completion, primary navigation teardown, and persisted appearance/settings.

## Browser and device matrix

| Environment | Viewport / appearance | Result |
| --- | --- | --- |
| Vitest + jsdom | DOM interaction regression suite | Passed during Phase 2.4 verification |
| Vite local preview via automated browser | `127.0.0.1` preview attempt | Blocked by the isolated browser environment timing out; no browser/device result was claimed |
| Chrome or Safari, iPhone 15 portrait equivalent | 393 x 852, light/dark/system | Manual release check required |
| Chrome, Pixel 8 Pro portrait equivalent | 412 x 915, light/dark/system | Manual release check required |

## Manual release checklist

- [ ] At both portrait-equivalent viewports, complete Exercises → Review → feedback → Next/Exercises without horizontal scrolling.
- [ ] Confirm the top-bar buttons, filter controls, choices, Submit, Next, return-to-Exercises, and Begin review are comfortably tappable.
- [ ] Verify Exercises and Settings replace Review; Review is neither visible nor restored after leaving through either primary navigation route.
- [ ] For Greek typed prompts, verify `lang="el"` produces an appropriate keyboard and the keyboard-switch hint disappears after the first relevant interaction.
- [ ] With long Greek and English prompts, choice labels, and incorrect expected answers, verify wrapping is readable with no clipping or horizontal overflow.
- [ ] Check light, dark, and system modes for legible text, visible focus/control states, and readable correct/incorrect feedback.
- [ ] Load vocabulary once, disconnect, then verify cached fallback permits entering, answering, and completing a review.
- [ ] Begin a review, return to Exercises, and begin again. Confirm the rotation is new, the prior prompt/input/feedback is gone, and filters, challenge level, direction, and appearance preference are retained.

## Phase 3.3 additions: statistics, reset, resume

Automated coverage: `src/statistics.test.ts` (aggregation, thresholds, rounding, exclusion), `src/App.statistics.test.tsx` (empty/unavailable states, reading storage on open, confirmed/cancelled/failed reset, saved session and cache survival, Resume and Begin review) and `src/activeReview.test.ts` (resume validation).

Manual checks:

- [ ] At 360 px portrait width, the three top-bar items (Exercises, Statistics, Settings) fit on one row with no horizontal scrolling. (Checked once in headless Chromium at 360 x 740: items 40 px tall, page width 360.)
- [ ] Start a review, open Settings, then Statistics, then Exercises: "Resume review" appears next to "Begin review" and restores the same prompt and feedback.
- [ ] Refresh on Statistics or Settings with a review in progress: the review reopens as before.
- [ ] "Begin review" with a saved session starts a new session; "Resume review" is then for the new one.
- [ ] With 9 answers a group shows "Insufficient data (9 answered)"; at 10 it shows a percentage and counts, e.g. `70% (7 of 10)`.
- [ ] Tap "Reset progress" once: nothing is deleted, focus is on Cancel, and the destructive "Delete progress" button is separate. Cancel and Escape close the panel with numbers unchanged.
- [ ] Confirm "Delete progress": the empty state appears at once and is announced; settings, appearance, exercise selection, the resumable review and the offline vocabulary remain.
- [ ] Light, dark and system modes: statistics rows and the confirmation panel are legible; touch targets are comfortable.

## Remaining limitations

- Statistics and the reset are device-local; there is no export or sync.
- No update-ready prompt yet (Phase 4).
