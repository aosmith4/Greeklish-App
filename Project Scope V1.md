# Greek Learning App — Project Scope

## 1. Purpose

This is a personal, lightweight Greek-learning companion for use alongside in-person lessons, a textbook, and workbook exercises. It concentrates on vocabulary and phrases first, with grammar exercises introduced after the vocabulary-review foundation is proven.

Version 1 is a public, mobile-first Progressive Web App (PWA) hosted on GitHub Pages. It is designed primarily for portrait use on an iPhone 15 and Google Pixel 8 Pro, and works offline after its first successful load.

## 2. Version 1 Goals and Boundaries

### Goals

- Practice the exact vocabulary forms supplied in `Greek Vocab.csv`.
- Let the learner review a focused combination of textbook chapters and word types.
- Support multiple-choice, forgiving typed, and exact typed review.
- Adapt review frequency after mistakes while retaining broad coverage of the selected material.
- Store progress locally and show useful strengths/weaknesses statistics.
- Remain usable without a network connection after the initial load.

### Out of Scope

- User accounts, sign-in, cloud sync, social features, or analytics.
- Grammar sentence-completion exercises.
- A custom in-app Greek keyboard.
- Final visual-polish work beyond a clear, functional mobile wireframe.

## 3. Content Model

### Vocabulary Source

`Greek Vocab.csv` is the canonical Version 1 content source. Its chapter, type, and category values generate filter options dynamically, so newly deployed rows become available without changing the app code.

Each row is a **vocabulary entry**: one exact Greek form and its expected English form, with grammatical metadata. Version 1 tests `Greek_Form` as the Greek answer target and `English_Form` as the English answer target.

`Greek_Lemma`, `Article`, `Pronoun`, `Form_Label`, and `Category` are retained as learning context and for future exercise types. In Version 1, an article or pronoun is not required in the typed Greek answer.

### Content Updates

- The app checks for a newer CSV at launch and on refresh when online.
- New rows become immediately available for selection after a successful refresh.
- Existing local progress is retained for unchanged entries, identified from a stable combination of their CSV fields.
- A restored review queue is not unexpectedly rebuilt by a content refresh; newly added content is included when the learner changes selection or begins the next cycle.
- If offline or if an updated CSV is invalid, the app continues with the last successfully cached vocabulary and shows a non-blocking status in Settings.
- The current source vocabulary uses `numbers` as the word type. `Numbers` is intentionally a selectable chapter.

## 4. User Experience

### Design Direction

- Mobile-first, touchscreen-friendly interface with a restrained, Apple-like visual character.
- Slim top bar containing **Exercises** and **Settings** menus.
- One clear active exercise per screen; the prompt, answer control, feedback, and next action are the focus.
- Portrait orientation is the Version 1 priority.
- Light and dark appearance modes are included. Dusty Blue and Warm Sand palette refinements are deferred until after the functional wireframe.

### Exercise Selection

The learner can select one or more chapters and one or more word types at the same time. The eligible review pool is the intersection of selected filters; an unselected dimension does not constrain the pool.

The learner can also choose:

- **Challenge level:** Multiple Choice, Loose Answer, or Strict Answer.
- **Starting language:** English, Greek, or Random.

In Random mode, prompt direction is chosen for each question with an approximately even English-to-Greek and Greek-to-English distribution. The app avoids more than two consecutive prompts in the same direction and clearly states the required answer language.

### Challenge Levels

#### Multiple Choice

- Present one correct answer and two distinct incorrect answers.
- Draw distractors from the current eligible pool, preferring the same word type where possible.
- Never include the correct answer or duplicate choices.

#### Loose Answer

- Present a normal text field and a clear answer-language label.
- Ignore case, leading/trailing whitespace, harmless spacing, and minor punctuation differences.
- For Greek answers, also ignore accents/diacritics and treat these same-sound groups as equivalent: `ι / η / υ / ει / οι / υι`, `ο / ω`, and `ε / αι`.
- Greek loose matching does not allow changed consonants, word order, or word count.
- For English answers, allow one small typo when the expected answer contains five or more letters; do not accept synonyms or different wording.

#### Strict Answer

- Require the expected spelling and accents exactly.
- Accept upper- or lower-case forms.

### Device Keyboard

Version 1 relies on the device’s native keyboard. The app marks Greek answer fields as Greek as a best-effort browser hint and displays a short first-use keyboard-switch hint. Automatic English/Greek keyboard switching is not a cross-browser requirement.

## 5. Review Session and Progress

- Sessions have no question limit.
- Eligible entries are randomized into a review queue.
- Once every eligible entry has appeared, the app begins another randomized cycle using the same selection.
- A missed entry returns after 4–6 other prompts. Repeated misses increase its repeat frequency while the app continues to cover the selected pool.
- A wrong answer reveals the expected answer immediately, counts as one incorrect first attempt, and is scheduled for review.
- Session selection, challenge level, prompt direction preference, and review queue are restored locally after closing or refreshing the app.

### Statistics

Statistics are device-local and calculate **first-attempt accuracy**: correct first attempts divided by answered prompts.

The Statistics view includes overall, per-chapter, per-word-type, and per-challenge-level accuracy, each with its answered-prompt count. A category is shown as having insufficient data until it has at least 10 answered prompts.

The Reset action requires confirmation and removes only performance history. It preserves settings, current exercise selection, and the saved review queue.

## 6. Privacy, Hosting, and Offline Behavior

- Deploy as a public, no-sign-in GitHub Pages site.
- Store vocabulary cache, settings, session state, and progress on the learner’s device only.
- Cache the app shell and successfully loaded vocabulary to support offline use after first load.
- When a newer application version is available, show an **Update ready** action and apply it between prompts; never interrupt a typed answer or active question with a forced reload.

## 7. Development Phases

### Phase 1 — Foundation and Data

- Establish the static PWA project and GitHub Pages deployment.
- Load, validate, and cache the CSV.
- Generate chapter/type filters from the source data.
- Define stable vocabulary-entry identifiers and local progress storage.

### Phase 2 — Functional Review Wireframe

- Build the portrait mobile layout with Exercises and Settings menus.
- Implement combined filters, challenge-level selection, and English/Greek/random prompt direction.
- Implement multiple choice and typed-answer interactions.
- Implement strict and loose matching rules.

### Phase 3 — Adaptive Learning and Persistence

- Implement randomized review queues and missed-item reintroduction.
- Persist and restore sessions, selections, settings, and progress.
- Build statistics and confirmed progress reset.
- Implement robust CSV-refresh fallback behavior.

### Phase 4 — PWA Quality and Release

- Add installability, offline cache behavior, and update-ready handling.
- Test on the iPhone 15 and Pixel 8 Pro.
- Refine the visual design, accessibility, and touch interactions after the wireframe is validated.

### Phase 5 — Grammar Exercises (Version 2)

- Add a CSV-backed **form construction** exercise: present a lemma and form label, then require the complete Greek expression assembled from its article or pronoun plus `Greek_Form` (for example, `Mr — Accusative Singular` → `τον κύριο`).
- Later add sentence-completion grammar exercises from a separate curated dataset containing prompts, blanks, accepted answers, explanations, and chapter links.

## 8. Test Plan

### Automated Tests

- CSV parsing and validation, including missing required fields, duplicate stable identifiers, and unknown types/chapters.
- Filter generation and combined chapter/type selection.
- Prompt-direction balancing and anti-streaking.
- Multiple-choice distractor uniqueness and same-type preference.
- Strict and loose answer matching, including Greek sound-equivalent groups, accents, case, punctuation, and English typo tolerance.
- Queue randomization, missed-item delay, increased repeat frequency, and complete-cycle behavior.
- Progress persistence, reset scope, unchanged-entry retention, and new-row creation after a CSV update.

### Manual Device Tests

- Current Safari on the iPhone 15 and current Chrome on the Google Pixel 8 Pro.
- Portrait layout, touch targets, menus, typing, keyboard-language guidance, and feedback flow.
- Light/dark modes and contrast.
- First load, PWA installation, offline reload, offline study, reconnect, CSV refresh, and application update-ready flow.

## 9. Verification Plan

Version 1 is ready to release when all of the following are true:

- A learner can select combined chapters and types and complete a review session in all three challenge levels.
- Every selected vocabulary row can be presented in both valid directions where applicable.
- Strict and loose matching follow the documented rules.
- Missed entries reappear after 4–6 intervening prompts and progress statistics reflect first attempts correctly.
- Closing, reopening, or refreshing restores the active session without losing local progress.
- A new valid CSV makes added rows selectable on the next launch/refresh while retaining progress for unchanged rows.
- Offline use works after first successful load, and a malformed/unavailable update does not block study.
- The core flows pass on both physical target devices in their supported browsers.

## 10. QA Plan

- Review every deployment against the verification plan before release.
- Test both a fresh install and an existing device with saved progress.
- Test empty and narrow filter combinations, a single eligible entry, chapter-only filters, type-only filters, and combined filters.
- Exercise all challenge levels in both language directions and Random mode.
- Check long phrases, punctuation, accents, final sigma, and the accepted Greek same-sound spellings.
- Check accidental taps, back/refresh behavior, interrupted sessions, offline mode, and repeated updates.
- Maintain a short regression checklist for each future CSV release and application release.

## 11. Future Considerations

- Refined Dusty Blue and Warm Sand palette options after the wireframe is established.
- Richer grammar content and sentence-completion datasets.
- Cloud sync only if a future need for cross-device progress outweighs the added account and privacy complexity.
