# Greek Learning App

Mobile-first Greek vocabulary review for GitHub Pages. Review state and progress are device-local (`localStorage`); nothing is sent to a server.

## Current scope

- Mobile-first Exercises, Settings, and Review views with a slim top bar; only one primary view is shown at a time.
- Persisted chapter/type filters, challenge level, prompt direction, and system/light/dark appearance preference.
- Vocabulary loading with cached fallback, combined (intersected) filters, eligible-entry count, and unavailable start state.
- Adaptive review sessions: randomized cycles, and missed entries return after 4–6 other prompts. A refresh or remount restores the exact prompt (including multiple-choice order), the queue, and the answered/feedback state. Typed draft text is never saved. Leaving the review ends it and removes the saved queue.
- Progress: one device-local record for each answered prompt (entry, time, correctness, challenge level, direction, source). Each prompt is recorded once. After a vocabulary refresh, records for deleted entries are removed. Invalid, obsolete, or incompatible saved sessions are discarded and Exercises is shown.
- Multiple-choice, loose-answer, and strict-answer interactions using the evaluator for typed answers.
- Greek typed fields provide a `lang="el"` hint and an initial keyboard-switch reminder; feedback is announced with a status role.
- PWA manifest, temporary app icons, and a precaching service worker.
- GitHub Pages deployment from `main` at `https://aosmith4.github.io/Greeklish-App/`.

Statistics, the confirmed progress reset, and the update-ready prompt are not implemented yet (later Phase 3 and Phase 4 work).

## Prerequisites

- Node.js 22 or later
- npm

Install dependencies before running any commands:

```sh
npm ci
```

## Commands

```sh
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

## Manual verification

The concise release checklist, browser/device matrix, and Phase 3 deferrals are maintained in [PHASE-2.4-QA.md](PHASE-2.4-QA.md).

1. Run `npm run dev`, open the reported local URL, and set a narrow portrait viewport (for example, 320 × 640). Confirm the top bar, filter checkboxes, selects, and primary button are readable, tappable, and do not cause horizontal scrolling.
2. Select chapters and word types and confirm the eligible count reflects their intersection; clear either selection group to include all values in that dimension. Confirm review is unavailable when no entries match.
3. Start each challenge level. Verify English-to-Greek and Greek-to-English label the required answer language; typed Greek prompts show the keyboard-switch hint and Greek input language hint. Submit correct and incorrect typed answers and confirm immediate status feedback, expected answer on failure, and Next.
4. In Multiple Choice, verify a choice submits immediately, locks all choices, and highlights correct/incorrect choices. For a small selection without two distinct distractors, confirm the limitation explains how to return to Exercises and change challenge level.
5. Open Settings, change system/light/dark appearance, reload, and confirm the preference and vocabulary status are retained. Start review again and confirm settings remain while the new review rotation is session-only.
6. Run `npm run build` then `npm run preview`. Confirm the same shell loads from the preview URL.
3. In GitHub, configure **Settings → Pages** to deploy from **GitHub Actions**. The included workflow deploys `dist` whenever `main` is pushed. The built site expects the `/Greeklish-App/` repository path.
4. Open the deployed site once while online. Then use the browser’s install option (where available), or reload after disconnecting. The previously loaded shell should remain available offline.

## Deployment

The GitHub Actions workflow in `.github/workflows/deploy.yml` builds the site and deploys `dist` whenever changes are pushed to `main`. Enable **Settings → Pages → Source → GitHub Actions** once in the repository settings.
