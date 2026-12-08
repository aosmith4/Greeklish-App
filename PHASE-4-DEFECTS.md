# Phase 4.3 defect list

Filled in during **Step 2**, from the results the owner records in [PHASE-4-DEVICE-TEST.md](PHASE-4-DEVICE-TEST.md). Nothing is added here from emulation or guesses: every row traces to a recorded result or observation. Step 1 delivers this file empty on purpose.

## Triage table

One row per distinct defect. A defect seen on both devices is **one row** with both devices listed in `Device`. Every failed (`[F]`) item and every observation in the checklist gets a row (or is marked Works as designed / Not reproducible with a reason), so nothing lives only in chat.

| ID | Item ID | Device | Group | Steps | Expected | Actual | Evidence | Severity | Category | Target sub-phase | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| DEF-001 | D-a10 | iPhone | a | Closed the installed app. In Safari (online) opened <test URL>deep/check, then reopened the app from its icon. | The app shell loads (header visible), not a GitHub 404. | GitHub Pages 404 "File not found" on the first visit. The installed app still opened normally. After the normal address was loaded fully in Safari, /deep/check then showed the app. Pixel passed. | D-a10 iPhone line | Major | PWA | 4.4 | Open |
| DEF-002 | D-b6 (obs); D-d1 | iPhone | b | Reconnected after airplane mode, force-quit and relaunched the installed app on build t1 (nothing newer deployed; the test repo has a single Pages build). | No "Update ready" banner and "No update waiting." when nothing is waiting (D-a2, D-d1). | An "Update ready" banner and Settings "Update ready." appeared on t1 (also in the Safari tab on first open). The banner was gone after one relaunch (or a page reload in Safari); the marker stayed t1, no data loss, no loop. D-d1 later passed on both phones. Not reproduced again; Pixel never showed it. Cause unknown. | D-b6 iPhone line; Observations list | Major | PWA | 4.4 | Open (watch in daily use; reproduce) |
| DEF-003 | D-a5 (obs) | Pixel | a | Looked at the installed icon label in the launcher. | Label readable without truncation. | "Greek Learning" shown as "Greek Learn...". Owner passed the item but asked for a shorter default name that does not truncate. | D-a5 Pixel line; Observations | Polish | Design | 4.4 | Open |
| DEF-004 | D-a8 (obs) | Pixel | a | Pulled down on the screen in the installed app. | (No expected value in the item; observation.) | Pull-down forces a page refresh and returns to the Exercises view. The iPhone Home Screen app does not do this. D-g11 showed a mid-review refresh restores the same prompt. | D-a8 Pixel line; Observations | Minor | Touch | 4.4 | Open |
| DEF-005 | D-a8 (obs) | iPhone + Pixel | a | Kept swiping up past the end of Statistics and Settings in the installed app (clearest in dark mode). | (Observation.) | Pixel: an extra blank, roughly white bar appears below the content on Statistics and Settings (not on Exercises), most visible in dark mode. iPhone: a white bar also shows, but it springs back. | D-a8 lines; Observations | Minor | Layout | 4.4 | Open |
| DEF-006 | D-a9 (obs) | iPhone | a | Looked at the status bar area of the installed app in phone dark mode. | Clock and battery readable (met). | Status bar area stays white with black icons in dark mode. Owner: workable but looks a little weird. Item passed. | D-a9 iPhone line; Observations | Polish | Design | 4.4 | Open |
| DEF-007 | obs (found in D-e1) | Pixel | e | Answered Multiple Choice prompts, English to Greek. | Exactly one clearly correct choice. | Choices can repeat or be equally valid, e.g. prompt "three" with choices τρεις, τρεις, τρία (gender/case forms the English cannot distinguish). The learner can be marked wrong for a valid answer. Owner asks to solve it at some point. Logic is shared, so the iPhone is expected to be affected (not observed). | Observations (D-e1 note) | Major | Data | defer (separate vocabulary/distractor task; owner: "at some point") | Open |
| DEF-008 | D-g2 (obs) | Pixel | g | Looked at Exercises and Settings with app Dark, phone dark. | Text and controls readable (met). | Checkboxes are grey and harder to see than on the iPhone, where they are blacker. Item passed. | D-g2 Pixel line; Observations | Minor | Accessibility | 4.4 | Open |
| DEF-009 | D-g10 (obs) | Pixel | g | Double-tapped text in the app. | No zoom, one submit (met). | Double-tapping selects the tapped word (no zoom). Item passed. | D-g10 Pixel line; Observations | Polish | Touch | defer | Open |
| DEF-010 | D-g12 (obs) | iPhone + Pixel | g | Turned the phone to landscape with the app in Dark mode. | Study usable (met). | Wide vertical bars on the left and right sides in Dark mode; Light mode looks okay. Everything stayed usable. Landscape is not a design target. | D-g12 lines; Observations | Polish | Layout | defer | Open |
| DEF-011 | D-g11 (obs) | iPhone + Pixel | g | Used the system back gesture from a review. | Nothing erased, app does not crash (met). | Pixel: the back gesture closes the app (same prompt restored on reopen). iPhone: the edge swipe does nothing. Behaviour difference for information. | D-g11 lines; Observations | Polish | Touch | defer | Open |

Column notes: **ID** `DEF-001`, `DEF-002`, ... **Item ID** the checklist item(s), e.g. `D-d8` (or `obs` for an unlisted observation). **Device** `iPhone`, `Pixel` or `iPhone + Pixel`. **Group** the group letter (a to i, p). **Steps** and **Expected** come from the item's Do / Pass if. **Evidence** the owner's Result line, snapshot output or screenshot file name.

## Severity rubric

| Severity | Meaning | Handling |
|---|---|---|
| **Blocker** | Data loss, a crash, being unable to install, being unable to study, or an update flow that loops or loses a review. | Fixed in Phase 4.3 (minimal change, own commit, regression test) or waived in writing by the owner. |
| **Major** | A feature fails on one device, or the workaround is hard. | Normally 4.4; fix-now only if it blocks a Blocker fix. |
| **Minor** | Works, but with a rough edge. | 4.4 or defer. |
| **Polish** | Visual or wording preference with no functional effect. | 4.4 or defer. |

## Categories

PWA, Data, Layout, Accessibility, Touch, Keyboard, Design.

## Target sub-phase

`fix now` (Phase 4.3, Blockers only), `4.4`, `defer`.

## Status values

`Open`, `Fixed` (name the commit), `Waived` (see Waivers), `Not reproducible`, `Works as designed` (name the README line or rule).

## Waivers

A waiver is recorded only in the owner's own words, with their name and the date. Claude never writes a waiver on the owner's behalf.

| Defect ID | Owner | Date | Reason (owner's words) |
|---|---|---|---|
| n/a (scope, not a defect) | OS | 2026-12-08 | "I'm ending Phase 4.3 early and accepting that the update flow, vocabulary refresh, keyboard and interruption checks are untested. I'll report problems I find in daily use." |

## Step 2 summary (completed after Step 2)

Phase 4.3 was ended early by the owner on 2026-12-08 (see Waivers). Results are from the owner's recorded device runs, UI only (no inspector on either phone), Fresh run, test origin build t1 only (no t2 to t5 deploy was done).

**Coverage:** 36 of 82 items recorded on each phone (iPhone 35 pass, 1 fail; Pixel 36 pass). 46 items per phone are `[-]` not run: group c (4), group d except D-d1 (12), D-e5, group f except D-f1 (9), D-g13, D-g14, group h (5), group i except D-i1 (7), group p (6).

**Defects: 11 rows, 0 Blockers.**

| Severity | Count | IDs |
|---|---|---|
| Blocker | 0 | |
| Major | 3 | DEF-001, DEF-002, DEF-007 |
| Minor | 3 | DEF-004, DEF-005, DEF-008 |
| Polish | 5 | DEF-003, DEF-006, DEF-009, DEF-010, DEF-011 |

| Category | Count | IDs |
|---|---|---|
| PWA | 2 | DEF-001, DEF-002 |
| Data | 1 | DEF-007 |
| Layout | 2 | DEF-005, DEF-010 |
| Accessibility | 1 | DEF-008 |
| Touch | 3 | DEF-004, DEF-009, DEF-011 |
| Keyboard | 0 | |
| Design | 2 | DEF-003, DEF-006 |

**No code was changed in Phase 4.3 Step 2:** there is no confirmed Blocker, so no fix or regression test was made and the test, typecheck, lint and build commands were not re-run.

**Proposed 4.4 work list, in priority order:**
1. DEF-002 (iPhone spurious "Update ready" on t1): reproduce first, because it touches the update flow. Watch for it in daily use and note what preceded it (for example a long time offline). Escalate to a Blocker if it ever loops, loses a review or loses data.
2. DEF-001 (iPhone deep-path 404 on first visit in the Safari tab): check how the service worker takes control of a first visit on iOS.
3. DEF-005 and DEF-004 (overscroll white bar on both phones, Pixel pull-down refresh): `overscroll-behavior` and page background colour.
4. DEF-008 (Pixel checkbox contrast in dark mode).
5. DEF-006 and DEF-003 (iPhone white status bar in dark mode; shorter app name so the Pixel label does not truncate).
6. Defer: DEF-007 (ambiguous multiple-choice answers: a separate vocabulary or distractor-selection task), DEF-009, DEF-010, DEF-011.

**Not tested (owner waiver):** update flow D-d2 to D-d13, vocabulary refresh (group c), Greek keyboard (group f except D-f1), interruptions (group h). Also not run: D-g13, D-g14, group i, group p and D-e5. The R items that depend on these stay open in [PHASE-4-QA.md](PHASE-4-QA.md).
