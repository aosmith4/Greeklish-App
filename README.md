# Greek Learning App

Mobile-first Greek vocabulary review for GitHub Pages. Review state and progress are device-local (`localStorage`); nothing is sent to a server.

## Current scope

- Mobile-first Study, Statistics, Settings and Review views under a row of text tabs; only one primary view is shown at a time.
- **Study screen:** a resume strip when a saved review exists; a chapter grid (numbered tiles, named chapters such as Numbers as wider tiles, word counts, "Last used" and "Clear"); Forms (Dictionary / Common / All / Custom, where Custom shows only the grammar groups present in the chosen words); Words and Tags chips with counts (Tags appears once any word has a tag); How to practise (Answer by: Choices / Typing / Exact typing; Direction: To Greek / To English / Mixed); and a sticky Start bar that summarises the selection and its prompt count.
- **Look:** Greek words and numerals in Literata, interface in Commissioner, both bundled (Latin and Greek subsets) so they work offline. Two palettes in Settings, Dusty blue and Warm sand, each with light and dark versions; the accent colour marks what is chosen.
- Persisted chapters, word types, tags, forms (with Custom choices), answer mode, direction, last used chapters, grammar hints (always / on tap), palette, and system/light/dark appearance.
- Vocabulary in `public/vocab/` as `chapters.csv`, `words.csv` and `forms.csv`, one row per form with grammar columns. The model, conventions and workflow are in [docs/vocabulary-model.md](docs/vocabulary-model.md); new chapters are added with the `/add-vocab` Claude Code skill and checked by `npm run check-vocab`.
- Grammar hints such as "acc. pl." on prompts. A hint is always shown when another selected form has the same prompt and a different answer; otherwise it follows the hint setting. Greek noun prompts show the article ("η ηθοποιός"). Feedback shows the form with its article ("το κορίτσι, nom. sg.") and any alternative spellings or same-meaning words that were also accepted. Typed answers accept any one meaning of a multi-meaning English answer (see [Accepted answers](docs/vocabulary-model.md#accepted-answers)).
- Vocabulary loading with cached fallback, combined (intersected) filters, a prompt count, and an unavailable start state.
- Adaptive review sessions: randomized cycles, and missed entries return after 4–6 other prompts. A refresh or remount restores the exact prompt (including multiple-choice order), the queue, and the answered/feedback state. Typed draft text is never saved. Leaving the review does not end it (see Resumable review).
- Progress: device-local running totals per form: answered and correct first attempts for each answer mode and direction, plus when the form was last answered and whether that answer was right. Its size depends on how many forms have been practised, not on how many answers, so saving stays quick. Each prompt is counted once (the last recorded attempt ID guards against a repeat after a crash). An answer log saved by an earlier version is converted to totals once, on the first read. After a vocabulary refresh, totals for deleted entries are removed. Invalid or obsolete saved sessions (a missing entry ID, a bad snapshot) are discarded and Study is shown.
- **Saving problems:** if progress or the review cannot be saved (storage full, private browsing), a warning is shown under the header until a later save succeeds.
- Multiple-choice, loose-answer, and strict-answer interactions using the evaluator for typed answers.
- **Practise (activities):** How to practise starts with Practise: **Meaning** (the review above), **Articles & pronouns**, **Form building**, **Name the form** or **Spelling** (shown two by two). Articles shows a noun form without its article (or a verb form without its pronoun) and the learner taps it from fixed rows of buttons that keep their places for the whole review: ο η το for dictionary forms, all twelve articles otherwise, six subject pronouns for verbs. Every article that fits the spelling counts (γυναίκα accepts η and την), judged against all forms of the word in the vocabulary. Vocatives and other word types are left out, and so are verbs when the chosen forms all take one pronoun (the Dictionary preset). Answer by and Direction are hidden for Articles and stay saved for Meaning. Its progress is kept under its own key (`amg`); recall keys are unchanged, and a review saved before activities existed resumes as Meaning (saved review version 4 reads version 3 as Meaning). **Form building** shows a word's dictionary form and a grammar label, always visible ("ο φίλος · acc. pl."), and asks for that form: nouns with their article (τους φίλους; the vocative has none), verbs with an optional pronoun (μιλήσαμε or εμείς μιλήσαμε, any of αυτός/ή/ό in the 3rd person), adjectives with or without the article that fits. It uses Answer by: Choices offers the answer and two other forms of the same word, closest in grammar first, never one that is also right; Typing checks every letter and forgives accents, capitals, punctuation and a final σ, but not sound-alike vowels, because the ending is what is tested; Exact typing counts accents too. A noun typed without its article is wrong, and feedback says the article is part of the answer. The dictionary form is left out (the prompt shows it), so the Dictionary preset gives no prompts; with Choices, a word needs three different forms (the χιλιάδες thousands have two). Direction is hidden. Progress keys start with `f` (`fmg`, `flg`, `fsg`). **Name the form** is the reverse: it shows a form alone (μιλήσαμε, with "from μιλάω" under it) and the learner taps one value in each grammar group that varies between the word's forms (nouns: case and number; adjectives: gender, case and number; verbs: tense, then person and number together), then Check. Every reading of the spelling counts, from all forms of the word (καλές: fem. nom., acc. or voc. pl.); a wrong answer is marked against the nearest right one, and feedback names them all. Dictionary forms, forms of one word spelled alike after the first, and forms missing a group (the nominative εγώ has no strong or weak form) are left out. Answer by and Direction are hidden; progress is kept under `nmg`. **Spelling** shows a word with one vowel sound left out (κ\_λός, with its meaning, and the grammar label for forms other than the dictionary form) and the learner taps the letters that fill it: ι η υ ει οι for /i/, ο ω for /o/, ε αι for /e/, accented when the gap carries the accent. Digraphs count as one gap (ει, οι, αι); α, ου, αυ and ευ, capitals and letters next to a diaeresis are never gaps, nor is a gap where an option would join a neighbouring letter into another sound (βο\_θάω). Exactly one button is ever right: a gap is left out when another option spells a word in the vocabulary with the same meaning and label, such as the alternative spellings εταιρεία/εταιρία. Each prompt draws one of the form's gaps at random, and a saved review resumes with the same gap. It works with the Dictionary preset; forms of one word spelled alike are shown once. Answer by and Direction are hidden; progress is kept under `pmg`. Plan and later exercise types: [docs/exercise-types-plan.md](docs/exercise-types-plan.md).
- Greek typed fields provide a `lang="el"` hint and an initial keyboard-switch reminder; feedback is announced with a status role.
- Installable PWA: manifest with `id`/`scope`/`start_url` under `/Greeklish-App/`, PNG icons (192, 512, maskable 512, 180 apple-touch), iOS meta tags, a precaching service worker, and a dismissible install tip in Settings (see Offline behavior).
- **Planned exercise types** (form building, spelling, accents, agreement, numbers and more): [docs/exercise-types-plan.md](docs/exercise-types-plan.md).
- GitHub Pages deployment from `main` at `https://aosmith4.github.io/Greeklish-App/`.

- **Resumable review:** opening Study, Settings or Statistics never ends a review or removes its saved session. Study shows a "Resume" strip (the exact saved prompt, feedback and queue; it names the chapters and number of forms the review covers). "Start" begins a new session and replaces the saved one. The saved session is removed only when a new session replaces it, the queue has no available prompt, or restore validation fails. A refresh keeps it and, as before, reopens the review on launch. The saved session carries its own selection and challenge level, so on launch and on Resume it is judged only by whether the session and its entry IDs are valid against the current vocabulary. Leave a review, change a filter or level, and a reload still opens the review and Study still shows Resume.
- **Statistics:** device-local, derived on every open from the saved progress totals and current vocabulary metadata. First-attempt accuracy = correct answered prompts ÷ all answered prompts; each displayed prompt, including reintroduced ones, is one attempt. Shown overall, by chapter, by word type, by activity, by challenge level and by direction (the last two count Meaning answers only), as a whole-number percent (round half up) with raw counts, e.g. `78% (14 of 18)`. A group with fewer than `MIN_ANSWERS_FOR_PERCENT` (10) answers shows "Insufficient data" with its count. Chapters and word types use the Study screen order and list only groups with answers; all three challenge levels and both directions are always listed ("No answers yet" when empty). Progress for entries missing from the vocabulary is excluded. Challenge-level and direction accuracy use the mode and direction stored with each total. The pure aggregation lives in `src/statistics.ts`.
- **Reset progress:** in Statistics, behind an inline two-step confirmation (Cancel has initial focus; Escape, Cancel or leaving the view deletes nothing). A confirmed reset calls `resetProgress` only; settings, exercise selection, appearance, the saved session and the vocabulary cache are kept. If storage fails, "Progress could not be reset" is shown and the numbers stay.

- **Vocabulary refresh:** refresh happens only on app launch (a reload); there is no background refetch. The three files are fetched together; a valid set is used at once and cached. A network failure, an HTTP error on any file, or invalid data (anything `npm run check-vocab` would reject: bad headers or columns, unknown ids or grammar values, missing accents, incomplete paradigms, duplicates, or no forms) keeps using the last valid cache and never overwrites it. With no valid cache the "Vocabulary unavailable" state is shown. Settings says whether the vocabulary is current or cached, why (offline, HTTP status, invalid file) and when the cache was last updated; the cached-fallback banner shows the reason.
- **Entry IDs:** each form is one entry with the ID `wordId:features` (for example `filos:acc.pl.m`; an invariable word's ID is the word ID). Editing a spelling, translation, chapter or tag keeps the ID and its progress. Removing a word or form removes its progress and discards any saved session containing it. New forms become selectable (filters, eligible count) and appear in new sessions, but never alter a restored queue. Moving from the old single CSV to these IDs reset progress once.

## Phase 3 completion note

Phase 3 is complete: device-local settings, progress, resumable sessions, statistics, confirmed progress reset, and a refresh that cannot erase usable local data (bad CSV keeps the cache, progress and session). Regression checklist: [PHASE-3-QA.md](PHASE-3-QA.md).

Phase 4.2 (PWA update handling) replaced silent auto-update with the update-ready flow described under Offline behavior. Real-device offline, installed-PWA, update and Greek-keyboard checks are deferred to 4.3; see [PHASE-4-QA.md](PHASE-4-QA.md).

## Offline behavior

- **Authority:** the validated vocabulary cache in `localStorage` is authoritative. The service-worker-precached vocabulary files are only a fallback for an offline first launch with no saved catalog.
- **Decision: precache the vocabulary, but never read it while the network works.** Each launch fetches `vocab/chapters.csv`, `vocab/words.csv` and `vocab/forms.csv`, each with `?network=1`. Those URLs are not precache keys, so they always reach the network (with `cache: 'no-cache'`): a deployed vocabulary edit reaches an online user on the next launch without a service worker update. A valid response replaces the cache; an invalid one, an HTTP error or a network failure never does.
- The plain precached URL is requested only after a network *failure* (not an HTTP error or invalid file) and only when there is no valid saved catalog. It is saved only if the cache is still empty, so it can never overwrite a newer cached catalog. Runtime network-first caching was rejected because it would add a second, untracked copy that could be served stale and cannot be told apart from fresh data.
- **Shell:** all built assets, icons and the vocabulary files are precached; navigations anywhere under `/Greeklish-App/` fall back to the cached `index.html`. After one online load, an offline reload shows the shell and vocabulary and allows study.
- **Install help:** Settings shows a dismissible tip (not a launch popup): an "Install app" button when the browser fired `beforeinstallprompt`, or "Share, then Add to Home Screen" steps on iOS. It is hidden when running standalone. Dismissal is session-only (settings storage is unchanged).

- **Updates (prompt mode):** the service worker uses `registerType: 'prompt'`, registered through `virtual:pwa-register` in `src/pwaUpdate.ts` (the only module that touches registration). A new worker installs and then *waits*; the generated `sw.js` calls `skipWaiting()` only inside its `SKIP_WAITING` message handler.
  - **Detection:** the app calls `registration.update()` at launch, when the page becomes visible and every 45 minutes. One check runs at a time and failures (offline) are ignored.
  - **Banner:** a waiting worker shows an "Update ready" banner with "Update now" directly under the header, in normal flow (never fixed, sticky or an overlay), `role="status"`, `aria-live="polite"`, button at least 44px. Focus is not moved. Repeated updates (v1, v2, v3) keep one banner. Settings shows the build marker (package version, build time, `VITE_BUILD_LABEL` if set) and "Update ready".
  - **Tap vs next launch:** tapping Update sends skip-waiting, waits for the new worker to take control, then reloads once, in that tab only; other tabs are not reloaded. Otherwise a waiting worker is applied automatically at the next launch: before the first render, the app sends skip-waiting, waits for `controllerchange` (hard limit 1.5 s), reloads once and only then renders. On timeout or error it renders normally and the banner remains. There is no apply on the very first install (no controller), and a timestamped `sessionStorage` key (30 s) stops an apply-reload, including the one after a tap, from triggering another automatic apply. Tapping while offline works because the new worker is fully precached. If activation fails the banner stays and Update can be retried.
  - **Never mid-review:** an update is never applied automatically while the app is rendered, and never during a review; only a tap or the next launch applies it. While a review is on screen the banner adds: "Updating reloads the app; an unsent typed answer is not kept." Drafts are never saved, so an update during an unsubmitted draft is allowed but the draft is lost. Settings, progress, the saved session and the vocabulary cache are untouched (no storage format change).
  - **Not applicable:** unsupported browsers, jsdom and the dev server run normally with no banner. Vocabulary refresh stays launch-only.
  - **Emulated checks:** `npm run e2e:update` builds v1, v2 and v3 (`VITE_BUILD_LABEL`) into temporary directories, serves them from a small static server under `/Greeklish-App/` and swaps between them to exercise the flow above (tap, launch apply, review open, repeated updates, offline, multi-tab, and banner layout at 360x740, 393x852 and 412x915; screenshots go to `$E2E_SHOTS`, default the OS temp dir).

Regenerate icons with `npm run icons` (renders `public/icon.svg` and `icon-maskable.svg` through the preinstalled Chromium/Playwright; no dependency is added). Run the emulated PWA checks with `npm run build && npm run e2e:offline`.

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
npm run check-vocab  # validate public/vocab/*.csv (also runs before every deploy)
npm run preview
npm run icons        # regenerate PNG icons
npm run e2e:offline  # Playwright PWA checks against a built preview (run build first)
npm run e2e:update   # Playwright update-ready checks (builds v1/v2/v3 itself)
npm run e2e:kit      # dry run of the Phase 4.3 device-test kit (test-origin build, vocabulary and snippets)
```

## Manual verification

Phase 4.3 real-device checks (iPhone 15 Safari and Home Screen app, Pixel 8 Pro Chrome and installed app): [PHASE-4-DEVICE-TEST.md](PHASE-4-DEVICE-TEST.md), with setup in [docs/phase-4-3-owner-guide.md](docs/phase-4-3-owner-guide.md) and results triaged in [PHASE-4-DEFECTS.md](PHASE-4-DEFECTS.md).

The Phase 3 regression checklist, with what is verified automatically, in emulation, and what still needs a real device, is in [PHASE-3-QA.md](PHASE-3-QA.md). The earlier Phase 2.4 checklist is kept as history in [PHASE-2.4-QA.md](PHASE-2.4-QA.md).

1. Run `npm run dev`, open the reported local URL, and set a narrow portrait viewport (for example, 320 × 640). Confirm the tabs, chapter tiles, chips, segmented controls and Start bar are readable, tappable, and do not cause horizontal scrolling.
2. Choose chapters and word types and confirm the prompt count in the Start bar reflects their intersection; "All" (or no chapter) includes every value in that dimension. Confirm Start is disabled when nothing matches.
3. Start each answer mode. Verify English-to-Greek and Greek-to-English label the required answer language; typed Greek prompts show the keyboard-switch hint and Greek input language hint. Submit correct and incorrect typed answers and confirm immediate status feedback, expected answer on failure, and Next.
4. With Choices, verify a choice submits immediately, locks all choices, and highlights correct/incorrect choices. For a small selection without two distinct distractors, confirm the limitation explains how to return to Study and change the answer mode.
5. Open Settings, change system/light/dark appearance and the colour, reload, and confirm the preference and vocabulary status are retained. Start review again and confirm settings remain while the new review rotation is session-only.
6. Run `npm run build` then `npm run preview`. Confirm the same shell loads from the preview URL.
3. In GitHub, configure **Settings → Pages** to deploy from **GitHub Actions**. The included workflow deploys `dist` whenever `main` is pushed. The built site expects the `/Greeklish-App/` repository path.
4. Open the deployed site once while online. Then use the browser’s install option (where available), or reload after disconnecting. The previously loaded shell should remain available offline.

## Deployment

The GitHub Actions workflow in `.github/workflows/deploy.yml` builds the site and deploys `dist` whenever changes are pushed to `main`. Enable **Settings → Pages → Source → GitHub Actions** once in the repository settings.
