# Greek Learning App

The vocabulary-review context for a personal, offline-first companion to Greek lessons, a textbook, and a workbook. It defines the learning content and review concepts independently of the eventual interface and implementation.

## Learning content

**Vocabulary entry**:
One source CSV row representing an exact Greek form and its expected English form, with its grammatical metadata.
_Avoid_: word, card

**Lemma**:
The base Greek word that groups related vocabulary entries; it is not the answer target in Version 1.
_Avoid_: answer, form

**Exact form**:
The particular inflected or contextual Greek expression named by a vocabulary entry’s `Greek_Form` and `Form_Label`.
_Avoid_: lemma, base word

**Answer form**:
The `Greek_Form` field that is the Version 1 Greek answer target. An associated article or pronoun provides future grammar context but is not part of this answer.
_Avoid_: complete phrase, lemma

**Form construction exercise**:
The Form building activity: it presents a lemma and form label and requires the complete Greek expression assembled from its article (required for nouns) or pronoun (optional for verbs) and `Greek_Form`.
_Avoid_: vocabulary recall, sentence-completion exercise

**Sentence-completion exercise**:
A future grammar exercise based on a separately curated dataset of prompts, blanks, accepted answers, explanations, and chapter links.
_Avoid_: form construction exercise

**Chapter**:
A source-defined lesson grouping used to filter vocabulary entries for review.
_Avoid_: category

**Word type**:
A source-defined lexical label, such as noun, verb, or expression, used to filter vocabulary entries for review.
_Avoid_: category

## Review

**Exercise selection**:
The combined set of one or more chapters and word types that determines the eligible vocabulary entries for a review session.
_Avoid_: deck, course

**Activity**:
What a review practises with the chosen forms: Meaning (recall of the form in the other language), Articles & pronouns (the article of a noun form, or the subject pronoun of a verb form), Form building (a form given from its word's dictionary form and a grammar label), Name the form (the grammar of a shown form), Spelling (the letters of one vowel sound in a shown form), Accent (the stressed syllable of a shown form), Agreement (an article, adjective and noun phrase in a given case and number) or Listening (the meaning of a form that is heard, not shown). Chosen first, under Practise at the top of Study; each activity keeps its own forms preset and challenge level.
_Avoid_: mode, game

**Speaker button**:
A button beside Greek text in a review that reads it aloud with the device's Greek voice, on a tap only. Shown beside a Greek prompt where hearing it gives nothing away (not in Accent before the answer), and beside the Greek answer in the feedback. Hidden when the device has no Greek voice.
_Avoid_: audio, sound button

**Sound-alike forms**:
Forms whose spoken Greek (nouns with their article) sounds the same: the same letters once the sound-alike vowels are merged and doubled consonants made single, with the accent in the same place. In Listening every meaning of a sound-alike form is right.
_Avoid_: homophone, rhyme

**Challenge level**:
The answer format for a review prompt: Multiple Choice, Loose Answer, or Strict Answer.
_Avoid_: difficulty

**Prompt direction**:
The language-to-language direction of a review prompt. In Random mode it is selected for each prompt with an approximately even English-to-Greek and Greek-to-English distribution.
_Avoid_: interface language

**Spelling gap**:
One vowel sound left out of a shown form in the Spelling activity, filled by tapping one of its spellings (ι η υ ει οι, ο ω, or ε αι). A gap is used only when no other spelling gives a right answer for the shown meaning and grammar label.
_Avoid_: blank, missing letter

**Loose answer**:
An answer judged with case, accent, formatting, and selected Greek sound-alike spelling differences normalized.
_Avoid_: strict answer

**Phonetic-equivalent spelling**:
A Greek spelling difference accepted in a loose answer because it belongs to a configured same-sound vowel group, without changing consonants, word order, or word count.
_Avoid_: misspelling

**Distractor**:
A distinct incorrect answer option in a multiple-choice prompt. In Meaning it is drawn from other words among the eligible vocabulary entries, preferably of the same word type and grammar label; forms of the prompt's own word are used only when nothing else is left.
_Avoid_: wrong question

**First-attempt accuracy**:
The proportion of answered prompts that receive a correct initial response; a prompt answered incorrectly is counted once before its answer is revealed.
_Avoid_: attempt accuracy

**Review queue**:
The persisted ordered set of upcoming eligible vocabulary entries, including reintroduced missed entries. A review of the forms missed in another review queues only those, while that review's eligible entries still decide wrong choices, hints and accepted answers.
_Avoid_: session history

**Daily Study**:
A review of the forms due today in one activity, from every chapter, most overdue first, up to the session length. A form is due in an activity once it has been answered there and its next review day, set by its run of right answers, has come.
_Avoid_: due today, flashcards, spaced repetition deck

**Weak words**:
The forms of the current exercise selection missed at least once in the chosen activity, ranked worst first by first-attempt accuracy with an allowance for few answers. Study offers a review of the worst of them, one prompt each, up to the session length.
_Avoid_: mistakes, hard words

**Problem word**:
A form missed at least 6 times in an activity, with fewer than half its first answers there right. Listed in Statistics per activity, where it can be practised or set aside.
_Avoid_: weak word, leech

**Set-aside form**:
A form the learner has taken out of one activity's review queues by hand, from Problem words. It still decides wrong choices, hints and accepted answers, and can be put back. Reset progress keeps it set aside.
_Avoid_: suspended, hidden, deleted

**Session length**:
How many prompts a review has before it ends with its results: 10, 20, 50 or no limit, capped at the forms the review can use. Missed entries that come back count as prompts.
_Avoid_: deck size, goal

**Content refresh**:
The launch-time update of the locally available vocabulary catalog from a newer deployed CSV. It makes added vocabulary immediately selectable without changing an already restored review queue.
_Avoid_: account sync

**Saved vocabulary**:
The most recent successfully loaded vocabulary catalog retained locally for offline review or when an updated CSV cannot be used.
_Avoid_: backup, cloud copy

**Progress reset**:
A confirmed deletion of performance history only; it retains the learner’s exercise selection, review queue, challenge level, set-aside forms, and appearance settings.
_Avoid_: factory reset

**Progress record**:
Device-local performance history associated with a vocabulary entry and retained when an unchanged entry appears in a later CSV update.
_Avoid_: account, cloud profile

**Per-word rollup**:
A word's first-attempt accuracy in each activity, over all its forms, in Statistics: φίλος, Meaning 93% · Form building 32%.
_Avoid_: word score
