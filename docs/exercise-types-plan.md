# Exercise types: plan

What is still to build, and the decisions that shaped what is built. How the current activities work is in [behaviour.md](behaviour.md). When a decision is made or changed, update this file in the same commit.

**Built:** Meaning, Articles & pronouns, Form building, Name the form, Spelling, Accent, Agreement and Listening, with Daily Study, Weak words, Problem words and speaker buttons.

**Next:** Numbers and Matching pairs.

## Principles

1. **One exercise per screen.** A prompt asks one question, and an answer gets feedback right away.
2. **Build from the existing data first.** Exercises that need a new hand-written dataset come last.
3. **Reuse the review queue.** An activity decides which forms it can use, how to build a prompt and how to grade it. Everything else is shared.
4. **Never mark a right answer wrong.** Many forms are spelled alike (καλές is both nom. and acc. pl.).
5. **Grade what the exercise tests.** Forgiving sound-alike vowels suits Meaning, but in a form drill it would accept φίλη for φίλοι.

## Still to build

Cost: S = days, M = about a week, L = more.

### From existing data

| Exercise | What the learner does | Cost |
|---|---|---|
| **Numbers** | Digits ↔ words, including built numbers (347 → τριακόσια σαράντα επτά), and agreement with a noun (3 + γυναίκα → τρεις γυναίκες). Prices for the `money` tag and times for `telling-time`. Needs a number composer. | M |
| **Matching pairs** | 5 Greek and 5 English tiles → tap to pair them. A quick warm-up for a chapter. The first screen with more than one form. | M |
| **Table** (later) | A noun declension or a verb tense with some cells blank → fill them in. | L |

One screen of Matching or Table is one queue item, but each pair or cell is graded and recorded against its own form.

### Needs new content

| Exercise | What it needs | Cost |
|---|---|---|
| **Fill the gap** | A `sentences.csv`: a sentence with one gap, the answers, the form IDs it practises, a chapter and a short explanation. Workbook pages are the natural source. A sentence's progress gets its own ID, `sentence:<id>`. | L (content), M (app) |
| **Word order** | The same sentences as shuffled tiles. | S, after Fill the gap |
| **Opposites** | Pairs. The `opposites` tag marks words, not pairs. | S |
| **Replies** | Pairs of a prompt and its reply, for greetings and polite phrases. | S–M |

### Left out for now

- **Speaking or pronunciation scoring:** speech recognition needs a network on most phones, and its Greek results are unreliable.
- **Free sentence translation:** there is no fair way to grade it offline.
- **Recorded audio:** too much to store for every form. It stays an option for dictionary forms if the device voices prove poor.

## Adding an activity

1. Write its module (`src/<activity>.ts`, no React, DOM or storage): which forms it can use, and which answers are right.
2. Add it to `Activity`, `ACTIVITIES` and the progress key codes in `src/localState.ts`. Existing keys never change, so stored progress stays valid.
3. In `src/reviewEngine.ts`, build its prompt and restore a saved one.
4. In `src/activeReview.ts`, add it to `activityEntries` and `sessionOptions`.
5. Add its labels, tile and note in `src/components/types.ts`, its message for "nothing to practise" in `src/components/Study.tsx`, and its screen in `src/App.tsx`.
6. Describe its rules in [behaviour.md](behaviour.md).

## Decisions

Made by the learner in December 2026:

- **Priorities:** vocabulary, declining words, articles and pronouns, spelling, then accents.
- **Fill the gap and Word order** wait until there is workbook material to add.
- **Pronouns** are optional in Form building.
- **Agreement** pairs any adjective with any noun, odd phrases included.
- **Daily Study** comes back after 1, 3 and 7 days, then 2, 4, 8 and 12 weeks. A right answer by Choices counts for less than a typed one, and goes no further than 1 week.
- **Problem words** can be set aside by hand.
- **Speaker buttons** read Greek only, never English.

## Open questions

- **Problem words:** are 6 misses and under half right the right thresholds? To be tuned after some use.
- **Speech speed:** a Slower button beside the speaker, or one speed setting?
- **Autoplay:** should the right answer play after each answer, as a setting?
- **Dictation:** hear the Greek and type it? It would have to forgive sound-alike letters, since sound alone does not give the spelling.
