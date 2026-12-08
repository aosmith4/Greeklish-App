# Phase 4.3 real-device test checklist

Owner: fill this in on the phones. Claude cannot run any of it. Companion docs: [docs/phase-4-3-owner-guide.md](docs/phase-4-3-owner-guide.md) (test origin, deploy script, tunnel, remote debugging, how to start Step 2) and [PHASE-4-DEFECTS.md](PHASE-4-DEFECTS.md) (Claude fills it in from your results). Background: the open **R** items in [PHASE-4-QA.md](PHASE-4-QA.md) and "Offline behavior" in [README.md](README.md).

## Header (fill in before the first item)

| | iPhone 15 | Pixel 8 Pro |
|---|---|---|
| Device model confirmed | iPhone 15 (as stated by owner) | Pixel 8 Pro (as stated by owner) |
| OS version | iOS 27.2.1 | Android 17 |
| Browser and version | Safari 27.2.1 (same as iOS version) | Chrome 158.0.8127.107 |
| Installed-app form | Home Screen app (Add to Home Screen) | Installed web app (WebAPK) |
| Keyboards installed | iOS Greek keyboard (owner-reported) | Gboard with Greek (owner-reported; Gboard version not recorded) |
| Remote debugging available? (yes/no, how) | No (owner skipped; Windows PC cannot inspect iPhone). Record "UI only". | No (owner skipped). Record "UI only". |
| Date(s) tested | 2026-12-06 (series started) | 2026-12-06 (series started) |
| Run | Fresh (Existing run is group i, later) | Fresh (Existing run is group i, later) |

| | |
|---|---|
| Test origin URL | `https://aosmith4-test.github.io/Greeklish-App/` (neither phone had opened it before the series) |
| Production URL | `https://aosmith4.github.io/Greeklish-App/` |
| **Build marker under test** (Settings > App version, copy exactly; update it at each deploy step you record) | t1: Version 0.1.0 (t1) built 2026-12-05T05:48:16:870Z (same on both phones, as typed by owner) |
| Git commit the builds came from | (not recorded; builds supplied as greeklish-test-sites.zip) |
| Deploy log (owner-reported) | t1: Actions green check reported "23 minutes ago" on 2026-12-06 when asked (exact clock time not recorded) |

## How to read this file

- Every item has a unique ID (`D-<group letter><number>`), the steps (**Do**), an explicit **Pass if** condition, and one line per device.
- **Legend** for the box: `[ ]` not run yet. `[x]` pass: the *whole* Pass if condition was met. `[F]` fail: any part was not met. `[-]` not applicable or could not be run (always say why in the line).
- **Recording a result:** change the box, then complete the `Result / Notes / Screenshot?` text after the colon on the same line: what you saw (quote on-screen text), minutes you waited, snapshot output, screenshot file name (`<item-id>-iphone.png` / `-pixel.png`). A `[F]` with no description cannot be triaged, so always describe what happened instead.
- Judge only against **Pass if**. If something looks ugly, awkward or "I would design this differently" but the Pass if condition is met, tick `[x]` and write the observation in the line; visual and design polish is handled in Phase 4.4. If you are unsure whether the condition is met, tick `[F]` and explain.
- Everything is **portrait** (hold the phone upright; the app is designed for portrait) unless an item says otherwise. Do not turn on Low Power / Battery Saver, Private / Incognito mode or Reader mode for any item.
- **Appearance:** the app has its own Appearance setting (System / Light / Dark, in Settings). The phone has its own light/dark mode. Items in group g cover every combination; the other items use the app's default (System) with the phone in light mode unless stated.
- Mark the origin each item expects: **[test]** runs on the throwaway test origin only; **[test + prod]** is also run in the production smoke pass in group p. Never run an item marked [test] on production (it needs a bad CSV or version bumps).
- Nothing in this file may be marked verified by Claude without your recorded result.

## Before you start

1. **Set up the test origin and the deploy script** by following section 1 of the [owner guide](docs/phase-4-3-owner-guide.md). Deploy `t1` before group a. You will deploy `t2` to `t5` later (the deploy sequence table is in the guide, section 1.4; each item that needs a deploy says which one).
2. **Remote debugging (strongly recommended):** set it up now (guide, section 3). It is what lets you prove no data was lost. Without it, use the UI fallbacks named in the guide's section 3.3 and write "UI only" in the Result lines.
3. **Snapshots:** with the inspector connected and the test origin open, run the **snapshot** snippet (guide, section 3.4) and paste its output into the notes before and after every destructive step. Take **S0** right after you create progress in D-e1, and again whenever an item says "take a snapshot". A destructive step is anything that updates, force-quits, clears data, goes offline or restarts the phone. "Lost data" is detected by two snapshots differing in `progress.v1`, `saved-session.v1` or `settings.v1`. The one allowed exception is a deliberately edited CSV row (D-c1): the old row's progress and any saved session that contains it are removed by design (README, "Entry IDs"), so the item names what to expect.
4. **Which origin:** groups **a to i** run on the **test origin**. Group **p** (production smoke) re-runs a short subset on production. Production must only ever receive normal use: no bad CSV, no version bumps, no clearing its data (it may hold your real progress).
5. **Wiping the test origin** before a Fresh run (never on production): iPhone: delete the Home Screen icon, then Settings > Apps > Safari > Advanced > Website Data, search for the test host (`<TEST_OWNER>.github.io`) and delete it. Pixel: long-press the icon > Uninstall, then Chrome > menu > Settings > Privacy and security > Site settings > All sites > the test host > Delete and reset.
6. **Airplane mode:** turn it on from the control center and check that the Wi-Fi and cellular indicators are off (some phones keep Wi-Fi on if you turned it back on by hand). To go online again turn it off and wait until the connection indicator returns (about 10 seconds) before judging.
7. **Two Greek keyboards must be installed** before group f (D-f1). Do not use a private browsing window for anything here: storage does not persist there.
8. **Pages delay:** after a deploy, follow the wait rule in guide section 1.4 (check the `sw.js` md5, then allow up to 10 more minutes). Write the minutes in the Result line.
9. **Discovery, then apply:** after a deploy, the first launch or foreground only *discovers* the new version (banner appears); the new version is *applied* by tapping Update now or by a later launch (guide, section 1.4 and README "Offline behavior"). A vocabulary edit is different: it is fetched at every online launch.
10. **Keep progress away from the edited row:** from your first review on, always select a chapter that is **not** "1 - Welcome" (anything else, for example the second one in the list), except in group f where you select only "99 - Edited Row". The edited CSV row lives in chapter 1; if you answered it, its progress and any saved session containing it are removed by design when t3 arrives (README, "Entry IDs"), which would look like data loss in a snapshot comparison.
11. **Fresh vs Existing:** the *Fresh* run is groups a to h on a wiped test origin (start of D-i1). The *Existing* run is group i (starts from the 4.1 build on the test origin). Do the Fresh run first.

---

## Group a: First load and install

#### D-a1 · Load online in the browser · [test + prod]
**Do:** On a wiped test origin, open the test URL in the phone's browser (Safari / Chrome), portrait, and wait for it to finish loading.
**Pass if:** within 10 seconds the header "Greek Learning App" and the "Choose what to practise" card appear, "Begin review" is enabled, the line "eligible entries" reads **425** (the unedited CSV), and no error page or message is shown.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Header and card appeared in about 2 seconds. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Appeared in under 2 seconds. UI only.

#### D-a2 · Settings shows vocabulary status and build marker · [test + prod]
**Do:** Tap Settings. Read "Vocabulary status" and "App version".
**Pass if:** it says exactly "Vocabulary is current." and "Version 0.1.0 (t1), built <date>" (the label is the one you deployed; production shows no label in brackets), and "No update waiting.".
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). "Vocabulary is current."; "Version 0.1.0 (t1) built 2026-12-05T05:48:16:870Z" (as typed by owner; the separator before 870Z may be a typo for a dot); "No update waiting." UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). "Vocabulary is current."; "Version 0.1.0 (t1) built 2026-12-05T05:48:16:870Z" (as typed by owner; separator before 870Z may be a typo for a dot); "No update waiting." UI only.

#### D-a3 · Install help in the browser tab · [test + prod]
**Do:** Stay in the browser tab (not installed). Open Settings and look for the "Install this app" tip. On the Pixel, wait up to 1 minute and reload once if it is missing.
**Pass if:** iPhone: the tip is visible and says "tap **Share**, then **Add to Home Screen**". Pixel: the tip is visible with an **Install app** button (Chrome only offers it after it decides the app is installable; it can need a minute).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Install tip visible in Settings in the Safari tab. Exact wording not quoted by owner. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). "Install app" button visible in Settings in the Chrome tab. Wait time not stated. UI only.

#### D-a4 · Install · [test + prod]
**Do:** iPhone: Safari Share button > Add to Home Screen; note the default name offered; (on the test origin rename it "GL TEST"); Add. Pixel: tap the **Install app** button in Settings and confirm; if there is no button (D-a3 failed), use Chrome menu (three dots) > Install app instead and note that you had to.
**Pass if:** the install completes with no error, and the icon is on the Home Screen / in the app drawer within 1 minute.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Default name offered: "Greek Learning"; renamed "GL TEST"; icon visible on Home Screen. Seconds to appear not stated. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Installed without error through the Install app button on the Settings page (owner confirmed afterwards); "Greek Learning" icon visible on the home screen. Seconds to appear not stated. UI only.

#### D-a5 · Icon and name · [test + prod]
**Do:** Look at the installed icon and its label on the Home Screen / app drawer, next to other apps.
**Pass if:** the icon shows the app's own artwork (not a generic letter, a blank square or a web page screenshot), nothing recognisable is cut off, and the label reads "Greek Learning" (or "GL TEST" if you renamed it) with no URL and no truncation that makes it unrecognisable.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Icon: dark blue rectangle with a slightly lighter blue circle, white/cream Greek letter alpha centred on the circle. Label "GL TEST" (the name the owner typed at install). UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Icon: dark blue circle with a slightly lighter blue circle on top, white/cream alpha centred. Label "Greek Learning" is truncated on the home screen to "Greek Learn..." (owner judged it still recognisable). OBSERVATION for 4.4 (Polish): find a shorter default name that does not truncate. UI only.

#### D-a6 · Icon shape and appearance · [test]
**Do:** iPhone: look at the icon with the Home Screen in light and in dark mode (Settings > Wallpaper, or long-press Home Screen > Edit > Customize > Dark) and, if available, tinted. Pixel: if the launcher offers an icon shape setting (Settings > Wallpaper & style), try a circle and a squircle (rounded square); also try themed icons off and on. Look at the icon in each state.
**Pass if:** in every state you can try, the artwork is not cropped through its main shape and has no black or transparent corners or a white ring around it. (If a setting is not offered, tick `[x]` and say which states you could not try.)
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Icon works in default, dark, clear and tinted modes. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Works in launcher Styles default and minimal; in all 5 shapes offered (circle, rounded square, bubble X, rounded 7-sided heptagon, a ghost-like shape); also with Show App Names on and off. Themed icons (off/on) not tried: owner does not use app themes. UI only.

#### D-a7 · Splash / launch · [test + prod]
**Do:** Force-quit the app if it is open. Tap the icon and watch the first seconds, in portrait.
**Pass if:** the app's header and content appear within 5 seconds, with no browser error page, and nothing stays on screen as a blank white or black rectangle for longer than 3 seconds. (Pixel normally shows a splash with the icon and the app's background colour; iPhone shows a short blank or default screen. Describe what you see; only a stuck or error screen fails.)
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). White screen for about 2 seconds, then the Exercises view loaded. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). White screen with the app icon for about 1 second, then the Exercises view loaded. UI only.

#### D-a8 · Standalone launch, no browser chrome · [test + prod]
**Do:** With the app open from the icon, look at the whole screen, then open Settings.
**Pass if:** there is no browser address bar, tab bar, bottom toolbar or "Open in browser" strip; and Settings has **no** "Install this app" tip (it is hidden in standalone).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). No address bar, tab bar, bottom toolbar or "Open in browser" strip; Settings has no "Install this app" tip. See observations (iPhone overscroll shows a white bar that springs back). UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). No address bar, tab bar, bottom toolbar or "Open in browser" strip; Settings has no "Install this app" tip. Two differences noted by owner, see observations (pull-down refresh; extra blank bar when scrolling past the end). UI only.

#### D-a9 · Status bar and theme colour · [test + prod]
**Do:** In the installed app look at the top of the screen with the phone in light mode, then dark mode. (Page declares iOS status bar style "black" and theme colours `#1f2937` light / `#111827` dark.)
**Pass if:** the clock and battery icons are readable against the bar behind them in both modes, and nothing of the app (header text, Exercises / Statistics / Settings buttons) is covered by or hidden under the status bar, camera cutout or Dynamic Island.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner), both modes. Light: clock and battery black icons on a persistent translucent white bar, visible while scrolling. Dark: still black icons on white bar; owner: workable but looks a little weird with a white header bar in dark mode (see observations). Owner confirmed afterwards: nothing hidden under the status bar or cutout. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner), both modes. Light and dark: white clock and battery icons on a persistent black/dark-blue bar, visible at all times. Owner confirmed afterwards: nothing hidden under the status bar or cutout. UI only.

#### D-a10 · Reopen and deep path stay inside the app scope · [test]
**Do:** (1) Close the installed app, then in the phone browser open `<test URL>deep/check` (the origin, `/Greeklish-App/`, then `deep/check`) while online. (2) Open the installed app from the icon again.
**Pass if:** (1) the app shell loads (header "Greek Learning App" visible), not a GitHub "404" page (Android may offer to open it in the installed app: either result is fine, as long as the app, not a 404, appears); (2) the installed app opens to the app, not a browser page.
- [F] iPhone — Result / Notes / Screenshot?: FAIL (owner). Steps done in order: closed the installed app, opened <test URL>deep/check in the browser while online, reopened the app from its icon. Step 1: the page showed "404 file not found" (not the app shell). Page was the GitHub Pages 404 ("404 File not found. The site configured at this address does not contain the requested file..."). Step 2: the installed app opened normally. Follow-up (owner, not a re-run of the item): after loading the normal test address in Safari and letting it load fully, opening /deep/check showed the app (no 404), and the installed app still opened fine. So the 404 happened on the first /deep/check visit only; the earlier D-a1/D-a3 loads in that Safari tab had not made it work. Result stays FAIL as recorded. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Opened /deep/check: the website opened fine (app shell). Reopening the installed app: opened normally, not as a browser page. UI only.

---

## Group b: Offline

Use the **installed app** and the test origin at deploy `t1`, unless stated. Start by opening Statistics and noting the overall "x of y" line (write it in D-b1).

#### D-b1 · Prepare: online, cached, service worker active · [test + prod]
**Do:** Online, open the installed app at least twice (force-quit between). In Settings confirm the status. Open Statistics and write down the overall answered count. (Inspector, if you have it: run the **snapshot** and **sw-state** snippets and paste both.)
**Pass if:** Settings says "Vocabulary is current."; with an inspector, the snapshot lists `vocabulary-cache.v1` with 425 items (not MISSING) and sw-state shows `"active":"activated"` and `"controlled":true`.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Settings: "Vocabulary is current." Statistics overall: 100% (11 of 11) = starting count for D-b4 (expect 14 after it). Inspector parts (vocabulary-cache 425 items, sw-state) not run: UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Settings: "Vocabulary is current." Statistics overall: 100% (11 of 11) = starting count for D-b4 (expect 14 after it). Inspector parts (vocabulary-cache 425 items, sw-state) not run: UI only.

#### D-b2 · Airplane-mode launch after force-quit · [test + prod]
**Do:** Turn on airplane mode (check Wi-Fi and cellular are off). Force-quit the installed app. Tap its icon.
**Pass if:** the shell loads within 5 seconds with the header and the Exercises card, the eligible count reads the same number as before (425), and there is no browser "You are offline" / "No internet" / "Safari cannot open" page.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Airplane mode on, Wi-Fi off, force-quit, relaunch: app loaded in under 2 seconds (iOS showed its own overlay warning that airplane mode is on). Settings match, Statistics 11 of 11, prompt "eighty", eligible entries 174 = same as online before the quit (chapter "Numbers" selected; the unfiltered 425 was not re-checked offline). UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Airplane mode on, Wi-Fi off, force-quit, relaunch: app loaded in under 2 seconds. Settings match, Statistics 11 of 11, prompt "nationality's", eligible entries 120 = same as online before the quit (chapter "2 - Communicate" selected; the unfiltered 425 was not re-checked offline). UI only.

#### D-b3 · Settings reports cached / offline · [test + prod]
**Do:** Still offline in the installed app, open Settings.
**Pass if:** "Vocabulary status" reads "Using saved vocabulary because the device appears to be offline or the server could not be reached. Saved copy last updated <a date and time>." and "No update waiting." (Exercises also shows a "Using saved vocabulary because ..." line.)
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Offline: Settings Vocabulary status "Using saved vocabulary because the device appears to be offline or the server could not be reached. Saved copy last updated Dec 6, 2026 at 4:32 PM."; "No update waiting." shown; the same "Using saved vocabulary..." line shown as header on all pages. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Offline: Settings Vocabulary status "Using saved vocabulary because the device appears to be offline or the server could not be reached. Saved copy last updated Dec 6, 2026, 4:35 PM."; "No update waiting." shown; the same "Using saved vocabulary..." line shown as header on all pages. UI only.

#### D-b4 · Start and answer a review offline · [test + prod]
**Do:** Still offline: Exercises > select a chapter that is not "1 - Welcome" > Begin review (multiple choice is fine). Answer 3 prompts: one right, one deliberately wrong, one right. Tap Next after each. Then open Statistics.
**Pass if:** each answer shows "Correct!" or "Not quite." (with "Expected answer: ..." after a wrong one) and Next works; no error appears; Statistics' overall count is exactly 3 higher than in D-b1.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner), with a deviation: owner answered 6 prompts offline (the right/wrong/right pattern twice, to read the feedback correctly), not 3. Statistics went from 11 of 11 to 15 of 17, i.e. +6 answered, matching the 6 answers given, so the literal "exactly 3 higher" was not tested as written. "Correct!" and "Not quite. Expected answer: ..." shown, Next worked, no errors or blank screen. NEW BASELINE for D-b6: 15 of 17. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner), with a deviation: owner answered 6 prompts offline (the right/wrong/right pattern twice), not 3. Statistics went from 11 of 11 to 15 of 17, i.e. +6 answered, matching the 6 answers given, so the literal "exactly 3 higher" was not tested as written. "Correct!" and "Not quite. Expected answer: ..." shown, Next worked, no errors or blank screen. NEW BASELINE for D-b6: 15 of 17. UI only.

#### D-b5 · Relaunch offline again · [test]
**Do:** Still offline, leave a review on screen, force-quit and relaunch.
**Pass if:** the app shell loads again offline and the review reopens at the same prompt (or Exercises shows "Resume review" and it opens the same prompt text).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Offline, review on screen: prompt "three hundred" with Greek choices meaning 80, 300, 14000. After force-quit and relaunch (still offline) the app loaded and the prompt and choices were identical. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Offline, review on screen: prompt "six" with Greek choices meaning 500, 6, 400. After force-quit and relaunch (still offline) the app loaded and the prompt and choices were identical. UI only.

#### D-b6 · Reconnect and relaunch: status returns to current · [test + prod]
**Do:** Turn airplane mode off, wait until the connection returns, force-quit the app, relaunch. Open Settings.
**Pass if:** Settings says "Vocabulary is current." (no "Using saved vocabulary" text) and Statistics still shows the 3 answers from D-b4. (Inspector: take a snapshot; `progress.v1` item count is unchanged from before the relaunch.)
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). After airplane mode off, force-quit and relaunch: Settings "Vocabulary is current." (no "Using saved vocabulary" text); Statistics 15 of 17 (the D-b4 baseline). NOTE (owner): on this launch the iPhone showed an unexpected "Update ready" banner although nothing newer than t1 was deployed; it was gone after one more relaunch. Treated as an iPhone update-banner bug: see the observation below. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). After airplane mode off, force-quit and relaunch: Settings "Vocabulary is current." (no "Using saved vocabulary" text); Statistics 15 of 17 (the D-b4 baseline). Settings: "No update waiting.", Version 0.1.0 (t1), built 2026-12-05T05:48:16.870Z. UI only.

#### D-b7 · Offline in the browser tab (not installed) · [test]
**Do:** Open the app in the phone's browser tab online once, then turn on airplane mode and reload the tab.
**Pass if:** the app shell and vocabulary load from the tab (not the browser's offline page). (On iPhone the Safari tab has its own storage separate from the Home Screen app, so it needs its own online load first.)
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Safari tab, airplane mode on, reload: app shell and vocabulary loaded; showed "Using saved vocabulary because the device appears to be offline..."; owner reports chapter "2 - Communicate" with 120 eligible entries (as reported; the tab's earlier selection was "1 - Welcome", so possibly swapped with the other phone). No error messages. Update banner in the tab not mentioned. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Chrome tab, airplane mode on, reload: app shell and vocabulary loaded; showed "Using saved vocabulary because the device appears to be offline..."; owner reports chapter "Numbers" with 174 eligible entries (as reported; the Pixel's earlier chapter was "2 - Communicate", so possibly swapped with the other phone). No error messages. UI only.

---

## Group c: Vocabulary refresh (test origin only)

Needs deploys `t3`, `t4`, `t5` (guide, section 1.4). **Wait rule:** after each push, wait until `curl .../Greek%20Vocab.csv | sha256sum | cut -c1-12` matches the value the build script printed, then allow up to **10 more minutes** (Pages cache) before judging; if the old file is still shown after that, the item fails. The vocabulary is fetched only when the app launches, so every check below means "force-quit, then relaunch **online**". A new build also makes an "Update ready" banner (or an automatic update at launch) appear; that is expected and is judged in group d, not here.

#### D-c1 · Edited row appears · [test]
**Do:** Deploy t3. Before relaunching note the Chapters list (no "99 - Edited Row"). Relaunch online. Open Exercises.
**Pass if:** within the wait rule a new chapter checkbox "99 - Edited Row" is listed; tapping only it shows "1 eligible entry"; Settings says "Vocabulary is current.". (By design the old row's progress, if you had answered it, is dropped; that is not a failure.) Untick the chapter again afterwards unless you are about to run group f.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-c2 · Malformed CSV: last valid cache kept, reason shown · [test]
**Do:** Deploy t4 (the edited CSV with one broken row). Wait per the wait rule. Relaunch online. Open Exercises, then Settings.
**Pass if:** Settings says "Using saved vocabulary because the latest vocabulary file is invalid. Saved copy last updated <date and time>." and Exercises shows the same "Using saved vocabulary because the latest vocabulary file is invalid" line; the "99 - Edited Row" chapter is **still** listed; the eligible count is not 0 and Begin review is enabled.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-c3 · Study still works with the invalid file served · [test]
**Do:** Still on t4, Begin review and answer 2 prompts.
**Pass if:** prompts appear, "Correct!" / "Not quite." feedback shows, Next works, and Statistics counts both answers. No crash or blank screen.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-c4 · Valid CSV restores "current" · [test]
**Do:** Deploy t5 (valid edited CSV again). Wait per the wait rule. Relaunch online (this deploy is also used by D-d8/D-d9: if you are doing those, run D-c4 after them).
**Pass if:** Settings says "Vocabulary is current." (not "Using saved vocabulary because ...") and the "Using saved vocabulary" line is gone from Exercises.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Group d: Update-ready (test origin only)

Needs deploys `t2`, `t3`, `t5` (guide, section 1.4). Wait rule as in group c, but for `sw.js` (md5 match, then up to 10 more minutes). Start each item with the app already installed and launched at the previous version. Take a snapshot **before** every update step.

#### D-d1 · No banner when nothing is waiting · [test]
**Do:** On t1 with the installed app: foreground it, wait 1 minute, open Exercises, Statistics and Settings.
**Pass if:** no "Update ready" banner appears anywhere and Settings says "No update waiting.".
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Online, after relaunch and 1 minute in the foreground: no "Update ready" banner in Exercises, Statistics or Settings; Settings says "No update waiting." (Note: the unexpected banner seen earlier at D-b6 did not recur here.) UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Online, after relaunch and 1 minute in the foreground: no "Update ready" banner anywhere; Settings says "No update waiting." UI only.

#### D-d2 · Banner appears after foreground (backgrounded app) · [test]
**Do:** Create progress and leave a saved session (D-e1 does this; do D-e1 first if you have not). Open Exercises. Deploy t2. Press Home to background the installed app (do **not** force-quit). After the md5 matches, wait about 1 minute, then reopen the app from the app switcher (foreground).
**Pass if:** within 10 minutes of the md5 match, a banner "Update ready — A new version of the app is available." with an **Update now** button appears directly under the header and above the Exercises card, and Settings still shows the **t1** marker with "Update ready. Use "Update now" in the banner, or it applies at the next launch.". Record the minutes from md5 match to banner.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d3 · Banner layout and tap target · [test]
**Do:** With the banner showing, look at Exercises, then start a typed review (Strict Answer) and a Multiple Choice review, and look at the prompt, a feedback state (answer once) and Settings. Do **not** tap **Update now** in this item; only look at it and rest your thumb above it to judge whether it is easy to hit.
**Pass if:** in every view the banner sits in the page flow under the header; it never covers or overlaps the answer field, "Submit answer", "Next", a choice button or the nav buttons; no part of any of them is hidden behind it; and the **Update now** button is large enough that you could hit it on the first try with your thumb (about a fingertip or larger, with space around it).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d4 · No focus jump when the banner appears · [test]
**Do:** Do this together with D-d8 on deploy t5 (same review, same typed `ab`): open a typed review, tap the answer field and type `ab` (do not submit), then switch to another app for 10 seconds and come back so the update check runs. Wait for the banner and watch the field.
**Pass if:** when the banner appears the page does not scroll by itself, the field still contains `ab`, and the cursor/focus is still in the field or the field can be tapped without first dismissing anything. (If the keyboard closed only because you switched apps, write that down; it is not a failure.)
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d5 · Tap Update: one reload, new marker, no banner · [test]
**Do:** On t2 with the banner showing (from D-d2), take a snapshot, note Statistics' overall count, then tap **Update now** once.
**Pass if:** the app reloads exactly once (the screen refreshes once and does not flash again within 15 seconds), Settings shows the **t2** marker, the banner is gone and Settings says "No update waiting.".
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d6 · Data intact after the update · [test]
**Do:** Right after D-d5, open Statistics, Exercises (Settings, filters, challenge level, direction) and take a snapshot.
**Pass if:** Statistics' overall count is the same as before the update; the Appearance, selected chapters, challenge level and direction are unchanged; "Resume review" is shown and opens the **same prompt text** noted before; with an inspector, `settings.v1`, `progress.v1`, `saved-session.v1` and `vocabulary-cache.v1` lines are identical to the snapshot taken before D-d5.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d7 · Relaunch with an update waiting: applied automatically, no banner, no loop · [test]
**Do:** Deploy t3 (edited CSV). Foreground the installed app until the banner appears (tapping nothing). Take a snapshot. Force-quit and relaunch from the icon. Then watch it for 30 seconds.
**Pass if:** the app opens on the **t3** marker (Settings), there is no "Update ready" banner and no "Update ready." in Settings, the screen reloads at most once and then stays still for 30 seconds (no repeated flashing or reloads), and the snapshot lines are unchanged from before the relaunch (except vocabulary-cache, which may change because t3 edits a row).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d8 · Review on screen: update never applied by itself, note shown · [test]
**Do:** Deploy t5. Open a typed review, type `ab` in the field (do not submit), and stay on the review for the entire item; only switch away and back once (10 seconds) to run the update check. Keep the review open for 10 minutes after the md5 matches.
**Pass if:** the banner appears and contains exactly "Updating reloads the app; an unsent typed answer is not kept."; for the whole 10 minutes the page does not reload by itself (prompt unchanged, `ab` still in the field, Settings still shows the previous marker if you peek and return).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d9 · Update tapped in airplane mode · [test]
**Do:** With the t5 banner showing (from D-d8), turn on airplane mode, check the indicators, tap **Update now** once.
**Pass if:** the app reloads once while offline, Settings shows the **t5** marker with no banner, Exercises loads, and a review can still be started and answered offline. (The unsent typed answer from D-d8 is lost by design.)
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d10 · No banner or reload after the update has been applied · [test]
**Do:** After D-d5 (and again after D-d9): leave the app for 2 minutes, bring it back, then force-quit and relaunch twice.
**Pass if:** the banner never reappears, the marker stays the same, and the screen does not reload by itself at any point.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d11 · Banner and Update work in a browser tab · [test]
**Do:** At the t2 deploy, repeat D-d2 and D-d5 in the phone's browser tab (Safari tab / Chrome tab) instead of the installed app. (On iPhone the tab and the Home Screen app have separate storage, so the tab must have been loaded at t1 first. On the Pixel the tab and installed app can share one service worker, so you may tick this together with D-d5 and say so.)
**Pass if:** the banner appears in the tab, tapping **Update now** reloads once, and the tab shows the t2 marker with its data intact.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d12 · Update arrives while the installed app was backgrounded for a long time · [test]
**Do:** Install is at the previous build. Background the app (Home, do not force-quit), deploy the next build, wait for the md5, and wait a further 30 minutes without opening it. Then bring it to the foreground.
**Pass if:** on foreground the banner appears (or, if the phone closed the app in the background and you relaunch it, the new build opens as in D-d7); there is no crash, no blank screen and no reload loop.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-d13 · Real Pages latency recorded · [test]
**Do:** For each deploy you observed (t2, t3, t5), write down minutes from "md5 matches" to "banner/new marker seen", and the minutes from "push" to "md5 matches". Run `curl -sI .../sw.js | grep -i cache-control` once and paste the header.
**Pass if:** every observed update was noticed within 10 minutes of the md5 match, and the cache-control line (expected `max-age=600`) is recorded. A slower one is `[F]`; write the actual minutes.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Group e: Persistence

#### D-e1 · Create progress, settings and a saved session · [test + prod]
**Do:** Settings > Appearance **Dark**. Exercises: pick one chapter (**not** "1 - Welcome"), challenge level Multiple Choice, direction English to Greek. Begin review, answer **5** prompts, then tap "← Exercises" (leave the review). Open Statistics and write the overall "x of y". Open Exercises and read the prompt behind "Resume review" (open it, write the prompt text, return). Inspector: take snapshot **S0**.
**Pass if:** Statistics shows 5 answers, "Resume review" is shown, and the saved prompt text is written down. (This is a setup item: `[x]` only if all three are true.)
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Appearance Dark; chapter "Numbers" (no chapter number); Multiple Choice; English to Greek. Owner answered 5 prompts (Statistics showed "Insufficient data (5 answered)" at that point), then used Resume review and answered more, so the BASELINE FOR D-e2/D-e4 IS 100% (11 of 11), not 5. Saved prompt behind "Resume review": "eighty". No inspector: snapshot S0 not taken (UI only).
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Appearance Dark; chapter "2 - Communicate"; Multiple Choice; English to Greek. Statistics showed "Insufficient data (5 answered)" after the first 5 (word type: 1 adverb, 4 nouns); owner then used Resume review and answered more, so the BASELINE FOR D-e2/D-e4 IS 100% (11 of 11) (Statistics by word type still "Insufficient data" after 10: 1 and 9 answered). Saved prompt behind "Resume review": "nationality's". No inspector: snapshot S0 not taken (UI only).

#### D-e2 · Force-quit and reopen the installed app · [test + prod]
**Do:** Force-quit the installed app, wait 10 seconds, reopen it. Inspect Settings, Exercises, Statistics. Inspector: snapshot **S1**.
**Pass if:** Appearance is still Dark; the chapter, challenge level and direction are as set; Statistics shows the same overall count; "Resume review" opens the same prompt text; and, with an inspector, S1 equals S0 on all four lines.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). After force-quit, 10 s wait, reopen: everything matches the state before the force-quit (baseline: Dark, "Numbers", Multiple Choice, English to Greek, 11 of 11, Resume review "eighty"). Individual values not re-quoted. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). After force-quit, 10 s wait, reopen: everything matches the state before the force-quit (baseline: Dark, "2 - Communicate", Multiple Choice, English to Greek, 11 of 11, Resume review "nationality's"). Individual values not re-quoted. UI only.

#### D-e3 · Close and reopen the browser tab · [test + prod]
**Do:** In the phone's browser (not installed app): open the app, repeat D-e1's steps with a few answers (use different values so it is distinguishable), close the tab completely, open the URL again in a new tab. **Storage note:** on iPhone the Safari tab and the Home Screen app have **separate storage**, so the tab is *not* expected to show the Home Screen app's data (and the reverse). On Android the Chrome tab and the installed app may or may not share storage; record what you see.
**Pass if:** the tab shows its **own** earlier progress, settings and "Resume review" again after being closed and reopened. For the cross-context question, tick `[x]` whatever you see and describe it (iPhone: expected to be separate; Pixel: write "shared" or "separate").
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Safari tab set to Light, chapter "1 - Welcome" (note: this chapter holds the row edited at t3, so tab progress there may be removed by design when t3 arrives), Multiple Choice, Greek to English; answered 3, Statistics showed 3 answered, next prompt "ήμουν". Closed the tab, reopened in a new tab: same settings and next prompt. Cross-context: the Safari tab did NOT show the Home Screen app's stats or settings = SEPARATE storage (expected on iPhone). UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Chrome tab matched the installed app (settings, statistics, next prompt "nationality's"): storage SHARED between tab and installed app. Closed the tab, opened a new tab: same settings, stats and next prompt (same as the app). No new values were used, so distinguishability was not tested. UI only.

#### D-e4 · Phone restart · [test]
**Do:** Restart the phone, wait for it to boot, open the installed app.
**Pass if:** Appearance is still Dark, the chapter, challenge level and direction are as set, Statistics shows the same overall count as in D-e1, and "Resume review" opens the same prompt text (with an inspector: the snapshot equals S0 on all four lines).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). After a phone restart everything matches the state before it. Baseline: Dark, "Numbers", Multiple Choice, English to Greek, 11 of 11, Resume review "eighty"; individual values not re-quoted. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). After a phone restart everything matches the state before it (owner confirmed the wording meant "prior to the restart"). Baseline: Dark, "2 - Communicate", Multiple Choice, English to Greek, 11 of 11, Resume review "nationality's"; individual values not re-quoted. UI only.

#### D-e5 · Re-check after 7 or more days of non-use · [test]
**Do:** After D-e1 do **not** open the installed app or the browser tab for at least **7 full days**. Then open the installed app (online). Immediately, with an inspector, run the **snapshot** and **persisted** snippets and paste both. Without an inspector, compare by eye and write "persisted() not read".
**Pass if:** Statistics, Settings and "Resume review" are the same as in D-e1 / S0, and the `persisted:` value and the usage figure are recorded in the line (the value itself, true or false, does not decide pass or fail). (iOS may clear website data that was not used for 7 days; Home Screen apps are expected to be exempt. This item measures it.)
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Group f: Greek keyboard

Rules the app follows ([answerMatching.ts](src/answerMatching.ts), README "Current scope"): **Strict Answer** = text is normalised (NFC) and case-folded only; every accent, space, punctuation and word counts. **Loose Answer** for a Greek answer ignores accents and case, treats the final sigma `ς` the same as `σ`, treats ι/η/υ/ει/οι/υι as equal, ο/ω as equal and ε/αι as equal, and ignores punctuation; for an English answer it ignores case and punctuation and allows one typo only in a single expected word of 5 or more letters. Typed text is never saved.

For deterministic prompts, run group f on **deploy t3 or later** and in Exercises tick **only** the chapter "99 - Edited Row" (1 eligible entry). Then: direction *English to Greek* gives the prompt **man**, answer language Greek, expected answer **άντρας**; direction *Greek to English* gives the prompt **άντρας**, answer language English, expected answer **man**. (Multiple Choice is unavailable for one entry; use Strict or Loose Answer.) After group f, untick the chapter.

#### D-f1 · Enable the Greek keyboard and switch to it · [test + prod]
**Do:** iPhone: Settings > General > Keyboard > Keyboards > Add New Keyboard > Greek. Pixel (Gboard): Settings > System > Languages > On-screen keyboard > Gboard > Languages > add Greek. Open any text field (the app's answer field, or Notes), and switch with the globe key / spacebar swipe.
**Pass if:** the keyboard shows Greek letters, typing `α` inserts `α`, and you can switch back to the Latin keyboard.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Switched with the globe icon between English and Greek; typed α and it inserted α. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Switched with the globe icon between English and Greek letters (typing α not separately stated). UI only.

#### D-f2 · Keyboard reminder in the app · [test]
**Do:** Strict Answer, English to Greek (prompt "man"). Open the review in a fresh app launch.
**Pass if:** before you tap the field the page shows "Answer in: **Greek**"; after you tap the answer field for the first time that session, the line "Switch to your Greek keyboard to enter Greek letters." appears once.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f3 · Strict: typed Greek with accent is correct · [test]
**Do:** Strict Answer, English to Greek. Switch to the Greek keyboard, type `άντρας` (accent on the first letter and the final-sigma ending `ς`: use the keyboard's accent key or long-press `α`). Submit answer.
**Pass if:** the feedback says "Correct!".
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f4 · Strict: missing accent, wrong sigma and capital behave per the rules · [test]
**Do:** Strict Answer, English to Greek, run three separate prompts (tap Next between): (1) `αντρας` (no accent); (2) `άντρασ` (normal `σ` at the end); (3) `Άντρας` (capital first letter, which many keyboards add by themselves).
**Pass if:** (1) "Not quite." with "Expected answer: άντρας"; (2) "Not quite."; (3) "Correct!".
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f5 · Loose: accents and final sigma are ignored · [test]
**Do:** Loose Answer, English to Greek, run three prompts: (1) `αντρας`; (2) `αντρασ`; (3) `ΑΝΤΡΑΣ`.
**Pass if:** all three show "Correct!".
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f6 · Greek to English typed with the Latin keyboard · [test]
**Do:** Strict Answer, Greek to English (prompt `άντρας`), switch back to the Latin keyboard. Prompts: (1) `man`; (2) `Man`; (3) `mann`. Then Loose Answer: (4) `mann`.
**Pass if:** (1) and (2) "Correct!"; (3) "Not quite."; (4) "Not quite." too (the typo allowance needs an expected word of 5 or more letters, and "man" has 3).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f7 · Keyboard suggestions and a trailing space · [test]
**Do:** English to Greek, Strict Answer. Type `αντρ` and **tap the keyboard's word suggestion** for `άντρας` (this usually adds a space after the word), or type `άντρας ` with a space at the end by hand. Submit. Repeat in Loose Answer.
**Pass if:** the field contains exactly what you see; Strict with a trailing space shows "Not quite." (the rules count spaces) and Loose shows "Correct!". Write down whether tapping a suggestion added a space, because that makes strict mode unforgiving on phones; this is an observation for 4.4, not a failure by itself.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f8 · Autocorrect does not change what is submitted · [test]
**Do:** Type `άντρας` and several Latin words in the answer field on each keyboard; before pressing Submit, read the field.
**Pass if:** the field text never changes by itself between typing and Submit, and the submitted answer is evaluated exactly as shown (Correct/Not quite agrees with the field text under the rules above).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f9 · Switching keyboards mid-review keeps state · [test]
**Do:** On a typed review prompt, type `ab`, switch to the Greek keyboard, type `γ`, switch back, type `c`. Do not submit; read the field and the prompt.
**Pass if:** the field reads `abγc`, the prompt is unchanged, and the page did not reload or jump.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-f10 · Keyboard does not cover the input or Submit · [test + prod]
**Do:** With the Greek keyboard open (the tallest layout, with the suggestion bar) on a typed review prompt in portrait, look at the screen without scrolling. Then type an answer and tap Submit answer.
**Pass if:** the answer field and the **Submit answer** button are both fully visible above the keyboard without scrolling, and the Submit tap registers. (If you must scroll to reach Submit or the field is hidden, tick `[F]` and describe what is covered.)
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Group g: Touch and layout

#### D-g1 · App Light, phone light · [test]
**Do:** Settings > Appearance **Light**, phone in light mode. Look at Exercises, Statistics, Settings, a review prompt, a correct and a wrong feedback, and the update banner if one is showing.
**Pass if:** every text and control is readable against its background in every view listed (nothing invisible, no light text on a light background or dark on dark); a view that is merely ugly is not a failure (write it down).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). App Light, phone light: everything readable in Exercises, Statistics, Settings, review prompt and both feedback states. No problems noted. Statistics afterwards 16 of 19. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). App Light, phone light: everything readable in all listed views. No problems noted. Statistics afterwards 16 of 19. UI only.

#### D-g2 · App Dark, phone dark · [test]
**Do:** Appearance **Dark**, phone in dark mode; look at the same views as D-g1 (Exercises, Statistics, Settings, a review prompt, correct and wrong feedback, the update banner if showing).
**Pass if:** every text and control is readable against its background in every view listed (nothing invisible, no dark text on a dark background); a view that is merely ugly is not a failure (write it down).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). App Dark, phone dark: everything readable in all listed views. Statistics afterwards 17 of 21. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). App Dark, phone dark: everything readable, with one remark: the checkboxes on Exercises and Settings are grey on the Pixel and not as easy to see as on the iPhone (where they are blacker). Statistics afterwards 17 of 21. UI only.

#### D-g3 · App System follows the phone, live · [test]
**Do:** Appearance **System**. With the app open set the phone to light (look), switch the phone to dark in the control center / quick settings and return to the app (look), then back to light.
**Pass if:** the app matches the phone each time (light with light, dark with dark) without you changing the app setting; Settings still shows System selected.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). With Appearance System, the app switched between light and dark automatically with the phone setting and looked identical to the app's own Light/Dark modes. Whether a relaunch was needed and whether Settings kept System selected were not stated. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). With Appearance System, the app switched between light and dark automatically with the phone setting and looked identical to the app's own Light/Dark modes. Whether a relaunch was needed and whether Settings kept System selected were not stated. UI only.

#### D-g4 · App Light while the phone is dark · [test]
**Do:** Appearance **Light**, phone in dark mode; same views as D-g1.
**Pass if:** the app stays light while the phone is dark, and every text and control is readable against its background in every view listed in D-g1; the phone's dark mode does not leave a dark patch behind controls (note: system select/radio widgets may look dark; only unreadable text fails).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Phone dark, app Light: the app stayed light and everything displayed normally. Dark patches behind controls not mentioned. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Phone dark, app Light: the app stayed light and everything displayed normally. Dark patches behind controls not mentioned. UI only.

#### D-g5 · App Dark while the phone is light · [test]
**Do:** Appearance **Dark**, phone in light mode; same views as D-g1.
**Pass if:** the app stays dark while the phone is light, and every text and control is readable against its background in every view listed in D-g1 (nothing invisible or unreadable).
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Phone light, app Dark: the app stayed dark and everything displayed normally. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Phone light, app Dark: the app stayed dark and everything displayed normally. UI only.

#### D-g6 · Safe areas · [test + prod]
**Do:** In the installed app, portrait: look at the top (notch / Dynamic Island / camera cutout / status bar) and scroll to the very bottom of Settings and of a review with feedback (home indicator / gesture bar).
**Pass if:** no header text, nav button or content is covered by the notch, Dynamic Island, camera cutout or status bar; and the lowest control (the last Settings item, "Next", "Submit answer") can be scrolled fully into view and tapped without touching the home indicator or the gesture area.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Nothing is covered at the top or bottom. (Owner remarked there is no "Next" button on the Settings screen; "Next" belongs to the review view. Whether Next was tapped at the bottom of a review with feedback was not separately stated.) UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Nothing is covered at the top or bottom. (Same remark as iPhone about "Next" not being on Settings; Next in a review not separately stated.) UI only.

#### D-g7 · No horizontal scroll · [test + prod]
**Do:** On Exercises, Statistics, Settings, a multiple-choice prompt, a typed prompt and the update banner (if present), drag the page sideways with a finger.
**Pass if:** the page never moves sideways and no text or button is cut off at the right edge, without pinching or zooming.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). No sideways movement and nothing cut off at the right edge. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). No sideways movement and nothing cut off at the right edge. UI only.

#### D-g8 · Reset progress needs two deliberate taps · [test]
**Do:** Statistics: tap "Reset progress" once, read the confirmation, tap **Cancel**; then tap Reset progress again and tap anywhere else on the page (not the delete button). Check the count. Do **not** confirm a delete unless you want to (if you do, say so).
**Pass if:** one tap on Reset progress never deletes anything; Cancel and tapping elsewhere leave the answered count unchanged; the delete action ("Delete progress") is a separate button that is not under your thumb in the place where "Reset progress" was.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). First tap shows "Delete all progress? This permanently..." with Cancel and Delete progress buttons. Cancel closes it without deleting; tapping elsewhere does nothing (the warning stays open, nothing deleted). Exact count after and the position of Delete progress vs Reset progress not stated; no delete was confirmed. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). First tap shows "Delete all progress? This permanently..." with Cancel and Delete progress buttons. Cancel closes it without deleting; tapping elsewhere does nothing (the warning stays open, nothing deleted). Exact count after and the position of Delete progress vs Reset progress not stated; no delete was confirmed. UI only.

#### D-g9 · Multiple-choice tap registers once · [test]
**Do:** Note Statistics' overall count. Begin a Multiple Choice review. Tap one choice as fast as you can **twice**. Then open Statistics.
**Pass if:** the review shows one feedback and locked choices, and the overall count is exactly **1** higher.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Start 19 of 25 (earlier than the 17 of 21 last noted: extra answers were given while checking D-g3 to D-g8). Fast double tap tried 3 times (1 correct, 2 incorrect): 20 of 28, i.e. +3 answered = exactly +1 per attempt. Choices locking was not separately stated. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Start 19 of 25 (extra answers given during D-g3 to D-g8). Fast double tap tried 3 times (1 correct, 2 incorrect): 20 of 28, i.e. +3 answered = exactly +1 per attempt. Choices locking was not separately stated. UI only.

#### D-g10 · Double-tap does not zoom or double-submit · [test]
**Do:** (1) Double-tap the prompt text, the answer language line and a button label. (2) On a typed prompt, type an answer and double-tap **Submit answer** quickly. (3) After feedback appears double-tap **Next** quickly. Open Statistics.
**Pass if:** the page never zooms; (2) records exactly one answer and (3) moves forward by one prompt (the next prompt is shown, not skipped), and the overall count rose by exactly 1 for the submit.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Nothing zoomed; one answer recorded (20 of 28 -> 20 of 29, +1); double-tap on Next moved forward one prompt. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Nothing zoomed; one answer recorded (20 of 28 -> 20 of 29, +1); double-tap on Next moved forward one prompt. Remark: double-tapping text selects the word that was tapped (no zoom). UI only.

#### D-g11 · Pull-to-refresh and back gesture mid-review · [test]
**Do:** Mid-review, with a prompt on screen after two answered prompts, note the prompt text. (1) Browser tab: pull down from the top to refresh (or reload from the browser menu); installed app on Pixel: pull down from the top as well; iPhone Home Screen app has no pull-to-refresh, so reload by force-quit and relaunch instead. (2) Use the back gesture (iPhone edge swipe, Pixel back gesture) from the review.
**Pass if:** (1) after the reload the review opens at the **same prompt** (restored from the saved session; the answered count and, for multiple choice, the choice order are unchanged); (2) the back gesture does not erase anything: the app stays on or leaves the review without a crash, and reopening shows the same prompt or "Resume review" with the same prompt text.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Prompt "one" with choices meaning 800, 4000, 1. Reload by force-quit and relaunch: same prompt and same choices; Statistics stayed 20 of 29. Edge swipe did nothing (owner: "unless I am doing it wrong"), so the app stayed on the review and nothing was erased. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Prompt "six hundred" with choices meaning 600, 30, 400. Reload was done by force-quit and relaunch as reported (owner later added: the pull-down reload was also tested, same prompt and answers, Statistics unchanged; owner did not name the phone, read as the Pixel since the iPhone Home Screen app has no pull-to-refresh): same prompt and same choices; Statistics stayed 20 of 29. Back/edge gesture closed the app; on reopening the same prompt and choices were shown. UI only.

#### D-g12 · Portrait expectation: landscape does not break study · [test]
**Do:** Turn the phone sideways (rotation lock off) on a typed prompt and a multiple-choice prompt, then back upright.
**Pass if:** while sideways the prompt, the answer field / choices, and Submit / Next can still be reached by scrolling and used, and upright again the screen returns to the normal layout with the same prompt. (Landscape is not a design target; a cramped layout is fine and is noted, not failed.)
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Landscape: everything visible and accessible. Statistics afterwards 20 of 30. Remark: in Dark mode wide vertical bars appear on the left and right sides of the screen; Light mode looks okay (see observations). Return to portrait with the same prompt not separately stated. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Landscape: everything visible and accessible. Statistics afterwards 20 of 30. Remark: in Dark mode wide vertical bars appear on the left and right sides of the screen; Light mode looks okay (see observations). Return to portrait with the same prompt not separately stated. UI only.

#### D-g13 · OS text size set to large · [test]
**Do:** iPhone: Settings > Accessibility > Display & Text Size > Larger Text, drag to the largest (and Settings > Display & Brightness > Text Size to the largest). Pixel: Settings > Display > Font size and display size > Font size to the largest. Reopen the app; look at Exercises, Statistics, Settings, a typed review with feedback, and the update banner if present. Restore your normal size afterwards.
**Pass if:** every text is still fully readable, no label or button text is cut off or overlapping, "Begin review", "Submit answer", "Next" and "Update now" are fully visible and tappable, and there is no horizontal scroll. (If the web app ignores the OS size on iPhone, tick `[x]` and write "no change".)
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-g14 · Controls hit on the first tap · [test]
**Do:** Tap each of: the three nav buttons, a chapter checkbox, a word-type checkbox, the Challenge level and Prompt direction selects, "← Exercises", and a choice button, three times each, with your normal thumb grip.
**Pass if:** each control responds to the intended tap 3 out of 3 times and no neighbouring control is hit by mistake.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Group h: Interruptions

Each item starts with a typed or multiple-choice review prompt on screen after 2 answered prompts. Note the prompt text and Statistics count first; take a snapshot before and after if you have an inspector.

#### D-h1 · Switch apps and return · [test + prod]
**Do:** Press Home (or use the app switcher) and use another app for 30 seconds, then return to the app.
**Pass if:** the same prompt is on screen (or, if the phone had to reload the app, the review reopens at the same prompt), the answered count is unchanged and nothing is reset to Exercises.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-h2 · Lock and unlock · [test]
**Do:** Lock the phone for 1 minute, unlock, return to the app.
**Pass if:** the same prompt is on screen (or the review reopens at the same prompt after a reload), the answered count in Statistics is unchanged, and nothing is reset to Exercises.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-h3 · Call or notification · [test]
**Do:** Receive a phone call (or a video-call ring) and decline it, then also pull down the notification shade / notification center mid-prompt and dismiss it; return to the app.
**Pass if:** the same prompt is on screen, the answered count in Statistics is unchanged, and there is no crash or repeated reloading.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-h4 · Killed by the system: relaunch restores the saved session · [test]
**Do:** iPhone: open several memory-heavy apps (camera, video, games) until the app has to reload when you return, or force-quit it as the closest equivalent and say which. Pixel: Settings > Apps > the installed app > Force stop (or open heavy apps), then relaunch.
**Pass if:** the relaunch shows the review at the same prompt, or Exercises with "Resume review" that opens the same prompt text; Statistics keeps its count. State which method you used (a real memory kill, or force-quit/force stop).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-h5 · Network drops during a review · [test]
**Do:** With a prompt on screen, switch airplane mode on, answer 2 prompts, switch it off, answer 1 more.
**Pass if:** no error or blank screen appears at any point, feedback and Next work throughout, and Statistics counts all 3 answers.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Group i: Fresh install versus an install that already has data

Groups a to e are run twice: **Fresh** on a wiped test origin (the main pass through this file, groups a to h) and **Existing** on a phone that already holds progress from the Phase 4.1 build. Do the Fresh run first. Use the labels `t0` (the 4.1 build) and then `u1` to `u5` for the Existing run so it can be told apart from the Fresh run's `t1` to `t5`.

**Preparing the Existing run** (guide, section 1.4 and 1.2): wipe the test origin (Before you start, item 5). Deploy **t0** with `SOURCE_REF=aa2caba scripts/build-test-deploy.sh t0 && deploy t0` (the Phase 4.1 merge commit). Install it like D-a1 to D-a4. In it make progress (D-i2). Then deploy **u1** (the current build, `scripts/build-test-deploy.sh u1 && deploy u1`) and continue with `u2` to `u5` exactly like `t2` to `t5` in the guide's table.

#### D-i1 · Fresh run started from a clean state · [test]
**Do:** Right after wiping the test origin and before D-a1, open the test URL, then Statistics and Exercises.
**Pass if:** Statistics shows "No answers yet", Exercises shows **no** "Resume review", Appearance is System, and no chapter is pre-selected.
- [x] iPhone — Result / Notes / Screenshot?: Pass (owner). Statistics: "No answers yet". Exercises: all chapter/type choices unchecked, 425 eligible entries, no "Resume review". Settings: "Version 0.1.0 (t1)", no update waiting. Appearance: System (owner confirmed afterwards). Test site never opened before. UI only.
- [x] Pixel — Result / Notes / Screenshot?: Pass (owner). Statistics: "No answers yet". Exercises: all chapter/type choices unchecked, 425 eligible entries, no "Resume review". Settings: "Version 0.1.0 (t1)", no update waiting. Appearance: System (owner confirmed afterwards). Test site never opened before. UI only.

#### D-i2 · Existing run: create data on the 4.1 build · [test]
**Do:** On the t0 (4.1) install: Settings should show no "App version" section (the 4.1 build has none). Do D-e1's steps (Dark, one chapter, Multiple Choice, English to Greek, 5 answers, leave with a saved session). Force-quit and relaunch once to prove it persisted. Inspector: snapshot **S0-old**.
**Pass if:** Settings has no "App version" section; Statistics shows 5 answers; "Resume review" opens a prompt whose text you wrote down.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-i3 · Existing run: upgrade to the current build loses nothing · [test]
**Do:** Deploy u1 (the current build). Wait per the wait rule, then open the app and relaunch it up to 3 times (the 4.1 build updates itself on its own schedule). Open Settings, Statistics, Exercises. Inspector: snapshot **S1-new**.
**Pass if:** within 3 relaunches Settings shows "App version" with the u1 marker; Appearance is still Dark; Statistics still shows 5 answers; "Resume review" opens the same prompt text as in D-i2; and with an inspector S1-new equals S0-old on `settings.v1`, `progress.v1` and `saved-session.v1`.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-i4 · Existing run: group a still passes · [test]
**Do:** On the upgraded install re-check D-a2 (expect the u1 label), D-a5, D-a7, D-a8 and D-a9.
**Pass if:** every one of those items' Pass if conditions is met (list any that failed).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-i5 · Existing run: group b (offline) still passes · [test]
**Do:** On the upgraded install run D-b1 to D-b6.
**Pass if:** every one of D-b1 to D-b6 meets its Pass if (list any that failed).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-i6 · Existing run: group c (vocabulary refresh) still passes · [test]
**Do:** Continue the sequence on the upgraded install (u3 edited CSV, u4 malformed, u5 valid again) and run D-c1 to D-c4.
**Pass if:** every one of D-c1 to D-c4 meets its Pass if, and your progress is still there (Statistics' count is unchanged, because you avoided chapter "1 - Welcome", which holds the one edited row).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-i7 · Existing run: group d (update-ready) still passes · [test]
**Do:** On the upgraded install run D-d1 to D-d10 with the u2, u3 and u5 deploys.
**Pass if:** every one of D-d1 to D-d10 meets its Pass if (list any that failed).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-i8 · Existing run: group e (persistence) still passes · [test]
**Do:** On the upgraded install run D-e2 to D-e4 (D-e5 only if its 7 days have passed).
**Pass if:** every one of those meets its Pass if (list any that failed).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Group p: Production smoke (production origin only)

Run on `https://aosmith4.github.io/Greeklish-App/` after the test-origin items pass. Use normal use only: never wipe production's data, never deploy a bad CSV or a version bump there. The production build shows "Version 0.1.0, built <date>" with no label in brackets. If production already holds your real progress, keep it: do not run D-p3 as written; write "real data present" and only check that it survived.

#### D-p1 · Install smoke on production · [prod]
**Do:** Repeat D-a1, D-a2, D-a4, D-a5 and D-a8 on production.
**Pass if:** each of those items' Pass if conditions is met (the version line has no label in brackets).
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-p2 · Offline smoke on production · [prod]
**Do:** Repeat D-b1 to D-b4 and D-b6 on production.
**Pass if:** each of those items' Pass if conditions is met.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-p3 · Persistence smoke on production · [prod]
**Do:** Repeat D-e1 and D-e2 on production (skip D-e1's setup if real progress exists; just do D-e2's checks).
**Pass if:** the D-e2 Pass if conditions are met.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-p4 · Greek keyboard smoke on production · [prod]
**Do:** Repeat D-f1 and D-f10 on production (any typed prompt; production has no chapter 99, so use any Greek-answer prompt).
**Pass if:** the D-f1 and D-f10 Pass if conditions are met.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-p5 · Layout smoke on production · [prod]
**Do:** Repeat D-g6 and D-g7 on production.
**Pass if:** the D-g6 and D-g7 Pass if conditions are met.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
#### D-p6 · Interruption smoke on production · [prod]
**Do:** Repeat D-h1 on production.
**Pass if:** the D-h1 Pass if conditions are met.
- [-] iPhone — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
- [-] Pixel — Result / Notes / Screenshot?: Not run: owner ended Phase 4.3 early on 2026-12-08 and accepts this is untested; problems will be reported from daily use.
---

## Observations that are not tied to an item

Write anything else you noticed (item ID if any, device, what you saw). Claude transcribes every line below into PHASE-4-DEFECTS.md.

- D-a5, Pixel: the home-screen label "Greek Learning" is truncated to "Greek Learn...". Owner passed the item but wants a shorter default name that does not truncate (Polish, target 4.4).
- D-a8, Pixel (installed app): pulling down on the screen forces a page refresh and returns to the Exercises view. On the iPhone Home Screen app pulling down does not refresh. (Owner observation; D-g11 tests pull-to-refresh mid-review.)
- D-a8, Pixel (installed app): on Statistics and Settings, continuing to scroll down (swipe up) past the end shows an extra blank, roughly white bar. Most noticeable with the app in dark mode, where the rest of the screen is dark. Exercises does not do this. Owner observation.
- D-a8, iPhone (Home Screen app): swiping up past the end also shows a white bar, but it springs back to the normal position. Owner observation, for comparison with the Pixel.
- D-a9, iPhone (Home Screen app): in phone dark mode the status bar area is still white with black clock/battery icons. Owner passed it as workable but says it looks a little weird (white header bar in dark mode). Design observation, target 4.4.
- obs (noticed during D-e1, owner, Pixel; content/answer design): in Multiple Choice the choices can contain duplicate or equally valid answers. Example: English prompt "three" with choices τρεις, τρεις, τρία (masculine/feminine and neuter forms cannot be told apart from the English prompt). The same ambiguity can extend to case forms (nominative, genitive, accusative, vocative) where English has no distinct form. Owner asks that this be solved at some point. Target to be set at triage (likely 4.4 or later).
- obs (found during D-b6, iPhone Home Screen app, build t1, owner report): after reconnecting and relaunching, an "Update ready" banner is shown although no newer build was deployed (owner confirms no upload since t1; the test repo's Actions tab shows a single "pages build and deployment #1" from 2026-12-06). Banner under the Exercises/Statistics/Settings bar: "Update ready A new version of the app is available." with an "Update now" button; on a review prompt the lighter-blue box adds "Updating reloads the app; an unsent typed answer is not kept." Settings bottom: "Vocabulary is current.", "App Version 0.1.0 (t1), built 2026-12-05T05:48:16.870Z", "Update ready. Use \"Update now\" in the banner, or it applies at the next launch." The same t1 marker is shown on both phones. Pixel on the same build: "No update waiting." Owner did NOT tap Update now. Follow-up (owner): after force-quit and relaunch the banner was gone; Settings showed the normal "Vocabulary is current." and "App Version 0.1.0 (t1), built 2026-12-05T05:48:16.870Z" (still t1). Owner: the banner first appeared at D-b6 (after turning airplane mode off and relaunching), not before. The Safari tab behaved the same: the first open showed the update messages, and after reloading the page they disappeared. Expected by D-a2/D-d1: no banner on t1 with nothing waiting. Under investigation; severity not yet assigned.
- D-g2, Pixel (app Dark, phone dark): the checkboxes on Exercises and Settings appear grey and are not as easy to see as on the iPhone, where they look blacker. Owner passed the item (text readable). Possible low-contrast control; Accessibility/Design, target 4.4.
- D-g10, Pixel: double-tapping a word in the app selects that word (no zoom). Owner passed the item. Possible Polish/Touch item (text selection on double tap), target 4.4 or defer.
- D-g11, Pixel: the Android back gesture from a review closes the app (it does not go back to Exercises). On reopening the same prompt is restored. iPhone: the edge swipe does nothing. Owner passed both. Behaviour difference for information; target to be decided at triage (likely defer).
- D-g12, iPhone + Pixel: in landscape with the app in Dark mode, wide vertical bars appear on the left and right sides of the screen; Light mode looks okay. Everything remained usable (owner passed the item). Landscape is not a design target; Design/Layout, target 4.4 or defer.
