# Phase 4.3 defect list

Filled in during **Step 2**, from the results the owner records in [PHASE-4-DEVICE-TEST.md](PHASE-4-DEVICE-TEST.md). Nothing is added here from emulation or guesses: every row traces to a recorded result or observation. Step 1 delivers this file empty on purpose.

## Triage table

One row per distinct defect. A defect seen on both devices is **one row** with both devices listed in `Device`. Every failed (`[F]`) item and every observation in the checklist gets a row (or is marked Works as designed / Not reproducible with a reason), so nothing lives only in chat.

| ID | Item ID | Device | Group | Steps | Expected | Actual | Evidence | Severity | Category | Target sub-phase | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|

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

## Step 2 summary (completed after Step 2)

Counts by severity and by category, the 4.4 work list in priority order, and the final state of each R item in [PHASE-4-QA.md](PHASE-4-QA.md) will be recorded here.
