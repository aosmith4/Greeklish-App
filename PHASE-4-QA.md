# Phase 4 Regression Checklist

Legend: **A** = automated suite (`npm test`), **E** = emulated Chromium (Playwright against `npm run preview`, `npm run e2e:offline`), **R** = needs a real device. Emulation is not a device result.

Gate: `npm ci && npm test && npm run typecheck && npm run lint && npm run build` all pass.

## 4.1 Installability and offline
- [x] A Manifest has `id`, `start_url`, `scope` (`/Greeklish-App/`), standalone display, and 192, 512 and maskable 512 PNG icons that exist in `public/` (`src/manifest.test.ts`).
- [x] A Built `dist/manifest.webmanifest` icons resolve under the base path and exist in `dist/`; `index.html` links the apple-touch-icon.
- [x] A Install help shows iOS steps; shows the Android button only after `beforeinstallprompt` was captured; hidden in standalone; dismissible (`InstallHelp.test.tsx`).
- [x] A Cache authority: the launch fetch uses the non-precached network URL; a precached CSV never overwrites a newer valid cache; an invalid fetched CSV never overwrites the cache; the precache is used only offline with no saved catalog (`vocabulary.cacheAuthority.test.ts`).
- [x] E (a) Service worker registers and controls the page.
- [x] E (b) After one online load, offline reload shows shell and vocabulary; a review starts and an answer submits.
- [x] E (c) A deep path under `/Greeklish-App/` offline returns the shell.
- [x] E (d) CDP `Page.getInstallabilityErrors` and `Page.getAppManifest` report no errors.
- [x] E Offline with empty storage falls back to the precached vocabulary.
- [x] E An edited CSV reaches an online user on the next launch without a service worker update.
- [x] R Install on Pixel 8 Pro (Chrome): the install button appears in Settings, installs, launches standalone with the right icon. Verified on Pixel 8 Pro (D-a3, D-a4, D-a5, D-a7, D-a8 all pass; 2026-12-06 to 2026-12-08, owner results, UI only). Note: the home-screen label shows as "Greek Learn..." (DEF-003).
- [x] R Install on iPhone 15 (Safari): Share → Add to Home Screen steps work; icon and title look right; status bar style is acceptable. Verified on iPhone 15 (D-a3, D-a4, D-a5, D-a7, D-a8, D-a9 all pass; 2026-12-06 to 2026-12-08, owner results, UI only). Note: white status bar in dark mode, owner accepted as workable (DEF-006).
- [x] R Maskable icon crops cleanly on Android launcher shapes. Verified on Pixel 8 Pro: all 5 launcher shapes and both styles (D-a6; themed icons not tried; 2026-12-06 to 2026-12-08, owner results, UI only); iPhone default, dark, clear and tinted also pass.
- [x] R Airplane-mode launch of the installed app on both devices, with a cached vocabulary. Verified on iPhone 15 and Pixel 8 Pro (D-b2 to D-b6 all pass on both; 2026-12-06 to 2026-12-08, owner results, UI only).
- [ ] R Deep-link / reopen from the installed app stays inside the scope. STAYS OPEN: Pixel passes D-a10, iPhone FAILS D-a10 (GitHub 404 on the first /deep/check visit in Safari, DEF-001). The installed app itself reopened normally on both.

Not in 4.1: update-ready handling (now 4.2, below), visual redesign (4.4).

## 4.2 Update-ready flow

Run the E checks with `npm run e2e:update` (builds v1/v2/v3 itself, needs no prior build). `npm run e2e:offline` was re-run after 4.2 and still passes (no 4.1 regression).

- [x] A (a) No banner when no update is waiting (`App.update.test.tsx`).
- [x] A (b) Banner appears, directly under the header, when a waiting worker is reported; focus is not moved.
- [x] A (c) Tapping Update activates exactly once and reloads exactly once (repeat taps ignored); a failed activation keeps the banner, shows a retry message and does not reload; a retry reloads once (`pwaUpdate.test.ts`, `App.update.test.tsx`).
- [x] A (d) Launch with a waiting worker: skip-waiting, controllerchange, reload, and no render before or after (`launch.test.ts`); no controller (first install), unsupported browser and the reload-loop guard render at once; timeout (1.5 s), lookup hang, lookup error and an unwritable guard render normally, leaving the banner as the fallback; the guard also covers the reload that follows a tap.
- [x] A (e) With a review on screen, a waiting worker only produces the banner (10 minutes of fake time): never activates, never reloads.
- [x] A (f) Repeated waiting reports give one banner (one subscriber notification, stable snapshot).
- [x] A (g) Settings, progress, saved session and vocabulary cache are byte-identical across an update cycle (fake update + remount); the saved session still resumes. The real-reload proof is E(3).
- [x] A (h) Banner has `role="status"` and `aria-live="polite"`, a real focusable `<button>`; the review-only note appears only in review. CSS test: no `position: fixed/sticky/absolute`, 44px min size, `:focus-visible` style.
- [x] A (i) Built `sw.js` (prompt mode): the only `skipWaiting()` call is inside the `SKIP_WAITING` message handler; `clientsClaim()` kept; no `registerSW.js` injected (`swBuild.test.ts`, builds to a temp dir).
- [x] A Update checks run at launch, on visibilitychange to visible, and on the interval; overlapping checks collapse; failures are ignored (fake timers).
- [x] A Build marker is shown in Settings with a safe Vitest default; Settings shows "Update ready" only when a worker is waiting.
- [x] E (1) v1 controlled; v2 deployed; `registration.update()` shows the banner on the v1 page without a reload (the visibility path is used in E(5)).
- [x] E (2) Tap Update: exactly one reload, Settings shows the v2 marker, no banner left.
- [x] E (3) Settings, progress and saved session byte-identical after the update, vocabulary entries unchanged, and Resume review shows the same prompt.
- [x] E (4) v3 waiting while an idle v1 tab stays open: a fresh tab applies it at launch with no tap and no banner, ends on v3, exactly one reload, guard key set, the idle tab is not reloaded.
- [x] E (5) Review open, v3 waiting: no reload, the worker stays waiting (not activated), the banner shows the review note.
- [x] E (6) v2 waiting, then v3 deployed: one banner throughout (MutationObserver: never more than one, never removed), Update lands on v3.
- [x] E (7) Update tapped while offline works (reloads once, onto v2).
- [x] E Multi-tab: tapping Update in tab A reloads A once and never tab B.
- [x] E Layout: 360x740, 393x852, 412x915 in light, dark, system (OS light and dark), in Exercises, multiple-choice review, typed review and both feedback states (60 states): banner in normal flow (`position: static`) below the header, no bounding-box overlap with Submit/Next/inputs/choices/options, Update button at least 44x44, no horizontal overflow. Screenshots are written outside the repo (`E2E_SHOTS`).
- [ ] R Real iOS Safari (browser tab and Home Screen app) and Android Chrome update behavior: banner appears, Update now reloads once, data intact. STAYS OPEN: not run (D-d2, D-d5, D-d6, D-d11 need the t2 deploy; owner ended 4.3 early, see PHASE-4-DEFECTS.md Waivers). Only D-d1 (no banner when nothing waits) passed on both. Related: DEF-002 (iPhone showed an unexpected banner on t1).
- [ ] R Update while the installed app is backgrounded, then foregrounded (visibilitychange check) and relaunched (launch apply). STAYS OPEN: not run (D-d2, D-d7, D-d12; owner ended 4.3 early).
- [ ] R Real GitHub Pages latency: `sw.js` cache headers (Pages serves `max-age=600`) and how long a deployed update takes to be noticed. STAYS OPEN: not run (D-d13; owner ended 4.3 early).

Not in 4.2: the interval path is only unit-tested (45 minute timer); a 1.5 s timeout after skip-waiting was already sent can still let the worker activate later in that tab (no reload follows; the next launch uses the new assets).

## Phase 4.3 device test mapping (R items stay open until the owner records a result)

The real-device checklist is [PHASE-4-DEVICE-TEST.md](PHASE-4-DEVICE-TEST.md); defects go to [PHASE-4-DEFECTS.md](PHASE-4-DEFECTS.md); the setup guide is [docs/phase-4-3-owner-guide.md](docs/phase-4-3-owner-guide.md). No R item above is verified until its device items below are recorded `[x]` for the device(s) it requires (an item that needs both devices is not verified by one).

| R item | Device items |
|---|---|
| 4.1 Install on Pixel 8 Pro (Chrome) | D-a3, D-a4, D-a5, D-a7, D-a8 (Pixel) |
| 4.1 Install on iPhone 15 (Safari), icon, title, status bar | D-a3, D-a4, D-a5, D-a7, D-a8, D-a9 (iPhone) |
| 4.1 Maskable icon crops cleanly | D-a6 |
| 4.1 Airplane-mode launch of the installed app, both devices | D-b2 to D-b6 |
| 4.1 Deep-link / reopen stays inside the scope | D-a10 |
| 4.2 Real iOS Safari (tab and Home Screen app) and Android Chrome update behavior | D-d2, D-d5, D-d6, D-d11 |
| 4.2 Update while backgrounded, then foregrounded and relaunched | D-d2, D-d7, D-d12 |
| 4.2 Real GitHub Pages latency | D-d13 |

## Phase 4.3 outcome (2026-12-08)

Owner ended the series early (waiver in PHASE-4-DEFECTS.md). Verified on both phones: install, icon and name, maskable icon, airplane-mode launch and offline study. Open: deep-link scope (iPhone fails D-a10) and all three 4.2 update R items (not run). Defects and the proposed 4.4 list are in PHASE-4-DEFECTS.md.
