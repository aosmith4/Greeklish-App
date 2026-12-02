# Phase 2.4 Functional Review QA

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

## Intentional Phase 3 limitations

- No saved review queues or active-review restoration.
- No persisted attempts, answers, feedback, or review position.
- No repeated missed-item flow or adaptive scheduling.
- No learner progress records, accuracy statistics, or reporting.
- No progress reset flow.
