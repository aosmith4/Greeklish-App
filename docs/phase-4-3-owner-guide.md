# Phase 4.3 owner guide: test origin, previews and remote debugging

Companion to [PHASE-4-DEVICE-TEST.md](../PHASE-4-DEVICE-TEST.md) (the checklist you fill in) and [PHASE-4-DEFECTS.md](../PHASE-4-DEFECTS.md) (the triage table Claude fills in during Step 2).

Commands are written for a Linux/macOS shell run from the repository root after `npm ci`. Each one is marked **tested** (run here by `npm run e2e:kit` or by hand, see the last section) or **untestable here** (needs your GitHub account, your phone or a Mac).

## 1. The throwaway test origin

> **No terminal?** Use [phase-4-3-upload-guide.md](phase-4-3-upload-guide.md) instead of sections 1.1 to 1.4 below: it uploads pre-built zip folders (`t0` to `t5`, `u1` to `u5`) through the GitHub web page, and the test origin is `https://aosmith4-test.github.io/Greeklish-App/`. Sections 3 onward (remote debugging, snippets, recording results) still apply.

Production (`https://aosmith4.github.io/Greeklish-App/`) must never receive a bad CSV or a fake version bump, so the update and refresh tests use a second site.

- A separate **throwaway GitHub repository also named `Greeklish-App`**, so the `/Greeklish-App/` base path still works. A repository name is unique per account, so it has to live under a **different GitHub account or organization** than production. Its origin is `https://<TEST_OWNER>.github.io`, which is a different origin from production: separate storage, separate service worker, separate install (both can sit on your Home Screen at once).
- Pages serves from the `gh-pages` branch (not from Actions), so the repository only ever contains built files.
- A free account needs the repository to be **public**. It holds only the app build and the vocabulary CSV that is already public.
- On both phones, tell the two installs apart by Settings > App version: the test origin always shows a label such as `(t1)`; production shows none. On iPhone, rename the test Home Screen icon in the Add to Home Screen dialog (for example "GL TEST").

### 1.1 One-time setup (untestable here: needs the second account)

```bash
export TEST_OWNER=<throwaway-account-or-org>
export REMOTE="https://github.com/$TEST_OWNER/Greeklish-App.git"
gh auth status                       # must show a login that can create repos under $TEST_OWNER (gh auth switch / gh auth login)
gh repo create "$TEST_OWNER/Greeklish-App" --public --description "Throwaway test origin for Greeklish-App device tests"
git config --global user.name >/dev/null && git config --global user.email >/dev/null || echo "set git user.name and user.email first"
mkdir -p .test-deploy && git -C .test-deploy clone "$REMOTE" repo
git -C .test-deploy/repo checkout -b gh-pages
```

(`.test-deploy/` is git-ignored. The clone warns that the repository is empty; that is expected.)

Enable Pages after the first deploy in 1.3 has pushed `gh-pages` (untestable here):

```bash
gh api -X POST "repos/$TEST_OWNER/Greeklish-App/pages" -f "source[branch]=gh-pages" -f "source[path]=/"
gh api "repos/$TEST_OWNER/Greeklish-App/pages" --jq .html_url      # expect https://<TEST_OWNER>.github.io/Greeklish-App/
```

If `gh` says the API call failed, do the same in the browser: the test repo's **Settings > Pages > Build and deployment > Source: Deploy from a branch > gh-pages / (root)**.

### 1.2 Build a labelled site (tested)

```bash
scripts/build-test-deploy.sh <label> [vocab-dir]
```

Builds the **working tree** (or `SOURCE_REF=<git ref>`) in a temporary copy with `VITE_BUILD_LABEL=<label>` and an optional replacement vocabulary folder (`chapters.csv`, `words.csv`, `forms.csv`), then writes the finished site root to `.test-deploy/site` (override with `OUT_DIR`). It never touches `public/` or `dist/`. It prints the `sw.js` md5 and the `words.csv` hash you use later to see that Pages is serving the new build.

Make the two replacement vocabulary folders (tested):

```bash
scripts/make-test-vocab.sh edited      # new chapter "99,Edited Row"; άντρας (man) moves into it  -> .test-deploy/vocab/edited/
scripts/make-test-vocab.sh malformed   # the edited folder plus one words.csv row with a missing field -> .test-deploy/vocab/malformed/
```

The edited chapter is deliberate: a new "99" tile (Edited Row) appears on the Study screen, and choosing only it with Forms set to Dictionary gives exactly one entry (`man` / `άντρας`), which also makes the Greek keyboard tests (group f) deterministic.

### 1.3 Push a build (git commands tested against a local bare repository; the GitHub push itself is untestable here)

```bash
deploy() {   # usage: deploy <label>   -- run scripts/build-test-deploy.sh <label> ... first
  find .test-deploy/repo -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
  cp -a .test-deploy/site/. .test-deploy/repo/
  git -C .test-deploy/repo add -A
  git -C .test-deploy/repo commit -q -m "deploy $1"
  git -C .test-deploy/repo push -q -u origin gh-pages
}
```

Paste that function into your shell once (it assumes `.test-deploy/repo` is on the `gh-pages` branch, as the setup in 1.1 leaves it); then each deploy is `scripts/build-test-deploy.sh t2 && deploy t2`.

Check whether Pages is serving it yet (untestable here):

```bash
gh api "repos/$TEST_OWNER/Greeklish-App/pages/builds/latest" --jq .status      # "built" when the Pages build finished
curl -s "https://$TEST_OWNER.github.io/Greeklish-App/sw.js" | md5sum            # must equal the "sw.js : md5" line the build script printed
curl -s "https://$TEST_OWNER.github.io/Greeklish-App/vocab/words.csv" | sha256sum | cut -c1-12   # must equal "words.csv sha256"
curl -sI "https://$TEST_OWNER.github.io/Greeklish-App/sw.js" | grep -i cache-control                # expect max-age=600
```

### 1.4 Deploy sequence

Run the rows in order; each row is one deploy. The **wait rule** applies to every row: Pages publishes within a minute or two of the push, then its CDN may keep serving the previous `sw.js` and CSV for up to about **10 minutes** (`max-age=600`). So: (1) wait until the `curl | md5sum` check above matches; (2) *then* wait up to 10 more minutes before judging a missing banner or an unchanged CSV as a failure; (3) write the minutes you waited in the Result line.

| Step | Commands | What it is for | Checklist items |
|---|---|---|---|
| t0 (existing-data run only) | `SOURCE_REF=aa2caba scripts/build-test-deploy.sh t0 && deploy t0` | The Phase 4.1 build (no version marker, auto-updating worker): the "earlier version" that gets upgraded. | D-i2 (and D-i3 deploys `u1`, the current build) |
| t1 baseline | `scripts/build-test-deploy.sh t1 && deploy t1` | Starting point for a fresh install; first build with the version marker. | groups a, b, e, g, h; D-d1 |
| t2 version bump | `scripts/build-test-deploy.sh t2 && deploy t2` | Same CSV, new build: an update becomes available while the app is installed. | D-d2 to D-d6, D-d11, D-d13 |
| t3 edited vocabulary | `scripts/make-test-vocab.sh edited && scripts/build-test-deploy.sh t3 .test-deploy/vocab/edited && deploy t3` | An edited row, plus another update (every build changes `sw.js`, so a banner is expected here too). | D-c1, D-d7, group f |
| t4 malformed vocabulary | `scripts/make-test-vocab.sh malformed && scripts/build-test-deploy.sh t4 .test-deploy/vocab/malformed && deploy t4` | The app must keep the last valid cache and say why. | D-c2, D-c3 |
| t5 version bump while a review is open | `scripts/build-test-deploy.sh t5 .test-deploy/vocab/edited && deploy t5` | Valid vocabulary again (status returns to current) and an update that must not apply during a review. | D-c4, D-d8, D-d9, D-d10 |

For the existing-data run (group i), run t0, then the whole table again from t1, using labels `u1` to `u5` instead of `t1` to `t5` so the runs can be told apart (checklist group i).

Guidance for the human: do the update-dependent items during one sitting, with the phone charged and on Wi-Fi. A full sequence takes roughly 1.5 to 2 hours because of the Pages delay. Deploy t3 when you are ready to leave the app idle: it is the one that takes the longest to observe.

### 1.5 Local dry run without pushing (tested)

```bash
npm run e2e:kit
```

Builds t0 (from `aa2caba`), t1, t3, t4 and t5 into a temp directory, serves them one after another from `scripts/serve-site.cjs`, and checks in Chromium: the label shows in Settings, the edited chapter appears for a returning user, the malformed CSV is the file actually served and the app reports "invalid", keeps the saved copy and still studies, a valid CSV restores "Vocabulary is current.", the 4.1 build upgrades without data loss, and every console snippet in section 3 runs. It proves the kit, not the phones.

## 2. Quick HTTPS preview on a phone (layout checks only)

Service workers and installs need HTTPS (a plain `http://192.168.x.x` address will not install). A tunnel gives a temporary HTTPS URL to a local build. **Every new tunnel URL is a new origin**: empty storage, a new install, a new service worker. Never use a tunnel for the offline, update, persistence or interruption groups. Use it only to look at layouts (groups f and g) before a real deploy.

```bash
scripts/build-test-deploy.sh preview            # tested
node scripts/serve-site.cjs .test-deploy/site 4190   # tested: serves http://localhost:4190/Greeklish-App/ with no host-header check
```

In a second terminal, run one of these (untestable here: needs the tunnel program and an account or download), then open the printed `https://....` URL plus `/Greeklish-App/` on the phone:

```bash
cloudflared tunnel --url http://localhost:4190
# or
ngrok http 4190
```

(`vite preview` is not used because Vite rejects unknown Host headers, which a tunnel sends.) Stop both processes with Ctrl-C when done. Record nothing from a tunnel in the main checklist except as notes.

## 3. Remote debugging

You need it for: snapshots of the stored data (to detect data loss exactly), the service worker state, and the `navigator.storage.persisted()` value. Everything else in the checklist can be judged on the phone's screen. Never tick "Update on reload", "Disable cache", "skipWaiting" or "Clear site data" in any inspector while testing; they change the behavior you are measuring. Use real airplane mode, not the inspector's "Offline" checkbox.

### 3.1 iPhone from a Mac (untestable here)

1. iPhone: Settings > Apps > Safari > Advanced (older iOS: Settings > Safari > Advanced) > turn on **Web Inspector**.
2. Mac: Safari > Settings > Advanced > **Show features for web developers** (older macOS: "Show Develop menu in menu bar").
3. Connect the iPhone by cable, unlock it, tap **Trust**.
4. Open the page on the iPhone (a Safari tab, or the Home Screen app). In Safari on the Mac, open the **Develop** menu > your iPhone's name. A Safari tab is listed under "Safari"; the installed Home Screen app is listed under its own name (for example "Greek Learning") **only while it is running in the foreground or just backgrounded**. Choose the entry for the right origin and the Web Inspector opens.
5. **Storage** tab > **Indexed Databases** > `greek-learning-app` holds progress, the saved review and the vocabulary copy; **Local Storage** > the origin holds settings (see 3.4). **Console** tab: paste the snippets from 3.4. The Console is the reliable place to read service worker state in Safari.
6. After a force-quit the Home Screen app disappears from the Develop menu until you launch it again, so take a snapshot before the force-quit and another after the relaunch.

### 3.2 Pixel 8 Pro from any computer with Chrome (untestable here)

1. Pixel: Settings > About phone > tap **Build number** 7 times; then Settings > System > Developer options > **USB debugging** on.
2. Connect by cable; accept the "Allow USB debugging" prompt on the phone.
3. Computer: Chrome > `chrome://inspect/#devices` > check "Discover USB devices". Your Pixel appears with its open Chrome tabs **and installed web apps** (the app shows as its own entry while open). Click **inspect** next to the right one.
4. **Application** tab > **IndexedDB** > `greek-learning-app` (progress, saved review, vocabulary) and **Local Storage** > the origin (settings); see 3.4. **Application > Service workers** shows "activated and running", and a "waiting to activate" row when an update is waiting (do not click skipWaiting). **Console** accepts the snippets in 3.4.

### 3.3 No Mac (iPhone only)

You can still run the checklist; these items lose their precise check on the iPhone and are recorded as `[-]` for that part, with the stated fallback. Everything else is unaffected.

| Not verifiable on the iPhone without an inspector | What you can still do |
|---|---|
| Exact byte comparison of stored data before/after (D-b1, D-d6, D-e2, D-i3) | Compare by eye: Statistics "of" counts, Settings (appearance, challenge level, direction, selected chapters), and the prompt text behind Resume review. Write "UI only" in the Result line. |
| `navigator.storage.persisted()` after 7+ days (D-e5) | Record only whether progress, settings and the saved session survived. Write "persisted() not read". |
| Service worker waiting/active state | The update banner and Settings "Update ready." / "No update waiting." are the app's own report of it. |

No substitute exists for reading `persisted()` on iOS; the iPhone half of D-e5 can pass on data survival alone but its persisted value stays unknown. The Pixel does not need a Mac, only any computer with Chrome.

### 3.4 Console snippets

Paste into the inspector Console. Settings are in `localStorage` under `greek-learning-app.local-state.settings.v1`. Progress, the saved review and the vocabulary copy are in the IndexedDB database `greek-learning-app`, in the stores `progress` (one record per form), `session`, `vocabulary` and `meta` (which also holds the forms set aside from Problem words, under `setAside`). Builds before S2 kept these in `localStorage` too (`progress.v1`, `saved-session.v1`, `vocabulary-cache.v2`); the first launch of an S2 build removes those keys and starts progress afresh.

Snapshot (prints, for settings and each store, the size, a short hash and the record count; two snapshots with equal lines mean the data is identical). Name the snapshots S0, S1, ... in your notes and paste the output into the Result line:

```js snippet:snapshot
(async () => {
  const hash = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(16) }
  const describe = (name, text, extra) => name + ': ' + text.length + ' chars, hash ' + hash(text) + extra
  const settings = localStorage.getItem('greek-learning-app.local-state.settings.v1')
  const lines = [settings === null ? 'settings.v1: MISSING' : describe('settings.v1', settings, '')]
  if (!(await indexedDB.databases()).some((d) => d.name === 'greek-learning-app')) { lines.push('database: MISSING'); console.log(lines.join('\n')); return }
  const db = await new Promise((ok, fail) => { const r = indexedDB.open('greek-learning-app'); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
  const read = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
  for (const store of ['progress', 'session', 'vocabulary', 'meta']) {
    const t = db.transaction(store).objectStore(store)
    const [keys, values] = await Promise.all([read(t.getAllKeys()), read(t.getAll())])
    const text = JSON.stringify(keys.map((k, i) => [k, values[i]]))
    const forms = store === 'vocabulary' && values[0] && values[0].sources ? ', ' + (values[0].sources['forms.csv'].trim().split('\n').length - 1) + ' forms' : ''
    lines.push(describe(store, text, ', ' + keys.length + ' records' + forms))
  }
  db.close()
  console.log(lines.join('\n'))
})()
```

Full export of the user data: settings, progress and the saved review (use before a destructive test if you want a copy; Chrome and Safari both provide `copy()`, otherwise select the printed text):

```js snippet:export
(async () => {
  const settings = localStorage.getItem('greek-learning-app.local-state.settings.v1')
  // Opening a database that does not exist would create an empty one, so check first.
  if (!(await indexedDB.databases()).some((d) => d.name === 'greek-learning-app')) { console.log(JSON.stringify({ settings, progress: {}, session: null })); return }
  const db = await new Promise((ok, fail) => { const r = indexedDB.open('greek-learning-app'); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
  const read = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
  const t = db.transaction(['progress', 'session'])
  const [ids, forms, session] = await Promise.all([read(t.objectStore('progress').getAllKeys()), read(t.objectStore('progress').getAll()), read(t.objectStore('session').get('current'))])
  db.close()
  console.log(JSON.stringify({ settings, progress: Object.fromEntries(ids.map((id, i) => [id, forms[i]])), session: session === undefined ? null : session }))
})()
```

Service worker state (`waiting` is non-null when an update is waiting; `controlled: true` when the worker serves this page):

```js snippet:sw-state
navigator.serviceWorker.getRegistration().then((r) => console.log(JSON.stringify({ active: r && r.active ? r.active.state : null, waiting: r && r.waiting ? r.waiting.state : null, installing: r && r.installing ? r.installing.state : null, controlled: Boolean(navigator.serviceWorker.controller) })))
```

Storage persistence and quota:

```js snippet:persisted
Promise.all([navigator.storage.persisted(), navigator.storage.estimate()]).then(([p, e]) => console.log('persisted: ' + p + ', usage ' + e.usage + ' of ' + e.quota + ' bytes'))
```

Update apply guard (a timestamp key in `sessionStorage`; only present for ~30 s after an automatic apply):

```js snippet:guard
console.log(String(sessionStorage.getItem('greeklish.pwa-update.apply-guard')))
```

## 4. Recording results and starting Step 2

- **Recording:** open `PHASE-4-DEVICE-TEST.md`, fill the header, and for each item change `[ ]` to `[x]` (pass), `[F]` (fail) or `[-]` (not applicable or could not be run: say why). Then fill the Result / Notes / Screenshot? line: what you saw, minutes waited, snapshot output, screenshot file name. Edit it on GitHub (the pencil icon, on branch `claude/jolly-darwin-mmzycq`) and commit, or copy the whole file and paste it into the next session. Keep screenshots out of the repository unless small; name them `<item-id>-iphone.png` / `<item-id>-pixel.png` and either upload them to the session or note where they live.
- **Never** change a `Pass if` line. If the condition is unclear on your phone, tick `[F]` or `[-]` and write why; Claude will classify it.
- **Progress check:** `node scripts/check-test-kit.cjs --results` prints how many boxes are still `[ ]`, passed, failed and not run, per group.
- **Starting Step 2:** open a new session on this repository and send: *"Phase 4.3 Step 2: process the results in PHASE-4-DEVICE-TEST.md. Transcribe every failure and observation into PHASE-4-DEFECTS.md, fix only Blockers (one minimal commit and regression test each), update PHASE-4-QA.md R items strictly from my recorded results, and give me counts and the proposed 4.4 scope."* Waivers must be stated in your own words with the date; Claude writes them into the Waivers section verbatim.

## 5. What was tested here

| Command | Status |
|---|---|
| `scripts/make-test-vocab.sh edited|malformed`, `scripts/build-test-deploy.sh <label> [vocab-dir]`, `SOURCE_REF=aa2caba ...` | tested (`npm run e2e:kit`) |
| `scripts/serve-site.cjs <dir> [port]` | tested |
| `deploy()` git steps | tested against a local bare repository |
| Console snippets in 3.4 | tested in Chromium (`npm run e2e:kit`) |
| `node scripts/check-test-kit.cjs` | tested |
| `gh repo create`, Pages `gh api` calls, `gh api .../pages/builds/latest`, `curl` against github.io | untestable here (no second GitHub account, outbound access limited) |
| `cloudflared` / `ngrok` | untestable here |
| Safari Web Inspector, `chrome://inspect`, every phone step | untestable here |
