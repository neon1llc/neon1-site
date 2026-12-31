# neon1-site

The neon1.tech website: a static page in `src/app/public/`, served from a private S3 bucket through CloudFront. The hosting lives in [neon1-aws-core](https://github.com/neon1llc/neon1-aws-core) under `site/`.

`src/app/public/shared/` holds the design that [1NEON](https://github.com/neon1llc/neon1-1NEON) loads from this site: fonts, brand colors, the rain and its controls, and the chat window (`chat.js` and `chat.css`). Changes show up in both, so check the 1NEON sign-in screen too.

## Check and preview

You need Python 3 and Node.js. The secret scan uses Gitleaks if installed, otherwise Docker.

```bash
make content && make check   # HTML validation, JS syntax, anchors and asset paths, the white rabbit's lifetime, corpus blocks, release versions, asset manifest, baked models, size budget, secret scan
make content    # write the case studies, questions, Knowledge Center, and blog from the newest neon1-corpus release
make serve      # http://localhost:8000
make behavior   # the page driven in headless Chromium; needs Node's playwright package and its browser
make perf       # the white rabbit's draw calls, triangles, and resources against their budget; same needs
make idle       # what the moving backgrounds do on an untouched page: nothing while covered, paused, or hidden; same needs
```

Run `make help` to list every target.

A release version appears in the version meta of `index.html` and `tour.html`, `version.json`, the neon1-site row, the footer's link text, any literal `?v=`, and the top `## vX.Y.Z` entry in `CHANGELOG.md`. `make release` (part of `make check`) fails if they disagree.

The asset check follows each page into its stylesheets and scripts, so a missing texture or module fails it. List a path a script builds at run time, like `` `/media/white-rabbit/tex/${name}.webp` ``, in `scripts/assets.json` with where its names come from. Every name it expands to must be a file.

## Words from neon1-corpus

The case studies, service cards, products rows, about paragraphs, and contact facts are written in [neon1-corpus](https://github.com/neon1llc/neon1-corpus), where neon1's public words live, and copied into `index.html` between `<!-- corpus:NAME -->` comments. Edit them there, not here. The Knowledge Center (`/knowledge/`) and the blog (`/blog/`, with an RSS feed at `/blog/feed.xml`) come from the same corpus, one folder of `index.html` pages per document or post, using the page shell in `scripts/page-shell.mjs`. Shelves and posts come from the corpus manifest, so new ones need no change here. Each post ends with share links to each service's share page, plus Copy link and the device share sheet from `js/blog-share.js`, with no outside scripts.

Every build reads the newest corpus release (the highest `vX.Y.Z` tag; `make corpus-tag` prints it). `make content` writes the blocks in `index.html`, `/knowledge/`, `/blog/`, the sitemap's blocks, and `/llms.txt`. The `/knowledge/` and `/blog/` folders are built, never committed, and the committed `index.html` blocks are only the last sync.

- Pin a release with `CORPUS_TAG=vX.Y.Z`.
- Try unreleased corpus edits with `CORPUS_DIR=../neon1-corpus`.
- Checks need network access once, to fetch the release into `.corpus/`.

### What's new

`/knowledge/company/whats-new/` lists releases back to September 2025 and documents updated since the relaunch (`SINCE` in `scripts/whats-new-lib.mjs`, November 5, 2026), newest day first. `scripts/whats-new-notes.json` adds a line to an early release's row, keyed `repo@version`. It is built with the Knowledge Center from the same inputs as the releases page, plus each document's `updated` date from the corpus. Updates with no feed, such as a profile elsewhere, go in `scripts/whats-new-external.json` as `{ "date": "YYYY-MM-DD", "source": "Upwork", "title": "...", "url": "https://..." }`; the build fails on an incomplete row. Raw commits never appear.

### Publishing a corpus release

A corpus release reaches neon1.tech without a site change. The deploy workflow's watch runs every 15 minutes, or on demand from the Actions tab. It compares the newest corpus release with `/knowledge/corpus.json` on the live site. A new tag in any other repository waits for the next site deploy. When they differ, it runs the same checks, browser tests, PDF printing, and release switch as a site deploy, built from `main` and that corpus release. The release was approved in neon1-corpus, so it asks for no second approval here. While `main` holds site work that isn't released yet, the words wait for that deploy. The site's version and tags don't move, and `/knowledge/corpus.json` names the corpus release that's live.

Everything is static HTML written at build time, so search engines, link previews, and readers without JavaScript get whole pages. Nothing on a page fetches corpus content at run time. `make static` (part of `make check`) fails if a page script references the corpus or GitHub.

## Design

`src/app/public/shared/neon1.css` is the parent of every neon1 surface, 1NEON included: one type scale, one spacing scale, and the shared components. [docs/DESIGN.md](docs/DESIGN.md) has the steps, the rules, and what they were built from. `make logic` fails on a text size written as a number.

## Theme family and mode

The site keeps theme, mode, size, and motion in one record: the `n1_look` cookie, or `neon1.prefs.site` for this site only. Sentinel and light are the defaults. `js/theme.js` applies the chosen look before paint and shares explicit choices with 1NEON on the same origin, and with other neon1.tech hosts through the `n1_look` cookie. Switching family on the landing, or in the footer's preferences on any page, updates the page in place; Matrix effects load only when chosen, and the fade between pages follows the family chosen in the page. Pages use the tokens in `css/frame.css` and `css/sentinel.css` so colors follow both axes.

## Content Security Policy

CloudFront serves the page with a strict policy: scripts, styles, fonts, and connections only from neon1.tech, and images from neon1.tech or `data:` URLs. Keep scripts and styles in their own files, since inline `<script>`, `<style>`, `style=""` attributes, and `on…` handlers are blocked. Setting styles from JavaScript (`el.style.x = …`) is fine. A new outside origin needs a policy change in neon1-aws-core first.

`robots.txt`, `sitemap.xml`, and `.well-known/security.txt` are published with the page, along with square icons at fixed URLs: `/favicon.ico`, `/favicon-48.png`, and `/apple-touch-icon.png`. The structured data names `/media/neon1-logo-v6-512.png` as the logo and keeps the wide link-preview card for `og:image`. `make icons` redraws them, and the logo lockups in `/media`, with [the brand generator](brand/README.md). Update the security contact's `Expires` date before it passes.

## The white rabbit

Now and then a white rabbit drops into the rain on the landing. Catching it stops the rain, and scrolling down pulls back out of an old TV into a sunlit room that ends on "Thanks for following the rabbit". Scrolling up plays it back. The controller is `js/white-rabbit.js`. The 3D scene in `js/white-rabbit-scene.js` and the three.js bundle in `js/vendor/` load only after a catch. Reduced motion, or no WebGL, gets a still card instead, and turning on reduced motion mid-scene switches to it.

From the keyboard, "follow the white rabbit" sits after the bar's links, off screen until it has focus, like the skip link. While a rabbit is caught, focus moves to a line only screen readers read (how to move, and that Esc leaves), Tab stays there, and focus goes back where it was when the scene ends. The scene is built at most once per catch, and its loop stops on every way out.

The test flags only add rabbits in production:

- `?rabbit=now` keeps a rabbit on the landing and writes its position to `#whiteRabbit` as `data-spot`.
- `?rabbit=p0.5` catches a rabbit and jumps to that point in the scene, from `p0` to `p1`.

`make perf` enters the scene in headless Chromium on a desktop viewport and an emulated phone. It records three.js's draw calls, triangles, geometries, textures, and shader programs at six points of the walk, and fails if any goes past `scripts/perf-budget.json`. `docs/perf-report.md` has the last numbers, and `PERF_REPORT=docs/perf-report.md make perf` rewrites it. Headless WebGL is software-rendered, so compare frame times only between runs on one machine.

`make three` rebuilds the bundle from `scripts/three/entry.js` with `npm ci` from `scripts/three/package-lock.json`, and says whether the result matches the hash in the asset manifest.

The scene's models and images are in `media/white-rabbit/`, with credits in `media/white-rabbit/CREDITS-3.txt`. `src/app/asset-manifest.json` records every shipped third-party or baked asset, fonts and vendored bundles included: its sha256, source and license, how it was made, and which files load it. Where only a creator's profile or a library's home page is known, it says so, and its `unresolved` list tracks provenance still owed (the far trees' origin, the font releases). `make manifest` keeps that list tracked. The Blender files, recipes, and photos behind the scene stay in the owner's private planning folder. `make models` builds the room in Node and fails if `room.glb`, its baked maps in `lm/`, or the car's material names no longer match the code. The car model is based on "2019 Chevrolet Camaro" by IsaacOldton (CC BY 4.0), modified: unbranded, recolored, and optimized. The trees and photographed textures come from Poly Haven (CC0).

## Dev: dev.neon1.tech

dev.neon1.tech is a private copy of the site for looking at changes before they ship. Its hosting and sign-in are described under `edge-dev/` in neon1-aws-core.

- **Any branch but main** deploys on push, in about a minute, as a preview at `dev.neon1.tech/__preview?b=<branch>`. `/__preview` alone says which build this device gets and lists the previews, and `/__refresh` drops any preview and reopens the newest dev. Dependabot's branches are checked and never deployed.
- **The `dev` branch** is the dev release. `dev-sync` runs at the end of every production deploy, including a corpus release picked up by the 15-minute watch: it merges main into `dev` and rebuilds it, so a dev failure shows red on the deploy run. A `.dev-corpus-ref` pin that lacks the corpus release production uses gets that release merged in on the runner (never pushed); if that conflicts, the build fails and the pinned corpus branch needs the release merged by hand. Finished work gathers on `dev` and ships to main together; an urgent fix goes on its own branch.
- **Corpus drafts:** run the dev workflow by hand with `corpus_ref` set to a neon1-corpus branch, and that branch's documents, drafts included, are built into dev.
- **Never a release.** Dev runs the quick checks (`make dev-check`) before deploying and browser checks beside it, and is never tagged. Changelog entries wait under `## Unreleased` until the batch goes to main.

```bash
make dev-push                 # build this branch and put it on dev (dev: the dev release; others: a preview)
make dev-drop BRANCH=<name>   # forget a preview
make dev-rollback             # previous dev release
make dev-link                 # copy the private sign-in link (SITE=admin for admin-dev)
make dev-signout              # sign every device out
make dev-allow EMAIL=<who>    # let a neon1 person sign in (dev-deny removes them)
```

To sign in to dev, save the private link once (`make dev-link`; `SITE=admin` for admin-dev), then use a passkey or email code. It stays the same until someone runs `make dev-relink`, for a leak only. Signed out, every dev address shows the not-found page.

To release, merge `dev` to main with the version set, then deploy as below. The deploy tags it.

## Deploy

A push to `main` deploys nothing. Production is the `deploy` workflow started by hand on `main`, twice, and only on the owner's "deploy":

1. `gh workflow run deploy.yml --ref main` builds the site, runs every check below, changes nothing, and prints an approval.
2. The same command with `-f approve=<approval>` ships those files, checks the live version, tags it, and brings `dev` up to date. If the commit or the files differ, it stops before changing anything.

The site is built once and packed (`build`), and the deploy uploads those same bytes. `make check` runs in `check`. The browser checks (`scripts/behavior.cjs`) run in five shards at once, the whole-page checks (settings, first load, print, and the like) in two jobs of their own, and the chat checks (`scripts/chat-check.cjs`) in their own job, and Back, Forward, and reload checks (`scripts/history.cjs`) in another set of jobs, with every API stubbed. The Knowledge Center PDFs print beside them. The approval is printed only after everything that ran has passed. The workflow assumes an AWS role through OIDC, so the repo holds no AWS keys. The role ARN is the repository variable `AWS_DEPLOY_ROLE_ARN`.

`scripts/change_map.py` reads the files that changed (for production, since the live release) and runs only the browser checks, chat checks, and PDF printing they need: a rabbit file runs the rabbit checks, a Knowledge Center file prints the PDFs, and docs run neither. A shared file (css, templates, version, scripts, the workflow), a new corpus release, or any doubt runs everything, and a deploy that prints no PDFs reuses the live ones. `make check` always runs. A manual run with `force_full` runs everything, and `compare_to` shows what a change would run.

To deploy by hand:

```bash
export AWS_PROFILE=neon1
make deploy verify
```

`make deploy` ships the site as one release, so nobody gets a new page with an old script. Pages, scripts, and styles go up whole to `releases/<id>/` in the bucket, where the id is a hash of their content. One write to the `neon1-site-release` key value store then makes it live, and neon1.tech's router serves every visitor from that folder (see neon1-aws-core's `site/`). The same content gives the same id, so a deploy with nothing new changes nothing. Fonts, media, and `.well-known` are shared at the bucket's top. Fonts and media are cached for a year, and everything else revalidates on each visit. A new folder means new cache keys, so no invalidation is needed. The last 5 releases are kept, and the newest release of each of the last 5 site versions.

The release build joins files before it ships: `make bundle` (`scripts/bundle.mjs`, no dependencies) joins each page's stylesheets into one file after `css/first.css` (which stays its own, so the first paint's ground holds if another sheet fails), joins its deferred scripts into as few files as keep their order (classic scripts that run strict join modules), lists the joined modules' imports in the head, and asks in the head for the plain scripts in the body that set up the first screen (`js/hero-for.js`, `js/sheet-fit.js`), so the page is never drawn once without them. Joined files are named by a hash of their bytes under `/b/`; the separate files ship too, since 1NEON loads `/shared/` and pages import some scripts on demand. It runs in CI after `make content` (on dev, after `make dev-check`), and in `make dev-push`; the working pages in `src/app/public` keep naming each file, and the bundler refuses to rewrite them.

`make rollback` switches to the release before the live one in seconds, without uploading anything. The `rollback` workflow does the same from GitHub, by hand, with no build or check in front of it (Actions, rollback, Run workflow, on main), and its `resume` choice is `make resume`. `RELEASE=<id>` picks a specific one. The rollback holds: the 15-minute watch publishes nothing until a new deploy goes live or `make resume` clears it. `make invalidate` clears CloudFront, needed only if a shared file changed in place. `make verify` checks that neon1.tech and www.neon1.tech return the version in the local `index.html`.

`BUCKET`, `DISTRIBUTION`, `RELEASE_STORE`, and `VERIFY_URLS` can be overridden on the command line.

Changes move through neon1's four [release levels](https://github.com/neon1llc/neon1-corpus/blob/main/corpus/standards/versioning.md#release-levels): Implemented, Verified, Released, and Qualified. A passing `make verify` and the release tag mark Released. Qualified also needs real use and a tested `make rollback`.

### Fonts and media never change in place

Everything under `fonts/` and `media/` is served as `immutable` for a year, so a browser that has a file never asks for it again, and CloudFront invalidation can't reach it. The 3D scene also loads after the page, so a tab left open from an older release can still ask for that release's files. One rule covers every font, image, model, recording, and the link-preview card, however it's loaded:

- A path always means the same bytes. To change a file, give it a new name (`og-card-2.png`, `white-rabbit-v9.m4a`) and point its users at the new name. Files that change together, like `room.glb` and its baked maps in `lm/`, get a new name or folder together.
- Keep the old file. The deploy syncs fonts and media first and without `--delete`, so renamed or dropped files stay in the bucket for older pages. Remove one by hand only once no release still in use points at it.
- `src/app/asset-manifest.json` lists every font and media file with its sha256. After adding or renaming one, run `make rehash` and commit the result. `make manifest` (part of `make check`) fails if a file is missing from it, or if a path that exists on `origin/main` (on a push, the commit before it; `IMMUTABLE_BASE` overrides) now holds different bytes.

The scene's loaders still add `?v=` with the release to media URLs, so browsers fetch again on each release. It stays because some of those paths changed bytes before this rule existed.

## License

neon1-site is source-available. You can read, run, and change it, and every release becomes fully open two years after it's published.

| What | License | File |
|---|---|---|
| Code: HTML structure, CSS, JavaScript, scripts, build files | Functional Source License 1.1, ALv2 Future License. Use it for anything except a competing product or service. Each release becomes Apache-2.0 after two years. | `LICENSE-CODE` |
| Written copy and case studies | CC BY-ND 4.0. Share word for word with credit, no altered versions. | `LICENSE` |
| Photos and photo-based textures of the white rabbit's room and yard | Not licensed for reuse | |
| neon1's names, logos, and brand marks | Not licensed for reuse | [TRADEMARK.md](https://github.com/neon1llc/.github/blob/main/TRADEMARK.md) |
| Third-party models, textures, fonts and libraries | Their own licenses | `src/app/asset-manifest.json`, `src/app/public/media/white-rabbit/CREDITS-3.txt` |

Required credit on every copy: "© neon1 LLC (neon1.tech)". Keep the `NOTICE` file with every copy.
