# Exercise types: plan

Status: steps 1 (Articles and pronouns, and the activity plumbing), 2 (Form building and Name the form), 3 (Spelling and Accent) and 4 (Agreement) are built; step 5 (the per-word rollup in Statistics) is next. The learner's priorities are recorded under Decisions. It lists the exercise types worth adding, what each one needs from the data and the code, and a suggested order. When a decision is made or changed, update this file in the same commit, as with [vocabulary-model.md](vocabulary-model.md).

Since step 4, a design review (December 2026) reworked the Study screen and the frame around every activity; the step notes below describe each step as it was built. Today Study goes Practise (activity tiles with an example each), Chapters, a Words row holding word types and tags, Forms, How to answer (only for activities with Answer by), then Session length. Each activity keeps its own Forms preset and Answer by, and presets it cannot use are turned off (Dictionary for Form building and Name the form) rather than giving no prompts. Reviews have a length, a header with Pause and a count, one action bar for Check, Submit and Next, and an end screen with Practise these again; Articles lays all twelve articles out as the article table, and Accent's syllables are buttons in the word itself. The [README](../README.md) describes the current behaviour.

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
| A1 | **Articles and pronouns** | A noun form without its article → pick the article: ο, η or το for the dictionary form (gender); the full set (τον, της, τους, των …) for other forms. A verb form → pick its subject pronoun (εγώ … αυτοί/ές/ά). | fixed buttons | existing (765 nouns, 118 verbs) | S–M |
| A2 | **Form building** (Project Scope Phase 5) | "φίλος · acc. pl." → τους φίλους. "μιλάω · past · we" → (εμείς) μιλήσαμε. Nouns come with their article. The verb's pronoun is optional: μιλήσαμε and εμείς μιλήσαμε are both right. | Choices (other forms of the same word), Typing (exact letters, accents forgiven), Exact | existing | M |
| A3 | **Name the form** (A2 in reverse) | μιλήσαμε → pick the tense, then the person. Where a spelling fits more than one form (καλές), any of them is right. | chip groups, one per grammar feature | existing | M |
| A4 | **Accent** | A word shown without its accent, split into syllables → tap the stressed syllable. | tap a syllable | existing, plus a syllable splitter (`syllableCount` is a start) | M |
| A5 | **Spelling** | A word with one sound-alike gap: κ\_λός → pick from ι / η / υ / ει / οι. Only gaps where the sound is ambiguous. | choices | existing | S–M |
| A6 | **Agreement** | An adjective and a noun → build the phrase in a given case and number: καλός + γυναίκα, acc. sg. → την καλή γυναίκα. Any adjective goes with any noun. Odd but grammatical phrases ("the green teacher") are fine. | Choices, Typing (exact letters) | existing | M |
| A7 | **Numbers** | Digits ↔ words, including built numbers (347 → τριακόσια σαράντα επτά), and agreement with a noun (3 + γυναίκα → τρεις γυναίκες). Prices for the `money` tag, and times for the `telling-time` tag (16 words). | Typing, Choices | existing, plus a number composer | M |
| A8 | **Matching pairs** | 5 Greek and 5 English tiles → tap to pair them. A fast warm-up for a chapter. | tap pairs | existing | M (first screen with more than one form) |
| A9 | **Table** | A full noun declension or a verb tense (6–8 cells), some cells blank → fill them in. | typing per cell | existing | L |
| A10 | **Listening** | Hear a word or form (device Greek voice) → type it or pick the meaning. | Typing, Choices | existing; needs a Greek voice on the device | Future improvement |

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

1. **An `Activity` type** (`'recall' | 'articles' | 'form' | ...`), each with:
   - `eligible(entry)`: which forms it can use (Articles: noun forms other than the vocative, and verb forms; Form building: words with more than one form).
   - `buildPrompt(entry, mode, context)`: prompt text, expected answer, accepted answers, and choices.
   - `grade(answer, prompt)`: its own matching rule (principle 5).
   - the answer modes and directions it supports, so Study only offers those.
2. **Prompt and snapshot.** Add `activity` to the prompt and the saved session. Bump the snapshot to version 4, and read a version 3 session as `recall` so a review in progress survives the update.
3. **Progress keys.** Today's two-letter keys keep meaning recall; a new activity's key starts with its own code (see Step 1 in detail), so stored progress needs no rewrite. Progress for a form stays under the form ID. A sentence (B1) gets its own ID, `sentence:<id>`.
4. **Statistics.** Add "By activity". Then build the per-word rollup the vocabulary model already plans, e.g. *φίλος: meaning 90% · forms 62%*. Activities make this rollup useful.
5. **Study screen.** Activity goes first under How to practise. Forms, Words and Tags stay as they are. An activity that cannot use the selection (Articles with only adverbs chosen) says so, as Start does today when nothing matches.
6. **Screens with several forms** (A8, A9). One screen is one queue item. Each pair or cell is graded and recorded against its own form, so first-attempt accuracy still means something. Do this after the simpler activities.

## Decisions

Answers from the learner, 14 December 2026:

1. **Priorities:** vocabulary (meaning recall, which exists), declining words correctly, matching articles and pronouns, spelling, accents. The order below follows them.
2. **Fill the gap:** no workbook material to add at this time. B1 and B2 are parked until there is.
3. **Pronouns in Form building:** optional.
4. **Agreement:** any adjective with any noun, odd phrases included.
5. **Listening:** a future improvement, not scheduled.

## Order

| Step | Contents | Priority it serves |
|---|---|---|
| 1 (done) | Activity plumbing (changes 1–5) + **A1 Articles and pronouns** | Matching articles and pronouns. Also the smallest exercise that proves the plumbing, snapshot migration and stats. |
| 2 (done) | **A2 Form building** + **A3 Name the form** | Declining words. Both use one engine. |
| 3 (done) | **A5 Spelling** + **A4 Accent** | Spelling and accents: the errors Exact typing catches and Typing forgives. |
| 4 (done) | **A6 Agreement** | Declining and articles together, on top of step 2. |
| 5 | Per-word rollup in Statistics | Shows when a word's meaning is known but its forms are not. |
| 6 | **A7 Numbers**, **A8 Matching** | Not on the priority list. Numbers would also close DEF-007. |
| later | A9 Table, A10 Listening, B1–B4 | Future improvements, or waiting on content. |

## Step 1 in detail

Built as described below, in `src/articles.ts` (which forms, which buttons, which answers count), `src/components/ArticlesReview.tsx`, and the activity setting in `src/localState.ts`, `src/reviewEngine.ts` and `src/activeReview.ts`. Details settled while building:

- Forms of one word spelled alike look the same on screen, so a review keeps only the first (γυναίκα once, for nom. and acc. sg.); its progress is recorded against that form.
- The buttons depend on the review's forms, not the prompt: three (ο η το) when every noun is a nominative singular, five when plural-only nouns such as ρέστα join them, otherwise all twelve.
- Readings that share an answer are named together in feedback: "το σέρφινγκ, nom. sg. or acc. sg.".
- A verb spelled alike in two persons (είναι, 3rd sg. and pl.) accepts both pronouns.

### Articles and pronouns (A1)

- **Eligible:** noun forms that take an article (every case except the vocative) and verb forms. The usual Forms preset applies: with Dictionary, it is gender practice on the dictionary forms of nouns, plus present 1 sg for verbs (always εγώ, so verbs are left out until Forms includes more than the dictionary form). With Common or All, it covers every case, number and person.
- **Prompt:** the Greek form alone, in large type, e.g. *φίλους*. No English and no grammar hint, because the form is the clue. The English meaning appears in the feedback.
- **Answers:** fixed buttons, always in the same place, so speed builds up.
  - Nouns with Dictionary forms: ο · η · το (plural-only nouns such as ρέστα use the full set).
  - Nouns otherwise: ο · η · το · τον · την · του · της · οι · τους · τις · τα · των (12 buttons, in a grid by case and number).
  - Verbs: εγώ · εσύ · αυτός/ή/ό · εμείς · εσείς · αυτοί/ές/ά.
- **Grading (principle 4):** every article that fits the spelling is right. γυναίκα is nominative or accusative singular, so both η and την are right. Only the word's own gender counts. The feedback names the case each right answer stands for ("η γυναίκα, nom. sg. · την γυναίκα, acc. sg."). For verbs, the 3rd-person button covers all three genders.
- **Answer by and Direction** do not apply and are hidden for this activity. Settings keep their values for recall.

### Plumbing

- **Activity values:** `recall` (today's practice) and `articles`. Study shows them as a Segmented control, "Practise: Meaning · Articles", at the top of How to practise. The choice is saved with the other settings.
- **Progress keys:** today's two-letter keys (`lg`, `me` …) stay as they are and mean recall, so stored progress needs no rewrite. A new activity uses a three-letter key starting with its own code, e.g. `amg` for articles (Choices, answer in Greek). Progress is still kept per form ID, so the per-word rollup (step 5) can combine meaning and article accuracy for φίλος.
- **Saved session:** snapshot version 4 adds `activity`. A version 3 session is read as recall, so a review in progress survives the update.
- **Statistics:** a "By activity" group, listed like Direction (always shown, "No answers yet" when empty). The existing By answer mode and By direction groups count recall only, so their numbers do not change meaning.
- **Tests:** eligibility per Forms preset; every article that fits an ambiguous spelling is accepted; old two-letter keys read as recall; a version 3 snapshot resumes; Study hides Answer by and Direction for Articles.

## Step 2 in detail: Form building (A2)

Built in `src/formBuilding.ts` (answers, grading, wrong choices, which forms), `createFormsPrompt` in `src/reviewEngine.ts`, and the `forms` activity in `src/localState.ts`, `src/activeReview.ts`, Study and Review. No storage format changed: saved reviews are still version 4, which already records the activity.

- **Prompt:** the word's dictionary form, with its article for nouns ("ο φίλος", "τα ρέστα"), and the grammar label of the form to give ("acc. pl.", "past, 1st pl.", "fem. acc. sg."), always shown because it is the question. A line under it says "Give it with its article." for nouns and "The pronoun is optional." for verbs. Feedback names the form and its meaning.
- **Answers:** nouns need their article; the vocative has none. A verb's pronoun is optional (decision 3), and each of αυτός/αυτή/αυτό counts in the 3rd person. Adjectives count with or without the article that fits; pronouns, prepositions with an article (στον) and numbers are the form alone. Alternative spellings count the same way.
- **Grading (principle 5):** Typing compares every letter after removing accents and the diaeresis and folding a final ς to σ; sound-alike vowels are not forgiven. Exact typing compares accents too. Capitals, punctuation and extra spaces never count. A noun typed without its article is wrong, and feedback says "The article is part of the answer."
- **Choices:** the answer and two other forms of the same word, from the whole vocabulary. Forms that differ in one grammar feature come first (for acc. pl.: acc. sg., nom. pl., gen. pl.), so a choice tests the ending. A form whose answer is also accepted (γυναίκα, nom. and acc. sg.) is never a wrong choice. A restored session checks that its saved choices are still forms of the word.
- **Eligible:** the chosen forms other than the dictionary form, of words with at least two different answers; with Choices, at least three, so every prompt has two wrong choices. This leaves only the χιλιάδες thousands out of Choices. Under the Dictionary preset nothing is left, and Start says Form building needs more than the dictionary form.
- **Settings:** Answer by applies, with notes of its own; Direction is hidden and stays saved for Meaning.
- **Progress keys:** `f` + answer mode + `g`: `fmg`, `flg`, `fsg`. Statistics lists Form building under By activity.

## Step 2 in detail: Name the form (A3)

Built in `src/nameTheForm.ts` (groups, readings, which forms), `createNamePrompt` in `src/reviewEngine.ts`, `src/components/NameFormReview.tsx`, and the `name` activity in `src/localState.ts` and `src/activeReview.ts`. No storage format changed.

- **Prompt:** the form alone, e.g. *μιλήσαμε*, with "from μιλάω" under it, and "Which form is it?". No article, because the ending is what is read.
- **Answers:** one row of buttons per grammar group that varies between the word's forms in the vocabulary, in a fixed order: verbs pick Tense, then Person (person and number together, "1st pl."); other words pick Gender, Case, Number and Pronoun form, where they vary. So nouns pick case and number, ρέστα (no singular) case only, adjectives gender, case and number, and στον (σε + article) gender and number. Buttons offer every value the word has, so a vocative can be named even when Forms leaves vocatives out. Check is enabled once every row has a pick; picks are not saved until Check, like a typed answer.
- **Grading (principle 4):** every form of the word spelled like the shown one is a right answer: καλές is fem. nom., acc. or voc. pl.; είναι is present 3rd sg. or pl. After an answer, the buttons of the right answer nearest the learner's picks are marked, and feedback names every right answer.
- **Eligible:** the chosen forms other than the dictionary form (always nom. sg. or present 1st sg.), of words with more than one form, that have a value in every group. Forms of one word spelled alike keep only the first. The nominatives of personal pronouns have no strong or weak form, so they are left out. Under the Dictionary preset nothing is left, and Start says so.
- **Settings:** Answer by and Direction are hidden and stay saved for Meaning.
- **Progress key:** `nmg`. Statistics lists Name the form under By activity.
- **Study:** with four activities, Practise is shown two by two.

## Step 3 in detail: Spelling (A5)

Built in `src/spelling.ts` (gaps, options, the vocabulary check, which forms), `createSpellingPrompt` in `src/reviewEngine.ts`, `src/components/SpellingReview.tsx`, and the `spelling` activity in `src/localState.ts` and `src/activeReview.ts`. No storage format changed: saved reviews are still version 4.

- **Prompt:** the form with one vowel sound left out, *κ\_λός*, then its meaning ("good"), with the grammar label for forms other than the dictionary form ("good · fem. nom. pl."), because the label decides the ending. "Which letters fill the gap?"
- **Gaps:** every vowel sound with more than one spelling: /i/ (ι, η, υ, ει, οι), /o/ (ο, ω) and /e/ (ε, αι). Digraphs are one gap. α, ου, αυ and ευ have one spelling and are never gaps; υι is passed over (no form uses it). An accent on the first letter (ρολόι) or a diaeresis (πρωτεΐνη) splits a pair. Capitals, and letters with or next to a diaeresis, are left alone. A gap is also left out when an option would join a neighbouring letter into another sound: in βοηθάω, ι or υ after ο would read as οι or ου.
- **Answers:** one row of buttons for the gap's sound, in a fixed order, accented when the gap carries the accent (ί ή ύ εί οί). The plan listed ι / η / υ / ει / οι; ο/ω and ε/αι were added because they are the same kind of error.
- **Grading (principle 4):** exactly one button is right. A gap is left out when another option spells, anywhere in the vocabulary, the form itself (an alternative spelling) or a form with the same meaning that the shown label cannot rule out. A dictionary form shows no label, so there any form with its meaning counts. On the current vocabulary this removes 19 of 25,846 gaps, all alternative spellings (εταιρεία/εταιρία, κάθισα/κάθησα). Real Greek words that are not in the vocabulary are not checked.
- **Which gap:** drawn at random from the form's gaps on each prompt; a saved review stores the gapped text and resumes only if that gap is still one of the form's gaps.
- **Eligible:** the chosen forms with at least one gap; forms of one word spelled alike are shown once. Works with the Dictionary preset: 1,303 of the 1,358 dictionary forms have a gap; the rest are spelled only with α and ου (γάτα, μπαμπάς) or are interjections (χμ!). Across all forms, 6,746 distinct spellings have a gap.
- **Settings:** Answer by and Direction are hidden and stay saved for Meaning.
- **Progress key:** `pmg` (p, because s already means Exact typing). Statistics lists Spelling under By activity.

## Step 3 in detail: Accent (A4)

Built in `src/accent.ts` (which words, the vocabulary check, which forms), `writtenSyllables`, `withoutAccents` and `accentedOn` in `src/vocab/greekText.ts`, `createAccentPrompt` in `src/reviewEngine.ts`, `src/components/AccentReview.tsx`, and the `accent` activity in `src/localState.ts` and `src/activeReview.ts`. No storage format changed. Spelling now reads letters with the same helpers (`greekLetter`, `formsDigraph`).

- **Prompt:** the form without its accent, *γυναικων*, then its meaning, with the grammar label for forms other than the dictionary form, because the stress can move between forms (γυναίκα, γυναικών). "Which syllable takes the accent?" One button per syllable, in order: up to five in a row, longer words in two rows. After an answer the form is shown with its accent.
- **Syllables:** written syllables, one per vowel or digraph (αι, ει, οι, ου, αυ, ευ …), as `syllableCount` counts them. Synizesis is not joined (καρ·δι·ά, παι·δι·ά): the activity asks where the accent is written, and καρδιά and καρδία differ only in that. A consonant group goes with the next vowel when it can begin a Greek word (ά·ντρας, υ·πνο·δω·μά·τι·ο), otherwise its first letter stays behind (θά·λασ·σα). The buttons split the word as it is shown, unaccented, so their number never gives the answer away.
- **Diaeresis:** removing an accent that kept two vowels apart writes a diaeresis, as Greek does: τσάι is shown as τσαϊ (τσα·ϊ), ρολόι as ρολοϊ.
- **Phrases:** one word is asked at a time, drawn at random; the other words keep their accents ("τεχνική εταιρεια"). Monosyllables (και, γεια), unaccented words (ποιος), words with an enclitic's second accent (συλλυπητήριά μου) and words joined by a slash or hyphen are never asked.
- **Grading (principle 4):** exactly one button is right. A word is left out when the accent on another syllable spells, anywhere in the vocabulary, the form itself (an alternative spelling) or a form with the same meaning that the shown label cannot rule out. Words that differ only in accent but not in meaning (πότε "when", ποτέ "never") are told apart by the meaning shown. On the current vocabulary this removes 90 of 11,364 words, all alternative spellings (ηλίου/ήλιου, δεύτερου/δευτέρου).
- **Eligible:** the chosen forms with a word to ask; forms of one word spelled alike are shown once. Works with the Dictionary preset: 1,309 of the 1,358 dictionary forms. A saved review resumes only if the word its text shows is still one the form can ask.
- **Settings:** Answer by and Direction are hidden and stay saved for Meaning.
- **Progress key:** `tmg` (t for tonos). Statistics lists Accent under By activity.

## Step 4 in detail: Agreement (A6)

Built in `src/agreement.ts` (nouns, phrases, wrong choices, which forms), `createAgreementPrompt` in `src/reviewEngine.ts`, the `agreement` activity in `src/localState.ts` and `src/activeReview.ts`, and the Form building screen (`src/components/Review.tsx`), which Agreement shares. No storage format changed.

- **What is practised:** the adjective forms the Study choices select, other than the vocative (which takes no article). Progress is recorded against the adjective form, because its ending is what agreement tests. The 8 invariable colours (μπλε, μοβ) have one form and are left out. Adjectives are in chapters 6, 8–16 and both reviews; a selection without adjectives says "Agreement needs adjectives". The Forms preset applies as usual: Dictionary gives only the masculine nominative singular (ο καλός φίλος), so Common is the useful choice.
- **The noun:** drawn at random for each prompt from the nouns with the adjective form's gender, case and number, in the chosen chapters (every chapter when none is chosen), or in the whole vocabulary when those chapters have none. Any adjective goes with any noun (decision 4): "ο λίγος κιμάς" is fine. Proper names (Αθήνα) and nouns of more than one word are left out.
- **Prompt:** the adjective's dictionary form and the noun's with its article, "καλός + η γυναίκα", and the case and number, "acc. sg.", always shown because it is the question. "Give the phrase: article, adjective, noun." Feedback names the phrase and label, and the meaning ("good + woman").
- **Answers:** the article, the adjective and the noun, in that order: την καλή γυναίκα. Alternative spellings of either word count. Typing checks every letter and forgives accents, as Form building does; Exact typing counts accents. A phrase typed without its article is wrong, and feedback says the article is part of the answer.
- **Choices:** the phrase and two with the same article and noun and another form of the adjective (την καλό γυναίκα), closest in grammar first. A form spelled like the answer (καλή is nom. and acc. sg.) and vocatives are never wrong choices. A restored session checks its saved choices.
- **Saved review:** the noun is found again from the saved prompt text and answer; if the vocabulary no longer has it, the saved review is discarded.
- **Settings:** Answer by applies, with notes of its own; Direction is hidden and stays saved for Meaning.
- **Progress keys:** `c` (concord) + answer mode + `g`: `cmg`, `clg`, `csg`. Statistics lists Agreement under By activity.

