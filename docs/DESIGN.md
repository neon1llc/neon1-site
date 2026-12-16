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

Two rules. Helper, caption, and meta text never exceed 13. A card or section title is never below 15. The landing's headline sizes are fluid `clamp()` values and are the only sizes outside the scale. `scripts/scale.test.cjs` (run by `make logic`) fails on any other size written as a number.

## Spacing scale

`--sp-0` 2, `--sp-1` 4, `--sp-2` 8, `--sp-3` 12, `--sp-4` 16, `--sp-5` 24, `--sp-6` 32, `--sp-7` 48, on a 4px grid. The Knowledge Center, blog, feedback and report-a-bug pages, the chat window, and the not-found page use them. The landing's own spacing is still written in pixels, because its scroll-snapped views were tuned by eye; moving it onto the scale is open work.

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

Sentinel is a plain sans with no rain. Matrix keeps the mono labels and rain. On the site the choice is `data-site-style` and `data-site-theme` on `<html>`; in 1NEON it is `data-style`, `data-theme`, and `data-look`. Components read semantic tokens (`--accent`, `--text`, `--muted`, `--panel`, `--line`, and for status `--err` and `--warn` on the site, `--red`, `--amber`, and `--ok` in 1NEON) and never a literal. Text contrast meets WCAG 2.2 AA on every ground. Colors outside token blocks are known debt (about 370 literals); new code adds none.

## Shape and targets

Corners: `--glass-r` 8 for panes and chips, 1NEON's `--r-sm` 10 for controls and `--r` 14 for cards. Primary touch targets are at least 44 by 44. Fields are 16px or larger on a touch screen. Focus is a 2px ring on `--focus`, offset 2.

## Wordmark

The scaled wordmark is branding only: the logo lockup in the bar, the landing's hero, and the footer's brand mark (and the same three in 1NEON and admin). In menus, nav items, headings, eyebrows, cards, tables, and running text, `neon1` is plain text at the text's own size and weight, always lowercase (wrap it in `.lc` where the stylesheet sets capitals). Do not wrap the name in the lockup to "brand" a sentence or a heading.

Where it is branding, the "1" keeps the surrounding size and weight, so it stands at its figure height. "neon" is drawn larger so its lowercase height meets that figure height, and lighter so its strokes, thickened by the larger size, match the "1" stroke. A weight change alone moves no height (a face's x-height does not depend on its weight), so size and weight are matched together. The values come from each face's metrics, measured by rendering them at 6x and comparing ink height and stem width:

| Face | Used for | `neon` size | `neon` weight | `1` |
|---|---|---|---|---|
| JetBrains Mono | Matrix logo, hero, footer mark | 1.3em | 450 | 1em at 700 |
| Figtree | Sentinel logo, hero, footer mark | 1.36em | 530 | 1em at 700 |

Markup is `<span class="wm"><span class="ne">neon</span><span class="one">1</span></span>` (the bare `.ne` and `.one` pair also works inside an element that sets the look). The properties `--wm-ne`, `--wm-ne-w`, `--wm-one`, `--wm-one-w` hold the numbers (`:root` has the mono set, and Sentinel's `data-site-style` or `data-style` switches to the Figtree set). Where a branded mark's face does not follow the look, say so on the wrapper: `.wm-sans` or `.wm-mono`. Color, glow, size and letter spacing come from the surrounding element. `make behavior` measures every pair on the page (the "1" height against the mean of the n, e, o heights within 0.5px, and the stems within 12%, in Sentinel light and Matrix dark). Print (the PDFs) and email set the name in their own styles.

## Links

A link that stays in the product is underlined thinly at 55% of its color and takes the full color on hover and focus. A link that leaves (`a.ext`, `a.out`) is bold, never underlined, and ends in the northeast arrow. Same in every look and mode.

## Components that already inherit

- Helper text: `.helper` is one style for every hint, caption, and status line, and `.helper.warn` is the same line in red. A problem is never different text in the same place.
- Links, arrows, and folds follow the website rules in the corpus design standard. The wordmark follows the rule above.
- Motion uses `--t-fast`, `--t-base`, `--t-slow`, `--t-open`, and `--ease`.

## Adding to it

1. Use an existing step. If none fits, change the design, not the scale.
2. If the scale really lacks a step, add it here, in `shared/neon1.css`, and say why in the commit.
3. A one-off size gets a comment on that line naming the reason. A reviewer should be able to find every exception by searching for the comment.

One standing exception: a Knowledge Center form or template page draws its printed pages (`.kc-sheet`, `knowledge/sheet.css` and `css/fill.css`), set in points and inches so the page you write on is the PDF you save. Its sizes are print measures (8pt reads as 10.7px), not screen steps, so a measured audit's off-token findings inside `.kc-sheet` are expected.

## Depth

"Start wherever you are" under services (`.start`) is four ruled rows, not cards: a situation and the usual first engagement from it. From Softeq (softeq.com) the site takes three content ideas and none of its look: taking work on at any stage, named engagement models each with when to choose it (the Knowledge Center's Ways to engage page, from neon1's own five), and case studies that state the engagement and open with highlight facts (`.case-facts`, the Knowledge Center's Engagement and Highlights facts). Its industry pages, logo walls, review carousels, and office lists were left out.

The landing's 1NEON screens are one snapping row (`.shots`, `js/shots.js`): native scroll and scroll snap, the middle screen at full strength and its neighbors dimmed by a view timeline (a class where the browser has none), previous and next buttons before the row, one dot per screen, and a polite status line. It loops by parking the first or last screen beside the current one with CSS `order`; no screen is copied. Taken from Embla (the loop), Swiper (centered slides), and Apple's and Linear's product pages (peeking, dimmed neighbors). Retake the screens (Home, a project's timeline, the phase board, updates, files; MATRIS on dev, cropped below the demo strip) when the portal changes, at 1040 by 624, light and dark. Dots sit above the row and arrows below it, so it reads differently from the work cards' row, and the row is sized from the small viewport so a whole screen and its controls fit under the bar on a phone held either way.

A screen opens large in a `<dialog>` (`.shots-view`) over the case layer's scrim: one screen per page of a snapping row, each its own scroll box, so a zoomed screen pans by scrolling and only an unzoomed one hands a swipe to the row. A double press zooms to that point, a pinch or Ctrl with the wheel zooms freely to four times, a single press closes, and opening adds a history entry so Back closes it. Taken from PhotoSwipe (press to close, double press to zoom at the point, swipe only when fit), GitHub's image viewer (whole-page scrim, small controls at the edges), and this site's case layer (history, focus return).

On a phone the service cards are a wheel (`css/svc-motion.css`, `js/svc-motion.js`, `data-svc-motion="wheel"`): a drum the finger spins freely, and the bold arrow centered under it unrolls the drum into the plain list as one rigid belt and winds it back in, always turning into the page over the drum's top, landing on the first service. A side card comes to the front on its first tap; the front card opens its details. Reduced motion, no script, a short screen, or a wider one get the plain list. Why, and the treatments it replaced, are in [design/motion.md](design/motion.md). Taken from iOS picker wheels (free momentum on a drum), Apple's product pages (restrained, physical motion), and Material's motion guidance (hierarchy first, motion that explains a change of state).

The landing layers by paint alone (`css/depth.css`): no motion, and nothing in print or forced colors. Its tokens are set per look: `--depth-edge` and `--depth-shade` under each section edge, `--depth-tint` for every other section, and `--depth-glow` behind headings. Cards take the two shared steps from `shared/neon1.css`, the same on the site, the Knowledge Center, and 1NEON: `--lift-1` at rest and `--lift-2` under a pointer or on the one thing to act on, over a surface a clear step lighter than the page (Sentinel `--surface` #FCFDFB light, #1A1412 dark). Each step is three layers (contact, near, far); dark looks light the top edge over a deeper black, in neon for the Matrix look. No third step and no one-off card shadows. Light looks cast shadows. A shadow can't be seen on a near-black ground, so dark looks lift the surface and light its edge, in neon for Matrix. `data-depth` on `<html>` picks `layered` (in use), `edge` (shade and cards only), or `glow` (light without sheets). After the layered shadows measured on stripe.com and oxide.computer, and the faint radial light on linear.app, on 2026-11-24.

## The menu

The phone and tablet menu (the overlay at 1040px and under) is a column of separate cards over a scrim, each link its own card one spacing step apart (`--sp-2`; two between the section links and the places elsewhere), with its mark and arrow inside and every card at least 44px tall. The cards swing in from the top right corner at `--menu-ease` over .4s, alternating a 6-degree tilt, 45ms apart; a close plays the same motion backwards, last card first, in .25s. Less motion shows one 120ms fade, and the app's motion setting off shows no animation and cards at full opacity. The bar's logo and button are not part of the menu and never move.

Palette: a card is a vertical gradient from `--card-top` to `--card-bottom` (lit at the top), a 1px border in the brand color at .28 (full on hover and focus), and the deep shadow `--lift-deep` (a contact shadow and a long one, in `--deep-shadow-rgb`; pure black on dark looks). Matrix is always off-black with the rain's green (`--neon` text, `--mark` chevrons), whatever the mode, because the menu sits over the rain: the light mode's `--surface` is white, and the menu once read it. Sentinel uses its own surface and ink, the accent on hover and focus. Text holds 4.5:1 and icons 3:1 over both ends of the gradient in rest, hover, focus and current (measured from rendered pixels: labels 14 to 15.5 at rest, 5.9 to 17 on hover or focus). `--card-top`, `--card-bottom`, `--lift-deep` and `--deep-shadow-rgb` are the only additions to the scale.

Prior art studied: the concept boards of 2026-12-15 (a stack of separate cards from the top right corner, a floating panel, and panes turning up out of a blurred scrim); only the first was kept.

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

The Sentinel first screen is one lowercase line under the wordmark: "engineering for", then, right after it on the same line, a drum of words: students, parents, teachers, families, small businesses, teams, offices, and "you" (`js/hero-for.js`, `.pitch-for` in `css/sentinel.css`). People words only; the services keep the domains. The drum is a wheel seen from the side: each word is a spoke of a circle whose centre lies to the left of the words (`transform-origin` at minus the radius, a `rotate()` per word, no library). The current word is level; the one before and the one after lie 13 degrees either side, radial to that centre, at about a third of the opacity, so they can be read without taking the eye from the current word. A turn rotates the wheel counterclockwise, which brings the next word up into line; each word dwells level for half of its turn. A soft vertical mask fades the far ends, and the words two away are not shown. The slot is one grid cell holding every word, so it is as wide as the longest and nothing reflows between words; if "engineering for" and that width do not fit on one line, the drum wraps as a unit to a line of its own and keeps room above and below for its neighbors, and gives the room below back once it lands on "you".

Landing on "you" opens the first screen's one main action (no button: email, schedule, and portal sit under it as one row of links): a single line, "Describe what you need", which is not there before. It opens downward between the line and the links, its height and opacity eased over the slow motion duration with the menu's opening curve (`grid-template-rows` from 0fr to 1fr), so until "you" the links sit directly under "engineering for". The block stays centered in the hero while it opens, so it moves smoothly instead of leaving room for the box from the start; the end state, which is what is judged, is centered by ink. Enter takes the words to the contact form's message through the section link (one history step), opens the fold by replacing the address, and centers the label and field in the room above the keyboard. Reduced motion shows "you" and the open line at once; a screen reader reads one static sentence, the visual line is `aria-hidden`, and nothing is live.

Centering is measured by ink, not by boxes. A line box has leading above the letters and descender room below them, so boxes that are centered can still leave more visible space on one side: on a phone the space above "neon1" was 11px more than the space below "portal" while every box measured 0px. The first and last lines are trimmed to what is seen: `text-box: trim-both cap alphabetic` on the wordmark (cap height to baseline) and `trim-both cap text` on each link (to the descent, which holds the descender of "portal" and the backslash). The links row is a flex container, which has no lines to trim, so its items are trimmed. Browsers without `text-box` use the measured offsets in `--tb-*` (in em of the element's own size; the `@supports` rule zeroes them where the trim works). Check by rendering: find the first and last rows with ink between the bar's bottom line and the hero's bottom line (`inkGaps` in `scripts/behavior.cjs`); the two gaps match to within 2px (the glyphs' own overshoot and the screenshot's rounding; usually one).

Scroll speeds the words up: each scroll event adds speed in proportion to the distance moved, and the speed decays on its own (a time constant of 0.6 s), so a flick coasts and settles. No library.

Prior art studied: the rotating-word heroes of Vercel, Linear, and Stripe (a fixed slot, a slow cross-fade, a stop rather than a loop); Apple's "for everyone" lines (people before products); scroll-velocity type demos (GSAP ScrollTrigger's velocity examples), reduced here to a decaying velocity on `requestAnimationFrame`. For the drum: the iOS date and time picker (a wheel whose neighbors tilt away and fade, the model for the faded spokes), and the CSS-only cylinder carousels that give each item a rotation about a distant `transform-origin` (a rotation per item around a distant `transform-origin`); the drum here has the one wheel face, turns one way, and stops.
