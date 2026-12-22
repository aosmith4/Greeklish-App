# Greek Learning App

A phone-first web app for practising the vocabulary of my Greek lessons, textbook and workbook.

**Open it:** <https://aosmith4.github.io/Greeklish-App/>

It installs to the Home Screen and works offline after the first load. There is no account: progress and settings stay on the device, and nothing is sent to a server.

## What it does

Choose an activity, chapters, word types or tags, and which forms of each word to practise.

| Activity | Example |
|---|---|
| Meaning | φίλος → friend |
| Listening | hear a form → friend |
| Articles & pronouns | φίλους → τους |
| Form building | φίλος, acc. pl. → τους φίλους |
| Name the form | φίλους → acc. pl. |
| Agreement | καλός + φίλος → ο καλός φίλος |
| Spelling | φ_λος → ί |
| Accent | φι·λος → φί·λος |

- **Answers** are by choices, typing or exact typing. Spelling, Accent, Articles & pronouns and Name the form are answered by tapping.
- **Daily Study** brings each form back days or weeks later, sooner if it was missed. **Weak words** practises the forms missed most.
- **Statistics** shows accuracy by chapter, word and activity, and lists problem words.
- **Speaker buttons** read Greek aloud with the device's own Greek voice.

## Develop

Needs Node.js 22.22.2 or later (24.15 or later on Node 24).

```sh
npm ci
npm run dev          # local server
npm test             # unit and component tests
npm run lint
npm run typecheck
npm run check-vocab  # validate public/vocab/*.csv
npm run build        # typecheck, then build to dist/
npm run preview      # serve dist/
npm run icons        # redraw the PNG icons from public/*.svg (needs Playwright)
```

The browser checks (`npm run e2e:offline`, `npm run e2e:update`) and the phone checklist are in [docs/testing.md](docs/testing.md).

Built with React, TypeScript and Vite, with a service worker from `vite-plugin-pwa`.

The `overrides` entry in `package.json` gives that plugin's `workbox-build` a newer `glob` than it asks for, because the older one has known security flaws. Remove it once `workbox-build` asks for `glob` 14.0.6 or later itself.

## Add vocabulary

The words are in `public/vocab/`. In a Claude Code session, run `/add-vocab` with photos of a vocabulary page or a typed list. The format and rules are in [docs/vocabulary-model.md](docs/vocabulary-model.md).

## Deploy

A push to `main` builds the site and deploys it to GitHub Pages (`.github/workflows/deploy.yml`). `main` accepts changes only through a pull request whose `test` check passes (`.github/workflows/test.yml`).

The site must be served from `/Greeklish-App/`: the path is set in `vite.config.ts` and `public/manifest.webmanifest`.

## Documentation

- [docs/behaviour.md](docs/behaviour.md): rules that are easy to break, such as grading, scheduling, storage, offline use and updates
- [docs/vocabulary-model.md](docs/vocabulary-model.md): the vocabulary files, paradigms, hints and accepted answers
- [docs/exercise-types-plan.md](docs/exercise-types-plan.md): exercises still to build, and the decisions behind the current ones
- [docs/testing.md](docs/testing.md): browser checks, phone checklist and known issues
- [CONTEXT.md](CONTEXT.md): what each term means
- [Project Scope V1.md](Project%20Scope%20V1.md): purpose and limits of the project
