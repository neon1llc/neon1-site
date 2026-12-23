# Documents

How neon1 draws a document: Knowledge Center pages and their PDFs, blog posts, and 1NEON's proposal, invoice, and Word file. A new kind of document starts from this page. The page styles live in `src/app/public/shared/doc.css`, the PDF styles in `knowledge/print.css`, and the Markdown that produces the blocks in neon1-corpus `tools/markdown.mjs`. How to write the words is the corpus's `standards/documentation.md`.

## Anatomy

Every document has the same parts, in this order. Leave out a part that has nothing to say.

| Part | Web | PDF and Word |
|---|---|---|
| Title | The page's `h1` | Letterhead: the logo left, the kind (Form, Guide, Policy, or the shelf's name for a page) right in the mono; then who it's for, the title, and "Filled in" on documents that take writing |
| Summary | The document's summary paragraph | Under the title, large and muted |
| Parts | "On this page" | Forms only: a row of numbered chips, one a part, when there are two to six |
| Short version | Same | A mist panel with a mono label |
| Sections | `h2` heads with "On this page" | Heavy ink heads, no rule; a form's carry a green part number |
| Body | Prose and the blocks below | Same blocks, sized in points |
| Colophon | Edition and date | The footer on every page: the document left, the slogan centered, the edition and month over the page of how many right |

The edition and its month live in the footer, not on the face: a reader checks them, they don't read them first. The published and updated dates stay on the web page.

## Page edges on a phone

Every block on a Knowledge Center, blog, report-a-bug, or feedback page sits on the bar's 24px side gutter (`--sp-5`) at every width narrower than the content column (`--wrap`), so a card's edge, a heading, and the footer line up. A card pads inside its edge. A table wider than the screen scrolls inside its own box, whose edge is on the gutter. The printed pages of a form or template keep their own scaling.

Under 640px a table of three or more columns (not a comparison) becomes a card for each row: the first cell is its title, a column that describes the row (best for, what it covers) follows as plain text, and every other cell runs on from its column's name. The generator writes both as `data-label` and `data-plain` (`labelCells` in `scripts/knowledge-lib.mjs`). Labels in capitals over each value were tried and read as noise. More than about seven rows of one table: sort them into groups under headings, so On this page can jump to each. Two-column tables stay tables and scroll if they must.

## Types

Each type keeps the shape that polished documents of its kind share, so a reader finds things where they expect them. A new document starts from its type's row. Today's proposals, invoices, case studies, policies, guides, and forms already follow theirs. The agreements open on their clauses, not a key terms page; adding one restates legal terms, so it waits on the lawyer list.

| Type | Shape | Taken from |
|---|---|---|
| Proposal | Problem, result, included and not included, options, who does what, schedule, price by phase, acceptance, terms | Consulting proposal practice: summary first, scope tied to the client's success, milestones that carry payments, a proposal that confirms a decision already talked through |
| Agreement | Key terms first (parties, dates, price, caps, governing law), then numbered standard clauses, then signatures; a deal's departures from the standard terms are listed up front | Common Paper's cover page and standard terms; Butterick's Typography for Lawyers for the clause layout |
| Invoice | Who it's from and to, number, issue date, and the amount due with its date by the title; then lines (description, qty, unit, amount right-aligned), total, payments, balance due in bold | Stripe's invoice layout and the common invoice requirements |
| Case study | A green band holding the title and summary, problem, the work, results as a before and after table, after handover; numbers measured and their method stated under the table | Challenge, solution, results, the arc most B2B case studies use, with the metrics box as before and after columns |
| Policy | Plain sections under fixed headings (what is collected, why, who else handles it, how long it is kept); a table where categories repeat the same attributes | CNIL's summarising tables and the layered privacy notice research |
| Guide | Short version, then steps for anything done in order, callouts only for what must not be missed | GOV.UK guidance and step by step navigation |
| Form | Numbered parts, one question a line, the answers' space drawn, no instructions a label can carry | GOV.UK forms (one thing per page, labels over hints) |

## Blocks

Write the block in Markdown; the renderer draws it. Use a block only where the content already has that shape: a numbered procedure is steps, a set of three headline results is figures. Never turn prose into a block to decorate it.

| Write | Drawn as | Use for |
|---|---|---|
| A list where every item starts with **bold** | Numbered steps on a rail | A procedure someone follows in order |
| `> [!note]`, `[!tip]`, `[!important]`, `[!warning]`, `[!caution]`, `[!example]` | A callout | One point the reader must not miss; at most one or two a document |
| `> [!figures]` with items `- **value** label` | A row of large figures, value over label | Two to four headline results |
| `> [!bars]` with the same items, one kind of value | A labeled bar for each, on one scale | A few values whose sizes matter more than their digits |
| A `mermaid` fence with a `%% alt:` line | A drawn diagram with its description | A flow, a timeline, or how parts connect |
| A table column of numbers | Right-aligned tabular figures | Money, counts, times, shares |
| A table with Before and After columns | A bar pair on each comparable row, drawn to one scale | A measured change |

## Data

Taken from GOV.UK's table and summary list guidance and Tufte's data-ink rule.

- Pick the lightest form that holds the data: a sentence for one number, figures for two to four, bars when the sizes are the point, a key and value list for facts about one thing, a table for rows that share columns, steps for order, a diagram for flow or time.
- A visual earns its place when the reader would otherwise do arithmetic or build the picture in their head. Never add one for decoration.
- Numbers align right in tabular figures. Words align left. Never center a column of numbers.
- Tables are open: a heavier rule under the head, hairlines between rows, no vertical rules, no cell fills, no zebra in print.
- Label data directly (the column head, the figure's label) instead of a legend.
- Bars compare like with like: one scale per row, shares on 0 to 100, both bars from zero. A row whose values aren't comparable gets no bars, not a guess.
- On a phone, a compare table becomes one card per row (label across the top, then before, after, bars), so nothing scrolls sideways.

## neon1 flavor: the Field Guide

Professional conventions first, then neon1 on top, in a few fixed places and nowhere else. The direction is the Field Guide (chosen 2026-12-11 over the Letter and the Specification): a printed document that reads like a well-made handbook from a small practice.

- **Type.** Figtree for everything a reader reads, with an 800-weight title at `--fs-4xl` and 800-weight section heads. JetBrains Mono, small and green, for labels a reader scans: the kind, who it's for, the short version's label, callout titles, the footer. Labels are sentence case, never uppercase.
- **Mist.** One pale green wash, `--mist` (`#e8efe9`), behind what a reader acts on or should not miss: answer spaces (`.f`), the short version, callouts other than warnings, the parts chips, and checklists. Muted text on mist is 5.4:1, green 5.3:1, ink 14:1.
- **The mark's curves.** The logo's nested arcs give two graphics and no others: the corner sweep (`sweep()` in `doc-page.mjs`, nested quarter arcs at the letterhead's right edge) and the quarter-arc bullet (`ul > li::before`). Never add a picture that isn't one of these.
- **One green, `#246F38`,** as the one accent: labels, part numbers, bullets, table heads, the after value, bars, figures, the slogan. Diagrams use the corpus palette (pale green fills on a green stroke, orange only for a warning step).

### Expression by family

How much of the Field Guide a document shows depends on what it is for, set by `FAMILY` in `doc-page.mjs` from the document's type. A new type joins the family it behaves like.

| Family | Types | What it adds |
|---|---|---|
| Form | form, and a template that isn't an initialed agreement | The parts chips (up to six) and a green number on each section head |
| Case | case-study | The green band around the title and summary, with a large pale sweep |
| Read | guide, page, faq, comparison, standard | The corner sweep beside the title |
| Quiet | an initialed agreement, policy, and anything else | Nothing past the letterhead: agreements and policies read as the serious documents they are, and an agreement numbers its own clauses |

An example is drawn as the document it fills in. Heads in the corpus carry no "Part 1:" of their own, since the number is drawn.

On paper the green is one token, `#246F38`: Sentinel's light accent and the logo's color. KC PDFs and pages (`print.css`), 1NEON's sheet (`--sh-green`), and the Word files use it for heads, rules, labels, and figures alike. The older `#035704` and the bright `#00A651` rule are retired from documents; one green keeps a page, its PDF, and the logo on it matching.

## Print

- Sizes come from the same `--fs-*` and `--sp-*` names, redefined in points in `print.css`. Never write a size in a component.
- Chromium prints at 672px wide, so a phone-only rule must be `@media screen and (...)`, or it also hits the PDF.
- Color carries no meaning on its own: a head is also heavy, an after value is also bold, a part number also leads its head.
- No solid color bars. The case study's band is the one filled shape, a rounded panel around the title, not a bar across the page.
- Fonts embed in every PDF, the footer included: `knowledge-pdf.mjs` hands the footer template the fonts as data (`FOOT_FONTS`, under the names Foot Sans and Foot Mono) and loads them in the page first, since Chromium's footer loads nothing by URL and uses a data font only once the page holds it.

## Pipeline

One path from the corpus to paper, with nothing written for any one document:

1. **Corpus Markdown** (neon1-corpus) is the only source of words and structure. Fields, signature blocks, checklists, blanks, callouts, and tables are written in Markdown and its few extensions.
2. **Printed pages.** `scripts/doc-page.mjs` turns it into one HTML for the document on paper: the letterhead, summary, parts, short version, and body (`.doc` blocks, `.fields`, `.signoff`, `.sign-blocks`, `li.task`, `span.blank`, from `forms-lib.mjs`). `print.css` styles it, and only `print.css`.
3. **Blank PDFs.** `scripts/knowledge-pdf.mjs` prints that HTML in Chromium, giving tagged PDFs with an outline and a running footer, then `scripts/pdf-ua.mjs` finishes each to PDF/UA-1 (below).
4. **The page is the document.** A form's or template's Knowledge Center page shows the same HTML as its pages, styled by `knowledge/sheet.css`, which `scripts/sheet-css.mjs` makes from `print.css` (scoped to `.kc-sheet`, in points, with print rules on). `js/sheet.js` cuts it into Letter pages with their footers and scales them to the screen. `js/doc-model.js` reads the body into one schema (TipTap on ProseMirror) that writes the same markup back, so the page being written is styled exactly as it prints. Every page type in `FILLABLE` (forms and templates today) gets this by type, with no code per document. A new kind of block needs its markup in step 2 and one node in the model.
5. **Filled PDFs.** The page has one action, Download PDF: the browser's own print of those pages, one page to a sheet of paper, no margins of its own, no gaps. There's no preview to switch to, since the page is the document and always takes writing; every field that takes writing carries a light wash on screen (as a PDF form's fields do in Acrobat), the format bar shows while writing, and neither prints. An untouched page downloads as the blank. Examples and Start over (with Undo in place of a confirmation) are quiet buttons beside it. What someone types never leaves their device.
   - **Every form opens the same way:** who or what it is for, then any number or version, then the date, on one row; people follow.
   - **Every place to write looks the same.** A field is a label over a line in a mist panel. A table cell to write in is the whole cell, and the row's rule is its line. "☐ Yes ☐ No" in the corpus becomes boxes that tick, one choice to a cell or sentence. A document has one date: "Filled in" under the title, or its own Date field when it has one near the top, and the first change writes the day in it.
   - **On a phone the page fits the screen** (`.kc-flow`, under 600px): one column at the site's text sizes, 16px answers, and a table to write in, or of three or more columns, as a group for each row with each cell under its column's name. Printing still cuts Letter pages, the same ones as at a desk.
   - **Drafts.** A draft holds the document, a mark of the edition it was written on, and whether its writer changed the document's own words. It comes back as it was left. After the document changes, the answers move into the new edition, unless the writer changed the words or an answer has no place left. A draft that can't be read never blanks the page. Tabs open on one document follow each other, and a browser that can't store says so.
   - **Loading.** The page shows the printed document before any script runs. If the editor hasn't come by the time the page has loaded, it reloads once by itself, then says it can't be written on yet, with a Reload button.
6. **Pagination.** `js/sheet.js` moves a block that would cross the foot of a page to the next one, with its head or the sentence that introduces it; a section that fits on a page starts a new one rather than split when that leaves at most a third of a page (a quarter for an h3 group). Fields, sign-offs, signature blocks, callouts, figures, bar lists, step items, and table rows never split. The letterhead is on page 1 only; the footer carries the document, the slogan, and the edition over the page number (`footText` in `doc-page.mjs` writes its words for the PDF and, through `data-foot-*`, for `js/sheet.js`), and the three initialed agreements carry initials boxes under their title on every page. On paper a moved block starts a new sheet (`break-before: page`), so the printer never moves it a second time. `knowledge-pdf.mjs` still paginates blank PDFs with its own section rules (`doc-page.mjs` `paginate`); the two agree on what never splits. No document ends on a page under a quarter full when that can be helped: `paginate` first undoes its latest section moves, newest first, while that saves a page, then all of them at once when only that saves one, then sets the document a little snugger (`body.snug`: leading 1.4, tighter paragraph and h2 spacing) and keeps it only when it saves a page. `js/sheet.js` does the same on the page (`.kc-sheet.snug`), so a form's page shows the PDF's page count. (An editor table's `colgroup` measures as tall as its table, so `sheet.js` skips it; counting it once moved a whole table section a page.) Both try the snug setting on any document past one page, since the estimate can miss a page either way (`knowledge-pdf.mjs` checks the printed count). A read or policy that would still run a little past one page also closes up its lists and head spacing (`body.snug.closeup`, `knowledge-pdf.mjs`), kept only when it then fits on one; forms never do, so their pages match the PDF. A longer document that still ends 12 to 15% over a page keeps its short last page rather than tighter type. Every size in `print.css` is a `--fs-*` step; callouts other than warnings and danger, the example included, are the brand green on the wash.

Before either paginator changes, print a document both ways and compare page counts, heads and footers per page, and contact sheets.

## Accessible PDFs

Every Knowledge Center PDF meets PDF/UA-1 (ISO 14289-1). Chromium's `tagged: true` writes the structure tree, language, title, outline, and tab order from the page's HTML, so the HTML is the first place to get it right: real headings in order, lists, tables with `th`, alt text on every image, and a page language. `scripts/pdf-ua.mjs` then adds what Chromium leaves out, with no dependencies and nothing written for any one document:

- **Artifacts.** Backgrounds, borders, rules, list marks, and the running footer are painted outside the structure; each run of that painting is marked `/Artifact`, so assistive technology skips it.
- **Metadata.** An XMP stream with `dc:title`, `dc:language`, and `pdfuaid:part` 1.
- **Role map.** PDF 2.0 types Chromium writes (`Strong`, `Em`, `Aside`) map to PDF 1.7's `Span` and `Div`.
- **List bodies.** A list item's contents move into an `LBody`.
- **Table cells.** A cell that painted nothing (a cell to write in, whose line is the row's rule) has no structure element in Chromium's print; it comes back as an empty `TD` in its column, placed by the other cells' `Headers`.
- **Link descriptions.** Each link annotation gets `/Contents`: the link's own words from the page.

Decoration stays out of the structure in the stylesheet too: draw it as a background, never as a CSS mask over `currentColor` (Chromium prints a masked shape as a tagged XObject drawn twice, which PDF/UA forbids). The outbound arrow is a background for that reason.

Contrast follows the site: text meets WCAG 2.2 AA on its background (4.5:1, 3:1 for large text), and lines to write on and boxes to tick meet 3:1 against the paper and every panel fill (`--write`).

To check, print the PDFs and run [veraPDF](https://verapdf.org)'s PDF/UA-1 profile over them (`verapdf -f ua1 --format text <dir>/**/*.pdf`); every file should pass. veraPDF checks what a machine can, the Matterhorn Protocol's machine-testable conditions. The rest (alt text that says the right thing, a sensible reading order, headings that match the content) is a person with a screen reader: NVDA with Acrobat Reader, or VoiceOver with Preview. `node --test scripts/pdf-ua.test.mjs` (in `make logic`) covers the finishing step itself.

Prior art: WeasyPrint's `pdf/ua-1` variant, Typst's PDF/UA export, Prince's `pdf-profile: PDF/UA-1`, and LibreOffice's Universal Accessibility export all add the same metadata and artifact marks to a tagged print; veraPDF and the [Matterhorn Protocol](https://pdfa.org/resource/the-matterhorn-protocol/) define the checks.

## 1NEON

The proposal, quote, invoice, status report, and closeout record are drawn on one sheet in neon1-1NEON: `components/Sheet.tsx` and `styles/sheet.css`, which redraw this page's rules for the screen and for paper (points in print, the same names). The sheet is white paper with dark ink in all four looks. `lib/pagerule.ts` is the only place a print page rule is written, and `npm run layout:print` prints one of each kind and fails on a blank page. The Word files (`lib/docx.ts`) use the same order, green, and open tables.

## Legal text

Layout only. A signed or filed document keeps its words; a wording change goes on the lawyer list, not into a style pass.

## Checking a change

Run these before landing any change to `print.css`, `doc-page.mjs`, `sheet.js`, or `fill.css`:

1. `make knowledge CORPUS_TAG=content-clean` (rewrites `sheet.css`), then `node scripts/knowledge-pdf.mjs <dir> .corpus/export/knowledge` into a scratch folder, and the same from `origin/dev` into another.
2. Compare page counts per document, and text with the face and footer set aside: body words must not change.
3. Look at contact sheets of every family (a form, a case study, an agreement, a guide, a policy, a page, an example) and each initialed agreement's footer.
4. On the page, in Chromium and iPhone WebKit: every fillable document shows the PDF's page count, the footer reads the same, typing into an answer works, and Download PDF from a phone gives the same pages. Then break it: a script that fails, a draft from the last edition, a second tab, storage that is full, a print that is cancelled.
5. veraPDF's PDF/UA-1 profile passes on every printed PDF (Accessible PDFs, above).
6. `make logic`, `make js`.

## References

- GOV.UK Design System: [table](https://design-system.service.gov.uk/components/table/) (right-aligned numbers), [summary list](https://design-system.service.gov.uk/components/summary-list/) (the facts strip), [step by step navigation](https://design-system.service.gov.uk/patterns/step-by-step-navigation/) (steps).
- [GitHub alerts](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#alerts): the callout syntax and its five kinds.
- Edward Tufte, The Visual Display of Quantitative Information: data-ink, word-sized graphics (the bar pairs).
- Diátaxis, already the corpus's shape for document types.
- [Common Paper](https://commonpaper.com/blog/the-anatomy-of-a-common-paper-standard/): cover page of key terms over fixed standard terms.
- [Stripe on invoices](https://stripe.com/resources/more/invoice-requirements): what an invoice holds and in what order.
- [CNIL summarising tables](https://design.cnil.fr/en/design-patterns/summarising-tables/): one row per data category at the top of a policy.
- [Typography for Lawyers](https://typographyforlawyers.com/): legal documents held to the standard of published work.
- Field guides and handbooks from small studios and public services (the GOV.UK Service Manual's plain heads, the Basecamp handbook's warm voice in a quiet layout): the Field Guide's model of a serious document that still sounds like someone.
