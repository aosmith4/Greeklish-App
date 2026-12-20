# Exercise types: plan

Status: steps 1 (Articles and pronouns, and the activity plumbing), 2 (Form building and Name the form), 3 (Spelling and Accent) and 4 (Agreement) are built, and so are S2, the move of storage to IndexedDB as a fresh start (decisions 11 and 14), and step 5, the per-word rollup in Statistics, built together with Weak words and Problem words (S1), and Daily Study (S3, the name since decision 12). That completes the plan for reviews over days. Together they make up the plan for reviews over days agreed on 15 December 2026: see [Scheduling and storage](#scheduling-and-storage). L1, the speaker buttons to hear the prompt and the right answer, was built ahead of the order (decision 15), and L2, the Listening activity, after Daily Study (decision 13; see [Listening](#listening)). Step 6 (Numbers and Matching) is next. The learner's priorities are recorded under Decisions. It lists the exercise types worth adding, what each one needs from the data and the code, and a suggested order. When a decision is made or changed, update this file in the same commit, as with [vocabulary-model.md](vocabulary-model.md).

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
| A10 | **Listening** | Hear a word or form (device Greek voice) without seeing it → give its meaning in English. | Choices, Typing | existing; needs a Greek voice on the device | M, after the speaker buttons ([L2](#l2-listening-a10)) |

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
5. **Listening:** a future improvement, not scheduled. Replaced by decision 13.

Answers from the learner, 15 December 2026:

6. **Reviews over days:** build Weak words and Problem words, move storage to IndexedDB, then Daily Study, as planned under [Scheduling and storage](#scheduling-and-storage). Its open questions are listed there.
7. **Choices and Daily Study:** a typed answer is worth more than a multiple-choice one. A right answer by Choices moves a form's schedule no further than 1 week (see S3).
8. **Problem words:** can be set aside by hand, out of ordinary reviews (see S1).
9. **Daily Study's steps:** 1, 3 and 7 days, then 2, 4, 8 and 12 weeks.
10. **Order:** step 5 and S1 are built together, as one change to Statistics, then S2 and S3. S2 now comes first (decision 14).

Answers from the learner, 20 December 2026:

11. **S2 is a fresh start:** move to IndexedDB for long-term growth, without keeping the progress, saved review or set-aside list from before. Nothing is copied over; the database starts empty (see S2). The learner will reset their statistics anyway once the app is close to complete.
12. **Daily Study:** S3, first planned as Due today, is called Daily Study.
13. **Listening:** add speaker buttons to hear the prompt and the right answer (L1), then a Listening activity in which the learner hears the prompt without seeing it and gives its meaning (L2, A10). See [Listening](#listening).
14. **IndexedDB first:** S2 is built before step 5 and S1, as the top priority. Step 5 and S1 are still one change to Statistics, built next, then S3 and L1–L2.
15. **L1 now, L2 later:** the speaker buttons are built now, ahead of step 5, S1 and S3, since they touch no storage. They read Greek only, never English. The Listening activity (L2) waits until after S3.

## Order

| Step | Contents | Priority it serves |
|---|---|---|
| 1 (done) | Activity plumbing (changes 1–5) + **A1 Articles and pronouns** | Matching articles and pronouns. Also the smallest exercise that proves the plumbing, snapshot migration and stats. |
| 2 (done) | **A2 Form building** + **A3 Name the form** | Declining words. Both use one engine. |
| 3 (done) | **A5 Spelling** + **A4 Accent** | Spelling and accents: the errors Exact typing catches and Typing forgives. |
| 4 (done) | **A6 Agreement** | Declining and articles together, on top of step 2. |
| S2 (done) | **Storage in IndexedDB**, a fresh start ([S2](#s2-storage-in-indexeddb)) | Room for the whole textbook, and answers that stay quick as it grows. First, as the top priority (decision 14). |
| 5 + S1 (done) | Per-word rollup in Statistics, with **Weak words** and **Problem words** ([S1](#s1-weak-words-and-problem-words)) | Shows when a word's meaning is known but its forms are not, and gathers the forms that stay hard. One change to Statistics (decision 10). |
| S3 (done) | **Daily Study** ([S3](#s3-daily-study)) | Remembering words weeks later, not only within a review. |
| L1 (done) | **Speaker buttons** ([L1](#l1-speaker-buttons)), built ahead of the order (decision 15) | Hearing how the words are pronounced (decision 13). |
| L2 (done) | **A10 Listening** ([Listening](#listening)) | Understanding Greek by ear (decision 13). |
| 6 | **A7 Numbers**, **A8 Matching** | Not on the priority list. Numbers would also close DEF-007. |
| later | A9 Table, B1–B4 | Future improvements, or waiting on content. |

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

## Scheduling and storage

Status: planned 15 December 2026 (decisions 6–10); S2 made a fresh start on 20 December 2026 (decision 11). S2, S1 and S3 are built.

A missed form comes back within its review, but nothing brings a word back days later, and nothing gathers the forms that stay hard across reviews. Three steps add that:

| Step | Contents | Storage change |
|---|---|---|
| S2 | Keep the vocabulary copy, progress and the saved review in IndexedDB. Progress becomes one record per form and records a schedule from the first answer. | A new database, starting empty; the old `localStorage` records are removed, not copied (decision 11). |
| S1 | **Weak words** review and **Problem words**, built together with step 5, the per-word rollup (decision 10) | Only the set-aside list, kept in the database: all three are worked out from the saved counts. |
| S3 | **Daily Study** | None beyond S2. |

S2 goes first (decision 14): the rest build on its storage, and the set-aside list is written to the database from the start instead of to `localStorage` and then moved. S2 replaces the progress format anyway, so the schedule is part of it from the start, and every schedule comes from real answers rather than an estimate. Schedules are recorded from S2 on, so by the time Daily Study is built it has real answers to work from.

### Why storage has to move

Everything is in `localStorage` today. Safari allows about 2.5 million characters there per site: its 5 MB quota is counted at 2 bytes a character ([WebKit bug 245479](https://bugs.webkit.org/show_bug.cgi?id=245479)), and Chrome is similar. Three records share that space. The sizes now were measured with a script against the current vocabulary; the textbook column scales them by the number of forms. All are in millions of characters:

| Record | Now (11,295 forms) | After the rest of the level 1 textbook (about 19,000–23,500 forms) |
|---|---|---|
| Vocabulary copy (the three CSV files) | 0.6 | 1.0–1.3 |
| Progress, with every form answered in 4 activities | 1.6 | 2.7–3.4 |
| Saved review, when its choices cover every form | 0.3 | 0.5–0.6 |

The textbook estimate assumes 10–12 more chapters at the average of chapters 9–16 (about 770 forms each), plus about 3,000 forms if later chapters add verb tenses. Verbs have only present, past and future today, so a new tense adds forms to every verb, old ones included.

The worst case is already at the limit today. It is unlikely, since it needs every form practised, but with the textbook in, half the forms practised in today's format comes to about the limit too. A failed save shows the saving-problems warning, and answers stop counting until there is room. A smaller progress format would only delay this, because the vocabulary copy alone roughly doubles.

Speed grows with size as well. Each answer rewrites the whole progress record and the whole saved review. With every form practised, turning progress into text took about 11 ms on a development machine. That doubles with the textbook, and a phone is slower.

IndexedDB, the browser's database storage, fixes both. It has room in a share of the device's free disk space ([WebKit storage policy](https://webkit.org/?p=14403)), and it can write one form's progress without rewriting the rest.

### S1: Weak words and Problem words

Built as described below, together with step 5, in `src/weakWords.ts` (counts per activity, the ranking, the problem-word test, the set-aside filter), the per-word rollup in `src/statistics.ts`, `startFocusedReview` in `src/activeReview.ts`, the set-aside list in `src/localState.ts`, `src/database.ts` and `src/learnerStore.ts`, the Weak words strip on Study and three new groups in Statistics. Details settled while building:

- **Weak words on Study:** a strip under Start again, above Practise, like the Resume strip: "Weak words in Form building: 34", then "Forms in chapter 5 you have missed before. A review takes the worst 20." and a Practise button. It follows every Study choice (activity, chapters, words, forms, and Answer by where it decides which forms an activity can use), and is hidden when nothing is weak.
- **A Weak words review** is one prompt per form, like Practise these again: the worst forms, up to the session length (all of them with no limit), and it ends with the usual results. It is not a setup for Start again.
- **Problem words** are listed in Statistics under Overall, one block per activity, worst first, each form with its article, grammar label, meaning and counts ("τους φίλους · acc. pl., friends · 4 of 11 right") and Set aside. With none, the group says "None yet." and how a form becomes one, so it can be found before it is needed.
- **Set aside** is a group of its own, shown only when a form is set aside, one block per activity with Put back for each form. A set-aside form is listed there whether or not it is still a problem, with its counts in that activity.
- **Practise these** (in both groups) starts a review of that block's forms in that activity, one prompt each, over every chapter: every form the activity can use is eligible, whatever Study's chapters, words and forms are, so it grades as Daily Study will. Answer by and Direction are the activity's own (what it last used), and Study's choices are not changed. A form the activity cannot ask now (Form building by Choices needs three different forms) is left out; with none left, the block says so instead of starting.
- **Set-aside forms in ordinary reviews:** the review's eligible forms still include them, for wrong choices, hints and accepted answers; only the queue leaves them out (`queueEntryIds`, as for Practise these again). The Start bar counts the queue. When every chosen form is set aside, Start is off and says "Every form here is set aside. Put some back in Statistics, or change a choice above."
- **The set-aside list** is `{ activity: [entryId, …] }` under `setAside` in the `meta` store, read at launch with progress. A change is made to the list as stored, inside one transaction, so a form set aside in another tab is kept. A stored list that fails its check reads as none. Without the database a form is set aside for the visit only.
- **By word** (step 5) is a row under By activity that opens a list of every word with answers, in the vocabulary's order: its dictionary form and meaning, then its accuracy in each activity it has answers in, over all its forms ("φίλος friend · Meaning 93% · Form building 32%"). Below 10 answers it shows the counts ("2 of 7") instead of a percentage. It is behind a row because it grows with every word practised.
- **Cost:** Weak words is worked out only while Study is shown, when progress or the choices change; problem words and the rollup when Statistics opens or progress changes. Each is one pass over the eligible forms or the progress in memory.
- **Tests:** `src/weakWords.test.ts` (the ranking with few answers, ties, activities kept apart, forms outside the choices, both thresholds at their boundaries, the set-aside list), the rollup in `src/statistics.test.ts`, the stored list in `src/database.test.ts` and `src/learnerStore.test.ts`, the queues in `src/activeReview.test.ts`, and the screens in `src/App.weak.test.tsx` (a Weak words review graded against the chosen chapters' forms, a set-aside form left out of the queue but still among the eligible forms, kept across a relaunch, Put back, Practise these).

The design as planned:

S1 is built together with step 5, the per-word rollup, as one change to the Statistics screen (decision 10), after S2 (decision 14). Both are worked out from the saved counts (`c` in each progress record, read into memory at launch), so nothing new is stored but the set-aside list. Both are per activity, because a word's meaning can be known while its forms are not. The totals already count each activity apart (the first letter of the key); an activity's answer modes and directions are added together.

- **Weak words:** a review of the forms that have been missed at least once in the chosen activity, worst first, up to the session length.
  - **Worst first:** forms are ranked by first-attempt accuracy in that activity, with an allowance for few answers: (right + 1) ÷ (answered + 2). A form missed in its only answer (0.33) then comes after one right in ten (0.17); plain accuracy would put it first, at 0%. Ties go to the form due soonest in that activity (S2's schedule, which replaces `lastSeen`).
  - **Which forms:** the weak forms among those the Study choices select (chapters, word types, tags, Forms), under the activity's usual rules (Form building leaves out the dictionary form).
  - **On Study:** an entry beside Start again that names the activity and the count ("Weak words in Form building: 34"). Its exact place is decided when building.
  - **How it runs:** like Practise these again. The Study choices give the eligible entries, which decide wrong choices, hints and accepted answers; the queue holds only the weak forms (`queueEntryIds`). The activity's Answer by and Direction apply, and misses come back within the review as usual.
- **Problem words:** a form counts as one in an activity when it has been missed there at least 6 times and fewer than half its first answers there were right.
  - Statistics lists them in a Problem words group: the form with its article, its grammar label and meaning, the activity, and its counts ("τους φίλους · acc. pl. · friends: Form building, 4 of 11"). Practise these starts a review of them, the way the end of a review does.
  - **Setting aside (decision 8):** each problem word in that list has Set aside. A form set aside in an activity is left out of that activity's queues: ordinary reviews, Weak words and, from S3, Daily Study. It is still used for wrong choices, hints and accepted answers, so grading does not change, and the Start bar's count leaves it out. Statistics lists set-aside forms in a group of their own, with Practise these, for a review of only those forms, and Put back for each.
  - A form is set aside in one activity only: a word set aside in Form building still comes up in Meaning. The list is kept in the database's `meta` store (S2). Reset progress keeps it, a review already saved is not changed, and a form removed from the vocabulary leaves the list.
- **Cost:** one pass over saved progress when Study or Statistics opens, about 5 ms with every form practised on a development machine. The result is kept until progress or the choices change.
- **Tests:** the ranking with few answers; activities kept apart; forms outside the Study choices left out; a Weak words review grades against the chosen chapters' forms; both problem-word thresholds at their boundaries; a set-aside form is left out of the queue but still decides accepted answers, in that activity only.

### S2: Storage in IndexedDB

Built as described below, in `src/database.ts` (the only module that touches IndexedDB), `src/learnerStore.ts` (progress and the saved review in memory), `src/schedule.ts` (the local day and the schedule rules) and `src/localState.ts` (the record format, the removal of the old keys). Details settled while building:

- **An in-memory store between the app and the database.** `src/learnerStore.ts` reads progress, the saved review and `lastAttemptId` once at launch and keeps them in memory. Every change updates memory at once and queues the database write, which returns whether it worked; Study, a review and Statistics read memory synchronously, so nothing in a review waits for the database.
- **The loading screen waits for progress too.** Progress is read while the vocabulary is fetched, so this adds no wait in practice, and it avoids drawing Study for a moment before a saved review reopens. Measured in Chromium on a laptop with every one of today's 11,295 forms answered: reading progress takes about 0.28 s and launch to Study about 0.37 s, against 0.2 s with no progress. Reading 23,500 records (the projection for the whole textbook) takes about 0.6–0.75 s. Grouping by word is still the fallback if the phones feel slow.
- **Retry once.** A write that fails (the transaction cannot be started, or it aborts or errors) closes the connection, reopens it and tries once more; only then does it count as failed. A closed connection (`onclose`, or `onversionchange` when another tab or a script deletes the database) is marked stale, and the next write reopens it first.
- **An answer is added to the record as stored.** The write sends the answer, not the record kept in memory: inside the transaction it reads the form's record and adds the answer to it. A second tab of the app, which read progress earlier, then adds to the first tab's answers instead of writing over them, as `localStorage` did by reading before each write.
- **Answers that could not be saved go with the next one.** An answer whose write failed is kept and sent with the next answer, so it counts once saving works again. An answer is either kept or in one queued write, never both, so it is never added twice.
- **A review that fails its check does not cost the answer.** The answer is still counted and saved; the stored review is left as it was, and the save warning shows.
- **Progress that cannot be read is not written over.** If the launch read fails, the store works as if the database could not be opened (the message shows, nothing is saved), because answers written then would replace records it never read.
- **Opening gives up after 5 s,** as a guard against the old WebKit bug where `open` never answers; that counts as a database that cannot be opened. The vocabulary fetch does not wait for it: only the vocabulary cache does.
- **Opened at whatever version it is.** A database that exists without all four stores (one opened by hand from the console before the app ran would be empty) is reopened at the next version, which adds the missing ones.
- **Reset waits for the database.** Reset progress clears the `progress` store and only then clears the numbers on screen; a failed reset leaves them. `lastAttemptId` is kept, so an answer recorded just before a reset cannot be counted again.
- **The write is not instant.** An answer reaches the database about 7–8 ms after the tap (measured in Chromium). A page torn down inside that window loses that one answer; with `localStorage` the write was synchronous. The device checks below cover the backgrounded iPhone case.
- **The schedule from the first answer:** `STEPS` is 1, 3, 7, 14, 28, 56 and 84 days. A wrong answer sets the run to 0, due the next day; a right one when due (or with no schedule yet) adds 1 to the run and sets the due day `STEPS[run]` days on. A right answer before the due day changes nothing. A right answer by Choices goes no further than run 2; past that it keeps its run and is due in 7 days. Tapping activities (Articles, Name the form, Spelling, Accent) count as typed answers. The day comes from the answer's own time, as a local calendar day.
- **Tests:** the jsdom tests get a fresh fake IndexedDB each (`src/test/setup.ts`), and `src/test/database.ts` waits for its queued work, since React's `act()` does not. `e2e:kit` has a new scenario that upgrades from the last build before S2 (`SOURCE_REF=58e8573`): settings kept, the old keys removed, Statistics empty, no Resume, and an answer on the new build kept across a relaunch. The owner guide's console snippets (`snapshot`, `export`) now read the database.

The design as planned:

- **What is kept there:** the vocabulary copy, progress, the saved review and the set-aside list. Settings stay in `localStorage`. They are small, and they are read before the first render, so the palette and appearance are right from the start. The `sessionStorage` update guard does not change.
- **One module:** a new `src/database.ts` is the only module that touches IndexedDB, as `src/pwaUpdate.ts` is for the service worker. The storage functions take the database as a parameter, as they take `StorageLike` today, so tests can pass their own.
- **Database:** `greek-learning-app`, with these stores:
  - `vocabulary`: one record, today's cache record (the three CSV sources, when they were cached, and where from). The cache rules do not change: the validated copy is authoritative, the precached files are only the fallback for an offline first launch, and a failed or invalid fetch never overwrites the copy.
  - `progress`: one record per form, keyed by entry ID (format below).
  - `session`: the saved review.
  - `meta`: `lastAttemptId`, the set-aside list and the format version.
- **Reading:** progress is read once at launch into memory, which Study, Statistics and the S1 and S3 lists read. Statistics stays as it is, over the copy in memory. Reads are asynchronous, so Study is drawn at once and its counts and Resume are filled in when progress has been read. If reading about 20,000 records at launch proves slow on the phones, progress is grouped by word instead (about 2,500 records), and a write is still one small record.
- **Writing an answer:** the form's progress record, `lastAttemptId` and the saved review are written in one transaction. A reload after an answer then finds all three or none of them, which keeps today's rule that an answer is counted once. The write does not hold up the tap: feedback shows at once, and writes are queued so they keep their order. A failed write shows the saving-problems warning, as today.
- **A lost connection:** Safari can close the database while the app is in the background, and the next write then fails. A failed write reopens the database and tries once more; only if that fails too is the saving-problems warning shown. This is the main risk of the move, because it would stop answers counting in the middle of a review, and it can only be checked on the iPhone.
- **Progress record:**

  ```
  filos:acc.pl.m → { c: { fmg: [5, 3], flg: [2, 1] }, s: { f: [1, 20440] } }
  ```

  - `c` holds the counts as today, keyed by activity, answer mode and direction: [answered, right first time]. Statistics reads them as it does now.
  - `s` holds the schedule, one entry per activity (`r` for Meaning, the others by their activity letter): [run of right answers, day it is next due]. Keeping the due day, not the day last answered, lets a Choices answer bring a form back in a week without lowering its run (S3). The day is the local calendar day counted from 1 January 1970, so "today" follows the phone's clock and time zone.
  - `lastSeen` and `lastCorrect` are dropped. Nothing reads them, and the schedule replaces them for each activity. When a form was last answered is no longer kept.
- **A fresh start, at the first launch of the new version (decision 11):** the database is created empty. The `localStorage` records for the vocabulary copy, progress and the saved review are removed, not copied, which frees their space; settings are kept. Statistics starts from zero and a review open at the update is gone. The vocabulary copy comes back on its own: an online launch fetches it as on every launch, and an offline one uses the precached files until then. Nothing has to be verified, kept for a rollback or retried.
- **If the database cannot be opened:** the app says so under the header and in Settings, and answers are not saved. There is no `localStorage` fallback: it would keep a second storage path, and the installed apps on both phones always have IndexedDB, as do current Safari and Chrome in private browsing.
- **Persistent storage:** ask once for persistent storage (`navigator.storage.persist()`) where the browser supports it, so the database is not cleared when the device runs short of space.
- **Tests:** `fake-indexeddb`, as a development dependency only, gives the jsdom tests an IndexedDB. The first launch removes the old records and keeps settings; counts and schedules survive a reload; an interrupted answer write changes neither the count nor the saved review; a failed write reopens the database and retries once. `e2e:offline` and `e2e:update` still pass.
- **On the devices (still to check):** on the iPhone 15 (Safari and the Home Screen app) and the Pixel 8 Pro (Chrome and the installed app): update, then check that settings are kept, Statistics starts empty, answers count across a relaunch and an offline launch, and launch does not feel slower. On the iPhone, leave the app in the background for a while in the middle of a review, come back, and check that answers still count.

### S3: Daily Study

Built as described below, in `src/dailyStudy.ts` (what is due, the order of a review, when the next forms are), the Daily Study section of Study, and `startDaily` in `src/App.tsx`, which shares `everyChapter` with Statistics' Practise these. The schedule itself was built with S2 (`src/schedule.ts`) and is unchanged. Details settled while building:

- **On Study:** a Daily Study section under the Resume strip, above Start again: one button per activity with forms due, its name and count ("Meaning 34", "Articles & pronouns 12"), then "Forms due for review today, from every chapter. A tap reviews an activity’s 20 most overdue; the rest stay due." With nothing due: "Nothing due today. 8 due tomorrow." ("in 5 days" further off; a form due in two activities counts twice). Hidden until a form has a schedule, set-aside forms not counted.
- **Counts come from the schedules alone,** one pass over progress in memory, over the forms in the vocabulary. Working out every activity's form pool over the whole vocabulary takes about 0.8 s on a development machine (Accent alone about 0.4 s), too slow for every visit to Study, so a tap works out only that activity's pool. A due form the activity can no longer ask (Form building by Choices needs three different forms) is then left out, and if none is left Study says so instead of starting.
- **Most overdue first:** by due day, then the shorter run (the form less well known), then vocabulary order. The review takes the first, up to the session length (all of them with no limit), one prompt each, and ends with the usual results, as a Weak words review does. Missed forms come back within it and count as prompts, so a form queued last can stay due for the next day.
- **Today** is read from the clock each time Study is drawn, so a Study left open past midnight counts the new day's forms on its next draw.
- **The review** is saved like any other, with no chapters in its selection, so Resume and the end screen name it "Meaning in all chapters". It is not a setup for Start again, and Study's own choices are not changed.
- **Tests:** `src/dailyStudy.test.ts` (due on the day and after, activities apart, never answered never due, set aside never due, forms gone from the vocabulary, next due, most overdue first) and `src/App.daily.test.tsx` (hidden before any schedule, counts over every chapter, a review graded against every chapter, the session length cap, the day turning over at local midnight, Put back). The schedule rules, Choices up to and past 1 week, the tapping activities and the local day across time zones are tested in `src/schedule.test.ts` since S2.

The design as planned:

- **What is scheduled:** each form, separately in each activity it has been answered in, using `s` from S2. A form never answered in an activity is never due there; new words come in through ordinary reviews by chapter. A set-aside form is not due until it is put back.
- **The steps (decision 9):** 1 day after a miss; then 3 days, 1 week, 2 weeks, 4 weeks, 8 weeks and 12 weeks. A form that reaches 12 weeks stays there. The steps are one constant, so they can be tuned later.
- **The schedule:**
  - A wrong first answer, however it was given, sets the run to 0, and the form is due the next day.
  - A right typed answer (Typing or Exact typing) when the form is due, or has no schedule yet, adds 1 to the run and moves the form a step on: due after 3 days at run 1, 1 week at run 2, 2 weeks at run 3, 4 weeks at run 4, 8 weeks at run 5, and 12 weeks from run 6.
  - A right answer by Choices counts for less (decision 7). It moves a form a step on only as far as 1 week (run 2). A form already past that keeps its run and is due again in 1 week. A word that can only be recognised keeps coming back until it is typed.
  - Articles & pronouns, Name the form, Spelling and Accent have no Answer by: they are always answered by tapping. Their right answers count as typed ones do; otherwise they could never pass 1 week.
  - A right answer before the form is due leaves the schedule as it was. Two chapter reviews in one evening, or the right repeat of a form missed earlier in the same review, do not push a word weeks away. A wrong answer always resets the run.
- **On Study:** a Daily Study line at the top, above Start again, with a count for each activity that has forms due ("Daily Study: Meaning 34 · Articles 12"). A tap starts a review of that activity's due forms, most overdue first, up to the session length; the rest stay due. It covers every chapter, whatever Study's chapter choices are, because its purpose is to keep earlier chapters from being forgotten. The activity's Answer by and Direction apply. Every form the activity can use is eligible, for wrong choices, hints and accepted answers; the queue holds only the due forms (`queueEntryIds`). With nothing due, the line says when the next forms are ("8 due tomorrow"). Before any schedule exists, it is hidden.
- **Cost:** one pass over progress in memory when Study opens. No storage beyond S2.
- **Tests:** each schedule rule, Choices up to and past 1 week, and the activities that count as typed; a set-aside form never due; the local day around midnight and across a time-zone change; most overdue first; the session length cap; a due review grades against every chapter.

### Open questions

The first draft's questions were answered on 15 December 2026 (decisions 7–10). Still open:

- **Problem-word threshold:** 6 misses and under half right, to be tuned after some use.

## Listening

Status: added to the plan on 20 December 2026 (decision 13). L1 was built ahead of the order (decision 15), and L2 after S3. Both are built.

| Step | Contents | Storage change |
|---|---|---|
| L1 | **Speaker buttons:** hear the prompt, where that gives nothing away, and the right answer once it is shown | None |
| L2 | **A10 Listening:** an activity that plays a Greek form without showing it, and asks for its meaning | Its own progress keys, as any activity has |

### The voice

- **The device's own Greek voice,** through the browser's speech synthesis (`speechSynthesis`, with `lang` set to `el-GR`). Nothing is downloaded or precached, so it works offline once the voice is on the device. One new module, `src/speech.ts`, is the only one that touches it, as `src/pwaUpdate.ts` is for the service worker.
- **On the phones:** iPhones come with a Greek voice. On Android, Google's speech engine speaks Greek, but it may need its Greek voice data downloaded before it works offline. Both are checked on the devices.
- **No Greek voice:** the speaker buttons are hidden, and Listening is turned off on Study with the reason under it, as a Forms preset an activity cannot use is today. The list of voices can arrive after launch (`voiceschanged`), so it is checked again then.
- **Only after a tap:** iOS speaks only in answer to a tap, so speech always starts from one (a speaker button, or the Start or Next that opened a Listening prompt).
- **Quality:** a device voice can misplace a stress or misread a rare word. Recorded or generated audio would sound better, but at about 11,000 forms, and twice that with the rest of the textbook, it is too much to precache. It stays an option for dictionary forms only, if the device voice proves poor.

### L1: Speaker buttons

Built as described below, in `src/speech.ts` (the only module that touches `speechSynthesis`), `SpeakerButton` and `PromptLine` in `src/components/controls.tsx`, the activity screens, and a Greek voice line in Settings. Details settled while building:

- **Greek only.** A speaker is never shown for English text, and speech uses only a voice whose language is Greek (`el`, `el-GR`, `el_GR`).
- **Which voice:** chosen automatically. A voice on the device comes first, since it works offline (Chrome on a computer also lists "Google Ελληνικά", which needs a connection); then an enhanced or premium one; then el-GR; then the browser's default. Settings names the voice in use ("The speaker buttons read Greek with Melina (el-GR).") or says none was found and how to add one on an iPhone or Android phone.
- **One speaker for one text.** The feedback has its own speaker only when its Greek differs from what the prompt's speaker reads: the article with the form in Articles and Meaning (for adjectives), the answer in Form building and Agreement, the Greek in Meaning English to Greek. In Name the form and Spelling the prompt's speaker serves both.
- **Accent** shows its speaker beside the word once the answer is in, not before.
- **Agreement's prompt** is read as two items, "καινούριος, το μουσείο"; its answer as one phrase.
- **Articles' answer** reads the first reading ("η κυρία" for κυρία, nom. or acc. sg.).
- **Speed and autoplay:** normal speed only, and nothing plays on its own. Both stay open questions below, to settle once the learner has heard the voices on the phones.

- **The right answer:** once the answer is shown, the feedback has a speaker button beside the Greek: the expected answer, in every activity (with its article in Articles and Form building, as the phrase in Agreement). In Meaning, English to Greek, this is the first chance to hear the word.
- **The prompt:** a speaker button beside Greek prompt text, where hearing it gives nothing away:
  - Meaning, Greek to English: yes. English to Greek: no, the prompt is English.
  - Articles & pronouns, Form building, Name the form and Agreement: yes.
  - Spelling: yes. The letters offered for a gap all sound the same, so hearing the word does not give the answer. The word is spoken whole, gap filled.
  - Accent: no, not before answering. Hearing the word gives the stress away.
- **What is spoken:** the Greek as written, a phrase as one phrase. A tap while speaking starts it again; leaving the prompt stops it.
- **Nothing plays on its own** in L1; whether the right answer should play automatically is an open question.
- **Tests:** which activities show a prompt button, Accent never before answering, buttons hidden without a Greek voice, and speech stopped on Next and Pause. The speech module is replaced by a stub, since jsdom has no speech synthesis.
- **On the devices:** on the iPhone 15 and the Pixel 8 Pro, in the browser and the installed app: Settings names a Greek voice, the voice is Greek and clear, it works offline (airplane mode), and on the iPhone, whether it plays with the ring/silent switch on silent.

### L2: Listening (A10)

Built as described below, in `src/listening.ts` (what is spoken, the sound-alike key, the lookup over the whole vocabulary, which forms), `createListeningPrompt` in `src/reviewEngine.ts`, the `listening` activity in `src/localState.ts` and `src/activeReview.ts`, the Meaning screen (`src/components/Review.tsx`), which Listening shares, and `show` in `src/App.tsx`, which plays a prompt from the tap that opens it. No storage format changed. Details settled while building:

- **What is spoken** is the Greek Meaning would show: nouns with their article ("η φίλη", "του φίλου"), since the article is how a case is heard.
- **Sound-alike key** (`soundKey`): ι η υ ει οι υι are one sound, ο ω one, ε αι one; α, ου, αυ and ευ keep their own. An accent on the first letter of a pair, or a diaeresis, splits it (ρολόι is ο then ι). Doubled consonants are said once, except γγ, which is ng. A final ς is σ; capitals and punctuation do not count; words stay apart. The accent is kept. Two forms sound alike when their spoken texts have one key, articles included, so η φίλη sounds like οι φίλοι. On the current vocabulary, 383 of the 8,843 forms Listening can ask sound like a form of another word (πιο "more" and ποιο "who?", για "for" and γεια "hi", ακριβώς "exactly" and ακριβός "expensive").
- **Grading** is Meaning's, Greek to English: every meaning of every vocabulary form with the same key is accepted, listed under Also accepted, and never a wrong choice. Wrong choices come from the review's forms as in Meaning. There is no grammar hint before the answer; the ear has to tell the form.
- **Answer by** applies, with notes of its own; Exact typing is offered too, as Meaning offers it from Greek. Direction is hidden. Progress keys are `hme`, `hle`, `hse` (answered in English), and a right answer by Choices counts for less in Daily Study, as in Meaning.
- **Which forms:** any the Study choices select, Dictionary preset included; forms of one word that sound alike are asked once (καλές, fem. nom. and acc. pl.). Building the lookup over the whole vocabulary, and the pool over every form, take about 80 ms each on a development machine.
- **The screen:** Meaning's, with a 96 px speaker and "What does it mean?" in place of the Greek. After the answer the Greek is shown in its place, and in the feedback with its grammar label; the speaker stays and plays it again. Before the answer nothing on the card is Greek.
- **Playing:** the prompt plays from the tap that opens it: Start, Next (or Enter), Resume, Start again, Practise these, Weak words and Daily Study. A review reopened at launch is not played, since no tap opened it; the speaker plays it.
- **No Greek voice:** the Listening tile is turned off, Study says why under Practise ("Listening is off: this device has no Greek voice to play the words. Settings says how to add one."), and a setup or saved choice with Listening cannot start: Start is off with the same reason, Daily Study's Listening button is off, and Weak words is hidden. Settings' voice line names Listening too. If the voice goes away during a review, the card says the word can't be played.
- **Tests:** `src/listening.test.ts` (the key: merged vowels, accents, doubled consonants and γγ, capitals and punctuation; the lookup across words; one form per sound per word; every sound-alike meaning accepted; no sound-alike wrong choice; a saved prompt restored) and `src/App.listening.test.tsx` (turned off without a voice; played from the Start tap and again from the speaker; no Greek before the answer; a sound-alike meaning accepted; the Greek shown after; Next plays the next form; the `hle` key).
- **On the devices:** that the prompt plays from Start and Next in the Home Screen app on the iPhone (iOS allows speech only from a tap) and in the installed app on the Pixel, and offline.

The design as planned:

- **The prompt:** a large speaker button and no Greek text. The form plays when the prompt appears, from the Start or Next tap that opened it; the button plays it again, as often as wanted.
- **The answer:** its meaning in English, by Choices or Typing, graded as Meaning grades Greek to English. Answer by applies; Direction is hidden, as it can only go one way.
- **Words that sound alike** (principle 4): many forms sound the same (καλή and καλοί; φίλη and φίλοι). Every meaning of every vocabulary form pronounced the same counts, and Choices never offers one of them as a wrong choice. Two spellings are pronounced the same when they match with the sound-alike letters merged (ι η υ ει οι, ο ω, ε αι: the groups Spelling uses) and double consonants made single, with the accent kept, since stress can be heard.
- **After the answer:** the Greek is shown, with its meaning and grammar label, and the speaker button stays.
- **Which forms:** any form the Study choices select, Dictionary preset included. Forms of one word that sound alike are asked once.
- **Progress:** keys start with `h` (hear). Listening joins Daily Study as any activity does, and the Choices rule (decision 7) applies to it.
- **Tests:** the sound-alike match; every sound-alike meaning accepted; no sound-alike form offered as a wrong choice; no Greek text before the answer; turned off without a Greek voice.

### Open questions

- **Speed:** a Slower button beside the speaker, or one speed setting?
- **Playing the right answer automatically** after each answer, as a setting?
- **Dictation:** a second listening activity, hear the Greek and type it. Greek spelling cannot be told from sound alone, so it would forgive sound-alike letters as Meaning's Typing does.
