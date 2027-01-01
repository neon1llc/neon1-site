# Decisions

The choices that shaped how neon1.tech is built and would be costly to reverse.

## 1. Serve a static site and keep hosting in a separate repository

November 5, 2026

Why: Not recorded.

Instead of: Keeping the site, a chat backend, and per-environment infrastructure code together in this repository, which this change removed.

Commit: adf5bf76

## 2. Load scripts, styles, fonts, and connections only from neon1.tech

November 7, 2026

Why: So CloudFront can enforce a same-origin Content Security Policy.

Instead of: Inline scripts and styles in the page. A new outside origin now needs a policy change in the hosting repository first.

Commit: c430c560

## 3. Make the site the parent design for other neon1 products

November 6, 2026

Why: So a new product starts by inheriting type, spacing, and shared components instead of writing its own. Changes show up in both the site and 1NEON.

Instead of: Each product defining its own design. The shared stylesheet later moved to a pinned package.

Commit: 4283ec16, fc7f3070

## 4. Write public words in neon1-corpus and copy them into the site

November 9, 2026

Why: One place holds neon1's public words, so the site, the chat window, and the Knowledge Center say the same thing.

Instead of: Editing case studies and questions directly in the home page.

Commit: 441bd1ea, 75e72c7b

## 5. Build corpus pages as static HTML from the newest corpus release

November 12, 2026

Why: Search engines, link previews, and readers without JavaScript get whole pages. A new words release reaches the site without a site change.

Instead of: Pinning a corpus tag, committing the built Knowledge Center and blog folders, or fetching words when a page loads.

Commit: 74885e09

## 6. Ship each release whole and switch to it at once

November 11, 2026

Why: A page opened during a deploy can no longer mix a new page with old scripts and come up blank. Rollback takes seconds.

Instead of: Updating files in place and clearing the CDN cache afterward.

Commit: 101be745

## 7. Never change the bytes behind a published font or media path

November 9, 2026

Why: These files are cached for a year, and a tab left open from an older release may still ask for them. A changed file takes a new name, and old files stay.

Instead of: Replacing files under the same name and deleting dropped ones during deploys.

Commit: f41e05f6

## 8. Deploy production only by hand, with a plan and then an approval

December 29, 2026

Why: Not recorded.

Instead of: Deploying on a push to main. A push now deploys nothing, and a deploy stops if the commit or files differ from what was approved.

Commit: d4cc1042

## 9. Join stylesheets and scripts at build time with an in-house script

December 18, 2026

Why: To cut requests: the home page went from 32 to 12.

Instead of: Serving every file separately. The separate files still ship, because 1NEON and some on-demand imports load them.

Commit: 4e66e6e5

## 10. Keep theme family and light or dark mode as separate choices, shared across neon1.tech

November 17, 2026

Why: Changing one keeps the other, and one saved record applies on every neon1 site and portal.

Instead of: A single combined look setting.

Commit: d796fcaf, 7c7cba08

## 11. License the code as source-available and the written copy separately

November 9, 2026

Why: Not recorded.

Instead of: The MIT License used before. Code is under FSL-1.1-ALv2, copy is under CC BY-ND 4.0, and photos and brand marks are reserved.

Commit: 223718a5
