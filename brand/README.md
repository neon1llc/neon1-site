# neon1 brand generator

Draws every neon1 logo, icon, and favicon from one spec, `brand.json`, and the site's own bar. Change a color, a weight, or a mark there, rerun, and every file follows.

The wordmark comes from the bar itself: Chromium lays out the bar with the site's CSS and fonts, the generator reads where each letter lands, and draws the letters as outlines from the same font files. A logo file is the bar, and needs no font to show. `check` proves it by drawing the lockup over the live bar at 4x and comparing every pixel.

## Use

```bash
cd brand && npm ci
node neon1-brand.mjs check                 # the drawn lockups match the bar
node neon1-brand.mjs site                  # the site's icons and lockups (make icons does this, then check)
node neon1-brand.mjs set ~/path/to/neon1-logo-set-v6   # the full logo set; never overwrites a file
node neon1-brand.mjs one --art logo-horizontal --look sentinel --color sentinelgreen --out logo.pdf
```

`one` takes `--art` (`icon`, `icon-1NEON`, `icon-admin`, `icon-dev`, `icon-bright`, `icon-bright-wordmark`, `wordmark`, `logo-horizontal`, `logo-stacked`), `--look` (`sentinel` or `matrix`), `--color` (a name from `brand.json` or a hex) or, for Bright, `--layers` (a theme name) with `--animate 1` for motion, `--bg`, `--layout` (`trim`, `tight`, `padded`, `padded2x`, `padded3x`), `--outline` or `--glow`, `--size`, and `--out` (`.svg`, `.png`, `.jpg`, or `.pdf`).

## What it makes

| Art | What it is |
|---|---|
| `icon` | The mark alone: the neon1 arches, 1NEON's rings, the admin gear, or the dev `DE>` |
| `wordmark` | "neon1" as the bar sets it: Sentinel in Figtree, Matrix in JetBrains Mono |
| `logo-horizontal` | The bar's lockup: mark, then wordmark |
| `logo-stacked` | Mark centered above the wordmark, at 51% of its width, the v5 arrangement |
| `icon-bright` | Bright's Echo b: three nested bowls with stems, the neon1 arcs' idea |
| `icon-bright-wordmark` | "bright" in Echo: every letter three nested tracks, a star over the i |

Bright's marks are layered: each part names a layer (inner, middle, outer, star), and a theme gives one color per layer (`layers` in `brand.json`: `bright-light`, `bright-night`, `bright-dusk`, `bright-matrix`). They also come in Bright's own single colors (`colors` on the mark) and as moving SVGs in `svg-animated/`, where a pulse runs out through the layers. The motion is CSS inside the file and runs only for viewers who allow motion; every PNG, PDF, and still SVG is the finished, fully lit logo. Bright's `favicon.svg` recolors each layer for dark mode.

The name is lowercase "bright" in the logo, tab titles, the app's bar, menus and labels, and "Bright" only in formal running text (legal terms, the Knowledge Center, emails, help prose). The rule lives in `docs/DESIGN.md` under Wordmark.

Each comes in every color in `brand.json` on transparent, and on each ground it reaches 3:1 contrast against, plus outlines and the Matrix glow. Formats are SVG, PNG at 2048, 1024, and 512, JPG on opaque grounds, and vector PDF on transparent. Each mark also gets a favicon folder: SVG that follows the browser's mode, ICO, tab PNGs with no ground, touch and app icons, and maskable icons.

## Email

Email can't use these files: mail apps strip SVG, and an image can't follow dark mode. 1NEON's `factmail.ts` draws the mark from HTML boxes instead, with `neon1-notify` carrying a copy, and `brand.json` records its numbers under `mail`. Each line is a 1px green core between 1/3px half-tone edges, which reads as the letters' weight on a 3x phone, with round ends like these files. Gmail drops negative margins and zero heights, so the mark is placed with table cells, padding and right-to-left overflow only. Check a change against a render that drops both before sending it.

## Prior art

It follows [pwa-asset-generator](https://github.com/elegantapp/pwa-asset-generator) in rendering through Chromium, so files match what browsers draw; [favicons](https://github.com/itgalaxy/favicons) for the set of favicon and app icon files; [Style Dictionary](https://github.com/amzn/style-dictionary) in keeping one spec as the source that every output is built from; and Inkscape's object-to-path for outlining text, done here with [fontkit](https://github.com/foliojs/fontkit) (MIT) and [wawoff2](https://github.com/fontello/wawoff2) (MIT) reading the site's own WOFF2 files.
