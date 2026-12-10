#!/usr/bin/env python3
# scripts/pdf-fonts.py - Cuts the static fonts that js/fill-pdf.js embeds in filled-in PDFs from the site's own
# variable WOFF2 files, so a filled PDF sets the same letters as the page and the blank PDF.
# Usage: python3 scripts/pdf-fonts.py   (needs fontTools and brotli: pip install fonttools brotli)
#
# The PDF library (pdfmake, through fontkit) reads static TrueType only (its WOFF2 path sets no visible text), and its subsetter fails on composite glyphs
# (an i is a dotless i plus a dot), so every composite is drawn out into plain outlines, and hinting, which a PDF
# doesn't use, is dropped. The files land in fonts/pdf/, served immutable: new bytes need new names and the manifest.
import pathlib
from fontTools.ttLib import TTFont
from fontTools.subset import Subsetter, Options
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

FONTS = pathlib.Path(__file__).resolve().parent.parent / "src/app/public/fonts"
CUTS = [
    ("figtree-latin-wght-normal.woff2", 400, "figtree-400.ttf", None),
    ("figtree-latin-wght-normal.woff2", 600, "figtree-600.ttf", None),
    ("figtree-latin-wght-normal.woff2", 700, "figtree-700.ttf", None),
    ("figtree-latin-wght-italic.woff2", 400, "figtree-400i.ttf", None),
    ("figtree-latin-wght-italic.woff2", 700, "figtree-700i.ttf", None),
    # The mono face sets only the wordmark, so it keeps only those letters
    ("jetbrains-mono-latin-wght-normal.woff2", 600, "jetbrains-mono-600.ttf", "neon1"),
]

for src, weight, out, keep in CUTS:
    font = instantiateVariableFont(TTFont(FONTS / src), {"wght": weight}, updateFontNames=False)
    font.flavor = None
    glyphs, glyf = font.getGlyphSet(), font["glyf"]
    flat = {}
    for name in font.getGlyphOrder():
        if glyf[name].isComposite():
            rec = DecomposingRecordingPen(glyphs)
            glyphs[name].draw(rec)
            pen = TTGlyphPen(None)
            rec.replay(pen)
            flat[name] = pen.glyph()
    for name, g in flat.items():
        glyf[name] = g
    for tag in ("prep", "gasp", "fpgm", "cvt "):
        if tag in font:
            del font[tag]
    if keep:
        sub = Subsetter(Options(layout_features=[], notdef_outline=True))
        sub.populate(text=keep)
        sub.subset(font)
    font.save(FONTS / "pdf" / out)
    print(f"pdf-fonts: wrote fonts/pdf/{out}")
