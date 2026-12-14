---
name: add-vocab
description: Add Greek vocabulary to the app from photos of the textbook or from typed words and phrases. Use when the learner shares pictures of a vocabulary section, names a chapter to add, or lists words or phrases to add.
---

# Add vocabulary

Turns photos of the book's vocabulary sections, or typed words and phrases, into rows in `public/vocab/` and saves them to a branch. Read `docs/vocabulary-model.md` first: it defines every column, paradigm and convention used here.

## Rules

- **Never commit photos or page scans.** The repository is public. Only the extracted word rows are saved.
- **Every word gets its complete table up front**, whatever subset the book shows. If the book introduces only the present tense, generate every tense in the verb paradigm. If it shows only μου, the word is εγώ with all its forms. The validator rejects incomplete words.
- **Numbers go in the `numbers` chapter**, even when the book introduces them inside another chapter.
- A word belongs to one chapter. If it already exists in `words.csv`, do not add it again; tell the learner which chapter has it.
- Never change an existing `id`. Correcting a spelling or translation keeps the id, so progress is kept.
- Do not edit the paradigms in `src/vocab/grammar.ts` to make a word fit. If a word needs a new paradigm, stop and ask.

## Steps

1. **Identify the chapter.** Use the chapter the learner names. For a book chapter not yet in `chapters.csv`, add it with its number and the title printed in the book (ask if it is not visible). Words learned outside the book go in the chapter the learner names, or with no chapter and tags.

2. **Read the page.** Layouts vary: usually Greek and English in two columns, with the nominative singular, but not always. For each entry work out:
   - `greek`: the dictionary form (nominative singular; masculine nominative singular for adjectives; present 1st person singular for verbs; neuter for declinable numbers), lowercase, with the accent as printed.
   - `english`, and `english_note` when two words would otherwise share the same English (male / female; formal word / everyday word). This includes words already in other chapters: `npm run check-vocab` rejects two words that read the same in English.
   - `pos`, and for nouns `gender` from the article (ο m, η f, το n).
   - `paradigm` when the default for the part of speech does not fit (see the doc).
   - `tags` for situations or themes, when obvious or asked for. Reuse the tags already in `words.csv` where they fit, so a theme links across chapters: questions, greetings, polite-phrases, telling-time, time, frequency, money, shopping, position, family, food tags and the like. Make a new tag only for a theme no existing tag covers.

3. **Show the learner a table to approve** before generating forms: Greek, English, part of speech, gender, chapter, tags, and a flags column. Flag anything uncertain, for example:
   - gender not visible on the page;
   - feminine nouns in -ος (η οδός), neuter nouns in -μα, nouns whose accent moves in the genitive (άνθρωπος → ανθρώπου);
   - irregular past or future stems (έρχομαι, τρώω, λέω);
   - words that could be read as more than one part of speech;
   - entries that are phrases rather than single words (use `expression`).

   Apply the learner's corrections. Do not continue until they approve.

4. **Generate the forms** in `forms.csv`, one row per slot of the word's paradigm, with:
   - correct accents (one per word of more than one syllable; none on monosyllables except ή, πού, πώς);
   - `alt` for common accepted alternatives (είστε for είσαστε, ήμουνα for ήμουν);
   - English following the doc's convention: nominative and accusative without an article, genitive with "of the", vocative with "!", verbs with their subject ("I will speak").

   Never put articles or subject pronouns in `greek`; the app derives them. Prepositions joined with the article (στον) are the exception, as described in the doc.

5. **Assign ids.** Transliterate the Greek to a lowercase Latin slug, without accents: φίλος → filos, χωριό → chorio, ου → ou, αυ/ευ → af/ef before θ κ ξ π σ τ φ χ ψ and at the end, otherwise av/ev (αυτός → aftos, αύριο → avrio). Spaces become hyphens. On a clash with an existing id, append the part of speech (`-noun`, `-verb`).

6. **Validate.** Run `npm run check-vocab`. Fix every problem it reports and run it again until it passes. If a fix needs the learner's judgment, ask.

7. **Save.** Commit `public/vocab/` on the working branch with a message naming the chapter and the number of words added, and push. Tell the learner what was added, anything flagged that they should check with their teacher, and that the app picks up the new words on its next launch after the branch is merged.
