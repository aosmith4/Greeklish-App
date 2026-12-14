# Exercise types: plan

Status: planning. Nothing here is built yet. It lists the exercise types worth adding, what each one needs from the data and the code, and a suggested order. When a decision is made or changed, update this file in the same commit, as with [vocabulary-model.md](vocabulary-model.md).

## Where the app is today

Every prompt is the same activity, **meaning recall**: one form, shown in one language and answered in the other, by Choices, Typing or Exact typing. The pieces this affects:

| Piece | Today | What new exercises need |
|---|---|---|
| Prompt (`ReviewPrompt`, `src/reviewEngine.ts`) | one form, a direction, prompt text, accepted answers | a prompt can show a form and ask for something other than its meaning |
| Saved session (`REVIEW_SNAPSHOT_VERSION = 3`) | prompt, queue and feedback for recall | which activity the session is for |
| Progress (`TotalsKey`, `src/localState.ts`) | per form: answer mode × direction, e.g. `lg` | per form: activity × answer mode |
| Statistics (`src/statistics.ts`) | overall, chapter, word type, answer mode, direction | also by activity, and the planned per-word rollup |
| Study screen, How to practise | Answer by, Direction | an Activity choice first; Answer by and Direction only where the activity uses them |

The data can already support much more than recall. `forms.csv` has 11,295 forms with structured grammar: 765 nouns (gender and up to 8 forms each), 112 adjectives (24 forms each), 118 verbs (present, past and future, 6 persons each), and 71 numbers with gender and case. Articles and subject pronouns are derived in `src/vocab/grammar.ts`, and `src/vocab/greekText.ts` already counts syllables and finds accent problems.

## Principles

1. **One exercise per screen** (Project Scope §4). A prompt asks one question, and an answer gets feedback right away.
2. **Build from the data we already have first.** Exercises that need a new hand-written dataset come last, once the activity plumbing has been proven.
3. **Reuse the review queue.** Randomised cycles, missed items returning after 4–6 prompts, resuming, and first-attempt accuracy all carry over. An activity defines which forms it can use, how to build a prompt, and how to grade it.
4. **Never mark a right answer wrong.** This is the same rule as DEF-007 and the multiple-choice rule in the vocabulary model, and it matters more for grammar, because many forms are spelled alike (καλές is both nom. and acc. pl.).
5. **Grade what the exercise tests.** Loose typing treats ι/η/υ/ει/οι/υι, ο/ω and ε/αι as the same sound. That works for meaning recall, but in a form drill it would accept φίλη for φίλοι, because the ending is the thing being tested. Grammar activities must check letters exactly. Accents can still be forgiven outside the accent exercise.

## Candidate exercises

Cost: S = days, M = about a week, L = more. "Data" says whether existing files are enough.

### A. From existing data

| # | Exercise | What the learner sees and does | Answer by | Data | Cost |
|---|---|---|---|---|---|
| A1 | **Gender** | A noun (dictionary form, no article) → tap ο, η or το. | three fixed buttons | existing (765 nouns) | S |
| A2 | **Form building** (Project Scope Phase 5) | "φίλος · acc. pl." → τους φίλους. "μιλάω · past · we" → (εμείς) μιλήσαμε. Nouns come with their article. Verbs take the pronoun as optional. | Choices (other forms of the same word), Typing (exact letters, accents forgiven), Exact | existing | M |
| A3 | **Name the form** (A2 in reverse) | μιλήσαμε → pick the tense, then the person. Where a spelling fits more than one form (καλές), any of them is right. | chip groups, one per grammar feature | existing | M |
| A4 | **Accent** | A word shown without its accent, split into syllables → tap the stressed syllable. | tap a syllable | existing, plus a syllable splitter (`syllableCount` is a start) | M |
| A5 | **Spelling** | A word with one sound-alike gap: κ\_λός → pick from ι / η / υ / ει / οι. Only gaps where the sound is ambiguous. | choices | existing | S–M |
| A6 | **Agreement** | An adjective and a noun → build the phrase in a given case and number: καλός + γυναίκα, acc. sg. → την καλή γυναίκα. Adjectives come from the `colours` and `descriptions` tags, so phrases mostly make sense. | Choices, Typing (exact letters) | existing | M |
| A7 | **Numbers** | Digits ↔ words, including built numbers (347 → τριακόσια σαράντα επτά), and agreement with a noun (3 + γυναίκα → τρεις γυναίκες). Prices for the `money` tag, and times for the `telling-time` tag (16 words). | Typing, Choices | existing, plus a number composer | M |
| A8 | **Matching pairs** | 5 Greek and 5 English tiles → tap to pair them. A fast warm-up for a chapter. | tap pairs | existing | M (first screen with more than one form) |
| A9 | **Table** | A full noun declension or a verb tense (6–8 cells), some cells blank → fill them in. | typing per cell | existing | L |
| A10 | **Listening** | Hear a word or form (device Greek voice) → type it or pick the meaning. | Typing, Choices | existing; needs a Greek voice on the device | S to build, unknown to make reliable |

### B. Needs new content

| # | Exercise | What it needs | Cost |
|---|---|---|---|
| B1 | **Fill the gap** (Project Scope Phase 5, "sentence completion") | A `sentences.csv`: sentence with one gap, answer and alternatives, the form IDs it practises, chapter, short explanation. Workbook pages are the natural source, added with a skill like `/add-vocab` (photo in, checked rows out). | L (content), M (app) |
| B2 | **Word order** | The same sentences, shown as shuffled tiles → tap them into order. | S once B1 exists |
| B3 | **Opposites** | Pairs. The `opposites` tag (46 words) marks words, not pairs, so this needs a pair column or a small `relations.csv`. | S |
| B4 | **Replies** | "Someone says καλημέρα! → you answer" for greetings and polite phrases. Needs prompt/reply pairs. | S–M |

### Left out for now

- **Speaking / pronunciation scoring.** Speech recognition needs a network on most phones, and its Greek results are unreliable. The app is offline-first.
- **Free sentence translation.** No fair way to grade it offline.

## Changes to the code

Do these once, with the first new activity. Each later activity then adds a module, not new plumbing.

1. **An `Activity` type** (`'recall' | 'gender' | 'form' | ...`), each with:
   - `eligible(entry)`: which forms it can use (Gender: nouns' dictionary forms; Form building: words with more than one form).
   - `buildPrompt(entry, mode, context)`: prompt text, expected answer, accepted answers, and choices.
   - `grade(answer, prompt)`: its own matching rule (principle 5).
   - the answer modes and directions it supports, so Study only offers those.
2. **Prompt and snapshot.** Add `activity` to the prompt and the saved session. Bump the snapshot to version 4, and read a version 3 session as `recall` so a review in progress survives the update.
3. **Progress keys.** Add an activity code before today's key (`r` for recall). Read old keys as recall, as was done when the answer log became totals. Progress for a form stays under the form ID. A sentence (B1) gets its own ID, `sentence:<id>`.
4. **Statistics.** Add "By activity". Then build the per-word rollup the vocabulary model already plans, e.g. *φίλος: meaning 90% · forms 62%*. Activities make this rollup useful.
5. **Study screen.** Activity goes first under How to practise. Forms, Words and Tags stay as they are. An activity that cannot use the selection (Gender with no nouns chosen) says so, as Start does today when nothing matches.
6. **Screens with several forms** (A8, A9). One screen is one queue item. Each pair or cell is graded and recorded against its own form, so first-attempt accuracy still means something. Do this after the simpler activities.

## Suggested order

| Step | Contents | Why this order |
|---|---|---|
| 1 | Activity plumbing (changes 1–5) + **A1 Gender** | Gender is the smallest real exercise. It proves the plumbing, snapshot migration and stats without a complex screen. |
| 2 | **A2 Form building** + **A3 Name the form** | The textbook is already practising this, and it is the main reason `forms.csv` exists. Both use one engine. |
| 3 | **A5 Spelling** + **A4 Accent** | Aimed at the errors Exact typing catches and Typing forgives. |
| 4 | **A6 Agreement** + **A7 Numbers** | Builds on step 2. Numbers also closes the DEF-007 gap, because number gender is practised on purpose. |
| 5 | Per-word rollup in Statistics | Once there are at least two activities with data to roll up. |
| 6 | **A8 Matching** | First multi-form screen (change 6). |
| 7 | **B1 Fill the gap** + `/add-sentences` skill, then **B2 Word order** | Needs the content workflow; largest step. |
| later | A9 Table, A10 Listening, B3, B4 | A10 needs a test of Greek voices on both phones first. |

## Open questions for the learner

1. Which of these does your teacher or textbook lean on most right now? That should reorder steps 2–4.
2. Are there workbook exercises you would photograph for Fill the gap? Which kinds (verb endings, articles, prepositions)?
3. Should verb pronouns be required in Form building (εμείς μιλήσαμε) or optional? The scope document requires them. Greek usually drops them.
4. For Agreement, are odd but grammatical phrases ("the green teacher") fine, or should pairs be limited to tags that go together?
5. Would Listening be useful if it only works where the phone has a Greek voice installed (iPhone: usually yes; Pixel: needs the Greek language pack)?
