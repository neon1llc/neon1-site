// js/cycles-ring.js - The geometry of one ring in a post's cycles (js/cycles.js): how far a point is from a word's ink, where an arrow
// round the ring comes clear of a word, and the arc inside the ring for a way back over more than one phase

const TAU = Math.PI * 2;
// How far a point is from a word's ink, both about the word's own middle
const off = (x, y, k) => Math.hypot(Math.max(0, Math.abs(x) - k.w), Math.max(0, k.t - y, y - k.b));
// How far round from a word's own angle a line at radius q runs before it is GAP clear of that word
const leave = (k, a, r, q, dir, most, GAP) => {
  const cx = r * Math.sin(a), cy = -r * Math.cos(a), far = (d) => off(q * Math.sin(a + dir * d) - cx, -q * Math.cos(a + dir * d) - cy, k) >= GAP;
  let d = 0; while (d < most && !far(d)) d += 0.02; if (!d) return 0;
  let lo = d - 0.02; for (let i = 0; i < 9; i++) { const m = (lo + d) / 2; far(m) ? (d = m) : (lo = m); } return d;
};
// A way back over more than one phase is one shallow arc inside the ring, from the inner side of the first word to the inner side of the last:
// part of a circle, as flat as clears the ring's name, every word, and every arrow by GAP
function inner(c, i, b, r, inks, gaps, GAP) {
  const n = c.steps.length, step = TAU / n, t = c.steps.findIndex((o) => o.word === b.to), far = (i - t + n) % n; if (t < 0 || far < 2) return null;
  const port = (j) => { const a = j * step; let d = 0; while (d < r && off(-d * Math.sin(a), d * Math.cos(a), inks[j]) < GAP) d += 0.5; return [(r - d) * Math.sin(a), -(r - d) * Math.cos(a)]; };
  const A = port(i), B = port(t), M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], half = Math.hypot(A[0] - B[0], A[1] - B[1]) / 2, v = [(B[0] - A[0]) / (2 * half), (B[1] - A[1]) / (2 * half)];
  // It bows first toward the side the work goes back round
  const am = i * step - (far * step) / 2, u = -v[1] * Math.sin(am) - v[0] * Math.cos(am) > 0 ? [-v[1], v[0]] : [v[1], -v[0]];
  const name = { w: c.mid.offsetWidth / 2 + 3, t: -c.mid.offsetHeight / 2 - 3, b: c.mid.offsetHeight / 2 + 3 }, most = r - Math.max(...gaps.map((g) => g.out)) - 5;
  const bow = (h) => {
    const rho = (half * half + h * h) / (2 * Math.abs(h)), C = [M[0] + u[0] * (h - Math.sign(h) * rho), M[1] + u[1] * (h - Math.sign(h) * rho)], from = Math.atan2(A[1] - C[1], A[0] - C[0]);
    let sweep = Math.atan2(B[1] - C[1], B[0] - C[0]) - from; if (sweep > Math.PI) sweep -= TAU; if (sweep < -Math.PI) sweep += TAU;
    return Array.from({ length: 81 }, (_, x) => { const f = from + (sweep * x) / 80; return [C[0] + rho * Math.cos(f), C[1] + rho * Math.sin(f)]; });
  };
  const clear = (line) => line.every(([x, y], k) => off(x, y, name) >= GAP && c.steps.every((_, j) => off(x - r * Math.sin(j * step), y + r * Math.cos(j * step), inks[j]) >= GAP - 0.5) && (k < 8 || k > 72 || Math.hypot(x, y) <= most));
  for (let h = half * 0.12; h < half * 0.95; h += 3) for (const way of [1, -1]) { const line = bow(way * h); if (clear(line)) return { i, t, who: b.who, back: b, line, fits: true }; }
  return { i, t, who: b.who, back: b, line: bow(half * 0.12), fits: false };
}

export { off, leave, inner };
