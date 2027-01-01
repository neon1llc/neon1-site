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
| Sections | `h2` heads with "On this page", which names the last one within 56px of the bars, none before the first; where the text can be written, its list follows the heads as they change (`js/section-bar.js`) | Heavy ink heads, no rule; a form's carry a green part number |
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

- **Type.** Figtree for everything a reader reads, with an 800-weight title at `--fs-4xl` and 800-weight section heads. JetBrains Mono, small and green, for labels a reader scans: the kind, who it's for, the Summary label, callout titles, the footer. Labels are sentence case, never uppercase.
- **Mist.** One pale green wash, `--mist` (`#e8efe9`), behind what a reader acts on or should not miss: answer spaces (`.f`), the Summary box, callouts other than warnings, the parts chips, and checklists. Muted text on mist is 5.4:1, green 5.3:1, ink 14:1.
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
2. **Printed pages.** `scripts/doc-page.mjs` turns it into one HTML for the document on paper: the letterhead, summary, parts, Summary box, and body (`.doc` blocks, `.fields`, `.signoff`, `.sign-blocks`, `li.task`, `span.blank`, from `forms-lib.mjs`). `print.css` styles it, and only `print.css`.
3. **Blank PDFs.** `scripts/knowledge-pdf.mjs` prints that HTML in Chromium, giving tagged PDFs with an outline and a running footer.
4. **The page is the document.** A form's or template's Knowledge Center page shows the same HTML as its pages, styled by `knowledge/sheet.css`, which `scripts/sheet-css.mjs` makes from `print.css` (scoped to `.kc-sheet`, in points, with print rules on). `js/sheet.js` cuts it into Letter pages with their footers and scales them to the screen. `js/doc-model.js` reads the body into one schema (TipTap on ProseMirror) that writes the same markup back, so the page being written is styled exactly as it prints. Every page type in `FILLABLE` (forms and templates today) gets this by type, with no code per document. A new kind of block needs its markup in step 2 and one node in the model.
5. **Filled PDFs.** The page has one action, Download PDF: the browser's own print of those pages, one page to a sheet of paper, no margins of its own, no gaps. There's no preview to switch to, since the page is the document and always takes writing; every field that takes writing carries a light wash on screen (as a PDF form's fields do in Acrobat), the format bar shows while writing, and neither prints. An untouched page downloads as the blank. Examples and Start over (with Undo in place of a confirmation) are quiet buttons beside it. What someone types never leaves their device.
   - **Every form opens the same way:** who or what it is for, then any number or version, then the date, on one row; people follow.
   - **Every place to write looks the same.** A field is a label over a line in a mist panel. A table cell to write in is the whole cell (`td.write`), and the row's rule is its line. A blank that is all of its cell, item, or paragraph is ordinary text in the editor, so it wraps, grows, and takes a list; a table cell's width comes from the printed blank, never from what is written. A blank inside a sentence is a small box that widens, then takes more lines. "☐ Yes ☐ No" in the corpus becomes boxes that tick, one choice to a cell or sentence. A document has one date: "Filled in" under the title, or its own Date field when it has one near the top, and the first change writes the day in it.
   - **List styles.** `LISTS` in `js/doc-model.js` names every way a list is drawn (curve bullets, dots, numbers, steps on a rail, checklists), and the toolbar offers each in its Bullets or Numbers menu. They work in text, table cells, callouts, and answers, several at once too, whatever style the document came with. Ctrl or Cmd with Shift and 7, 8, or 9 gives numbers, bullets, or a checklist, as in Google Docs, and 6 connected steps. A new style is a line there and its rule in `doc.css` or `print.css`.
   - **The toolbar's menus** (`js/tool-menu.js`). Bullets and Numbers carry the plain icons every editor has, and each opens the styles of its kind, as in Google Docs. A numbered section head is in Numbers, since it is a numbered list of sections. Add holds the rest in three groups, as Notion's and Word's insert menus do: text (headings, quote, line), places to fill in (field, field beside, long answer, blank, yes or no, signatures), and blocks (table, key figures, note, warning, important). In a table a Table menu has its rows and columns. The menu is part of the toolbar's dock, so the two move as one. A menu opens upward from the toolbar at the foot of a phone or tablet, and downward from the one at the top of a desktop. A press never moves the cursor, so a phone's keyboard stays up. Keys follow the ARIA menu button pattern, as Radix's and Primer's menus do.
   - **Adding** (`js/doc-blocks.js`). A part goes under the block the cursor is in, or in place of an empty line, with a line to write on after it. Forms number their section heads in CSS, and a head added without a number is `h2.plain`. The parts under a form's title follow its section heads as they are written. A list's line made a heading comes out of its list first, and a heading made a list's line stops being one. A link typed without its beginning gets `https://`, or `mailto:` for an address with an @, as in Google Docs. Agreements type their numbers, so one added there takes the next, those after it move up, and "Section 2" in the text follows its section. Charts, bar lists, comparisons, and diagrams are drawn from the corpus and can't be added here.
   - **Removing.** The toolbar's Remove takes out the part the cursor is in and names it. Backspace at the start of a part, or in an empty one, selects it, and the next press takes it out, as in Notion; a key held down stops at the first. In an empty blank one press takes the blank out, and the toolbar's Remove names it while the cursor is in it, in a table too. Highlighting a whole part and deleting takes it out. A highlight that starts in one and ends in another takes what it covers whole and only the words of the rest. One Undo brings any of it back.
   - **Tab.** Goes to the next place to write in reading order (answers, blanks, boxes, lines, and the table cells left to fill in), and Shift and Tab to the one before, as in a web form and a Word form (`js/doc-places.js`). What is in a short one is selected on arrival, so typing replaces it. In a list it nests the item while it can, but not in a checklist, which is there to tick. After the last place it leaves the document, and Escape then Tab leaves from anywhere, so the document is never a keyboard trap (WCAG 2.1.2); the editor's own description says so to a screen reader.
   - **Enter.** At the end of a part Enter adds one more of its kind: an item, a line in a note, a row after a table's last cell (Shift and Enter, or Add a line in the cell in the Table menu, for a second line there). Enter again on that empty one takes it back out and goes on below, one level at a time in a nested list, as in Google Docs, Word, and Notion. A long answer keeps every line, blank ones too, so two paragraphs never land in two fields. A one-line field and a blank have no second line, so Enter goes to the next place to write, and from a note's title into the note. Each Enter is one step to undo (`GoingOn` in `js/doc-blocks.js`).
   - **On a phone the pages are the same pages**, fitted to the screen's width (under 600px). The first press brings them to print size around the finger, as Word's page view does. There the document fills the screen in a frame of its own over the toolbar (`js/sheet-stage.js`), pans every way, and zooms to four times under two fingers, as Google Docs, Word, and pdf.js do on a phone: the document zooms and the tools never change size. Pinching in, or the toolbar's first button, goes back to the whole page, which then keeps a short toolbar while the document is on the screen: that button, Undo, and Redo. The browser's own zoom works everywhere else on the page, and over the document too once it has been used. Before this the browser did the zooming, and the toolbar and its menus had to chase a view that an iPhone reports late. The breaks are the same at any size, so a zoom lays nothing out again. "One column" beside Download PDF shows the document at the site's text sizes instead (`.kc-flow`) and is remembered; it prints the same Letter pages.
   - **It stays quick.** While someone types, `js/sheet.js` only moves what no longer fits (`quick`); trying the snug setting and refreshing the page's index wait for a pause. Pages are laid out again when their frame's width changes, never for the window's own `resize`, which an iPhone sends all through a pinch.
   - **Drafts.** A draft holds the document, a mark of the edition it was written on, and whether its writer changed the document's own words. It comes back as it was left. After the document changes, the answers move into the new edition, unless the writer changed the words or an answer has no place left. A draft that can't be read never blanks the page. Tabs open on one document follow each other, and one a phone put to sleep looks at the draft again as it wakes, before anything is written in it. A browser that can't store says so.
   - **First paint.** `js/sheet.js` and `js/sheet-fit.js` cut the pages, shade the fields, and draw the toolbar and view button before the first paint, so the editor arrives without moving anything. A browser holding a draft keeps the sheet's words unseen until the editor has put the draft back, for a second at most. A slower line shows the printed blank first.
   - **Loading.** The page shows the printed document before any script runs. If the editor hasn't come by the time the page has loaded, it reloads once by itself, then says it can't be written on yet, with a Reload button.
6. **Pagination.** `js/sheet.js` moves a block that would cross the foot of a page to the next one, with its head or the sentence that introduces it; a section that fits on a page starts a new one rather than split when that leaves at most a third of a page (a quarter for an h3 group). Fields, sign-offs, signature blocks, callouts, figures, bar lists, step items, and table rows never split. The letterhead is on page 1 only; the footer carries the document, the slogan, and the edition over the page number (`footText` in `doc-page.mjs` writes its words for the PDF and, through `data-foot-*`, for `js/sheet.js`), and the three initialed agreements carry initials boxes under their title on every page. The download is one drawing of those pages, exactly as many Letter pages tall (`contain: size` in `fill.css`), and the printer cuts it only where pages meet, so it has no breaks of its own to make. Safari, and every browser on an iPhone, adds its own margins and cuts by its own paper, so there each page prints as a box of its own at 76%, the size that fits an iPhone's margins (`paper` in `fill.js`). A long answer's ruled lines are a gradient on the screen and boxes on paper (`ruled` in `fill.js`), since a printed gradient drops a line that falls between two of the printer's pixels. The gap between pages on the screen is one ruled line of an answer, so an answer's lines and breaks are the same with it or without it. A fillable document's blank PDF is cut by the same function (`breaks`, run by `knowledge-pdf.mjs`), so it breaks in the same places as the page. Every other PDF is cut by `doc-page.mjs` `paginate`, which agrees on what never splits. A table that runs onto a page repeats its column names there, as the printer does. Only a paragraph too long for a page is cut, between two of its lines, and fields or cells side by side are each cut on their own; a row of them with under 1.25in left on its page starts on the next. What goes on in an answer lands on its ruled lines. Everything is measured with nothing moved (`.kc-measure`), so the screen, the paper, and a reload always cut in the same places, and the page margins lie over the text (`.sheet-margins`), so a panel that runs on stops where the paper's does. No document ends on a page under a quarter full when that can be helped: `paginate` first undoes its latest section moves, newest first, while that saves a page, then all of them at once when only that saves one, then sets the document a little snugger (`body.snug`: leading 1.4, tighter paragraph and h2 spacing) and keeps it only when it saves a page. `js/sheet.js` does the same on the page (`.kc-sheet.snug`), so a form's page shows the PDF's page count. (An editor table's `colgroup` measures as tall as its table, so `sheet.js` skips it; counting it once moved a whole table section a page.) Both try the snug setting on any document past one page, since the estimate can miss a page either way (`knowledge-pdf.mjs` checks the printed count). A read or policy that would still run a little past one page also closes up its lists and head spacing (`body.snug.closeup`, `knowledge-pdf.mjs`), kept only when it then fits on one; forms never do, so their pages match the PDF. A longer document that still ends 12 to 15% over a page keeps its short last page rather than tighter type. Every size in `print.css` is a `--fs-*` step; callouts other than warnings and danger, the example included, are the brand green on the wash.

The words sit where the PDF prints them, too: `scripts/forms-match.cjs` prints each page from the editor and compares it with the blank PDF word by word, and nothing may be more than 0.8pt away.

Before either paginator changes, print a document both ways and compare page counts, heads and footers per page, and contact sheets.

## A guide's blanks

Forms and templates are written in the editor above. A guide, or the service agreement page, that has a blank, a table to fill, or a checklist keeps its ordinary page and takes the words there (`js/blanks.js`). They stay in the browser (`localStorage neon1.fill.<id>`). Its PDF has real form fields: `scripts/pdf-fields.mjs` marks each place with a link before Chromium prints and turns the link into a field after, numbered in document order, and the page fills the same fields with pdf-lib (`js/vendor`, `scripts/vendor-pdf.sh`). The build stops if a place got no field, and the page leaves the PDF blank if the counts differ.

## 1NEON

The proposal, quote, invoice, status report, and closeout record are drawn on one sheet in neon1-1NEON: `components/Sheet.tsx` and `styles/sheet.css`, which redraw this page's rules for the screen and for paper (points in print, the same names). The sheet is white paper with dark ink in all four looks. `lib/pagerule.ts` is the only place a print page rule is written, and `npm run layout:print` prints one of each kind and fails on a blank page. The Word files (`lib/docx.ts`) use the same order, green, and open tables.

## Legal text

Layout only. A signed or filed document keeps its words; a wording change goes on the lawyer list, not into a style pass.

## Checking a change

Run these before landing any change to `print.css`, `doc-page.mjs`, `sheet.js`, or `fill.css`:

1. `make knowledge CORPUS_TAG=content-clean` (rewrites `sheet.css`), then `node scripts/knowledge-pdf.mjs <dir> .corpus/export/knowledge` into a scratch folder, and the same from `origin/dev` into another.
2. Compare page counts per document, and text with the face and footer set aside: body words must not change.
3. Look at contact sheets of every family (a form, a case study, an agreement, a guide, a policy, a page, an example) and each initialed agreement's footer.
4. On the page, in Chromium and iPhone WebKit: every fillable document shows the PDF's page count, the footer reads the same, typing into an answer works, and Download PDF from a phone gives the same pages. `node scripts/forms-match.cjs <site folder> <folder of blank PDFs>` checks that at a desk's width and a phone's (it needs poppler's `pdftotext`). Then break it: a script that fails, a draft from the last edition, a second tab, storage that is full, a print that is cancelled.
5. `make logic`, `make js`.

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
