# Makefile - Check, serve and deploy the neon1.tech static site.
# Usage: make help
#
# The same targets run locally and in CI. Deploy targets use whatever AWS
# credentials are in the environment, such as AWS_PROFILE=neon1 locally.


# Settings that the command line or environment can override
SITE_DIR     ?= src/app/public
BUCKET       ?= neon1-public-website
DISTRIBUTION ?= EKL1R4AOR1VRG
VERIFY_URLS  ?= https://neon1.tech/ https://www.neon1.tech/
AWS_REGION   ?= us-east-1
PORT         ?= 8000
# About 430 KB of it is the form and template editor (js/vendor/tiptap), fetched only by form and template pages
# 69 KB is the session recorder (js/vendor/rrweb-record), fetched only when monitoring runs
# 12.5 MB since the white rabbit scene gained baked light and a 3D garden, about 7 MB of it fetched only on that walk
# 64 KB more since web-vitals, fetched only when monitoring runs, and the security baseline's doors, on that page only
# 12 KB more since the first-hour guide's drill, on that page only
# 128 KB more since the blog's search: its index (about 77 KB, 30 sent, only when someone searches) and the search itself
# 64 KB more since the bar's dropdowns: about 40 KB, the hover behavior and the panel's rules, in each page's joined stylesheet and the shared frame
# 16 KB more since monitoring past typing and in 1NEON: about 10 KB, half of it (js/shapes.js) fetched only inside 1NEON
# 16 KB more for the Matrix fields' drawn caret (js/caret.js)
# 48 KB more since chats are tabs: about 39 KB, the folder tabs, what is kept in the browser, and their styles
# Dev and the release check the same limit
# 448 KB more since the guides' blanks: pdf-lib (js/vendor, about 176 sent), fetched only once someone types in one
BUDGET_KB    ?= 13504
# The key value store whose "release" key names the live release folder (neon1-aws-core site/)
RELEASE_STORE ?= neon1-site-release
# neon1-corpus holds the words: case studies, questions, the Knowledge Center, and the blog. Every build takes
# its newest release (the highest vX.Y.Z tag), so a corpus release reaches the site without a site change.
# CORPUS_TAG=vX.Y.Z pins one instead, and CORPUS_DIR can point at a local checkout
CORPUS_REPO  ?= https://github.com/neon1llc/neon1-corpus
# A dev build off main reads the corpus branch named in .dev-corpus-ref, as dev.yml does: the pages in this
# branch may link to words that no release holds yet
ifeq ($(origin CORPUS_TAG),undefined)
ifneq ($(filter dev-build dev-push,$(MAKECMDGOALS)),)
ifneq ($(shell git rev-parse --abbrev-ref HEAD 2>/dev/null),main)
DEV_CORPUS_REF := $(shell cat .dev-corpus-ref 2>/dev/null)
endif
endif
endif
ifneq ($(DEV_CORPUS_REF),)
CORPUS_TAG   := $(DEV_CORPUS_REF)
endif
ifeq ($(origin CORPUS_TAG),undefined)
CORPUS_TAG   := $(shell git ls-remote --tags --refs --sort=-v:refname $(CORPUS_REPO) 'v*' 2>/dev/null | sed -n 's|.*refs/tags/\(v[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)$$|\1|p' | head -1)
endif
CORPUS_DIR   ?= .corpus/$(CORPUS_TAG)
# A corpus release leaves out posts that aren't published yet; a dev build from a branch shows them
DRAFTS        = $(if $(filter v%,$(CORPUS_TAG)),,--drafts)
# A release tag never moves, so its copy is kept; a branch does, so its copy under .corpus/ is fetched again.
# A CORPUS_DIR given from outside is someone's checkout and is never touched
CORPUS_MOVES  = $(if $(filter file,$(origin CORPUS_DIR)),$(if $(filter v%,$(CORPUS_TAG)),,yes))
# The tag travels to the generators, which record it in /knowledge/corpus.json
export CORPUS_TAG
# The commit that tag named when a deploy was planned (scripts/plan.py); every job then builds the same bytes
export CORPUS_COMMIT

# The AWS CLI reads the region from the environment
export AWS_REGION

# Pinned tools: Node runs html-validate, and Docker stands in for a missing gitleaks
HTML_VALIDATE  := html-validate@11.17.0
GITLEAKS_IMAGE := ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f


# Plain make shows the help
.DEFAULT_GOAL := help
.PHONY: forms-rough scale sizes widths settings first-load whole-load load-line nav drops help theme-lint bundle content corpus-tag static corpus corpus-check corpus-export knowledge knowledge-check knowledge-export knowledge-pdf releases-export blog blog-check blog-export report-bug report-bug-check feedback feedback-check voice check html js links logic frame frame-check login-check doors drill release bump rollback manifest rehash models budget secrets behavior promises ink states history perf idle serve three icons deploy invalidate verify verify-live indexnow dev-build dev-check dev-push dev-drop dev-rollback dev-link dev-relink dev-signout dev-allow dev-deny print


##@ Checks

check: html js theme-lint radius sizes widths links logic frame-check corpus-check knowledge-check blog-check report-bug-check feedback-check voice static release manifest models budget secrets ## Run every static check

theme-lint: ## Fail when a stylesheet or script names a theme more often than its baseline (a theme is only a palette)
	@node scripts/theme-lint.mjs check

# Every page served as HTML, so each check covers the tour as well as the home page
PAGES := $(SITE_DIR)/index.html $(SITE_DIR)/tour.html
# The knowledge center's generated pages, checked like the others
KNOWLEDGE_PAGES = $(shell find $(SITE_DIR)/knowledge -name index.html 2>/dev/null | sort)
# The blog's generated pages, checked the same way
BLOG_PAGES = $(shell find $(SITE_DIR)/blog -name index.html 2>/dev/null | sort)
# The report-a-bug page, checked the same way
REPORT_PAGES = $(wildcard $(SITE_DIR)/report-bug/index.html $(SITE_DIR)/feedback/index.html $(SITE_DIR)/standby/index.html)

html: ## Validate every page against the HTML standard
	@command -v npx >/dev/null 2>&1 || { echo "html: install Node.js to get npx"; exit 1; }
	npx --yes $(HTML_VALIDATE) $(PAGES) $(KNOWLEDGE_PAGES) $(BLOG_PAGES) $(REPORT_PAGES)

js: ## Syntax-check the JavaScript files, vendored modules, shared modules, and inline scripts
	@command -v node >/dev/null 2>&1 || { echo "js: install Node.js"; exit 1; }
	@for f in $(SITE_DIR)/js/*.js $(SITE_DIR)/js/vendor/*.js $(SITE_DIR)/shared/*.js; do node --check "$$f" || exit 1; done
	@for f in $(PAGES); do python3 scripts/check_page.py scripts "$$f" || exit 1; done

links: ## Check in-page anchors and root-relative asset paths
	@test -f $(SITE_DIR)/knowledge/index.html -a -f $(SITE_DIR)/blog/index.html || { echo "links: $(SITE_DIR) has no Knowledge Center or blog yet; run make $(if $(filter $(DEV_DIR),$(SITE_DIR)),dev-build,content) first"; exit 1; }
	@for f in $(PAGES) $(KNOWLEDGE_PAGES) $(BLOG_PAGES) $(REPORT_PAGES); do python3 scripts/check_page.py links "$$f" || exit 1; done

# No browser: replays the white rabbit's lifetime faults against the real controller, then breaks a fixture
# site one way at a time to prove the links check catches each break
logic: ## Check the white rabbit's scene lifetime, and that the links check fails on broken fixtures
	@command -v node >/dev/null 2>&1 || { echo "logic: install Node.js"; exit 1; }
	@node scripts/rabbit-lifecycle.cjs $(SITE_DIR)
	@python3 scripts/test_check_page.py
	@python3 scripts/test_change_map.py
	@python3 scripts/test_measurement.py
	@python3 scripts/test_release_plan.py
	@python3 scripts/test_unreleased.py
	@python3 scripts/test_dev_pdfs.py
	@node --test scripts/desktop-scale.test.mjs scripts/line-check.test.mjs scripts/knowledge.test.mjs scripts/beside.test.mjs scripts/search.test.mjs scripts/releases.test.mjs scripts/whats-new.test.mjs scripts/release-links.test.mjs scripts/theme.test.cjs scripts/prefs.test.mjs scripts/privacy-state.test.mjs scripts/scale.test.cjs scripts/pause-banner.test.mjs scripts/bundle.test.mjs scripts/sent-line.test.mjs scripts/device-privacy.test.mjs scripts/voice.test.mjs scripts/caret.test.cjs scripts/blog-date.test.mjs scripts/doc-page.test.mjs scripts/widths-check.test.mjs

# The bar and footer markup lives once, in index.html; other pages get copies
voice: ## Fail when a page outside About names the owner or speaks as "I"
	@CORPUS_DIR="$(CORPUS_DIR)" node scripts/voice.mjs $(SITE_DIR)

frame: ## Copy the shared bar and footer blocks from index.html into the other pages
	@node scripts/ink-stamp.mjs $(SITE_DIR)/index.html
	@python3 scripts/frame.py sync $(SITE_DIR)
	@node scripts/ink-stamp.mjs $(SITE_DIR)/tour.html $(SITE_DIR)/standby/index.html
	@node scripts/not-found.mjs sync $(SITE_DIR)
	@node scripts/site-frame.mjs sync $(SITE_DIR)

frame-check: ## Fail if any page's bar or footer differs from index.html
	@node scripts/ink-stamp.mjs --check $(SITE_DIR)/index.html $(SITE_DIR)/tour.html $(SITE_DIR)/standby/index.html
	@python3 scripts/frame.py check $(SITE_DIR)
	@node scripts/not-found.mjs check $(SITE_DIR)
	@node scripts/site-frame.mjs check $(SITE_DIR)

# Everything the corpus writes into the site, in one step. The Knowledge Center and blog folders are built here,
# never committed, so a fresh checkout runs this before make serve or make check
content: corpus knowledge blog report-bug feedback ## Write every corpus-made part of the site from the newest neon1-corpus release

corpus-tag: ## Print the neon1-corpus tag this build reads
	@echo $(CORPUS_TAG)

# The case studies and questions are written once, in neon1-corpus, and copied into index.html from CORPUS_TAG
corpus-export:
	@command -v node >/dev/null 2>&1 || { echo "corpus: install Node.js"; exit 1; }
	@test -n "$(CORPUS_TAG)" || { echo "corpus: couldn't find a neon1-corpus release; set CORPUS_TAG=vX.Y.Z"; exit 1; }
	@test -d $(CORPUS_DIR)/tools -a -z "$(CORPUS_MOVES)" || { git init -q $(CORPUS_DIR) && git -C $(CORPUS_DIR) fetch -q --depth 1 $(CORPUS_REPO) $(or $(CORPUS_COMMIT),$(CORPUS_TAG)) && git -C $(CORPUS_DIR) checkout -q FETCH_HEAD; }
	@test -z "$(CORPUS_COMMIT)" || test "$$(git -C $(CORPUS_DIR) rev-parse HEAD)" = "$(CORPUS_COMMIT)" || { echo "corpus: $(CORPUS_DIR) is not at $(CORPUS_COMMIT)"; exit 1; }
	@node $(CORPUS_DIR)/tools/export.mjs --target site $(DRAFTS) --out "$(abspath .corpus/export)" >/dev/null

corpus: corpus-export blog-export knowledge-export ## Rewrite the blocks index.html takes from CORPUS_TAG (cases, services, products, articles, steps, contact facts)
	@node scripts/corpus.mjs sync $(SITE_DIR) .corpus/export/site .corpus/export/blog .corpus/export/knowledge

corpus-check: corpus-export blog-export knowledge-export ## Fail if a block index.html takes from CORPUS_TAG differs from it
	@node scripts/corpus.mjs check $(SITE_DIR) .corpus/export/site .corpus/export/blog .corpus/export/knowledge
	@CORPUS_DIR="$(CORPUS_DIR)" node --test scripts/facts.mjs

# The knowledge center: every corpus document the knowledge bundle holds, as a page under /knowledge/
knowledge-export: corpus-export
	@node $(CORPUS_DIR)/tools/export.mjs --target knowledge $(DRAFTS) --out "$(abspath .corpus/export)" >/dev/null

# The releases page (/knowledge/releases/) reads every public repository's changelog at its newest release tag.
# RELEASES_PIN (repo@tag,...) fixes the tags, as the deploy job does (scripts/releases.sh)
releases-export:
	@scripts/releases.sh .releases

# The versions on the home page's rows go in first: the search reads those rows.
# llms.txt, written whole by scripts/knowledge.mjs, lists the blog's posts too, so the knowledge targets read both bundles
knowledge: knowledge-export blog-export releases-export ## Rewrite the knowledge center under /knowledge/ from CORPUS_TAG
	@node scripts/versions.mjs sync $(SITE_DIR) .releases
	@CORPUS_DIR="$(CORPUS_DIR)" node scripts/knowledge.mjs sync $(SITE_DIR) .corpus/export/knowledge .corpus/export/blog .releases

knowledge-check: knowledge-export blog-export releases-export ## Fail if the knowledge center differs from CORPUS_TAG
	@CORPUS_DIR="$(CORPUS_DIR)" node scripts/knowledge.mjs check $(SITE_DIR) .corpus/export/knowledge .corpus/export/blog .releases
	@node scripts/versions.mjs check $(SITE_DIR) .releases

# The blog: every post the blog bundle holds, as a page under /blog/, with an RSS feed. Links to other corpus
# documents open their knowledge center pages, so it reads the knowledge bundle too
blog-export: corpus-export
	@node $(CORPUS_DIR)/tools/export.mjs --target blog $(DRAFTS) --out "$(abspath .corpus/export)" >/dev/null

blog: blog-export knowledge-export ## Rewrite the blog under /blog/ from CORPUS_TAG
	@node scripts/blog.mjs sync $(SITE_DIR) .corpus/export/blog .corpus/export/knowledge

report-bug: ## Write the report-a-bug page (/report-bug/) from the shared page shell
	@node scripts/report-bug.mjs sync $(SITE_DIR)

report-bug-check: ## Fail if the report-a-bug page differs from what the shell writes
	@node scripts/report-bug.mjs check $(SITE_DIR)

feedback: ## Write the feedback page (/feedback/) from the shared page shell
	@node scripts/feedback.mjs sync $(SITE_DIR)

feedback-check: ## Fail if the feedback page differs from what the shell writes
	@node scripts/feedback.mjs check $(SITE_DIR)

blog-check: blog-export knowledge-export ## Fail if the blog differs from CORPUS_TAG
	@node scripts/blog.mjs check $(SITE_DIR) .corpus/export/blog .corpus/export/knowledge

# Corpus words reach readers only as HTML written here: no page script may read a corpus source, and every built
# page must hold its own heading and text (scripts/static_check.py)
static: ## Fail if a page script reads corpus sources, or a built page lacks its own text
	@python3 scripts/static_check.py $(SITE_DIR)

# Chromium through Playwright prints each document with knowledge/print.css. The deploy job runs it; PDFs aren't committed
# Chromium draws the running footer in a frame that only sees installed fonts, so Figtree is installed for this user first
knowledge-pdf: knowledge-export ## Print the knowledge center's PDFs next to their pages (needs Playwright)
	@mkdir -p $(HOME)/.local/share/fonts && cp knowledge/fonts/*.ttf $(HOME)/.local/share/fonts/ && (fc-cache -f >/dev/null 2>&1 || true)
	@node scripts/knowledge-pdf.mjs $(SITE_DIR) .corpus/export/knowledge

# The version meta on every page, the footer link, the CHANGELOG's top entry, and any literal ?v=
release: ## Fail if the places that name the release disagree
	@python3 scripts/release.py $(SITE_DIR) CHANGELOG.md

# One command for the release number, so a release is one commit: write the CHANGELOG entry first, then make bump VERSION=X.Y.Z
bump: ## Write VERSION into every place that names the release, then check them
	@test -n "$(VERSION)" || { echo "bump: make bump VERSION=X.Y.Z"; exit 1; }
	@python3 scripts/release.py --bump $(VERSION) $(SITE_DIR) CHANGELOG.md

# Fonts and media are immutable once deployed: a path keeps its bytes for good (see README, Deploy)
MANIFEST := src/app/asset-manifest.json
manifest: ## Fail if a shipped asset is unlisted, differs from its hash, lacks its source, or changed bytes at an old path
	@python3 scripts/manifest.py check $(SITE_DIR) $(MANIFEST)

rehash: ## Refresh the hashes in the asset manifest after adding or renaming a file
	@python3 scripts/manifest.py update $(SITE_DIR) $(MANIFEST)

# Builds the room with three.js in Node and compares it with room.glb and its baked maps, then the car's materials
models: ## Fail if the baked room or the car models no longer match the code that names their parts
	@command -v node >/dev/null 2>&1 || { echo "models: install Node.js"; exit 1; }
	@node scripts/models.cjs $(SITE_DIR)

# The knowledge center and the blog grow with the corpus, one small page per document, so they're left out here,
# and scripts/knowledge.mjs and scripts/blog.mjs cap each of their pages instead. The PDFs are downloads printed at deploy
budget: ## Fail if the deployed files outside the knowledge center and blog exceed BUDGET_KB
	@kb=$$(find $(SITE_DIR) -type f ! -name '.*' ! -path '*/knowledge/*' ! -path '*/blog/*' -exec cat {} + | wc -c | awk '{print int($$1 / 1024)}'); \
	echo "site size: $${kb} KB of $(BUDGET_KB) KB"; \
	test "$$kb" -le "$(BUDGET_KB)"

# Drives headless Chromium against a loopback copy of the site, so it needs Playwright and its browser.
# It stays out of check, which needs neither; CI's check job installs them and runs it, with
# scripts/chat-check.cjs, before the deploy job may start
behavior: ## Check the contact form, case studies, case links, and white rabbit in a real browser
	@command -v node >/dev/null 2>&1 || { echo "behavior: install Node.js"; exit 1; }
	node scripts/behavior.cjs $(SITE_DIR)
	node scripts/site-frame.cjs $(SITE_DIR)
	node scripts/login-check.mjs $(SITE_DIR)
	node scripts/promises.cjs $(SITE_DIR)
	node scripts/doors.cjs $(SITE_DIR)
	node scripts/drill.cjs $(SITE_DIR)

doors: ## Check the security baseline's doors in a real browser (ENGINES=chromium,webkit)
	@node scripts/doors.cjs $(SITE_DIR)

drill: ## Check the first-hour guide's drill in a real browser (ENGINES=chromium,webkit)
	@node scripts/drill.cjs $(SITE_DIR)

login-check: ## Check logins against the shared login box: make login-check LOGINS="https://dev.neon1.tech/1NEON/ ..."
	@node scripts/login-check.mjs $(SITE_DIR) $(LOGINS)

forms-rough: ## Rough use of every form and template in WebKit, Firefox, and Chromium (DOCS, ENGINES, SIZES, and STEPS narrow it)
	@node scripts/forms-rough.cjs $(SITE_DIR)

promises: ## Check the public monitoring promises in a real browser
	@command -v node >/dev/null 2>&1 || { echo "promises: install Node.js"; exit 1; }
	node scripts/promises.cjs $(SITE_DIR)

# Back, Forward, and reload at the exact spot, on an iPhone profile in WebKit and Chromium, both looks; ENGINES, LOOKS, and ONLY narrow it
history: ## Check that Back, Forward, and reload restore the exact spot for every link, in WebKit and Chromium
	@command -v node >/dev/null 2>&1 || { echo "history: install Node.js"; exit 1; }
	node scripts/history.cjs $(SITE_DIR)

# Also headless Chromium, and a few minutes of software rendering, so it stays out of check too
size-stress: ## Extreme Controls and Content sizes: no sideways scroll, nothing past the edge, the bar holds still
	node scripts/size-stress.cjs $(SITE_DIR)

perf: ## Measure the white rabbit's draw calls, triangles, and resources, and fail past scripts/perf-budget.json
	@command -v node >/dev/null 2>&1 || { echo "perf: install Node.js"; exit 1; }
	node scripts/perf.cjs $(SITE_DIR)

idle: ## Count what the moving backgrounds do on an untouched page, and fail when a covered, paused, or hidden one still works
	@command -v node >/dev/null 2>&1 || { echo "idle: install Node.js"; exit 1; }
	node scripts/idle.cjs $(SITE_DIR)

pill-film: ## Time the pill's switch frame by frame in a real browser (ENGINE, SIZE, OUT; SITE_DIR)
	node scripts/pill-film.cjs $(SITE_DIR)

secrets: ## Scan the git history for secrets with gitleaks
	@if command -v gitleaks >/dev/null 2>&1; then \
		gitleaks git --redact --no-banner .; \
	else \
		docker run --rm -u "$$(id -u):$$(id -g)" -v "$(CURDIR):/repo" \
			$(GITLEAKS_IMAGE) git --redact --no-banner /repo; \
	fi


##@ Local

serve: ## Serve the site at http://localhost:PORT
	python3 -m http.server $(PORT) --bind 127.0.0.1 --directory $(SITE_DIR)

# The white rabbit's three.js bundle is generated, so it is rebuilt rather than edited
three: ## Rebuild the vendored three.js bundle for the white rabbit
	scripts/three/build.sh


# The favicons, touch icon, and square logo are drawn from the bar's mark; a redrawn logo needs a new media name
icons: ## Redraw the brand icons and logos from brand/brand.json and the bar, then run make rehash
	@command -v node >/dev/null 2>&1 || { echo "icons: install Node.js"; exit 1; }
	cd brand && npm ci --silent && node neon1-brand.mjs site $(abspath $(SITE_DIR)) && node neon1-brand.mjs check


##@ Deploy

# Each release goes up whole under releases/<id>/, then one write to the release store switches every
# visitor to it (scripts/deploy.py). Fonts and media are shared and never deleted, so a page left
# open from an older release can still load them. New folders mean new cache keys: no invalidation
deploy: ## Upload the site as one release, switch to it, and keep the last 5 releases and 5 site versions
	@test -n "$(BUCKET)" || { echo "deploy: BUCKET is empty"; exit 1; }
	@test -f "$(SITE_DIR)/index.html" || { echo "deploy: no $(SITE_DIR)/index.html, refusing to sync"; exit 1; }
	python3 scripts/deploy.py deploy $(SITE_DIR) $(BUCKET) $(RELEASE_STORE)

# After verify: pings IndexNow (Bing, and through it Copilot and ChatGPT search) with the pages that just changed
indexnow: ## Tell IndexNow search engines which pages changed (DRY_RUN=1 to print only, ALL=1 for every page)
	python3 scripts/indexnow.py $(SITE_DIR) $(if $(ALL),--all) $(if $(DRY_RUN),--dry-run)

rollback: ## Switch back to the release before the live one and hold it (RELEASE=<id> for a specific one)
	python3 scripts/deploy.py rollback $(BUCKET) $(RELEASE_STORE) $(RELEASE) --hold

resume: ## Clear a rollback's hold, so the 15-minute watch publishes again (a new deploy clears it too)
	python3 scripts/deploy.py resume $(RELEASE_STORE)

# Releases never need it; kept for a file changed in place at the bucket's top (fonts, media, .well-known)
invalidate: ## Invalidate the whole CloudFront cache
	@set -e; \
	id=$$(aws cloudfront create-invalidation --distribution-id "$(DISTRIBUTION)" \
		--paths "/*" --query Invalidation.Id --output text); \
	echo "Waiting for invalidation $$id"; \
	aws cloudfront wait invalidation-completed --distribution-id "$(DISTRIBUTION)" --id "$$id"

# Retries for about a minute while the CDN picks up the new version. curl's own exit status is
# checked before the version (a cut-off transfer fails), and the page must arrive whole
verify: ## Check that each live URL returns 200 and serves the local version (nothing to check while standby is on)
	@to=$$(curl -sS -o /dev/null --max-time 15 -w '%{redirect_url}' https://neon1.tech/ || true); \
	case "$$to" in https://standby.neon1.tech/*) echo "verify: neon1.tech is on standby; the release is in place and unchecked"; exit 0;; esac; \
	$(MAKE) --no-print-directory verify-live

verify-live:
	@version=$$(sed -n 's/.*<meta name="version" content="\([^"]*\)".*/\1/p' $(SITE_DIR)/index.html); \
	test -n "$$version" || { echo "verify: no version meta in index.html"; exit 1; }; \
	for url in $(VERIFY_URLS); do \
		ok=; \
		for try in 1 2 3 4 5 6; do \
			body=$$(curl -fsSL --max-time 15 "$$url") && \
			printf '%s' "$$body" | grep -qF "name=\"version\" content=\"$$version\"" && \
			printf '%s' "$$body" | grep -qi "</html>" && { ok=1; break; }; \
			sleep 10; \
		done; \
		test -n "$$ok" || { echo "verify: $$url is not serving version $$version"; exit 1; }; \
		echo "$$url serves version $$version"; \
	done
	@# The corpus release too, since a corpus publish leaves the site's version as it was
	@want=$$(cat $(SITE_DIR)/knowledge/corpus.json 2>/dev/null); \
	test -n "$$want" || { echo "verify: no knowledge/corpus.json; run make content"; exit 1; }; \
	ok=; \
	for try in 1 2 3 4 5 6; do \
		live=$$(curl -fsS --max-time 15 "https://neon1.tech/knowledge/corpus.json") && test "$$live" = "$$want" && { ok=1; break; }; \
		sleep 10; \
	done; \
	test -n "$$ok" || { echo "verify: neon1.tech isn't serving corpus $$want"; exit 1; }; \
	echo "neon1.tech serves corpus $$want"


##@ Dev (dev.neon1.tech)

# A private copy of the site for looking at changes before they ship (neon1-aws-core edge-dev/).
# The dev branch is "release" in the dev store; any other branch is a preview at dev.neon1.tech/__preview?b=<name>.
# Builds go to .dev-build/, so the working tree stays as it was. Dev deploys are never tagged or announced
DEV_BUCKET ?= neon1-site-dev
DEV_STORE  ?= neon1-site-dev
DEV_DIR    := .dev-build/site
# The branch being shown (default: the checked-out one) and its preview name: lowercase, digits, and dashes
BRANCH     ?= $(shell git rev-parse --abbrev-ref HEAD 2>/dev/null)
DEV_NAME    = $(shell python3 scripts/dev_build.py name '$(BRANCH)')
DEV_KEY     = $(if $(filter dev,$(BRANCH)),release,branch:$(DEV_NAME))

dev-build: ## Build the site into .dev-build/ (CORPUS_TAG may name a corpus branch, e.g. draft/my-post)
	@python3 scripts/dev_build.py prepare $(SITE_DIR) $(DEV_DIR) $(CORPUS_TAG)
	@$(MAKE) --no-print-directory content SITE_DIR=$(DEV_DIR)
	@if [ -n "$(PDF)" ]; then $(MAKE) --no-print-directory knowledge-pdf SITE_DIR=$(DEV_DIR); else python3 scripts/dev_pdfs.py $(DEV_DIR); fi
	@python3 scripts/dev_build.py icons $(DEV_DIR)
	@python3 scripts/dev_build.py measurement $(DEV_DIR)

# Each page's stylesheets become one file and its deferred scripts as few as keep their order (scripts/bundle.mjs); a build step, so the
# source pages keep naming each file
bundle: ## Join each built page's stylesheets and deferred scripts (SITE_DIR=a build; never the working src/app/public)
	@node scripts/bundle.mjs $(BUNDLE_FLAGS) $(SITE_DIR)

# The checks that take seconds; the browser contracts and PDF printing stay on the way to main
dev-check: ## Quick checks on the dev build: scripts, links, bar and footer, built text
	@$(MAKE) --no-print-directory js theme-lint sizes links frame-check static SITE_DIR=$(DEV_DIR)

# ROLLBACK=1 puts an older commit on the dev release on purpose
dev-push: dev-build ## Build and put this branch on dev.neon1.tech (dev: the dev release; others: a preview)
	@if [ "$(DEV_KEY)" = "release" ]; then ROLLBACK=$(if $(ROLLBACK),true) bash scripts/dev-current.sh . ':(exclude,glob)*.md' ':(exclude,glob)docs/**/*.md'; fi
	@$(MAKE) --no-print-directory bundle SITE_DIR=$(DEV_DIR)
	python3 scripts/deploy.py dev $(DEV_DIR) $(DEV_BUCKET) $(DEV_STORE) $(DEV_KEY)
	@if [ "$(DEV_KEY)" = "release" ]; then echo "open https://dev.neon1.tech/"; else echo "open https://dev.neon1.tech/__preview?b=$(DEV_NAME)"; fi

dev-drop: ## Forget this branch's preview on dev.neon1.tech (BRANCH=<name> for another)
	python3 scripts/deploy.py dev-drop $(DEV_BUCKET) $(DEV_STORE) branch:$(DEV_NAME)

dev-rollback: ## Switch dev.neon1.tech back to its previous dev release
	python3 scripts/deploy.py rollback $(DEV_BUCKET) $(DEV_STORE) $(RELEASE)

# Sign-in is a private link that stays the same, plus a dev-access account (passkey or email code)
dev-link: ## Copy the private sign-in link to the clipboard (SITE=admin for admin-dev)
	@python3 scripts/dev_build.py link $(or $(SITE),site)

dev-relink: ## Replace a leaked dev link; every saved copy stops working (CONFIRM=yes)
	@test "$(CONFIRM)" = "yes" || { echo "dev-relink breaks every saved link; run it only for a leak, with CONFIRM=yes"; exit 1; }
	@python3 scripts/dev_build.py relink

dev-signout: ## Sign every device out of dev.neon1.tech (new cookie key)
	@python3 scripts/dev_build.py signout $(DEV_STORE)

dev-allow: ## Let EMAIL sign in to dev.neon1.tech (adds them to dev-access, creating a dev account if needed)
	@test -n "$(EMAIL)" || { echo "usage: make dev-allow EMAIL=someone@example.com"; exit 1; }
	@python3 scripts/dev_build.py allow '$(EMAIL)'

dev-deny: ## Stop EMAIL signing in to dev.neon1.tech (their devices stay in until make dev-signout)
	@test -n "$(EMAIL)" || { echo "usage: make dev-deny EMAIL=someone@example.com"; exit 1; }
	@python3 scripts/dev_build.py deny '$(EMAIL)'



##@ Help

help: ## Show targets
	@awk 'BEGIN {FS = ":.*## "} \
		/^##@/ {printf "\n%s\n", substr($$0, 5)} \
		/^[a-z-]+:.*## / {printf "  %-12s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

# The footer's icons sit on their label's x-height midline, measured on rendered pixels in Chromium and WebKit, desktop and phone (needs Playwright; CI's check job runs it with behavior)
scale: ## Check side margins, title order, and what each size setting moves, on each kind of page at six desktop widths (SITE_DIR=a build)
	node scripts/scale-check.mjs $(SITE_DIR)

settings: ## Check every page type under Controls x Content scales and every theme (overflow, 44px hits, contrast, slider ownership)
	node scripts/settings-check.cjs

first-load: ## Film the first seconds of a load (pill, theme flash, layout shift) in each starting state
	node scripts/first-load.cjs

load-line: ## Check the bar's loading line shows only for a real wait, in the theme's color, in every look (SITE_DIR; BROWSER=webkit for Safari's engine)
	node scripts/load-line.cjs $(SITE_DIR)

whole-load: ## Fail if anything appears, leaves, or moves after a page's first paint, with scripts held back (SITE_DIR)
	node scripts/whole-load.cjs $(SITE_DIR)

drops: ## Check the bar's dropdowns (hover, keys, touch, less motion) and that hover only turns every other dropdown's arrow (ENGINES=chromium,webkit)
	node scripts/drops.cjs

nav: ## Check the menu button and mode switch match (height, pill, border) and neither moves through a menu open and close
	node scripts/nav-check.cjs

# The shared stylesheets are the scale itself, and the not-found one is generated
comma := ,
SIZES_SKIP := src/app/public/shared/neon1.css,src/app/public/shared/pairs.css,src/app/public/shared/doc.css,src/app/public/shared/not-found.css,src/app/public/css/check.css
sizes: ## Check no stylesheet writes a text size, a page width, or a second scaling by hand
	node scripts/size-check.mjs --skip=$(SIZES_SKIP) $$(git ls-files 'src/app/public/*.css' | grep -vxF -e $(subst $(comma), -e ,$(SIZES_SKIP)))

radius: ## Check every corner radius is drawn from the shared scale (--r-xs, --r-md, --r-lg, --r-pill)
	node scripts/radius-check.mjs src/app/public

widths: ## Check a layout changes only at the shared window widths; the older ones are counted and may only shrink
	node scripts/widths-check.mjs --skip=src/app/public/shared/not-found.css,src/app/public/shared/site-frame.js,src/app/public/shared/ui/settings.js src/app/public/css src/app/public/js src/app/public/shared src/app/public/index.html

print: ## Print one page of each kind from six looks: white paper, readable text, no bar or footer, and the screen's look back after
	node scripts/print-check.cjs $(SITE_DIR)

states: ## Check every control in every state and theme, then axe-core on each kind of page (SINCE=dev keeps it to what a change reaches)
	@[ -d tokens/node_modules/@neon1llc/tokens ] || NODE_AUTH_TOKEN="$${NODE_AUTH_TOKEN:-$$(gh auth token)}" npm install --prefix tokens --userconfig .npmrc --ignore-scripts --no-package-lock --no-audit --no-fund
	node scripts/states.mjs $(SITE_DIR) $(if $(SINCE),--since $(SINCE))

ink: ## Check painted pixels: drawings beside words sit on the cut line (docs/DESIGN.md), and stacked rows are evenly apart
	node scripts/ink-check.cjs
	node scripts/line.mjs
	node scripts/arrow-ink.cjs
	node scripts/row-gaps.cjs
