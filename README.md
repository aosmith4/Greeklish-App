# Greek Learning App

Phase 2.4 verifies and hardens the mobile-first, session-only Greek vocabulary review wireframe for GitHub Pages.

## Current scope

- Mobile-first Exercises, Settings, and Review views with a slim top bar; only one primary view is shown at a time.
- Persisted chapter/type filters, challenge level, prompt direction, and system/light/dark appearance preference.
- Vocabulary loading with cached fallback, combined (intersected) filters, eligible-entry count, and unavailable start state.
- In-memory review sessions using the Phase 2.1 rotation/prompt engine. Starting again creates a fresh session without changing saved settings.
- Multiple-choice, loose-answer, and strict-answer interactions using the Phase 2.2 evaluator only for typed answers. Review answers, queues, feedback, and position are never saved.
- Greek typed fields provide a `lang="el"` hint and an initial keyboard-switch reminder; feedback is announced with a status role.
- PWA manifest, temporary app icons, and a precaching service worker.
- GitHub Pages deployment from `main` at `https://aosmith4.github.io/Greeklish-App/`.

Phase 3 persistence, adaptive scheduling, statistics, and reset functionality are intentionally not implemented yet. Review state remains in memory for the current session only.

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
