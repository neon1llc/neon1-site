# Documents

How neon1 draws a document: Knowledge Center pages and their PDFs, blog posts, and 1NEON's proposal, invoice, and Word file. A new kind of document starts from this page. The page styles live in `src/app/public/shared/doc.css`, the PDF styles in `knowledge/print.css`, and the Markdown that produces the blocks in neon1-corpus `tools/markdown.mjs`. How to write the words is the corpus's `standards/documentation.md`.

## Anatomy

Every document has the same parts, in this order. Leave out a part that has nothing to say.

| Part | Web | PDF and Word |
|---|---|---|
| Title | The page's `h1` | Letterhead, then the title |
| Facts | Meta line under the title | One strip: a key and value list (`dl.facts`), "For" across the full row |
| Short version | The document's summary paragraph | Same |
| Sections | `h2` heads with "On this page" | Green head over a hairline, never a filled bar |
| Body | Prose and the blocks below | Same blocks, sized in points |
| Colophon | Edition and date | Footer line on every page |

## Types

Each type keeps the shape that polished documents of its kind share, so a reader finds things where they expect them. A new document starts from its type's row. Today's proposals, invoices, case studies, policies, guides, and forms already follow theirs. The agreements open on their clauses, not a key terms page; adding one restates legal terms, so it waits on the lawyer list.

| Type | Shape | Taken from |
|---|---|---|
| Proposal | Problem, result, included and not included, options, who does what, schedule, price by phase, acceptance, terms | Consulting proposal practice: summary first, scope tied to the client's success, milestones that carry payments, a proposal that confirms a decision already talked through |
| Agreement | Key terms first (parties, dates, price, caps, governing law), then numbered standard clauses, then signatures; a deal's departures from the standard terms are listed up front | Common Paper's cover page and standard terms; Butterick's Typography for Lawyers for the clause layout |
| Invoice | Who it's from and to, number, issue date, and the amount due with its date by the title; then lines (description, qty, unit, amount right-aligned), total, payments, balance due in bold | Stripe's invoice layout and the common invoice requirements |
| Case study | Facts strip, problem, the work, results as a before and after table, after handover; numbers measured and their method stated under the table | Challenge, solution, results, the arc most B2B case studies use, with the metrics box as before and after columns |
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

## neon1 flavor

Professional conventions first, then neon1 on top, in a few fixed places and nowhere else: the brand green as the one accent (heads, the after value, bars, figures), small uppercase labels for keys, the letterhead and footer, and diagrams drawn in the corpus palette (pale green fills on a green stroke, orange only for a warning step). Nothing else is colored, so the accent keeps meaning something.

On paper the green is one token, `#246F38`: Sentinel's light accent and the logo's color. KC PDFs (`print.css`, `js/fill-pdf.js`), the 1NEON proposal and invoice (`--pp-green`), and the Word file use it for heads, rules, labels, and figures alike. The older `#035704` and the bright `#00A651` rule are retired from documents; one green keeps a page, its PDF, and the logo on it matching.

## Print

- Sizes come from the same `--fs-*` and `--sp-*` names, redefined in points in `print.css`. Never write a size in a component.
- Chromium prints at 672px wide, so a phone-only rule must be `@media screen and (...)`, or it also hits the PDF.
- Color carries no meaning on its own: a head is also bold and ruled, an after value is also bold.
- No solid color bars. Section heads are green text over a hairline, the same in PDF, proposal, invoice, and Word.

## Pipeline

One path from the corpus to paper, with nothing written for any one document:

1. **Corpus Markdown** (neon1-corpus) is the only source of words and structure. Fields, signature blocks, checklists, blanks, callouts, and tables are written in Markdown and its few extensions.
2. **Page.** `scripts/knowledge.mjs` and `forms-lib.mjs` turn it into the Knowledge Center page's markup (`.doc` blocks, `.fields`, `.sign-blocks`, `li.task`, `span.blank`).
3. **Document model.** `js/doc-model.js` reads that markup into one schema (TipTap on ProseMirror). Every page type in `FILLABLE` (forms and templates today) gets the editor by type, with no code per document. A new kind of block needs one node in the model and its markup in step 2.
4. **Two PDF engines, one look.**
   - Blank and published PDFs: `scripts/knowledge-pdf.mjs` prints the page in Chromium with `print.css`, giving tagged PDFs with an outline.
   - Filled PDFs: `js/fill-pdf.js` (pdfmake, in the browser) prints the edited model, so what someone types never leaves their device. These PDFs are untagged.
   - Both read one token table. `shared/doc-tokens.js` holds the colors and the `--fs-*`/`--sp-*` steps in points, and `print.css` carries the same values; `knowledge.test.mjs` fails when they drift. Neither engine writes its own size or color.
5. **Pagination**, the same in both engines: a head never ends a page; fields, signature blocks, callouts, figures, bar lists, step items, and table rows never split; table heads repeat; the letterhead is on page 1 only; the running footer carries the italic title, the slogan, and the page number; the three initialed agreements carry initials boxes on every page; figures use tabular numerals.

Before `knowledge-pdf.mjs` changes engine or model, it passes a parity gate: print a document both ways, then compare page counts, heads and footers per page, and contact sheets.

Filled PDFs stay with pdfmake. A tagged filled PDF would need a server to run Chromium on what people typed, and that data stays in the browser.

## 1NEON

The proposal (`Proposal.tsx`, `.pp-*` in `app.css`), the invoice, and the Word file (`lib/docx.ts`) follow this page: `.pp-bar` is a section head, not a band, and their tables are open with a green head rule. The Word file keeps each head's text exactly as the screen shows it, because `docx.ts` matches heads by that text.

## Legal text

Layout only. A signed or filed document keeps its words; a wording change goes on the lawyer list, not into a style pass.

## References

- GOV.UK Design System: [table](https://design-system.service.gov.uk/components/table/) (right-aligned numbers), [summary list](https://design-system.service.gov.uk/components/summary-list/) (the facts strip), [step by step navigation](https://design-system.service.gov.uk/patterns/step-by-step-navigation/) (steps).
- [GitHub alerts](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#alerts): the callout syntax and its five kinds.
- Edward Tufte, The Visual Display of Quantitative Information: data-ink, word-sized graphics (the bar pairs).
- Diátaxis, already the corpus's shape for document types.
- [Common Paper](https://commonpaper.com/blog/the-anatomy-of-a-common-paper-standard/): cover page of key terms over fixed standard terms.
- [Stripe on invoices](https://stripe.com/resources/more/invoice-requirements): what an invoice holds and in what order.
- [CNIL summarising tables](https://design.cnil.fr/en/design-patterns/summarising-tables/): one row per data category at the top of a policy.
- [Typography for Lawyers](https://typographyforlawyers.com/): legal documents held to the standard of published work.
