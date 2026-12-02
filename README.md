# Greek Learning App

Phase 1.1 establishes a mobile-first static PWA shell for GitHub Pages. Vocabulary and review functionality are intentionally not implemented yet.

## Commands

```sh
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

## Manual verification

1. Run `npm run dev`, open the reported local URL, and use a narrow viewport. Confirm the placeholder appears and follows the operating system light/dark preference.
2. Run `npm run build` then `npm run preview`. Confirm the same shell loads from the preview URL.
3. In GitHub, configure **Settings → Pages** to deploy from **GitHub Actions**. The included workflow deploys `dist` whenever `main` is pushed. The built site expects the `/Greeklish-App/` repository path.
4. Open the deployed site once while online. Then use the browser’s install option (where available), or reload after disconnecting. The previously loaded shell should remain available offline.
