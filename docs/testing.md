# Testing

## On a computer

`npm run check-vocab`, `npm run lint`, `npm test` and `npm run build` run on every pull request. Two more checks use Chromium through Playwright and are run by hand:

- `npm run e2e:offline` (after `npm run build`): install, offline launch and study, and vocabulary updates.
- `npm run e2e:update`: the "Update ready" flow, across three builds it makes itself. **Two of its scenarios fail at the moment** (`scenarioTapAndData` and `scenarioLayout`): they look for answer options that are now folded away on Study.

To see a layout on a phone before it is deployed, build, run `node scripts/serve-site.cjs dist 4190`, and open an HTTPS tunnel to port 4190 (for example `cloudflared tunnel --url http://localhost:4190`), adding `/Greeklish-App/` to its address. Each tunnel address starts with empty storage, so use it for layout only.

To look at stored data, open the browser's developer tools: IndexedDB `greek-learning-app` for progress and the saved review, Local Storage for settings.

## On the phones

The target devices are an iPhone 15 (Safari and Home Screen app) and a Pixel 8 Pro (Chrome and installed app). Install, icon, launch in airplane mode and offline study passed on both in December 2026, on a build older than today's Study screen, IndexedDB storage and speech. No phone result is recorded for these:

- [ ] **Update:** after a deploy, the banner appears, **Update now** reloads once, and the settings, progress and saved review are kept.
- [ ] **Storage:** answers still count after a relaunch, after an offline launch, and after the app has been in the background for a while during a review (above all on the iPhone).
- [ ] **Greek keyboard:** it can be chosen in a Greek answer field, and Submit answer and Next stay above it.
- [ ] **Interruptions:** a call, a locked screen or another app does not lose the review.
- [ ] **Speech:** Settings names a Greek voice, the speaker buttons and Listening are clear, a Listening prompt plays from Start and Next, and all of it works offline.
- [ ] **iPhone header:** it is sharp, and in dark mode the status bar is dark.

## Known issues

Found on the phones in December 2026 and checked against today's code.

| Issue | Where | Status |
|---|---|---|
| "Update ready" appeared once with no new version; it was gone after a relaunch and no data was lost | iPhone | Cause unknown. Note what came before it if it happens again. |
| Opening an address below `/Greeklish-App/` for the first time shows GitHub's 404 page | iPhone; any browser that has not opened the app before | Open. The app itself has no such links. |
| The name under the icon is cut to "Greek Learn…" | Pixel | Open. Needs a shorter `short_name` in the manifest. |
| Pulling down reloads the app | Pixel | Open. A review in progress is restored. |
| The back gesture closes the app | Pixel | Open. A review in progress is restored. |
| A double tap selects the word | Pixel | Open, harmless. |
| A pale bar shows when scrolling past the end in dark mode, and beside the page in landscape | Both | Fixed in the code when the app and the phone are both dark; it can still show when scrolling if only the app is dark. Needs a look on a phone. |
