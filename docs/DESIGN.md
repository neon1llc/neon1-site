# Design

How neon1.tech is designed, and the base that 1NEON and every other neon1 surface inherits: the site, the Knowledge Center and blog, 1NEON, Neo, the admin, and the emails. This is the one design source. The values live in `src/app/public/shared/neon1.css`; this page says why they are what they are and how to use them, and the pages below carry the rest.

| Page | Holds |
|---|---|
| This page | Lineage, tokens (type, spacing, color, radius, motion), looks, links |
| [components](design/components.md) | The parts that exist, by surface, and their known gaps |
| [patterns](design/patterns.md) | Placement, navigation, forms, states, mobile, themes, motion |
| [copy](design/copy.md) | The words on screen |
| [documents](design/documents.md) | Knowledge Center pages and PDFs, blog posts, 1NEON proposal, invoice, and Word file |
| [review](design/review.md) | The checklist before reporting a change |
| [testing](design/testing.md) | The browser, device, look, and interaction matrix |

1NEON's `docs/DESIGN.md` lists only what the portal adds.

## Lineage

The site is the parent. `shared/neon1.css` defines the base: fonts, brand colors, the type scale, the spacing scale, helper text, the arrow, folds, and motion. 1NEON loads that file and adds only what is the portal's own (its page title size, its text-field size, its menu rows, its cards), built on the same steps. A component below that does the same again and overrides a step only where it must, with a comment saying why. A new surface starts by inheriting, not by writing sizes.

## Type scale

Every text size is a step. Steps are rem, so a person's own text-size setting scales every page. Pixels are at the default 16px root.

| Step | Size | Use |
|---|---|---|
| `--fs-xs` | 12 | captions, meta, badges, mono labels |
| `--fs-sm` | 13 | buttons, field labels, helper text |
| `--fs-ui` | 14 | menu rows, table rows, secondary body |
| `--fs-md` | 15 | compact body, inputs, card and section titles |
| `--fs-base` | 16 | reading text |
| `--fs-lg` | 18 | lead paragraphs |
| `--fs-xl` | 20 | small headings, large numbers |
| `--fs-2xl` | 24 | headings |
| `--fs-3xl` | 32 | display |

Two rules. Helper, caption, and meta text never exceed 13. A card or section title is never below 15. Display titles are fluid `clamp()` values and the only sizes outside the scale: the landing's headline and view titles, and the page titles of the Knowledge Center, blog, report-a-bug, and feedback pages. The Knowledge Center's form and template sheets are pages of paper and set their own point sizes (`css/fill.css` and the generated `knowledge/sheet.css`). `scripts/scale.test.cjs` (run by `make logic`) fails on any other size written as a number.

## Spacing scale

`--sp-0` 2, `--sp-1` 4, `--sp-2` 8, `--sp-3` 12, `--sp-4` 16, `--sp-5` 24, `--sp-6` 32, `--sp-7` 48, on a 4px grid. The Knowledge Center, blog, feedback and report-a-bug pages, the chat window, and the not-found page use them. The landing's own spacing is still written in pixels, because its scroll-snapped views were tuned by eye; moving it onto the scale is open work.

## Desktop scale and the content column

The rules for size, margins, and text roles are the shared design's: the comments beside the tokens in `shared/neon1.css`, and app-core `docs/DESIGN.md`. What the site adds:

- One root size, set by the build (`scripts/desktop-scale.mjs`): 15px up to a 1440px window, then growing to 18.75px at 2560. Nothing else may grow with the window, because two growths multiply.
- `--side` is the empty space at the left and right of a desktop window, 1.5 to 2.5 inches. The bar, every section, and the footer share one column inside it (`--wrap`), and no size setting changes it. Only backgrounds, the dots, and what is fixed to a corner (Neo, the section rail) may stand in it.
- The bar folds into the menu when it no longer fits its column, by its own text size, so larger controls fold it sooner.
- Rows of the same kind share a role: every card, product, article, and contact row is `--t-item` with `--t-body` or `--t-label` under it, in every section.
- `make scale` checks all of this on each kind of page at six widths and each extreme of the two sliders, and a title that ends up smaller than its own subtitle fails.

## Sizes off the scale on purpose

Every size comes from the two scales except these. The UI audit knows the same list.

- Fluid page-level type and rhythm (`clamp()`): page headings, the hero, section spacing, and the phone menu, which flexes to fit the window.
- `auto` margins that pin a card's foot.
- Invisible tap areas: padding with a matching negative margin.
- Clearance for fixed controls and safe areas: the top bar, the Neo button, and full-bleed bands aligned to the page column.
- The wordmark's letters, sized against each other.
- The top bar's own spacing (bar, logo, and chip buttons), tuned so the bar sits in the same place on every page and surface. A browser check holds it there.
- A 1 to 3px margin on an icon that takes back the blank space inside its own box.

## Looks and color

Two independent choices, kept separately so changing one keeps the other: the family (Sentinel is the default, Matrix is optional) and the mode (light, dark, or the device's). Together they give four looks.

| Look | Family and mode | Notes |
|---|---|---|
| Providence | Sentinel, light | Ground `#F2F4F2`, accent `#246F38` |
| Desert of the real | Sentinel, dark | Ground `#0F0A0D`, accent `#79CF91` |
| Awake | Matrix, light | Ground `--paper`, brand `#035704` |
| Plugged | Matrix, dark | Ground `--void`, accent `--neon` `#6CFFA8` |

Sentinel is a plain sans with no rain. Matrix keeps the mono labels and rain. The page below the rain is solid from its first line: the fade into it lies above that line, both wait unseen while the page rests at its top (a phone browser may draw the page behind its toolbar), and the bar and ground turn as services reaches the bar, measured to the section and never to the window's height (an iPhone's window grows as its toolbar slides away). On the site the choice is `data-site-style` and `data-site-theme` on `<html>`; in 1NEON it is `data-style`, `data-theme`, and `data-look`. Components read semantic tokens (`--accent`, `--text`, `--muted`, `--panel`, `--line`, and for status `--err` and `--warn` on the site, `--red`, `--amber`, and `--ok` in 1NEON) and never a literal. Text contrast meets WCAG 2.2 AA on every ground. Colors outside token blocks are known debt (about 370 literals); new code adds none.

## The Matrix landing

The rain screen is dark in either mode. Everything on it (bar, mode switch, menu button, pills, rain controls, Neo, an open menu or panel) takes Matrix's dark side. Two things follow the visitor's mode there: the header logo and Neo's button, Matrix green with no glow in light and glowing in dark. The switch still shows and changes that mode, which also applies below the landing and on every other page. When the mode changes, the logo and Neo only fade their glow up or down, with no blink; other neon parts keep their flicker. Reduced motion changes at once. A new control on this screen joins the selector list in `css/site.css`; `make behavior` compares the two modes.

### The pill's switch

Everything in the switch is one average of the two looks on one clock (2.8 seconds, `js/pill.js`). The page cross-fades, each pixel the weighted mix of old and new. Ripples bend it from the middle of the screen (`js/pill-waves.js`): Safari applies the filter to a view transition's snapshots, and Chrome and Edge, which ignore it there, apply it through a clear pane over them (`backdrop-filter`). Firefox gets the fade alone. The wordmark crosses above the ripples in a straight line (`js/pill-mark.js`), its outline drawn between Figtree's and JetBrains Mono's from paired points (`scripts/pill-glyphs.py`; rerun it when a font file or the wordmark's weights change). In Chrome and Edge the bar's logo and links also move the few pixels between their two places. No other block gets a move of its own.

The clock starts once the new look's first frames are drawn (0.7 seconds at most), so the heavy start is not seen. No page can require a graphics chip: where those frames come late, the switch goes on without the ripples.

## Settings and themes

The footer's preferences button (sliders; a cog is only ever an organization's Settings) opens `<n1-settings>` (from `@neon1llc/ui`, copied to `shared/ui/` by `scripts/tokens.sh`), the one place to set theme, mode, size, motion and cookies. It replaces the footer's matrix and sentinel words. The bar keeps only its light/dark switch; the theme is chosen in Settings, or with the pill on the landing. One record, the `n1_look` cookie on neon1.tech (`theme.mode.size.motion`), applies on every neon1 site and portal; "use here only" keeps a record under `neon1.prefs.site`. `js/theme.js` reads that record before first paint and applies it: the structure (sentinel or matrix), light or dark, and for a theme with its own palette (harbor, ember, dusk, ink) `data-pair` and `data-pair-mode`, whose palette is `shared/pairs.css` on Sentinel's structure. Size sets `--ctl-user`, which the control scale and Neo's button multiply. Any new color must come from the tokens a pair sets (`--accent`, `--ink`, `--surface`, `--line`, ...), never a literal green: a literal shows through on every pair. Prior art: GitHub appearance, VS Code's preferred light and dark theme, Radix Themes' appearance and scaling, Linear's preferences.

## Themes: a palette only

A theme (sentinel, matrix, harbor, ember, dusk, ink, each light and dark) only fills the role tokens (ground, surface, ink, rule, accent, state, ramp, glow) from `@neon1llc/tokens`; components read roles and never a theme's name, so structure, layout and behavior never change by theme. Matrix's rain, rabbit, glow and mono type are an opt-in effects layer on `data-effects="matrix"`, and `data-rule="blend"` marks the themes that draw the accent blend. Old stored values keep migrating. `scripts/theme-lint.mjs` fails when a file names a theme more often than `theme-lint.baseline.json` (a ratchet: fix a reference, then `node scripts/theme-lint.mjs update`). The full role table is in neon1-app-core `docs/DESIGN.md`.

## Shape and targets

Corners: one scale, `--r-xs` 4, `--r-md` 8 for panes, chips, controls, and cards (`--glass-r`, `--r-sm`, and `--r` are aliases), `--r-lg` 12 for dialogs and sheets, and `--r-pill`. Primary touch targets are at least 44 by 44. Fields are 16px or larger on a touch screen. Focus is a 2px ring on `--focus`, offset 2.

## Wordmark

The scaled wordmark is branding only: the logo lockup in the bar, the landing's hero, and the footer's brand mark (and the same three in 1NEON and admin). In menus, nav items, headings, eyebrows, cards, tables, and running text, `neon1` is plain text at the text's own size and weight, always lowercase (wrap it in `.lc` where the stylesheet sets capitals). Do not wrap the name in the lockup to "brand" a sentence or a heading.

Where it is branding, the "1" keeps the surrounding size and weight, so it stands at its figure height. "neon" is drawn larger so its lowercase height meets that figure height, and lighter so its strokes, thickened by the larger size, match the "1" stroke. A weight change alone moves no height (a face's x-height does not depend on its weight), so size and weight are matched together. The values come from each face's metrics, measured by rendering them at 6x and comparing ink height and stem width:

| Face | Used for | `neon` size | `neon` weight | `1` |
|---|---|---|---|---|
| JetBrains Mono | Matrix logo, hero, footer mark | 1.3em | 450 | 1em at 700 |
| Figtree | Sentinel logo, hero, footer mark | 1.36em | 530 | 1em at 700 |

Markup is `<span class="wm"><span class="ne">neon</span><span class="one">1</span></span>` (the bare `.ne` and `.one` pair also works inside an element that sets the look). The properties `--wm-ne`, `--wm-ne-w`, `--wm-one`, `--wm-one-w` hold the numbers (`:root` has the mono set, and Sentinel's `data-site-style` or `data-style` switches to the Figtree set). Where a branded mark's face does not follow the look, say so on the wrapper: `.wm-sans` or `.wm-mono`. Color, glow, size and letter spacing come from the surrounding element. `make behavior` measures every pair on the page (the "1" height against the mean of the n, e, o heights within 0.5px, and the stems within 12%, in Sentinel light and Matrix dark). Print (the PDFs) and email set the name in their own styles.

### bright

Bright's logo is Echo: "bright" drawn as three nested tracks per letter with a star over the i, and its app icon is the Echo b. Both come from `brand/` (`icon-bright-wordmark`, `icon-bright`); never set the name in a font to stand in for them.

The name is lowercase "bright" wherever it brands or labels: the logo, tab titles (`<title>bright</title>`, `Lesson · bright`), the app bar, menus, nav items, and short labels. It is "Bright" only in formal running text: sentences in legal terms, the Knowledge Center, emails, and help prose ("Bright keeps your work private."). Never "BRIGHT", and never "Bright Learning" as a name.

## The cut line

Take the lowercase letters with no neck (b, d, f, h, i, k, l, and t have one) and no tail (g, j, p, q, and y have one). That leaves a, c, e, m, n, o, r, s, u, v, w, x, and z. Cut them directly in half. That horizontal cut is the line vertical centering happens on, for the text, its icons, and anything else beside it, for every fully lowercase word.

It is written once, in `@neon1llc/tokens` (`neon1.css`, "The cut line"):

- `.ink-row` holds the words and what stands beside them, on one baseline.
- `.ink-x` is the drawn thing (an icon, a switch, an X, an arrow), `--ink-h` tall. `.ink-before` draws it as the row's `::before`, as a bullet.
- `.ink-tap` is the 44px target around a drawn thing in that row.
- `--ink-arrow-lift` is the same line for the small arrow that runs inside a sentence.
- `--ink-at` is where the line crosses a drawing that isn't cut in half by it, as a share of its height (bright's b, .624: its bowl stands on the line, not its stem).
- `.ink-free` lets a drawing stand taller than its words without making the row taller.

A drawing's ink sits in the middle of its own box; one that doesn't is fixed in the drawing. No page, panel, or product writes an offset of its own (`top`, `margin-top`, `vertical-align`, `translate`) to line something up with words. Words with a capital are centered on the capitals instead (`.ink-cap`, `--ink-arrow-lift-cap`).

`make ink` runs before every deploy, in Chrome's and Safari's engines: it finds those letters in the real words, draws the line from their painted pixels, and fails when anything beside them is centered more than 0.25px off it, plus what the browser rounds when it moves a line of text to a whole screen pixel (up to 0.17px in Chrome and 0.33px in Safari, at the 3x the check uses).

`@neon1llc/tokens/tools/line-check.mjs` measures it in each product's own tests. It opens the product's screens and finds everything drawn beside words by itself (icons, dots, arrows, logos, switches, `::before` and `::after`), so a new one is covered the day it is added, and it fails when one stands more than 0.75px off. Two marks tell it what it can't see: `data-cut` on a drawing the line doesn't cut in half, and `data-off-line="why"` on one that isn't meant to stand on the line. A web font has its line measured too: `size-adjust`, `ascent-override`, or the file itself has to put the middle of its letters where the others have it.

`pins-check.mjs` fails a product's tests when it holds one shared package in two versions, or has stayed on an old one for more than a week.

## Links

A link that stays in the product is underlined thinly at 55% of its color and takes the full color on hover and focus. A link that leaves (`a.ext`) is bold, never underlined, and ends in the northeast arrow. Same in every look and mode. The arrow is drawn in one place, `neon1.css`, for `.ext` and the chat's links. A product never draws or moves it: in React it writes `OutLink` (`@neon1llc/portal/out-link`), which also keeps the arrow with the last word and centers it on capitals (`.ext.cap`) or lowercase letters.

## Link rows

A row of links is lowercase, with a `.sep` backslash between each and the footer's wide spacing: `.link-row` in `css/frame.css`, spaced as the footer's policy line. Proper names and acronyms keep their capitals (1NEON, AI). A document named inside a sentence keeps its title, as the monitoring bar's "Privacy Policy" does. In a panel, a link row at the foot sits under a rule, apart from what is above it, as in Neo's window.

Panel text is lowercase: titles, group labels, rows, buttons, and status lines ("code sent to …", "verified: iPhone"). Only a full sentence ending in a period, such as an error, takes sentence case.

## Footer

Discover (what to read), cultivate (1NEON and bright), and contact, in that order, then the legal strip. Above 1000px the mark takes the left half and discover starts where the page's right column does; contact is as wide as its longest line and ends where the rule under it does; cultivate starts exactly halfway between their headings. On phones: discover on the left, cultivate over contact on the right. The footer above and below the line stands on the same two columns (`--foot-cols`). The strip is three rows one gap apart: news, the copyright, and the policies at the left; preferences on the first row and the reports on the third at the right. A row with underlined links keeps room for the line, so the rows look evenly apart. On phones the strip is one column, the reports last, level with Neo's launcher. Links that stay on neon1.tech, the products included, are underlined; only links that leave end in the arrow.

## Panels

A settings-like panel is the settings panel: its classes (`n1-settings`, `-head`, `-x`, `-body`, from `shared/ui/settings.js`), a title and the X on one line, small muted group labels, a rule between groups, switches for on or off, and at most one button per step. It never ends in a full-width Close button. The privacy panel (`js/amplify-consent.js`) is the pattern:

- What can't be turned off sits under "essential", a shade back, what can under "optional". Each optional item stands alone, with neon1's own bullet in the theme color while it's on; no switch rules another.
- An item that needs explaining has an (i) against its label (`infoButton`, `infoNote`, and `wireInfo` from `shared/ui/settings.js`), which opens one floating box that moves nothing: by hover or keyboard focus, or held by a click or tap; closed by Escape or a press elsewhere. Where something is kept, the note ends on how long, on its own line in the theme color, with no period.
- Something that can't be changed shows the same switch, on, with a lock in its knob. It never moves; hovering, focusing, or pressing it says why.
- One thing is asked per step, and the step in hand stays whole on screen with the keyboard up.

Taken from Inclusive Components' toggletips (a real button that answers to press as well as hover), cookieconsent's read-only categories, and GitHub's device verification (only the code is asked for).

## Components that already inherit

- Helper text: `.helper` is one style for every hint, caption, and status line, and `.helper.warn` is the same line in red. A problem is never different text in the same place.
- Links, arrows, and folds follow the website rules in the corpus design standard. The wordmark follows the rule above.
- Motion uses `--t-fast`, `--t-base`, `--t-slow`, `--t-open`, and `--ease`.

## Adding to it

1. Use an existing step. If none fits, change the design, not the scale.
2. If the scale really lacks a step, add it here, in `shared/neon1.css`, and say why in the commit.
3. A one-off size gets a comment on that line naming the reason. A reviewer should be able to find every exception by searching for the comment.

One standing exception: a Knowledge Center form or template page draws its printed pages (`.kc-sheet`, `knowledge/sheet.css` and `css/fill.css`), set in points and inches so the page you write on is the PDF you save. Its sizes are print measures (8pt reads as 10.7px), not screen steps, so a measured audit's off-token findings inside `.kc-sheet` are expected. Its boxes to tick are 24px to press at any size, and its fields are more; a blank inside a sentence is as tall as its line (WCAG 2.2, 2.5.8, inline), and on a phone those lines are set further apart.

## Depth

"Start wherever you are" under services (`.start`) is four stops, not cards: a small drawing, the situation, the usual first engagement from it as the one link (stretched over the whole stop), and what comes out. Every drawing is the same three joined blocks: gray strokes are what the visitor has (dashed where it is only an idea or unbuilt), green strokes are what the work adds (a plan, the rest of the build, a mended join with a check, a framed and documented whole); both are drawn at rest, so nothing waits on a script. The stops sit on one thin rail through the drawings' centers (a line down the left on a phone), joined and unnumbered, the drawing on a page-colored patch so the line never crosses it. Each drawing takes 2.9 times `--t-open`. `js/start.js` draws the green once when a stop first shows (after the block's own fade) and again on hover or focus, and hides it beforehand only when it can play it. The joined stops are GOV.UK's step by step navigation, and a small drawing that carries the meaning is from Stripe's and Linear's product diagrams. From Softeq (softeq.com) the site takes three content ideas and none of its look: taking work on at any stage, named engagement models each with when to choose it (the Knowledge Center's Ways to engage page, from neon1's own five), and case studies that state the engagement and open with highlight facts (`.case-facts`, the Knowledge Center's Engagement and Highlights facts). Its industry pages, logo walls, review carousels, and office lists were left out.

Each service card opens with a drawing in the same language (`.svc-art`, kept in `scripts/corpus.mjs` as `SVC_ART` by card key, since it is the site's art and not corpus words): what the visitor has in gray, what the service adds in green. Custom software is a new panel inside an existing window, workflow automation is green joins between three systems, cloud is a dashed server becoming a green stack, modernization is an old block becoming a new one, networks is green boundaries around device groups, security is a green perimeter and check around a system, and tech support is a check on a computer and phone. They draw in as each card shows and again on hover (`js/start.js`, 2.2 times `--t-open`), and stay drawn under reduced motion. References: Oxide and Stripe, which give each capability a small drawing of the thing itself, and Linear, whose drawings use the product's own parts rather than icon sets.

The landing's 1NEON screens are one snapping row (`.shots`, `js/shots.js`): native scroll and scroll snap, the middle screen at full strength and its neighbors dimmed by a view timeline (a class where the browser has none), previous and next buttons before the row, one dot per screen, and a polite status line. It loops by parking the first or last screen beside the current one with CSS `order`; no screen is copied. Taken from Embla (the loop), Swiper (centered slides), and Apple's and Linear's product pages (peeking, dimmed neighbors). Retake the screens (Home, a project's timeline, the phase board, updates, files; MATRIS on dev, cropped below the demo strip) when the portal changes, at 1040 by 624, light and dark. Dots sit above the row and arrows below it, and the row is sized from the small viewport so a whole screen and its controls fit under the bar on a phone held either way.

Craft (`#craft`, work until 2026-12-18; old links follow) is four client cases that lead with their result, drawn (`.case-fig`; the fields are `figure_label` and `figure` in the corpus). Each card reads, top to bottom, label with the open arrow, the figure, the title, the role, and the need and the work (the figure and the opened study tell the rest). The figure is a before row and an after row, each a value and a track: an amount is a bar drawn to scale against the other (an svg whose width is its attribute, since the policy allows no inline style; at least 3px), a word is a block, the blocks of a row sharing the track equally. Both tracks start at one x in every card, the value column is one width that fits the longest value at 24px, and every figure is the same height; the before bar and blocks are gray and the after ones brand. The first time a figure is seen the before bar fills and then the after bar, once, on `--t-open`. The word figures play once too (`js/case-fig.js`): systems that became one come down into the after row, join, turn their shared borders counterclockwise into dashes between their names, squeeze, and open out as the outcome (`data-merge`, when several blocks become one); what moved into one place drops out of the servers, a ring closes around it, and a dashed line leads to the VPN (`figure_link` in the corpus). The markup is always the finished figure, so reduced motion, motion off, and no script show it complete. From 641px the four cards are two equal columns on a shared grid (`subgrid`, so titles and needs line up across a row; without it each card is its own column), and below about 820px the value sits over its track, because three word blocks and a value no longer fit side by side. Up to 640px they are one sideways row, each 82vw with the next peeking, from the page's 24px gutter to the gutter at both ends, with no edge fade, and under it one centered line of previous, four dots, and next (the 1NEON screens' own `.chip.arrow` and `.shots-dots`, with a taller target around each dot; `js/views.js`). Other work is an always visible ruled list under it, a title and then dates and kind at the right (under it on a phone), the whole row opening the link, and one closing link to all case studies. The idea comes from Stripe's customer stories (the number first), the dated one-line rows of Linear's and Vercel's changelogs, and Apple's product galleries (dots between two arrows).

A case's Knowledge Center page opens with the same figure under its title and summary (`caseFigure` in `scripts/knowledge-lib.mjs`, styled in `css/frame.css`, which both pages load), then its facts. Every page ends in Read next: cards of the page's kind, title, and the document's first sentence, three at most; a case offers its service and then the next client case, a service the case that shows it first. The case shelf's cards show each client case's headline result beside the PDF mark. From Stripe's customer stories (the number first, the product next) and Intercom's suggestions that follow the page.

The blog's index (`scripts/blog.mjs`, `css/blog.css`) is a line of days, newest first: a date is written once, always the same way, with that day's posts beside it as plain entries (title, one sentence, topic, minutes) and no boxes. From 761px the days are their own column and the one being read stays in view. Topics are named by what a reader came for, and become buttons (`js/blog-topics.js`, `?topic=`) once there are eight posts. Lists scan faster than cards, and the single dated stream is Simon Willison's and Linear's changelog. The timeline page puts the same posts among the work.

A post's cycles (a `cycles` fence in the corpus, `js/cycles.js`, `css/cycles.css`) are one loop with the first step at 12 o'clock: every step on a ring, each cycle a stretch of it with an arrow into the next, as long as its own steps need. What a step covers stands outside the ring, and a word used in several steps is joined by a thread across the middle, from one step's mark to the other's, faint until its step or word is lit. The words under the loop say what the lit threads join, and a table under that lists every word that runs through more than one cycle, with the steps that use it. A light travels from step to step until a person points, presses, slides, or uses the arrow keys; the middle says where it is and pauses it. Reduced motion or motion off starts it paused. On a phone the outer words become dots, and the lit step's words are 44px chips under the loop. Labels shrink only when enlarged text runs out of room between spokes. There are no tabs, so nothing is hidden behind a choice. The script draws from the list in the page, which is the whole figure in print and without a script. The ring of labels with threads through the middle is Holten's hierarchical edge bundling (D3), and the arcs are Circos's.

Saga's chart is a strip of months (`scripts/saga-strip.mjs`) drawn at build from the dated rows under it, from the first row to the page's own month: a point at its date, a range as a bar, marks that would touch stacked upward, years under it, and "neon1 LLC formed" the one labeled point. Gray is what was there before neon1 LLC, green the work since, as in the landing's drawings. Its words are HTML on the same percentages (a gap svg's width attribute), so they stay 12px at any width, and a mark links to its entry in the list. A single day is drawn in its half-month's column (days 1 to 15, 16 to the end), so stacks stand straight; ranges and the formed mark keep their dates. The strip is one image to assistive technology, its marks are out of the tab order (the list says the same), and touch leaves them alone, since they are about 5px. Time drawn to scale is from GitHub's contribution graph and Observable's timelines.

A screen opens large in a `<dialog>` (`.shots-view`) over the case layer's scrim: one screen per page of a snapping row, each its own scroll box, so a zoomed screen pans by scrolling and only an unzoomed one hands a swipe to the row. A double press zooms to that point, a pinch or Ctrl with the wheel zooms freely to four times, a single press closes, and opening adds a history entry so Back closes it. Taken from PhotoSwipe (press to close, double press to zoom at the point, swipe only when fit), GitHub's image viewer (whole-page scrim, small controls at the edges), and this site's case layer (history, focus return).

On a phone the service cards are a wheel (`css/svc-motion.css`, `js/svc-motion.js`, `data-svc-motion="wheel"`): a drum the finger spins freely, and the shutter under it unrolls the drum into the plain list as one rigid belt and winds it back in, always turning into the page over the drum's top, landing on the first service. A side card comes to the front on its first tap; the front card opens its details. The shutter is the wheel's base: one button, a box with a service card's surface, border, corners and shadow, flush under the wheel, as wide as the card turned in just above it (`--shutter-w`: four zero-size marks at that card's corners, read where the browser places them under every transform above them, taken at the wheel's bottom line on every frame the drum turns, the width passing smoothly from the card coming to the front to the one after it; the card's offset from the wheel's left edge (`--shutter-x`) goes with it) and easing to a card's whole width in step with the belt, on the belt's own smoothstep (`cubic-bezier(1/3, 0, 2/3, 1)`), as the first card drops down the line, and back on roll-up, its top fading to nothing into the wheel's own fade (`--fade`, which goes to 0 in the list, where the box is whole a card's gap below the last card), with the bold arrow centered in it in the link green (`--brand`): down while they are a wheel (it opens down), up while they are the list. The whole box is the target (48px tall), `aria-expanded` follows the state, and the arrow turns with the unroll. Desktop shows the grid and has no shutter. Reduced motion, no script, a short screen, or a wider one get the plain list. Why, and the treatments it replaced, are in [design/motion.md](design/motion.md). Taken from iOS picker wheels (free momentum on a drum), Apple's product pages (restrained, physical motion), and Material's motion guidance (hierarchy first, motion that explains a change of state).

On a phone, or wherever there is no hover, Neo's round button (`shared/chat.js`, `shared/chat.css`) tucks below the screen edge while any page, or 1NEON's inner scroller, scrolls down, and returns on scroll up or within 64px of the top, so it never sits on the words being read. It needs 16px of travel to change direction, ignores the rubber band past either end, resizes, and the keyboard opening, and stays while Neo is open, the button has keyboard focus, or a badge shows on it. On a Knowledge Center document (`.kc-text`) it also stays away on the way back up, until the top of the page or the end of the text. A mouse on a wide screen is unchanged. Taken from Material's floating action button (hides on scroll down, returns on scroll up) and Safari's own toolbar. Separately, at every width and on every page that loads `shared/chat.js` (the site and 1NEON's public pages), the button never covers a visible field (input, textarea, select, contenteditable, not under 8px): a field within 8px of its resting place, read from its computed position and size, tucks it at once, and it returns once that place has been clear for 200ms, so fields passing under a scroll do not flicker it. A badge holds it against the scroll tuck but not against a field; an open window or keyboard focus holds it against both.

Every control in Neo's window has a 44 by 44px hit area on a phone or a touch screen, by its own box or an invisible `::before` that grows out from it without moving anything or touching a neighbor's; links inside a sentence are exempt (WCAG 2.2, 2.5.8). Its corners sit on the scale: the window 8, the field, send, and tools 8, the chips and badges pills.

Neo starts from where you are: on a Knowledge Center or blog document page its first starting question is about that page, built in `js/neo.js` from the page's h1 and its breadcrumb's section (never the address), and the other three stay; 1NEON and every other page keep the four standard questions. Taken from Intercom's page-aware suggested replies.

The landing layers by paint alone (`css/depth.css`): no motion, and nothing in print or forced colors. Its tokens are set per look: `--depth-edge` and `--depth-shade` under each section edge, `--depth-tint` for every other section, and `--depth-glow` behind headings. Cards take the two shared steps from `shared/neon1.css`, the same on the site, the Knowledge Center, and 1NEON: `--lift-1` at rest and `--lift-2` under a pointer or on the one thing to act on, over a surface a clear step lighter than the page (Sentinel `--surface` #FCFDFB light, #1A1412 dark). Each step is three layers (contact, near, far); dark looks light the top edge over a deeper black, in neon for the Matrix look. No one-off card shadows. What floats over the page (a product screen, the case panel, a dialog, a notice) takes `--lift-float` instead: the cards' gray on light, and on dark a glow in the theme's own accent, even on every side and fading to nothing 120px out. Light looks cast shadows. A shadow can't be seen on a near-black ground, so dark looks lift the surface and light its edge, in neon for Matrix. `data-depth` on `<html>` picks `layered` (in use), `edge` (shade and cards only), or `glow` (light without sheets). After the layered shadows measured on stripe.com and oxide.computer, and the faint radial light on linear.app, on 2026-11-24.

## The menu

The phone and tablet menu (the overlay at 1040px and under) is a column of separate cards over a scrim, each link its own card one spacing step apart (`--sp-2`; two between the section links and the places elsewhere), with its mark and arrow inside and every card at least 44px tall. In every theme the light right arrow at a card's end means it leaves this page for another one on neon1 (about, knowledge, blog, and both portals), and a section of this page is its name alone. The cards swing in from the top right corner at `--menu-ease` over .4s, alternating a 6-degree tilt, 45ms apart; a close plays the same motion backwards, last card first, in .25s. Less motion shows one 120ms fade, and the app's motion setting off shows no animation and cards at full opacity. The bar's logo and button are not part of the menu and never move.

Palette: a card is a vertical gradient from `--card-top` to `--card-bottom` (lit at the top), a 1px border in the brand color at .28 (full on hover and focus), and the deep shadow `--lift-deep` (a contact shadow and a long one, in `--deep-shadow-rgb`; pure black on dark looks). Over Matrix's rain landing it is off-black with the rain's green in either mode; anywhere else Matrix's menu follows light and dark as every theme's does. Sentinel uses its own surface and ink, the accent on hover and focus. Text holds 4.5:1 and icons 3:1 over both ends of the gradient in rest, hover, focus and current (measured from rendered pixels: labels 14 to 15.5 at rest, 5.9 to 17 on hover or focus). Sentinel softens that shadow: light is `0 1px 2px` at .06 plus `0 6px 18px -6px` at .16 in the ink-green; dark is `0 1px 3px` at .3 plus `0 6px 22px -8px` at .55 in black. Matrix keeps its deeper one. `--card-top`, `--card-bottom`, `--lift-deep` and `--deep-shadow-rgb` are the only additions to the scale.

Between the groups (the section links, the places elsewhere on neon1, booking a call) sits a line 2px thick (`--sp-0`) in the theme's accent at .7 (`--brand-rgb`: Sentinel green, Matrix neon), as wide as the cards' outer edges and centered in the 16px gap. It is a `::before` on each group's first card, so it adds no layout and the cards stay where they were; it measures 3.4:1 against the Sentinel light scrim, 5.4 to 7.9 on the others.

Prior art studied: the concept boards of 2026-12-15 (a stack of separate cards from the top right corner, a floating panel, and panes turning up out of a blurred scrim); only the first was kept.

## Contact

Left aligned like every section. The lead line comes first, then two lists that start on one line: from 1001px two equal columns with `--sp-7` between them (ways on the left, facts on the right), below that the ways and then the facts. The ways (`.ways`) are ruled rows like the code groups under products: the title at `--fs-lg` bold, one helper line at `--fs-sm` muted, at least 56px high, the whole row the target. The message form is the first row and unfolds under it at the column's width; the outbound rows carry the northeast arrow in the same right-hand column as the fold's arrow, drawn a little larger so its ink is as tall, with its ink's right edge on the column's edge. The sign-up row has two links (the title and the guide), so it is not a stretched target. The facts (`.fit`) are one fact to a line in a 96px label column, with no separator characters; adjacent facts that are only a link share one line. The layout follows the contact pages of Stripe and Linear (choose a way first, the details beside it) and the GOV.UK summary list (one fact per line). Without script the form row stays hidden and the rest work. `scripts/behavior.cjs` measures the columns, the label width, and the row heights.

## What this was built from

Said plainly, so it can be corrected:

- The landing page's layout, header, and hero sizes came from a measured study of ten admired sites (Stripe, Linear, Vercel, Oxide, Raycast, rauno.me, Family, Teenage Engineering, Arc, and Apple's MacBook Air page): their computed fonts, sizes, weights, headers and backgrounds at 1440 by 900.
- 1NEON's features came from a survey of open-source project, CRM, and wiki tools (68 searches, 765 repositories), chosen by what to reproduce or replace.
- Accessibility and navigation come from the adopted corpus standard, Design and accessibility (WCAG 2.2 AA, the Nielsen Norman Group heuristics, and the GOV.UK Design System).
- The type and spacing scales follow the shape of GitHub Primer, Radix, and Tailwind scales (a short named ladder, rem units, a 4px grid). Their current values are compared below.
- Checked against the live pages on 2026-11-22. GitHub Primer: type steps 12, 14, 16, 20, 32 and 40px, code 13px, and a size scale of 2, 4, 6, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48 and up (not a strict 4px grid); radius 3, 6, 12, full. Radix Themes: type 12, 14, 16, 18, 20, 24, 28, 35, 60px and space 4, 8, 12, 16, 24, 32, 40, 48, 64 (all multiples of 4). Stripe Apps: spacing 2, 4, 8, 16, 24, 32, 48, the same ladder as ours, with documented empty, loading, toast, and banner patterns that review.md follows. Linear: a theme comes from three variables (base color, accent, contrast) in LCH, which is the model for the open color work. Our scale sits inside all of these. None of them publishes a minimum touch target, so the 44px primary target comes from the corpus standard and Apple's guidance, and WCAG 2.2 AA itself requires only 24px.
- Also read: Snyk's survey of UI skills, the Design Clan guide, and the UX/UI Design Reviewer listing. They shaped how the skill is built: lean `SKILL.md` with trigger words in its description, long reference pages loaded on demand, explicit accessibility floors, severity-scored audits, and several copy options rather than one draft. A fourth page (LinkedIn) refused the fetch and was not read. Intercom's messenger, Linear's command menu, and the GOV.UK Design System informed placement and forms and were not re-fetched.
- Before this change, component sizes in both repos were written line by line, with a `--type` multiplier in 1NEON. That was ad hoc, not a system.

## Hero: "engineering for"

The Sentinel first screen is one lowercase line under the wordmark: "engineering for", then a strip of words: small businesses, teams, offices, teachers, students, parents, families, and "you" (`js/hero-for.js`, `.pitch-for` in `css/sentinel.css`). People words only; the services keep the domains. The strip is a looping row of words that turns by itself, leftward, each next word arriving from the right, a pause on each. The word in the middle is current: set larger (`--L`, 1.3 times today's size, less where "small businesses", 7.05em wide, would not fit a phone) and in full black. The others are today's size (`--f`) and fainter, and size and fade ease continuously with distance from the middle, so a word grows as it arrives and the farther a word is, the fainter; how many words show is the strip's width, and an edge mask lets them in and out softly. A two-word phrase stays on one line inside the strip. On a phone the strip is the line after "engineering for", the full content width; where the line has room (measured: the line, the longest word, and a neighbor's worth either side, 20.4em) it is on the same line, in a box as wide as the longest word and a neighbor to each side, and the words sit on the line's baseline.

You can swipe it, drag it with a mouse, scroll it sideways, or move it a word with the arrow keys (the strip is one focusable group named for what it does). It is native horizontal overflow with `scroll-snap-type: x mandatory` and `scroll-snap-align: center` on each word, so a touch has the platform's own momentum and settles with a word in the middle, and nothing about the physics is written here; the script repeats the words three times and, when the strip rests in the first or the last copy, moves it by one copy's width to the same word in the middle one, so it has no end and the current word always has words on both sides. A mouse does not scroll by a press, so a drag follows the pointer and, on release, goes on by the speed of the throw to the word it would stop at. The turning waits while a finger or pointer is down, and while someone is typing in the box, and takes up again about a second after. Reduced motion shows "you", does not move by itself, and still swipes. The page-scroll speed-up of the earlier hero is gone: a swipe on the strip and a scroll of the page are different gestures and the speed-up fought the swipe. Timing: it glides to the next word in 1.2s (ease in and out) and rests 1.9s on each (a word reads as full size for about 2.5s); on "you" it rests three times as long (`YOU_DWELL`), then goes on. A word's size and fade ease with its distance from the middle (a smoothstep), and every neighbor of the middle word is at the resting size, with near edges kept where the boxes put them, so the gap on both sides of the middle word is the same (by ink, about .55 of the line's size on the phone's 24px).
Values on the first screen that are not --sp-* or --fs-* steps, each by measure and listed in the ui-audit's `site.offTokenAllow`: `--gap` (24px plus .17 of the line's size) between the wordmark and "engineering for", the strip and what follows, and the box and the links; the trims that put each box's edge on its letters (em of Figtree's measured ink: .047 above the lead and the links, .163 and .21 above the strip, .2 below it and below the links' descenders); the strip's words' .35em either side; the line's own size (a clamp on the screen's width); and the box's 3px focus ring. A snap to a step would move the ink, so these are held by the ink checks (behavior: "one room between its parts", "gaps either side") instead.


The first time "you" is in the middle, the box to say what you need opens (and stays open): a single line, "Describe what you need", which is not there before. It opens downward between the line and the links, its height and opacity eased over the slow motion duration with the menu's opening curve (`grid-template-rows` from 0fr to 1fr), so until "you" the links sit directly under the strip. The block stays centered in the hero while it opens, so it moves smoothly; the end state, which is what is judged, is centered by ink. Reaching the box before the words have come round takes the strip to "you" and opens it. Enter takes the words to the contact form's message through the section link (one history step), opens the fold by replacing the address, and centers the label and field in the room above the keyboard. A screen reader reads one static sentence (the words in the strip are `aria-hidden`) and nothing is live.

Centering is measured by ink, not by boxes. A line box has leading above the letters and descender room below them, so boxes that are centered can still leave more visible space on one side: on a phone the space above "neon1" was 11px more than the space below "portal" while every box measured 0px. The first and last lines are trimmed to what is seen: `text-box: trim-both cap alphabetic` on the wordmark (cap height to baseline) and `trim-both cap text` on each link (to the descent, which holds the descender of "portal" and the backslash). The links row is a flex container, which has no lines to trim, so its items are trimmed. Browsers without `text-box` use the measured offsets in `--tb-*` (in em of the element's own size; the `@supports` rule zeroes them where the trim works). Check by rendering: find the first and last rows with ink between the bar's bottom line and the hero's bottom line (`inkGaps` in `scripts/behavior.cjs`); the two gaps match to within 2px (the glyphs' own overshoot and the screenshot's rounding; usually one).
The behavior check that the gaps either side of the middle word match by ink uses 1px, and 1.25px on Linux (the pitch spacing check, 1.25px, is 2px there: each of the four runs of text it measures can sit half a pixel off). Headless Chromium on Linux has no subpixel text positioning: each letter's advance snaps to a whole pixel (a word's laid-out width differs from the unrounded scan's by up to half a pixel), so a word's drawn ink sits up to half a pixel off per edge. This was reproduced in the CI image (`mcr.microsoft.com/playwright`) as 48.25px against 47.00px; Mac keeps 1px. Trying to correct the end bearing for the rounded advance, or `text-rendering: geometricPrecision`, did not remove it.


Behind the first screen is a lattice of dots that acts as a shallow rectangular pool seen from above (`shared/sea.js`, started by `js/hero-sea.js`, `.hero-sea`), Sentinel's counterpart to Matrix's rain. A slow swell of four crossing waves keeps the dots growing and shrinking. When the strip moves, by itself or by hand, it pushes the water the way the words go and as hard as they go, so a wave runs out left or right, weakens, and reflects off the window's edges with what it has left. A finger, or a mouse with its button held, leaves a smaller wake that grows with its speed, a tap or click sends out one ring, and a mouse passing over or a pointer at rest does nothing; the listeners are passive, and a finger swiping the words adds no wake of its own. The dots are the muted ink far away and turn to the accent green toward the middle word, at most 80% opaque, and keep clear of the small text by the shape of its letters (below). Spacing is `--sp-5`, three quarters of it on a phone. It is a damped 2D wave equation, stepped 60 times a second, and the graphics chip draws the dots in one call (`dots()`, with a plain canvas where there is no WebGL): as circles on a plain canvas they held an Intel MacBook Pro to 8 frames a second; it is drawn once, still, with reduced motion or motion off. The canvas is out of the flow, so it never moves the ink; the ink checks hide it. Prior art: Hugo Elias's two-buffer water and jQuery Ripples (the height field, its damping, and disturbances added as drops), and Evan Wallace's WebGL Water (light on the slope of a crest); no code is taken from them. The water and the drawing are parts of their own in the same file: `water()` is the swell, the wave equation, and what a press does to them, and `dots()` puts a frame of dots on a canvas. Anything on neon1.tech that draws dots draws them from these, as bright's signed-in backdrop does, and no product keeps its own; what differs is only how each lays out and colors its dots.

Every moving background (the dots, Matrix's rain, the turning words) rests when nobody can see it move. `js/frame.js` (`shared:cover`) says when something covers the page: a modal dialog, the open menu, a case panel, or Neo filling a phone. `window.n1Covered()` answers and `n1:cover` on the document marks a change. While covered, scrolled past, paused, or in a hidden tab a background keeps its last frame and asks for no frames, and it goes on from that frame. Half a minute into a hidden tab the dots and the rain's lens give their canvas memory back, and they are drawn again before the tab shows. New motion follows the same rule, and `make idle` counts it: a page at rest asks for nothing. Nothing blurs what moves: a `backdrop-filter` over a moving background is worked out again for every frame, so the bar is solid while the dots are in view and frosted past them.

Prior art studied: the rotating-word heroes of Vercel, Linear, and Stripe (a slow cross-fade of one word in a fixed slot); Apple's "for everyone" lines (people before products); the iOS date and time pickers (a focused item in the middle at full size, its neighbors smaller and fainter, settling by snapping); the CSS Scroll Snap module's carousel pattern (native `overflow-x`, `scroll-snap-type: x mandatory`, `scroll-snap-align: center`: the platform's momentum and settling, nothing hand-rolled); Embla Carousel's loop and autoplay behavior (a loop made by repositioning slides, autoplay that waits while the user interacts and resumes after), reproduced here with repeated words and a jump back to the middle copy; and the WAI-ARIA Authoring Practices carousel pattern (a named group with `aria-roledescription="carousel"`, arrow keys), which this follows for the group and the keys. A circular drum (a wheel of tilted words) was built and set aside: it could not be swiped, and its neighbors collided with the lines around it at phone widths.

### Words over a moving background

Words, logos, and icons that stand straight on a moving background are kept clear of it by their own shape, never by a box or a faded patch. `shape()` in `shared/sea.js` is the one source. It draws the letters in the page's own fonts, with the logos and icons, grows them by an even margin (`SHAPE.room`, 9px), and closes the gaps between letters, words, and lines that the margin nearly closes itself (`SHAPE.join`), so the clear space is one smooth outline. Three things use it:

- The dots shrink away whole inside it. A dot is never cut in half (`dots().mask`).
- Matrix's rain is covered by its own flat ground color in that shape (`clearing()`), behind the words. Its edge fades over 12px, since a hard one would slice the rain's own letters.
- bright's contour lines end at it, and its dots use it as the site's do, with more room since they are larger.

Mark what it should follow with `data-landing-quiet` on a framed page. It is worked out in bands of the page when the words change, and kept, so a frame costs nothing more. Only what shows counts: whatever an `overflow: hidden` or `clip` box around it cuts off is left out, so a closed fold clears nothing for the field inside it. It changes nothing about the words themselves: selecting, zooming, and forced colors work as they did. Prior art: the halo around a map's labels (Mapbox's `text-halo`, tiny-sdf).

### The frame around other products' public pages

A sign-in or public page of 1NEON, bright, admin, or the dev gate stands in `<n1-frame>` (`shared/site-frame.js`): this site's bar, menu, and footer, and with `landing` what is behind the landing's first screen in the look in use, the dot water or Matrix's rain without the rabbit. With no saved look it is Sentinel, light. `scripts/site-frame.mjs` builds the file from `index.html`, `css/`, and `js/frame.js`, so change those and run `make frame`; never copy a part of the bar or footer into a product. `make frame-check` fails when it is stale, and `scripts/site-frame.cjs` compares it with the home page in every theme.

- The attributes and the page's hooks are listed at the top of `scripts/site-frame/element.js`.
- A product on neon1.tech loads the file from here. Admin is on another host and runs only its own scripts, so it keeps copies with the commit they came from (`scripts/site-files.sh` there).
- What belongs to one product, such as 1NEON's FAQs link, goes in its page, not in the footer.
- The products need this file, so the site ships first.

### The login box

Every neon1 login is one box, `.n1-login`, styled only by `scripts/site-frame/login.css`. The frame adds that sheet to the page around it, so a product writes the markup and no box styles. The markup to copy is `SAMPLE` in `scripts/login-check.mjs`.

- In order: `h1.n1-logo` (the product's logo, with its own motion), `h2.n1-name` (what it opens: Client portal, Courses and tutoring, Admin login, DEV login, Read-only login), `.n1-lead` (one line on this step), a `role="alert"` if something is wrong, the `form`, and `.n1-more` (other ways in, under a rule).
- In the form, a `.n1-field` holds a label, its input, and an optional `.n1-aside` (remember me, on the label's line). One filled button, `.n1-go`; a second choice is `.n1-or`; `.n1-hint` explains.
- Under the box, `nav.n1-links` with `data-landing-quiet`: the pages anyone may open without signing in, FAQs first, then the product's own (1NEON: Sample project, Service agreement; bright: Courses, About tutoring). The same row ends those of them that stand in this frame. Ways to see the product, "Try it yourself" and "Walkthrough" (one word, so the row stays one line in Matrix's wider face), stand in the box's `.n1-more` after "Create an account". A link ships only once its page is live. A login with no public pages, such as admin, has no row.
- What only one product has stands between the box and that row, in an `.n1-also` as wide as the box (bright: a child's code, card, or PIN).
- The chat button never covers a link or a field of the login: on a short phone it steps aside until the page scrolls (the frame does it).
- The box's own variables start with `--box-`. Shared rules set short ones such as `--c` on the fields themselves (the Safari and Firefox dropdown arrow does), and those would win inside it. Check a dropdown in WebKit, not only Chromium.
- The words over a field, and what stands beside them, start and end inside its corners. Nothing in the box crosses the input's left or right edge, at any Controls, Content, or width (`scripts/login-edges.mjs`).
- Shared wording: "Email address", "remember me", "Code", "A code was sent to …", "A new code was sent to …", "Send a new code", "Use a different email".
- The first screen is the bar, the background, and the login, as on the landing. The box and what stands under it are one group, centered both ways between the bar and the window's bottom, by its drawn edges; the footer starts right below the window, and on an iPhone below Safari's see-through toolbar. A group taller than that makes the screen longer, with equal room above and below. A step of another height glides to its place (the frame does it); it never jumps. The name stays the same through a sign-in; `.n1-lead` says what the step is. A line about what happened that isn't an error is a `.n1-hint` with `role="status"`, under the button.
- A product may differ in its logo, words, extra fields, and links, and in what it puts below the box. It may not differ in order, wording above, place on the first screen, sizes, spacing, alignment, or color.
- `make login-check LOGINS="…"` opens real logins and fails on any difference from the sample, in light and Matrix, on a phone and a desktop.

