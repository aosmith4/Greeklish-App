# Phase 4 Prompts (PWA Quality and Release)

Five self-contained prompts, one per sub-phase. Run them in order, one session each, and merge each sub-phase before starting the next. Every prompt assumes the repo conventions already in use: `npm ci`, then `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` as the gate; a QA checklist file per phase using the A (automated) / E (emulated Chromium) / R (real device) legend from `PHASE-3-QA.md`; README updated at the end of each sub-phase.

Decided up front (applies to 4.2 and 4.5): the "update ready" banner applies the update **on tap**, and also applies it **automatically at the next app launch** (a fresh load with no review session in progress is never interrupted; an update is never applied mid-session without a tap).

---

## Prompt 4.1: Installability and Offline Behavior

```
You are working in the Greeklish-App repo (React 19 + Vite 6 + vite-plugin-pwa, hosted on GitHub Pages at base path /Greeklish-App/). Read Project Scope V1.md (section 6 and the Phase 4 section), CONTEXT.md, README.md, PHASE-3-QA.md, vite.config.ts, public/manifest.webmanifest, index.html and src/vocabulary.ts before changing anything.

Goal of Phase 4.1: make the app reliably installable and make offline behavior correct and explicit. Do NOT change the service worker update strategy (registerType stays as is; that is 4.2) and do NOT do visual redesign (that is 4.4).

Deliverables
1. Manifest and icons
   - Audit public/manifest.webmanifest against installability requirements. Keep name, short_name, display: standalone, and make start_url, scope and id correct for the /Greeklish-App/ base path. Add `id`.
   - Replace SVG-only icons with PNG icons: 192x192 and 512x512 (purpose "any"), a 512x512 maskable PNG with correct safe-zone padding, and a 180x180 apple-touch-icon PNG. Keep the existing SVG as the favicon. Generate PNGs reproducibly from the existing icon.svg / icon-maskable.svg with a small script committed to scripts/ (document how to rerun it). No new runtime dependencies; a devDependency is acceptable only if necessary.
   - Add iOS meta tags to index.html (apple-touch-icon, apple-mobile-web-app-capable, apple-mobile-web-app-title, status-bar style) consistent with the existing theme-color tags.
2. Cache rules (write the decision in README under a new "Offline behavior" heading)
   - The app's own validated vocabulary cache in localStorage is authoritative. The service-worker-precached CSV is only a first-load/offline-first-launch fallback. Verify in code and tests that a precached CSV can never overwrite a newer valid cached catalog, and that an invalid fetched CSV still never overwrites the cache. If the current code can violate this, fix it with minimal change.
   - Decide and implement whether the CSV should be precached or runtime-cached (network-first with cache fallback). Recommend one, justify it in README in 3-5 lines, and implement it. Whichever you choose, a deployed CSV edit must reach an online user on next launch without waiting for a service worker update.
3. Offline shell
   - With the app loaded once online, a reload with the network disabled must load the full shell, vocabulary (from cache), and allow study. Navigation requests must fall back to the cached index.html under the /Greeklish-App/ scope.
4. Install guidance
   - Add a small, dismissible, non-blocking "Install" help item in Settings (not a popup on launch): on Android/Chromium use the beforeinstallprompt event when available; on iOS Safari show text steps ("Share, then Add to Home Screen"). Hide it when already running standalone (display-mode: standalone or navigator.standalone). Store dismissal in the existing settings record only if that does not break localState validation; otherwise keep it session-only.

Testing and passing criteria (ALL must pass)
- `npm ci && npm test && npm run typecheck && npm run lint && npm run build` all exit 0, with no skipped or deleted existing tests.
- New automated tests (A): manifest JSON has id, start_url, scope, and icons of 192, 512, and a maskable 512 that all exist on disk in public/; the built dist/manifest has correct paths under the base path; install-help component shows iOS steps, shows the Android button only when the event was captured, and is hidden in standalone mode; cache-authority tests (precached CSV does not overwrite newer valid cache; invalid CSV does not overwrite cache).
- Emulated checks (E) using Playwright against `npm run preview` (Chromium is preinstalled; do not reinstall Playwright): (a) service worker registers and controls the page; (b) after one online load, going offline (context.setOffline(true)) and reloading shows the shell and the vocabulary, and a review can be started and an answer submitted; (c) navigating to a deep path under /Greeklish-App/ offline still returns the shell; (d) Lighthouse (or Chromium DevTools installability audit via CDP) reports the page installable with no manifest errors. Save the commands/scripts you used in scripts/ so they can be rerun.
- Create PHASE-4-QA.md (Legend A/E/R as in PHASE-3-QA.md) with a section "4.1 Installability and offline" listing every check above with its status, and an R list of device checks deferred to 4.3.
- Update README (commands, Offline behavior section, remove "deferred to Phase 4" text only for items now done).

Constraints: no new runtime dependencies; do not touch progress/session/settings storage formats; keep commits small and focused; do not open a PR unless asked. Finish with a summary listing what you verified and what remains R (real device).
```

---

## Prompt 4.2: Update-Ready Flow

```
You are working in the Greeklish-App repo (React 19 + Vite 6 + vite-plugin-pwa, GitHub Pages at /Greeklish-App/). Phase 4.1 (installability, offline, cache rules) is merged. Read README.md ("Offline behavior"), PHASE-4-QA.md, vite.config.ts, src/main.tsx, src/App.tsx, src/activeReview.ts, src/localState.ts and the existing refresh/persistence tests (App.refresh.test.tsx, App.persistence.test.tsx, main.test.tsx) before changing anything.

Goal of Phase 4.2: replace silent auto-update with a safe update-ready flow. This is the highest-risk phase because a bad service worker swap can interrupt a review or lose progress.

Required behavior (decided with the product owner)
- Switch vite-plugin-pwa to registerType: 'prompt' and use the virtual:pwa-register (or equivalent) API.
- When a new service worker is waiting, show a non-blocking "Update ready" banner with an "Update now" button. Tapping it activates the new worker (skipWaiting) and reloads once.
- The update is ALSO applied automatically at the next app launch: when the app starts (a fresh load, not an in-session event) and a waiting worker exists, activate it before the app renders review state, so the user opens the new version without tapping. An update is never applied automatically while a review session is on screen; only on tap or at the next launch.
- The banner must not cover primary controls (Submit, Next, answer inputs/choices) at 360x740, 393x852 and 412x915, in light/dark/system, and must be keyboard- and screen-reader-accessible (role="status" or aria-live="polite", focusable button, visible focus).
- Applying an update must never lose data: settings, progress, the saved review session, the vocabulary cache and an unsubmitted typed draft policy (drafts are intentionally never saved; the banner text/behavior must not suggest otherwise, and tapping Update during an unsubmitted draft should be allowed but the Update button area should be placed so it cannot be tapped accidentally; add a one-line note only if you judge it necessary).
- Repeated updates (v1 -> v2 -> v3 while the app stays open) must collapse into one banner for the latest waiting worker, not stack.
- Vocabulary CSV refresh behavior from Phase 3.4 is unchanged: refresh still happens only on launch.
- Add a version marker (build-time constant, e.g. the package version plus build time) shown in Settings so a tester can tell which build is running.

Deliverables
1. Implementation as above, with the service-worker registration logic isolated in one small module (e.g. src/pwaUpdate.ts) behind an interface that tests can fake.
2. Banner component in src/components/ (reuse Status.tsx patterns), styled in the existing CSS files.
3. Settings shows build version and, if an update is waiting, its status.
4. PHASE-4-QA.md section "4.2 Update-ready flow".
5. README: describe the update behavior in "Offline behavior".

Testing and passing criteria (ALL must pass)
- `npm test && npm run typecheck && npm run lint && npm run build` exit 0; no existing tests removed or skipped.
- New automated tests (A) with a fake registration module: (a) no banner when no update is waiting; (b) banner appears when a waiting worker is reported; (c) tapping Update calls the activate function exactly once and triggers exactly one reload; (d) at launch with a waiting worker, activation happens before review state renders and no banner is left showing; (e) with an active review on screen, a waiting worker only produces the banner and never auto-activates; (f) two successive update events produce one banner; (g) the saved session, progress, settings and vocabulary cache records are byte-identical before and after an update cycle in the persistence test harness; (h) banner has the accessible role/label and a focusable button.
- Emulated end-to-end check (E) with Playwright against two sequential builds served from `vite preview` (build v1, load and register, then rebuild with a visible change as v2 and serve it): (1) after reload-free polling or an update check the v1 page shows the banner; (2) tap Update, page reloads once and shows v2 version marker; (3) localStorage progress and saved session from v1 are intact and Resume review still works; (4) launching again later with a waiting v3 applies it without a tap and without a banner; (5) with a review open, a waiting v3 does not reload the page by itself. Store the script in scripts/ and document how to run it. Capture screenshots of the banner at all three viewports in light and dark and confirm no overlap with primary controls (tap-target >= 44px for the Update button).
- PHASE-4-QA.md lists each check with A/E/R status; R items (real iOS/Android update behavior) are deferred to 4.3.

Constraints: no new runtime dependencies beyond what vite-plugin-pwa already provides; never call skipWaiting automatically while a review is on screen; do not change storage formats; small focused commits; no PR unless asked. Finish with a summary of verified items and remaining R items.
```

---

## Prompt 4.3: Real-Device Test Pass 1 (iPhone 15 and Pixel 8 Pro)

```
You are working in the Greeklish-App repo. Phases 4.1 and 4.2 are merged and deployed to GitHub Pages (https://aosmith4.github.io/Greeklish-App/). This phase is mostly a structured test pass performed by the product owner on real devices; your job is to prepare the test kit, process the results, and write the defect list. Do NOT fix visual/accessibility defects in this phase (that is 4.4) unless one is a release blocker for data loss, a crash, or being unable to install or study; fix those separately with a regression test.

Step 1: Prepare (you do this now)
1. Create PHASE-4-DEVICE-TEST.md, a checklist the owner can follow on a phone, with checkboxes and a "Result / Notes / Screenshot?" line per item. Cover both devices (iPhone 15 Safari + installed Home Screen app; Pixel 8 Pro Chrome + installed app), portrait, light and dark appearance, and these groups:
   a. First load and install: load site online; install (Android install prompt/menu; iOS Add to Home Screen); icon, name and splash look correct; launches standalone with no browser chrome; status bar/theme color acceptable.
   b. Offline: with the installed app and cached data, enable airplane mode, force-quit, relaunch: shell loads, vocabulary available, a review can be started and answered; Settings says vocabulary is cached/offline; reconnect and relaunch: status returns to current.
   c. Vocabulary refresh: edit one row in the CSV on a throwaway branch/deploy (instructions provided), relaunch online: edited row appears; then deploy a malformed CSV: app keeps the last valid cache and shows the reason; study still works.
   d. Update-ready: deploy a build with a changed version marker while the app is open: banner appears; tap Update: new version marker shows and progress and Resume review remain; separately leave a waiting update, force-quit and relaunch: the new version is applied automatically with no banner; confirm no update is applied by itself mid-review.
   e. Persistence: answer several prompts, close and reopen the installed app and the browser tab: progress, settings and saved session persist. Note any data loss after the app has been unused for several days (iOS storage eviction); give a step to re-check after 7+ days.
   f. Greek keyboard: enable the Greek keyboard on both phones; typed Greek answers for Greek-to-English and English-to-Greek; accented characters, final sigma, and answer matching behave as in the app's rules; switching keyboards mid-review does not lose state; keyboard does not cover the input or Submit button.
   g. Touch and layout: safe areas (notch/Dynamic Island, home indicator), no horizontal scroll, no accidental taps on Submit/Next/Reset, multiple-choice taps register once, double-tap does not zoom or double-submit, pull-to-refresh/back gesture behavior mid-review, orientation lock expectations (portrait), text size set to large in OS settings.
   h. Interruptions: switch apps mid-review and return; lock/unlock; incoming call/notification; low-memory kill and relaunch restores the saved session.
   i. Fresh install vs existing: run groups a-e once on a clean install, and once on a device that already has saved progress from an earlier version (instructions for preparing it).
2. Create PHASE-4-DEFECTS.md as an empty triage table with columns: ID, Device, Group, Steps, Expected, Actual, Severity (Blocker / Major / Minor / Polish), Category (PWA, Data, Layout, Accessibility, Touch, Keyboard, Design), Target sub-phase (fix now, 4.4, defer), Status.
3. Add scripts or docs the owner needs to run the checks (how to deploy a test build and a bad CSV on a throwaway branch without touching main, how to reach the preview over HTTPS on a phone, how to open Safari/Chrome remote debugging for console and storage inspection).

Step 2: After the owner pastes or commits the results
4. Transcribe every failure/observation into PHASE-4-DEFECTS.md with severity and category, group duplicates across devices, and propose a prioritised 4.4 work list.
5. Fix only Blockers (with a regression test each). Update PHASE-4-QA.md: convert R items to verified, or leave open with a reason.

Passing criteria for this phase
- PHASE-4-DEVICE-TEST.md exists, covers groups a-i on both devices, and every item has an unambiguous pass condition written next to it.
- All Blocker defects are fixed (with tests) or explicitly waived by the owner in writing in PHASE-4-DEFECTS.md.
- No data-loss defect (progress, saved session, settings, vocabulary cache) remains open.
- Installation, offline relaunch, update-ready (tap and launch) and persistence pass on BOTH devices, or have a documented reason and owner sign-off.
- Every observed issue has a row in the defects table with a target sub-phase; nothing is only mentioned in chat.
- `npm test && npm run typecheck && npm run lint && npm run build` exit 0 for any code you changed.

Constraints: do not do design polish here; keep fixes minimal; no PR unless asked. Finish with counts of defects by severity and category and the recommended 4.4 scope.
```

---

## Prompt 4.4: Design, Accessibility, and Touch Polish

```
You are working in the Greeklish-App repo. Phase 4.3 is complete; PHASE-4-DEFECTS.md holds the real-device defect list and PHASE-4-DEVICE-TEST.md the device checklist. Read PHASE-4-DEFECTS.md, src/styles.css, src/responsive.css, the components in src/components/, and Project Scope V1.md (visual and accessibility requirements) before changing anything. Use the frontend-design skill's guidance for visual decisions, but keep the product's existing calm, mobile-first character; this is refinement, not a redesign. The concept art file (concept art.jpg) is reference only.

Goal of Phase 4.4: fix every defect assigned to 4.4, and bring accessibility and touch interaction to an explicit, checkable standard. Do not change data formats, review logic, answer matching, or PWA/service worker behavior.

Deliverables
1. All Major and Minor defects targeted at 4.4 are fixed; Polish items are fixed or explicitly deferred with a reason in PHASE-4-DEFECTS.md.
2. Accessibility standard (each is a pass/fail item in PHASE-4-QA.md section "4.4"):
   - Contrast: all text and essential UI meet WCAG 2.2 AA (4.5:1 body, 3:1 large text and UI components) in light and dark appearance, including feedback states (correct/incorrect), disabled states, banners and focus rings. Do not rely on color alone for correct/incorrect (add icon or text).
   - Touch targets: every interactive element is at least 44x44 CSS px (the Phase 3 bar of 2.5rem is raised) with adequate spacing between Submit, Next and destructive actions (Reset progress needs extra separation and the existing two-step confirm).
   - Keyboard and focus: full operation with a hardware keyboard on desktop; logical focus order; visible focus indicator; focus moves to feedback/next prompt sensibly; Escape/Cancel behavior unchanged; no focus traps outside modal confirms.
   - Screen reader: VoiceOver (iOS) and TalkBack (Android) can complete a review: landmarks, headings, labels on all inputs/buttons, feedback announced via aria-live once (not repeatedly), progress and statistics readable as text, language attributes (lang="el" on Greek text, lang="en" elsewhere) so Greek is pronounced correctly.
   - Zoom and text size: no loss of content or overlap at 200% browser zoom and with OS large text; no horizontal scroll at 320px width; viewport does not disable user zoom.
   - Motion: honor prefers-reduced-motion; no essential info conveyed by animation.
   - Safe areas: env(safe-area-inset-*) respected top and bottom in standalone mode.
3. Touch interaction: no 300ms delay or double-tap zoom (touch-action: manipulation on controls); choices submit once on tap and lock; no accidental activation while scrolling (verify with the defect list); overscroll/pull-to-refresh behavior mid-review is intentional and does not drop state; text selection disabled only where it improves tapping, never on Greek prompts the user might want to copy.
4. Visual refinement limited to: typographic scale and Greek-friendly font stacking (check polytonic/accent rendering on iOS and Android), spacing rhythm, consistent buttons/cards, clear primary action per screen, calm feedback states, and final icon artwork if the temporary icon was flagged in the defects list. Keep to existing components; no new UI libraries.
5. Update PHASE-4-DEFECTS.md statuses and PHASE-4-QA.md.

Testing and passing criteria (ALL must pass)
- `npm test && npm run typecheck && npm run lint && npm run build` exit 0; no existing tests removed or skipped; existing behavior tests still pass unchanged (any test edited must be edited only for markup/label changes and explained in the commit message).
- Automated (A): add tests for accessible names/roles/labels, lang attributes on Greek text, aria-live feedback announced once per answer, and focus placement after Submit and Next. Add an automated axe-core check (devDependency allowed, vitest + jsdom or Playwright) over Home/Exercises, Review (each feedback state), Statistics (empty and with data), and Settings: zero serious or critical violations.
- Emulated (E) with Playwright against `npm run preview` at 320x640, 360x740, 393x852 and 412x915, light/dark/system: scripted check that every visible interactive element measures >= 44x44 px, no horizontal overflow, no overlapping controls, contrast checks pass (axe color-contrast), and prefers-reduced-motion emulation removes animations. Save screenshots for before/after of every changed screen to a scratch location and list them in the summary.
- Real device (R): the owner re-runs the affected groups of PHASE-4-DEVICE-TEST.md on both phones, including a VoiceOver and TalkBack pass of one full review. Pass = no Blocker/Major open; Minor/Polish either fixed or explicitly deferred by the owner.
- PHASE-4-QA.md "4.4" lists each standard above with A/E/R status.

Constraints: no behavior or storage changes; no service worker changes; small focused commits grouped by theme (contrast, targets, focus/SR, visual); no PR unless asked. Finish with a before/after summary and any items left for the owner's device re-test.
```

---

## Prompt 4.5: Release QA and Release

```
You are working in the Greeklish-App repo. Phases 4.1 to 4.4 are merged. This phase is the final verification and the release of Version 1. Read Project Scope V1.md (sections on testing, acceptance criteria, and release), README.md, PHASE-3-QA.md, PHASE-4-QA.md, PHASE-4-DEVICE-TEST.md and PHASE-4-DEFECTS.md first. The scope's acceptance criteria are the exit criteria; do not invent new features and do not change behavior unless a release-blocking defect is found.

Goal of Phase 4.5: prove Version 1 meets the scope's acceptance criteria on a fresh install and on an existing install with saved progress, then cut the release.

Deliverables
1. PHASE-4-RELEASE-QA.md: a single consolidated checklist mapping each acceptance criterion in Project Scope V1.md to the evidence (A test name, E script, or R device result with date, device, and build version). Include every Phase 3 and Phase 4 checklist item that is still relevant; mark any not-applicable items with a reason.
2. Full automated gate run on the exact release commit: `npm ci && npm test && npm run typecheck && npm run lint && npm run build`, plus the saved emulated suites in scripts/ (offline shell, update-ready two-build flow, layout/accessibility sweep at all viewports and appearances). Record command output summaries and the commit SHA.
3. Real-device release pass instructions (extend PHASE-4-DEVICE-TEST.md as a "Release run" section) for the owner, covering on BOTH iPhone 15 and Pixel 8 Pro:
   - Fresh install: first load, install, offline reload, offline study, reconnect, CSV refresh, update-ready by tap, update-ready at next launch.
   - Existing device with saved progress from the earliest available build: same flow; progress, settings, saved session and statistics survive every step.
   - Repeated updates: three consecutive deployed updates while the app stays installed; single banner each time, no data loss, correct version marker.
   - Interruptions and back/refresh behavior: accidental taps, back gesture, refresh mid-review, app switching, airplane-mode toggles mid-session.
   - A malformed or unavailable CSV deployed: study is not blocked; reason visible in Settings.
   - One complete VoiceOver and TalkBack review.
4. Production deployment verification: confirm the GitHub Actions workflow deploys from main to /Greeklish-App/, the live site serves the manifest and service worker with correct paths and HTTPS, and a Lighthouse PWA/installability audit of the live URL has no failures (save the report summary).
5. Release housekeeping: README updated (status, completion note for Phase 4, known limitations such as iOS storage eviction, truncated-CSV acceptance, Greek keyboard setup), removal of obsolete "deferred to Phase 4" text, package version set to 1.0.0, a CHANGELOG or release notes summarizing V1, and a git tag v1.0.0 plus GitHub release only after the owner signs off. Do not tag or publish before explicit owner approval.
6. Known-issues list: every open Polish/deferred defect with a one-line rationale, so V1 ships with documented limitations rather than surprises.

Passing criteria (ALL must pass before release)
- Automated gate and all saved emulated suites pass on the release commit with zero failures and zero skipped tests added.
- PHASE-4-RELEASE-QA.md has an entry for every acceptance criterion in Project Scope V1.md, each with evidence; zero unchecked items without an owner-signed waiver.
- Both devices pass the fresh-install and existing-progress runs: no data loss at any step, offline study works, update-ready works by tap and at next launch, a bad CSV never blocks study.
- Zero open Blocker or Major defects; zero data-loss defects of any severity.
- Live-site Lighthouse installability audit passes; manifest, icons and service worker resolve under /Greeklish-App/ on the production URL.
- Owner has given explicit written approval in the session before the tag and GitHub release are created.

Constraints: no feature work; fix only release blockers, each with a regression test and a re-run of the affected checks; small focused commits; do not create a PR or tag unless asked. Finish with a go/no-go summary: criteria met, evidence links, open known issues, and the exact commands you will run to tag and release once approved.
```
