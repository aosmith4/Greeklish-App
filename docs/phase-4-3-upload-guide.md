# Test site upload guide (no terminal)

> **Historical.** The zips this guide describes were built before the vocabulary moved to `vocab/chapters.csv`, `words.csv` and `forms.csv`; they contain the old `Greek Vocab.csv`. For a new test origin, build fresh sites with the owner guide.

You will put the test version of the app on the internet by uploading files in your web browser. You need: your GitHub login, the `aosmith4-test/Greeklish-App` repository (already created, currently empty), and the file `greeklish-test-sites.zip`.

**The idea:** the zip holds one folder per test version (`t1`, `t2`, ...). Every time the checklist says "deploy t2", you upload the contents of the folder `t2` to your test repository. Phones then see a new version of the app. Each folder already contains its own label and its own vocabulary file, so there is nothing to build or type.

Which folders: `t1` to `t5` for the main (Fresh) test. `t0` and `u1` to `u5` are only for the second test (group i, "Existing data"). Ignore them until then.

---

## One-time setup

### 1. Unzip the file
1. Find `greeklish-test-sites.zip` (usually in Downloads).
2. Right-click it, choose **Extract All...**, then **Extract**.
3. Open the new folder. You should see folders named `t0`, `t1`, `t2`, `t3`, `t4`, `t5`, `u1` ... `u5`.
4. Open `t1`. You should see about 12 items: `index.html`, `sw.js`, `assets` (a folder), `Greek Vocab.csv` and some icons. If you see only another folder named `t1` inside, open that one.

### 2. Upload t1 for the first time
1. In your browser go to `https://github.com/aosmith4-test/Greeklish-App`.
2. Click the link **uploading an existing file**. (If you do not see it: click **Add file** then **Upload files**.)
3. Open the `t1` folder in File Explorer. Press **Ctrl + A** to select everything in it, then drag it all into the browser window where it says "Drag files here".
4. Wait until every file shows a green check or the list stops growing. The list should include `assets/` files, not just a few.
5. Scroll down. Leave **Commit directly to the main branch** selected. In the box type `deploy t1`, then click **Commit changes**.

### 3. Turn on the website (Pages)
1. In the repository click **Settings** (top row, far right).
2. In the left menu click **Pages**.
3. Under **Build and deployment**, **Source**: choose **Deploy from a branch**.
4. Under **Branch**: choose **main** and **/ (root)**, then click **Save**.
5. Wait 1 to 3 minutes and reload the page. A box at the top says "Your site is live at `https://aosmith4-test.github.io/Greeklish-App/`".

### 4. Check it works
1. On your computer, open `https://aosmith4-test.github.io/Greeklish-App/`.
2. Click **Settings** in the app. Under **App version** you should read `Version 0.1.0 (t1), built ...`.
3. If you see a GitHub "404" page instead: wait another 2 minutes and reload. If it is still a 404, check that the files `index.html` and `sw.js` are directly in the repository's main page, not inside another folder (see "If something looks wrong" below).

You can now open that same address on your phones and start the checklist at D-a1.

---

## Every later deploy (t2, t3, t4, t5, ...)

Do exactly this when the checklist says "deploy tN":

1. Go to `https://github.com/aosmith4-test/Greeklish-App`.
2. Click **Add file**, then **Upload files**.
3. Open the folder `tN` (for example `t2`) from the extracted zip. Press **Ctrl + A**, drag everything into the browser.
4. Wait for the upload to finish. In the box type `deploy tN`. Leave **Commit directly to the main branch** selected. Click **Commit changes**.
5. Click the **Actions** tab. A row called "pages build and deployment" appears. Wait until it has a **green check**. This takes 1 to 3 minutes. That is your signal that GitHub has published it.
6. Now follow the **wait rule** from the checklist: after the green check, wait **up to 10 more minutes** before you decide the phone is not seeing the new version. (GitHub keeps a cached copy of some files for up to 10 minutes. This delay is part of what the test measures.)
7. Write down the time of the green check and the time the phone first showed the change (the banner, or the new version in Settings). The checklist item D-d13 asks for these two minutes.

Notes:
- GitHub will say a file "already exists" or will simply replace it. That is fine.
- Old files from earlier versions stay in the repository. That is fine; they are not used.
- Never upload more than one folder's contents per deploy, and never upload two folders at once.

### The deploy order (do not skip or reorder)
| Say | Upload folder | What it is |
|---|---|---|
| deploy t1 | `t1` | Baseline |
| deploy t2 | `t2` | New version number only |
| deploy t3 | `t3` | New version plus a changed vocabulary row |
| deploy t4 | `t4` | New version plus a deliberately broken vocabulary file |
| deploy t5 | `t5` | New version plus a good vocabulary file again |

For the second test (group i, Existing data): first clear the test site's data on the phone (checklist "Before you start", item 5), then deploy `t0`, then `u1`, `u2`, `u3`, `u4`, `u5` in that order. Same upload steps; the **GitHub files from the previous test can stay**.

---

## How to check which version is live (replaces the `curl` commands in the owner guide)

- Open `https://aosmith4-test.github.io/Greeklish-App/` in a normal browser tab, open **Settings** in the app, and read `App version`. Because of caching it can lag the green check by up to 10 minutes; that is normal.
- To see the broken CSV from t4 directly, open `https://aosmith4-test.github.io/Greeklish-App/Greek%20Vocab.csv` in a browser. One of the first rows is missing its last part (for t4); for t3 and t5 the second row ends with `99 - Edited Row`.

---

## If something looks wrong

- **404 page after Pages setup:** open the repository main page. You must see `index.html`, `sw.js`, `assets` and the other files directly there. If you see only a folder named `t1`, you uploaded the folder instead of its contents. Click **Add file > Upload files** again and upload the contents (open the folder first, then Ctrl + A). The extra folder can be ignored.
- **Upload shows only some files:** do it again in two batches (first the files, then the `assets` folder). The `assets` folder must be present.
- **"Commit changes" is greyed out:** wait for the upload progress bars to finish.
- **Actions tab shows a red X:** click it, copy the first red line of text and send it to Claude.
- **You uploaded the wrong folder:** just upload the right one. Tell Claude in the Result line which one was live when.
