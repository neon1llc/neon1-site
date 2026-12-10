// src/app/public/shared/doc-tokens.js - neon1's document styles on paper, in points: one table for both PDF engines.
// knowledge/print.css (Chromium, the blank and published PDFs) carries the same values in its :root, and
// scripts/knowledge.test.mjs fails when the two drift; js/fill-pdf.js (pdfmake, PDFs filled in the browser) reads
// them from here. Change a value in both places in one commit.

// One green on paper, the logo's: heads, rules, labels, and figures; nothing else is green
export const COLOR = {
  brand: "#246F38", brand2: "#246F38", glow: "#246F38", ink: "#1b1f1c", muted: "#59625c",
  rule: "#cfd7d1", ruleStrong: "#9fb0a4", wash: "#eef4ef", wash2: "#f7faf7", alarm: "#9b1c1c", alarmWash: "#fbeeee",
};

// The shared type and spacing steps: 10.5pt reading text, the rest in the screen's ratios
export const FS = { xs: 7.5, sm: 8, ui: 9, md: 9.5, base: 10.5, lg: 11.5, xl: 13, "2xl": 17, "3xl": 21 };
export const SP = { 0: 1.5, 1: 3, 2: 6, 3: 9, 4: 12, 5: 18, 6: 24, 7: 36 };

// Pagination, as both engines apply it: a head never ends a page; these blocks never split; a table's head repeats
export const KEEP_WHOLE = ["fields", "sign-blocks", "callout", "figures", "bars", "step", "tr"];
