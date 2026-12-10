# Group motion patterns

This catalog compares group motion for the seven service cards on a 390px phone. The task is to show there are seven choices, keep each title and one-line description readable, and let someone reach any service in two actions.

## Browser feature status

Status checked December 9, 2026. Baseline means the feature works across current major browser engines, not every older browser.

| Feature | Baseline | Use in these demos |
|---|---|---|
| CSS scroll snap | Widely available since April 2022 | Optional alignment in a horizontal rail. The rail still scrolls without snapping. |
| CSS container queries | Widely available since August 2025 (newly available in February 2023) | Optional component sizing by available width. Viewport media queries remain the fallback. |
| `@starting-style` | Baseline 2024 | Optional first-display transition. The content is visible without it. |
| View Transitions API | Baseline 2025 for same-document transitions | Optional cross-fade between list and detail. Direct content replacement is the fallback. |
| CSS scroll-driven animations | Newly available, Baseline 2026 | Optional scroll-linked polish. No content or control depends on it. |

References: [scroll snap](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll_snap), [container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries), [`@starting-style`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40starting-style), [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API), and [scroll-driven animations](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations), each read December 9, 2026. These features have different support floors. Each pattern entry names only the ones it needs.

## Patterns

### 1. Stacked deck with peek

The selected card sits above two offset cards, exposing that more cards follow. A seven-item position control jumps directly to any card.

Suits a short, curated set. It fails when the reader must compare every description at once. References: [Swiper cards effect](https://swiperjs.com/demos#effect-cards) and [Motion carousel examples](https://motion.dev/examples), observed December 9, 2026. Needs: none. Optionally uses `@starting-style` (Baseline 2024). Fallback: ordinary ordered list. Accessibility: keep all seven names in a labeled jump control. Do not make swipe the only route. Reduce transforms to none. **neon1: option.**

### 2. Sticky stacking cards on scroll

Each card pins at the same top edge as the next card arrives, leaving a visible stack behind it. The page continues to scroll normally through the group.

Suits a guided sequence with enough explanation per card. It fails for quick scanning because cards obscure one another and occupy long scroll space. Reference: [Unyson+ live sticky stack gallery](https://demos.unysonplus.com/animation-engine/sticky-stack/), inspected while scrolling December 9, 2026. Needs: `position: sticky` only. Optionally uses scroll-driven animation (Baseline 2026). Fallback: static document flow. Accessibility: no scroll hijacking, no hidden copy, and no required motion cue. **neon1: avoid.**

### 3. Snap rail with a peeking next card

One card is centered while part of its neighbor remains visible, and native horizontal scroll settles cards into place. A visible count and direct picker make distant cards reachable.

Suits image-led samples and a small choice set. It fails when users need to compare seven dense descriptions or discoverability rests on a swipe hint. References: [Apple MacBook Air](https://www.apple.com/macbook-air/) and the live [Swiper centered slides](https://swiperjs.com/demos#centered), inspected December 9, 2026. Needs: scroll snap (Baseline widely available). Fallback: native horizontal scrolling, then a wrapping list when scripting is absent. Accessibility: retain page-scroll chaining, keyboard scrolling, labeled previous/next, and direct card selection. **neon1: option.**

### 4. Accordion or disclosure stack

All titles and summaries stay in document order. Opening one reveals its details in place. A single-open variant closes the previous panel to keep the page compact.

Suits seven choices with short descriptions and optional depth. It fails when several answers must stay open for comparison. References: [Material motion principles](https://m2.material.io/design/motion/understanding-motion.html) and [MDN native disclosure](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/details), inspected December 9, 2026. Needs: none. Optionally uses `@starting-style` (Baseline 2024). Fallback: native `<details>` remains functional without JavaScript. Accessibility: use a real summary or button, expose expanded state, preserve focus, and allow multiple panels if comparison matters. **neon1: use.**

### 5. Expand in place with a shared element

The chosen card grows into its detail view while its heading appears to remain in the same place. A close action returns the reader to that card.

Suits a single focused detail and a clear return path. It fails when snapshot-based transitions obscure focus or duplicate accessible content. References: [Motion layout animation](https://motion.dev/docs/react-layout-animations) and its [iOS App Store example](https://motion.dev/examples), inspected December 9, 2026. Needs: JavaScript. Optionally uses View Transitions (Baseline 2025, same-document). Fallback: replace the detail directly and restore focus. Accessibility: move focus to the new heading, return it on close, and keep the selected service name announced. **neon1: option.**

### 6. Tabs or segmented switch with one card

Seven labeled tabs select one service panel, and the active panel shows its one-line summary and detail action. The whole set stays visible as a wrapping row on a phone.

Suits mutually exclusive choices with compact labels. It fails when people need to compare several descriptions together. References: [Material motion hierarchy](https://m2.material.io/design/motion/understanding-motion.html) and [Motion tabs and layout examples](https://motion.dev/examples), inspected December 9, 2026. Needs: JavaScript for the tab pattern. Optionally uses View Transitions (Baseline 2025). Fallback: visible list of all seven services. Accessibility: implement tablist keyboard behavior, selected state, and panel labeling. Do not use tabs to disguise sequential content. **neon1: option.**

### 7. Coverflow

The active card faces forward while neighbors rotate and shrink to either side. A count or picker supplements the gesture.

Suits a visual portfolio with recognizable imagery. It fails for text-first service choices because rotation narrows and distorts readable copy. References: [Swiper coverflow](https://swiperjs.com/demos#effect-coverflow) and [Motion coverflow carousel](https://motion.dev/examples), inspected December 9, 2026. Needs: none. Perspective and transforms are widely supported. Fallback: flat horizontal list. Accessibility: disable depth transforms under reduced motion and never dim adjacent text below readable contrast. **neon1: avoid.**

### 8. Grid to detail

The grid changes to a focused detail panel for the selected card, with a persistent way back to the same place. The transition can animate position and size.

Suits seven short, scannable choices. It fails when the transition changes reading order or loses the grid position. References: [Motion layout animation](https://motion.dev/docs/react-layout-animations) and [Motion's iOS App Store example](https://motion.dev/examples), inspected December 9, 2026. Needs: JavaScript. Optionally uses View Transitions (Baseline 2025). Fallback: normal navigation to a detail section. Accessibility: announce the new heading, return focus to the selected card, and keep browser Back meaningful. **neon1: option.**

### 9. Staggered reveal

Cards enter one after another as a group becomes visible. The delay creates order but does not change the layout.

Suits a brief first impression with a few elements. It fails for long lists, repeat visits, or people who arrive mid-animation. References: [Motion stagger examples](https://motion.dev/examples) and [Vercel Design](https://vercel.com/design), inspected December 9, 2026. Needs: CSS transitions or JavaScript. Optionally uses scroll-driven animation (Baseline 2026). Fallback: show all cards immediately. Accessibility: content must exist before animation, never start transparent, and reduce or remove the stagger for reduced motion. **neon1: avoid.**

### 10. Marquee or ticker

Items travel continuously across a horizontal track, with duplicated edges often used to create a loop. The group moves without a user action.

Suits decorative logos or short ambient labels. It fails for important service choices because moving targets are difficult to scan and stop. References: [Motion ticker examples](https://motion.dev/examples) and [Swiper autoplay demos](https://swiperjs.com/demos), inspected December 9, 2026. Needs: CSS animation or JavaScript. It needs no newer platform feature. Fallback: static row. Accessibility: pause on focus and hover, provide a persistent pause control, and stop under reduced motion. **neon1: avoid.**

### 11. Masonry shuffle

Cards move between staggered columns when a filter changes or an item is removed. Their new positions are animated to preserve continuity.

Suits image collections with varied card heights. It fails when reading order matters or motion repeatedly relocates text. References: [Motion reorder examples](https://motion.dev/examples) and [Motion layout animation](https://motion.dev/docs/react-layout-animations), inspected December 9, 2026. Needs: JavaScript layout measurement. Optionally uses View Transitions (Baseline 2025). Fallback: static columns in source order. Accessibility: preserve DOM order, announce filter results, and do not use visual position as the only ordering cue. **neon1: avoid.**

### 12. Bento grid

Unequal tiles form a compact overview, with selected tiles receiving more area or visual weight. On narrow screens, the grid reflows into a readable sequence.

Suits a feature overview with varied content. It fails when card sizes imply an unsupported priority or a phone forces tiny tiles. References: [Stripe Payments](https://stripe.com/payments) and [Vercel Design](https://vercel.com/design), inspected December 9, 2026. Needs: CSS Grid. Optionally uses container queries (Baseline 2023). Fallback: one-column list. Accessibility: retain source order, use equal semantic headings, and do not convey importance by size alone. **neon1: option.**

### 13. Horizontal scroll gallery

Several cards sit in one native horizontal scroller and can be dragged, swiped, or scrolled. The next card can remain partly visible as an affordance.

Suits visual examples and short cards. It fails when controls or text extend beyond the visible width. References: [Rauno Freiberg](https://rauno.me/) and [Swiper free mode](https://swiperjs.com/demos), inspected December 9, 2026. Needs: overflow scrolling. Optionally uses scroll snap (Baseline widely available). Fallback: wrapping list. Accessibility: preserve ordinary page scrolling, keyboard access to each item, and visible position feedback. **neon1: option.**

### 14. Overlapping cascade

Cards overlap diagonally while remaining partly exposed, creating a layered group without a scroll gesture. Selecting a card brings it to the front.

Suits a small set of visual objects. It fails when all labels must be read or targets overlap on a phone. References: [Swiper cards effect](https://swiperjs.com/demos#effect-cards) and [Motion carousel examples](https://motion.dev/examples), inspected December 9, 2026. Needs: transforms and stacking order only. Fallback: flat list. Accessibility: keep every card in the reading order and make every control large enough to activate without precise aiming. **neon1: avoid.**

### 15. Carousel with centered scale

The selected item grows while adjacent items shrink, with a page count and arrows indicating position. It can also accept touch swipes.

Suits a sequence of large images. It fails for service comparisons because nonactive cards lose useful space and seven choices need extra navigation. References: [Swiper centered slides](https://swiperjs.com/demos#centered) and [Motion carousel examples](https://motion.dev/examples), inspected December 9, 2026. Needs: transforms. Optionally uses scroll snap (Baseline widely available). Fallback: flat list. Accessibility: use labeled controls, do not autoplay, and keep off-center cards readable and reachable. **neon1: avoid.**

### 16. Fan or spread

Cards fan from a common anchor and spread apart as the group opens. A selected item can expand while the others recede.

Suits a playful, finite set of image cards. It fails for word-heavy content and may create large motion from one small action. References: [Motion's carousel and layout examples](https://motion.dev/examples) and [Swiper creative effect](https://swiperjs.com/demos#effect-creative), inspected December 9, 2026. Needs: transforms. Optionally uses `@starting-style` (Baseline 2024). Fallback: static list. Accessibility: avoid essential content behind other cards and remove scale/rotation for reduced motion. **neon1: avoid.**

### 17. Sortable list reorder

Cards slide into new positions after a drag or a sort choice. A short transition shows where the moved item landed.

Suits user-managed priority lists. It fails when drag is the only way to reach a service or the order carries no user value. References: [Motion reorder examples](https://motion.dev/examples) and [Motion layout animation](https://motion.dev/docs/react-layout-animations), inspected December 9, 2026. Needs: JavaScript pointer and keyboard handling. Optionally uses View Transitions (Baseline 2025). Fallback: fixed source order. Accessibility: provide move-up/down controls, announce the new position, and preserve focus. **neon1: avoid.**

### 18. Scroll-linked card reveal

Each card changes opacity or position as it crosses a scroll range. The visual effect follows the reader's scroll rather than a timer.

Suits a small storytelling sequence. It fails when content is unreadable until it reaches a trigger or scroll behavior is inconsistent. References: [Apple MacBook Air](https://www.apple.com/macbook-air/) and [MDN scroll-driven animations](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations), inspected December 9, 2026. Needs: optional scroll-driven animations (Baseline 2026). Fallback: show cards at full opacity in normal flow. Accessibility: never tie visibility to the animation timeline. honor reduced motion. **neon1: avoid.**

### 19. Layered parallax group

Related tiles move at different rates as the page scrolls, giving the group a sense of depth. Text remains in the normal document flow.

Suits a visual story or product illustration. It fails for simple service navigation because depth adds no useful information and can cause discomfort. References: [Apple MacBook Air](https://www.apple.com/macbook-air/) and [Material motion](https://m2.material.io/design/motion/understanding-motion.html), inspected December 9, 2026. Needs: transforms. Optionally uses scroll-driven animations (Baseline 2026). Fallback: layered still image or flat cards. Accessibility: keep text stationary, avoid large foreground movement, and turn parallax off for reduced motion. **neon1: avoid.**

### 20. Flip card

An item rotates to replace its front with a back face containing detail. The movement signals a reversible change in the same item.

Suits a small set of equal-sized items with a concise second face. It fails when the back has a different reading length or touch users cannot discover the flip. References: [Swiper flip effect](https://swiperjs.com/demos#effect-flip) and [Material motion hierarchy](https://m2.material.io/design/motion/understanding-motion.html), inspected December 9, 2026. Needs: 3D transforms only. Fallback: details below the card. Accessibility: expose one face at a time to assistive technology and provide an explicit labeled button. **neon1: avoid.**

### 21. Cross-fade content switcher

The old panel fades away as the next panel appears in the same space. The control and selected state stay fixed.

Suits mutually exclusive short panels. It fails when cross-fading delays a simple choice or puts two copies in the accessibility tree. References: [Apple MacBook Air color picker](https://www.apple.com/macbook-air/) and [Motion view animation](https://motion.dev/docs/animate-view), inspected December 9, 2026. Needs: CSS opacity transitions. Optionally uses View Transitions (Baseline 2025). Fallback: immediate panel replacement. Accessibility: move focus only when needed, avoid simultaneous duplicate announcements, and show the active label. **neon1: option.**

### 22. Vertical list with direct selection

All seven service titles and summaries remain in a plain list. A selected item opens its details without changing the list's order. Motion is limited to a restrained in-place disclosure.

Suits text-first choices where recognition and direct access matter. It fails only when the content itself is too long for the available page. References: the live [neon1 services section](https://neon1.tech/#services) and [Material motion principles](https://m2.material.io/design/motion/understanding-motion.html), inspected December 9, 2026. Needs: none. Optionally uses `@starting-style` (Baseline 2024). Fallback: the list itself remains the complete experience. Accessibility: semantic list, visible details controls, keyboard access, and no scroll capture. **neon1: use.**

## Phone ranking

The limit is two actions to reach any service: one selection and, where the details are separate, one open action. Each demo keeps the seven names available, and the count stays visible.

| Rank | Pattern | Why it fits the 390px task | Build cost in the real services section |
|---:|---|---|---|
| 1 | Accordion or disclosure stack | All seven names and one-line summaries remain in order. Any details panel opens with one tap. | Low. Reuse native `<details>` and existing service copy. Tune phone spacing and one-open policy. |
| 2 | Vertical list with direct selection | The list itself makes the full set visible and keeps each title next to its summary. | Low. Keep the current card group and replace the phone’s tall card treatment with compact rows. |
| 3 | Tabs or segmented switch | Seven labels can remain as a wrapping selector. Choose once, then open details. | Medium. Add tab keyboard behavior, state, and a plain-list fallback. |
| 4 | Stacked deck with peek | The seven-position picker reaches any card directly. The current card preserves a larger reading area. | Medium. Add the picker, selected state, and list fallback. Test card height and tap targets. |
| 5 | Grid to detail | A service tile directly selects its details and returns to the same choice. | Medium to high. Preserve focus and scroll position, and keep the detail state understandable without transition support. |

**Recommendation:** use the disclosure stack on phones. It keeps the choice set in reading order and takes one tap to open details, with no carousel state or gesture to learn. Keep the direct list as the no-JavaScript and reduced-motion form.

**Runner-up:** use a direct vertical list with compact rows. It gives the clearest comparison and is the simplest implementation, but uses more vertical space when all detail summaries are expanded.

The demos are small behavior studies, not production-ready replacements for the existing service dialog. They use the seven current service names and descriptions, with the existing “when it fits” bullets as the revealed detail.

## What the landing uses

The landing ships a wheel on phones, Pradeep's design after the sticky stack (pattern 2) read as out of place: it moved with page scroll, which nothing else on the site does. `data-svc-motion="wheel"` on the service grid turns the seven cards into a drum the finger spins with free momentum and no snap stop, the first service in front. An arrow under it, pointing up, turns clockwise to down while the drum turns on downward, only as far as brings the first service to the front, and unrolls into the plain list, the cards dropping one after another and swinging from alternate top corners as if roped together. A second tap turns the arrow on round to up while the page returns to the services heading and the top of the list acts as a spool: the belt is pulled up onto it like a window shade, each card turning into the page over the top, faster as it winds, and the drum's speed when the last card is on carries it once round to a stop on the first service. The wheel is sized once per screen width, so a phone toolbar hiding and showing during a scroll does not resize it, and the page stops following the animation the moment the reader scrolls. The swing is a fixed, damped motion, with no device tilt, so nothing asks permission. Without the script, with reduced motion, on a screen under 600px tall, or wider than 640px, the cards are the plain list and there is no arrow. The drum takes the finger (`touch-action: none`), so it is half the screen tall at most and the page scrolls from the heading, the arrow, and the space around them. The stack, rail, spotlight, fold, and chips treatments were removed with it.

## Live observations

On December 9, 2026, Apple MacBook Air, the Linear homepage, Stripe Payments, Vercel Design, Rauno Freiberg, Motion Examples, Swiper Demos, Material motion, MDN disclosures, and the Unyson+ sticky stack gallery loaded in Chromium at 390px. The Motion and Swiper galleries list distinct carousel, coverflow, cards, grid, and scroll examples. The Unyson+ gallery exposes 11 live sticky-stack variants. Those observations support pattern discovery only. They do not establish accessibility conformance or suitability for neon1 without the demo checks.
