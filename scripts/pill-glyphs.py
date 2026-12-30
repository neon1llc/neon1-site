#!/usr/bin/env python3
# scripts/pill-glyphs.py - Write the wordmark's letters for the pill's morph (src/app/public/js/pill-mark.js) from the two faces it is set in.
# Every point on a Figtree letter is paired with a point on the JetBrains Mono one, so halfway between the pairs is a clean letter halfway between the faces.
# The weights are the wordmark's own (--wm-ne-w, --wm-one-w in shared/neon1.css). Run it after either font file or a weight changes: pip install fonttools brotli, then python3 scripts/pill-glyphs.py
import json
import math
from pathlib import Path
import re

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SITE = Path(__file__).resolve().parent.parent / "src/app/public"
FACES = ("figtree-latin-wght-normal.woff2", "jetbrains-mono-latin-wght-normal.woff2")
STEPS = 260      # samples round a contour before pairing
CLOSE = 0.0016   # how far, in em, a dropped pair may sit from the line between its neighbors


# A glyph's closed contours as dense points in em, y down, with the corners kept exactly
def contours(font, char) -> list:
    glyphs, em = font.getGlyphSet(), font["head"].unitsPerEm
    pen = DecomposingRecordingPen(glyphs)
    glyphs[font.getBestCmap()[ord(char)]].draw(pen)
    out, pts = [], []
    for op, args in pen.value:
        if op == "moveTo":
            pts = [args[0]]
        elif op == "lineTo":
            a, b = pts[-1], args[0]
            pts += [(a[0] + (b[0] - a[0]) * i / 40, a[1] + (b[1] - a[1]) * i / 40) for i in range(1, 41)]
        elif op == "qCurveTo":
            ons = [((args[i][0] + args[i + 1][0]) / 2, (args[i][1] + args[i + 1][1]) / 2) for i in range(len(args) - 2)] + [args[-1]]
            for c, e in zip(args[:-1], ons):
                s = pts[-1]
                for i in range(1, 25):
                    t = i / 24
                    pts.append(tuple((1 - t) ** 2 * s[k] + 2 * t * (1 - t) * c[k] + t * t * e[k] for k in (0, 1)))
        elif op == "closePath":
            a, b = pts[-1], pts[0]
            if math.dist(a, b) > 1e-6:
                pts += [(a[0] + (b[0] - a[0]) * i / 40, a[1] + (b[1] - a[1]) * i / 40) for i in range(1, 40)]
            else:
                pts.pop()
            out.append([(x / em, -y / em) for x, y in pts])
        else:
            raise SystemExit(f"{char}: unhandled outline step {op}")
    return out


def area(p) -> float:
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2


# Even samples along the outline, each moved to the nearest true corner when one is closer than half a step
def even(p, n) -> list:
    ring = p + p[:1]
    run = [0]
    for a, b in zip(ring, ring[1:]):
        run.append(run[-1] + math.dist(a, b))
    total, out, j = run[-1], [], 0
    for i in range(n):
        want = total * i / n
        while run[j + 1] < want:
            j += 1
        t = (want - run[j]) / ((run[j + 1] - run[j]) or 1)
        out.append(tuple(ring[j][k] + (ring[j + 1][k] - ring[j][k]) * t for k in (0, 1)))
    m = len(p)
    for i in range(m):
        a, b, c = p[i - 1], p[i], p[(i + 1) % m]
        turn = math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))
        if abs(turn) > .35:
            out[min(range(n), key=lambda q: math.dist(out[q], b))] = b
    return out


# The shape's own frame (its box as 0..1), so letters of two sizes compare by form; with each point's heading
def normal(p) -> list[tuple[float, float, float, float]]:
    xs, ys = [q[0] for q in p], [q[1] for q in p]
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    n = len(p)
    head = [math.atan2(p[(i + 2) % n][1] - p[i - 2][1], p[(i + 2) % n][0] - p[i - 2][0]) for i in range(n)]
    return [((x - min(xs)) / w, (y - min(ys)) / h, math.cos(a) * .35, math.sin(a) * .35) for (x, y), a in zip(p, head)]


# The best in-order pairing of two closed outlines (dynamic time warping, tried from several starts)
def pair(a, b) -> list:
    na, nb, n = normal(a), normal(b), len(a)
    gap = lambda i, j: sum((u - v) ** 2 for u, v in zip(na[i], nb[j]))
    start = min(range(n), key=lambda j: sum(gap(i, (i + j) % n) for i in range(0, n, 4)))
    best = None
    for s in range(start - 16, start + 17, 4):
        cost = [[math.inf] * (n + 1) for _ in range(n + 1)]
        step = {}
        cost[0][0] = gap(0, s % n)
        for i in range(n + 1):
            for j in range(max(0, i - 60), min(n, i + 60) + 1):
                if i == j == 0:
                    continue
                g = gap(i % n, (j + s) % n)
                c, w = min(((cost[i - 1][j - 1], (1, 1)) if i and j else (math.inf, None)), ((cost[i - 1][j] + g * .5 + 2e-4, (1, 0)) if i else (math.inf, None)), ((cost[i][j - 1] + g * .5 + 2e-4, (0, 1)) if j else (math.inf, None)), key=lambda q: q[0])
                cost[i][j], step[i, j] = c + g, w
        if best is None or cost[n][n] < best[0]:
            i, j, way = n, n, []
            while i or j:
                way.append((i % n, (j + s) % n))
                di, dj = step[i, j]
                i, j = i - di, j - dj
            best = (cost[n][n], way[::-1])
    return [a[i] + b[j] for i, j in best[1]]


# Drop pairs the line between their neighbors already covers, in both faces at once
def thin(p) -> list:
    def walk(lo, hi):
        worst, at = 0, None
        for k in range(lo + 1, hi):
            for f in (0, 2):
                a, b, q = p[lo][f:f + 2], p[hi][f:f + 2], p[k][f:f + 2]
                t = (k - lo) / (hi - lo)
                L = math.dist(a, b) ** 2
                t = max(0, min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L)) if L else 0
                d = math.dist(q, (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
                if d > worst:
                    worst, at = d, k
        return [lo] if worst < CLOSE else walk(lo, at) + walk(at, hi)
    p = p + p[:1]
    mid = max(range(len(p)), key=lambda k: math.dist(p[k][:2], p[0][:2]))
    return [p[k] for k in walk(0, mid) + walk(mid, len(p) - 1)]


sheet = (SITE / "shared/neon1.css").read_text()
# The weight of "neon" and of "1" in each look: the plain one overrides what Matrix's leaves as set on :root
matrix, plain = (dict(re.findall(r"--wm-(ne|one)-w: (\d+)", re.search(re.escape(rule) + r" \{([^}]*--wm-ne-w[^}]*)\}", sheet)[1])) for rule in (":root", ':root:not([data-effects="matrix"])'))
weights = [{**matrix, **plain}, matrix]
letters = {}
for char in "neo1":
    part = "one" if char == "1" else "ne"
    fonts = [instantiateVariableFont(TTFont(SITE / "fonts" / f), {"wght": int(w[part])}) for f, w in zip(FACES, weights)]
    print(char, "weights", [w[part] for w in weights])
    sides = [sorted(contours(f, char), key=lambda c: -abs(area(c))) for f in fonts]
    if len(sides[0]) != len(sides[1]):
        raise SystemExit(f"{char}: the two faces draw it with a different number of outlines")
    rings = []
    for a, b in zip(*sides):
        if area(a) * area(b) < 0:
            b = b[::-1]
        rings.append([round(v * 1000) for q in thin(pair(even(a, STEPS), even(b, STEPS))) for v in q])
    letters[char] = rings
    print(char, [len(r) // 4 for r in rings], "points")
target = SITE / "js/pill-mark.js"
text = target.read_text()
line = "const LETTERS = " + json.dumps(letters, separators=(",", ":")) + ";"
new, n = re.subn(r"^const LETTERS = .*;$", lambda _: line, text, flags=re.M)
if n != 1:
    raise SystemExit("pill-mark.js has no LETTERS line")
target.write_text(new)
