# How the app behaves

The rules that are easy to break because the code alone does not say why they are there. Terms are defined in [CONTEXT.md](../CONTEXT.md); hints and accepted answers are in [vocabulary-model.md](vocabulary-model.md). When a change alters a rule here, update this file in the same commit.

## Reviews

- **Length:** 10, 20 (the default) or 50 prompts, or no limit, capped at the forms the review can use. A missed form that comes back counts as a prompt.
- **Missed forms** return after 4–6 other prompts, and sooner after each further miss.
- **Leaving:** Pause, or a reload, keeps the review: the same prompt, choices, queue and feedback. It ends only when it is finished, ended with End review, or replaced by a new one.
- **Restoring:** a saved review reopens at launch, or from Resume on Study. It carries its own choices, so changing Study's settings does not affect it. It is dropped if any of its forms has left the vocabulary. New vocabulary never enters a saved review.
- **Typed text is never saved,** so a reload loses an unsent answer, and feedback shown after a reload has only the expected answer.
- **Practise these again**, **Weak words**, **Problem words** and **Daily Study** queue only some forms. The forms they are picked from (the chosen ones or, for Problem words and Daily Study, every chapter's) still decide wrong choices, hints and accepted answers, so grading is the same as in an ordinary review.
- **Count as correct** changes a wrong answer to right first time: the count, the schedule and the queued repeat are put as a right answer would have left them. It is offered only until the next prompt or a reload.
- **Start again** offers the last three setups started from Study, other than the current one, two at most.

## Activities

Each activity keeps its own Forms preset and Answer by. In Articles & pronouns, Name the form, Spelling and Accent, forms of one word that are spelled alike are asked once; in Listening, forms that sound alike.

| Activity | Asks | Rules |
|---|---|---|
| **Meaning** | A form's meaning in the other language | Wrong choices come from other words, those of the same type and grammar first. |
| **Listening** | The meaning, in English, of a form that is heard | Every meaning of every form that sounds the same is right. Off without a Greek voice. |
| **Articles & pronouns** | The article of a noun form, or the pronoun of a verb form | Every article that fits the spelling is right (η and την for γυναίκα). The buttons keep their places for the whole review. No vocatives. |
| **Form building** | A form, from the dictionary form and a grammar label | Nouns need their article; a verb's pronoun and an adjective's article are optional. Wrong choices are other forms of the same word. Dictionary preset off. |
| **Name the form** | The grammar of a form | Every reading of the spelling is right (καλές is nominative, accusative and vocative). Dictionary preset off. |
| **Agreement** | Article + adjective + noun in a case and number | Any adjective goes with any noun, odd phrases included. Progress counts for the adjective form. No vocatives. |
| **Spelling** | The letters of one vowel sound: ι η υ ει οι, ο ω, or ε αι | A gap is used only when exactly one option is right. |
| **Accent** | The stressed syllable | A word is asked only when exactly one syllable is right. Syllables are split as written (καρ·δι·ά). |

## Grading

- **Never mark a right answer wrong.** Where the prompt allows more than one answer, all of them are accepted and none is offered as a wrong choice.
- Capitals, punctuation and extra spaces never count.

| | Typing | Exact typing |
|---|---|---|
| Meaning, answered in Greek | Forgives accents, final ς and sound-alike vowels (ι η υ ει οι υι, ο ω, ε αι) | Every letter and accent counts |
| Meaning and Listening, answered in English | Forgives one typo in a single word of five letters or more | Every letter counts |
| Form building, Agreement | Forgives accents and final ς, but not sound-alike vowels, because the ending is what is tested | Every letter and accent counts |

## Scheduling and weak forms

Everything here is kept per form and per activity, because a word's meaning can be known while its forms are not.

- **Daily Study:** a form is due 1 day after a miss, then after 3 days and 1, 2, 4, 8 and 12 weeks as right answers follow (`src/schedule.ts`).
  - A right answer before the due day changes nothing. A wrong one always starts again.
  - A right answer by Choices takes a form no further than 1 week. Activities answered by tapping count as typed.
  - Days follow the device's clock and time zone.
  - A form never answered in an activity is never due there; new words come in through ordinary reviews.
- **Weak words** are the chosen forms missed at least once, ranked by (right + 1) ÷ (answered + 2), so one early miss does not outrank a form that is missed often.
- **Problem words** were missed at least 6 times and are right less than half the time. **Set aside** takes one out of that activity's queues.
- **Statistics** count first attempts. Below 10 answers a group shows its counts, not a percentage. Forms no longer in the vocabulary are left out. The breakdowns by challenge level and direction count Meaning only.
- **Reset progress** deletes answer counts and schedules only. Settings, the saved review and the set-aside list stay.

## Storage

- **IndexedDB** (`greek-learning-app`) holds progress, the saved review, the set-aside list and the vocabulary copy. `localStorage` would run out of room (about 2.5 million characters in Safari) as the vocabulary grows. **Settings** stay in `localStorage`, because they are read before the first render.
- **One record per form:** `{ c, s }`, where `c` holds [answered, right first time] for each activity, answer mode and direction, and `s` holds [run, due day] for each activity. The keys are described in `src/localState.ts`.
- **An answer and the review that shows it are saved in one transaction,** so after a crash both are there or neither. The answer is added to the record as stored, so two open tabs do not overwrite each other.
- **Feedback never waits for storage.** The app works from memory and queues the writes.
- **A failed write** reopens the database and is tried once more, because Safari can close it while the app is in the background. If that fails too, a warning shows and the answer is saved with the next one.
- **If the database cannot be opened or read,** reviews still work, the app says that answers are not saved, and nothing stored is overwritten.

## Vocabulary and offline use

- Every launch fetches the three vocabulary files. A valid set replaces the saved copy; a failed or invalid one never does. There is no refresh while the app is open.
- The fetch adds `?network=1` so that it skips the service worker's copy. An edited word therefore arrives at the next launch without an app update. The service worker's copy is used only offline with nothing saved.
- Progress belongs to a form's ID, not its spelling, so corrections keep it. Removing a word or form removes its progress.
- The service worker caches the whole app, and any address under `/Greeklish-App/` opens it offline.

## App updates

- A new version installs in the background and waits. It is applied only by **Update now** or at the next launch, before the first render: never while the app is on screen, so a review is never interrupted.
- Only the tab that applies the update reloads.
- The app looks for updates at launch, when it returns to the foreground, and every 45 minutes.
- At launch it waits at most 1.5 seconds for the update, then starts anyway and shows the banner. A 30-second guard stops one reload from causing another.

`src/pwaUpdate.ts` is the only module that touches the service worker, `src/database.ts` the only one that touches IndexedDB, and `src/speech.ts` the only one that touches speech.

## Phones

- **iPhone status bar:** the header is opaque, full width and sticky, because iOS 26 and later blurs the top of a Home Screen app that has no such bar.
- **iPhone keyboard:** iOS covers the page instead of shrinking it, so the action bar is raised by the keyboard's height (`src/keyboardInset.ts`).
- **Typing:** the answer field stays focused through the feedback, so the keyboard stays up between prompts.
- **Next** ignores taps for its first 350 ms, so a double tap on Submit answer does not skip the feedback.
- **Speech:** iOS speaks only in answer to a tap, so a Listening prompt plays from the tap that opens it, and a review reopened at launch waits for a tap on the speaker. A voice that works offline is preferred.
