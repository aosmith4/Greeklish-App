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
- [ ] R (deferred to 4.3) Install on Pixel 8 Pro (Chrome): the install button appears in Settings, installs, launches standalone with the right icon.
- [ ] R (deferred to 4.3) Install on iPhone 15 (Safari): Share → Add to Home Screen steps work; icon and title look right; status bar style is acceptable.
- [ ] R (deferred to 4.3) Maskable icon crops cleanly on Android launcher shapes.
- [ ] R (deferred to 4.3) Airplane-mode launch of the installed app on both devices, with a cached vocabulary.
- [ ] R (deferred to 4.3) Deep-link / reopen from the installed app stays inside the scope.

Not in 4.1: update-ready handling (4.2), visual redesign (4.4).
