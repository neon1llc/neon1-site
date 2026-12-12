// standby/standby.js - Draws the hall of falling code behind the mark, pins the mark's size, and flickers the
// eighth tube (the rightmost) like a failing neon sign. With reduced motion the hall is one still frame and
// the tube stays dim.

(function () {
  var reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var coarse = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
  var rand = function (a, b) { return a + Math.random() * (b - a); };
  // The eighth tube's brightness, 0 to 1; the hall's light by the mark follows it
  var lvl = reduce ? 0.36 : 1;


  // --- The mark's size ---

  // A third of the shorter side. Phones and tablets use the screen's shorter side, which turning the device
  // doesn't change (the viewport's does, as the browser's bars come and go), capped so it always fits
  function markSize() {
    var view = Math.min(window.innerWidth, window.innerHeight);
    var short = coarse && window.screen ? Math.min(screen.width, screen.height) : view;
    return Math.round(Math.min(short / 3, view * 0.8));
  }


  // --- The hall ---

  var cv = document.getElementById("hall");
  var g = cv && cv.getContext ? cv.getContext("2d") : null;
  var W = 0, H = 0, U = 0, cx = 0, cy = 0, ticks = 0;
  var BG = "#050907";
  // The hall as a box seen from its near end, in units of U (three mark heights) around the mark's center, which
  // stands in the far doorway: the vanishing point's height, the half width, the floor and ceiling distances
  // from eye level, and the depths of the near opening, the doorway, and the nearest floor drawn
  var VY = -0.04, A = 0.2, HF = 0.225, HC = 0.22, ZN = A / 0.46, ZF = 1, ZMIN = 0.15, XW = 0.8;
  var CELL = 0.0062;

  // Code glyphs: half-width katakana, digits, and marks, mirrored, in green and in the near-white of a stream's head
  var CHARS = [], atlases = {};
  (function () {
    for (var i = 0; i < 45; i++) CHARS.push(String.fromCharCode(0xFF71 + i));
    "0123456789Z:.=*+-<>|".split("").forEach(function (c) { CHARS.push(c); });
  })();
  var NG = CHARS.length;

  function atlas(px) {
    if (atlases[px]) return atlases[px];
    var make = function (color) {
      var c = document.createElement("canvas");
      c.width = NG * px; c.height = px;
      var x = c.getContext("2d");
      x.fillStyle = color; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = "600 " + Math.round(px * 0.92) + "px ui-monospace, Menlo, Consolas, monospace";
      for (var i = 0; i < NG; i++) {
        x.save(); x.translate(i * px + px / 2, px / 2); x.scale(-1, 1); x.fillText(CHARS[i], 0, px * 0.04, px); x.restore();
      }
      return c;
    };
    return (atlases[px] = { green: make("#35FF86"), head: make("#E4FFEE") });
  }

  // One surface of falling code: a grid of glyphs that fade, streams whose bright heads move down the rows, and
  // glyphs that light at random so the surface stays covered
  function Rain(cols, rows, px, o) {
    this.cols = cols; this.rows = rows; this.px = px; this.o = o;
    this.c = document.createElement("canvas");
    this.w = this.c.width = cols * px; this.h = this.c.height = rows * px;
    this.x = this.c.getContext("2d");
    this.x.fillStyle = BG; this.x.fillRect(0, 0, this.w, this.h);
    this.a = atlas(px);
    this.drops = [];
    for (var c = 0; c < cols; c++) for (var k = 0; k < o.drops; k++) this.drops.push({ c: c, y: rand(-rows, rows), v: rand(0.35, 1.25) });
    this.twinkle = Math.round(cols * rows * o.twinkle);
    // Some columns run bright and some dim, as the code does
    this.lit = [];
    for (var i = 0; i < cols; i++) this.lit.push(Math.random() < 0.3 ? rand(0.25, 0.5) : rand(0.6, 1));
  }

  Rain.prototype.put = function (img, col, row, alpha) {
    if (row < 0 || row >= this.rows) return;
    var x = this.x, px = this.px;
    x.globalAlpha = 1; x.fillStyle = BG; x.fillRect(col * px, row * px, px, px);
    x.globalAlpha = alpha * this.lit[col];
    x.drawImage(img, Math.floor(Math.random() * NG) * px, 0, px, px, col * px, row * px, px, px);
  };

  Rain.prototype.tick = function () {
    var x = this.x, o = this.o;
    x.globalAlpha = o.fade; x.fillStyle = BG; x.fillRect(0, 0, this.w, this.h);
    for (var i = 0; i < this.drops.length; i++) {
      var d = this.drops[i], p = Math.floor(d.y);
      d.y += d.v;
      var q = Math.floor(d.y);
      if (q !== p) { this.put(this.a.green, d.c, p, 0.95); this.put(this.a.head, d.c, q, 1); }
      if (d.y > this.rows + 1) { d.y = rand(-this.rows * 0.9, 0); d.v = rand(0.35, 1.25); }
    }
    for (var n = 0; n < this.twinkle; n++) this.put(this.a.green, Math.floor(Math.random() * this.cols), Math.floor(Math.random() * this.rows), rand(0.3, 0.85));
    x.globalAlpha = 1;
  };

  var front, floor, ceil, wallL, wallR, back, frontCell = 0, spark, sparks = [], soft = null;

  // The surfaces, sized for the largest viewport seen so far, and warmed up so the first frame is already full
  function build() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    frontCell = U / 72;
    var px = Math.max(6, Math.min(16, Math.round(frontCell * dpr)));
    var side = Math.ceil(Math.max(W, H, coarse && window.screen ? Math.max(screen.width, screen.height) : 0) / frontCell) + 2;
    front = new Rain(side, side, px, { drops: 3, fade: 0.045, twinkle: 0.035 });
    var fpx = Math.max(5, Math.round(px * 0.6));
    floor = new Rain(Math.round(2 * XW / CELL), Math.round((ZF - ZMIN) / CELL), fpx, { drops: 3, fade: 0.05, twinkle: 0.03 });
    ceil = new Rain(Math.round(2 * XW / CELL), Math.round((ZF - ZMIN) / CELL), fpx, { drops: 2, fade: 0.05, twinkle: 0.02 });
    var wc = Math.round((ZF - ZN) / CELL), wr = Math.round((HC + HF) / CELL);
    wallL = new Rain(wc, wr, px, { drops: 3, fade: 0.045, twinkle: 0.035 });
    wallR = new Rain(wc, wr, px, { drops: 3, fade: 0.045, twinkle: 0.035 });
    back = new Rain(50, 56, Math.max(5, Math.round(px * 0.6)), { drops: 3, fade: 0.05, twinkle: 0.05 });
    for (var i = 0; i < 46; i++) step();

    // A soft blue-white glint, drawn once and stamped wherever one shows
    spark = document.createElement("canvas");
    spark.width = spark.height = 48;
    var s = spark.getContext("2d"), gr = s.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, "rgba(225,248,255,1)"); gr.addColorStop(0.25, "rgba(150,235,225,.55)"); gr.addColorStop(1, "rgba(80,220,170,0)");
    s.fillStyle = gr; s.fillRect(0, 0, 48, 48);
    sparks = [];
    for (var k = 0; k < 70; k++) sparks.push({ x: rand(-2.4, 2.4), y: rand(-1.3, 1.3), r: rand(0.012, 0.034), p: rand(0, 6.28), w: rand(0.5, 1.7) });
  }

  function step() {
    front.tick(); floor.tick(); ceil.tick(); wallL.tick(); wallR.tick(); back.tick();
    ticks++;
  }

  // The floor (dir 1) or ceiling (dir -1), a row of pixels at a time: each row is one depth, so the code shrinks
  // toward the doorway. Inside the hall the row is as wide as the hall there; nearer than its opening, as wide as the view
  function plane(t, h, dir) {
    var stepPx = 2, yEdge = cy + (VY + dir * h / ZN) * U;
    for (var y = cy + (VY + dir * h / ZF) * U; dir > 0 ? y < H : y > 0; y += dir * stepPx) {
      var z0 = h / Math.abs((y - cy) / U - VY), z1 = h / Math.abs((y + dir * stepPx - cy) / U - VY);
      if (z1 < ZMIN) break;
      var inside = dir > 0 ? y < yEdge : y > yEdge;
      var half = inside ? A / z0 * U : W / 2, xh = half / U * z0;
      if (xh > XW) { xh = XW; half = XW / z0 * U; }
      var v0 = (ZF - z0) / (ZF - ZMIN) * t.h, sh = Math.max(1, (z0 - z1) / (ZF - ZMIN) * t.h);
      g.drawImage(t.c, (XW - xh) / (2 * XW) * t.w, v0, xh / XW * t.w, Math.min(sh, t.h - v0), cx - half, dir > 0 ? y : y - stepPx, half * 2, stepPx + 0.6);
    }
  }

  // A side wall of the hall, a column of pixels at a time, growing taller toward the viewer
  function wall(t, side) {
    var stepPx = 2;
    for (var xn = 0.46 * U; xn > A * U; xn -= stepPx) {
      var z0 = A * U / xn, z1 = A * U / Math.max(A * U, xn - stepPx);
      var u0 = (z0 - ZN) / (ZF - ZN) * t.w, uw = Math.max(1, (z1 - z0) / (ZF - ZN) * t.w);
      g.drawImage(t.c, u0, 0, Math.min(uw, t.w - u0), t.h, side < 0 ? cx - xn : cx + xn - stepPx, cy + (VY - HC / z0) * U, stepPx + 0.6, (HC + HF) / z0 * U);
    }
  }

  // Cables hanging from the ceiling, as points in U: start, two control points, end
  var CABLES = [
    [-0.33, -0.6, -0.36, -0.3, -0.25, -0.2, -0.3, -0.02], [-0.3, -0.6, -0.27, -0.35, -0.34, -0.22, -0.285, -0.1],
    [-0.27, -0.6, -0.3, -0.42, -0.2, -0.36, -0.24, -0.26], [-0.2, -0.47, -0.16, -0.3, 0.02, -0.19, 0.16, -0.27],
    [-0.17, -0.3, -0.1, -0.2, 0.06, -0.21, 0.175, -0.24], [0.02, -0.6, 0.05, -0.45, 0.0, -0.4, 0.03, -0.3],
    [0.3, -0.6, 0.27, -0.5, 0.33, -0.42, 0.29, -0.36], [-0.36, -0.2, -0.42, -0.1, -0.3, -0.05, -0.33, 0.06],
  ];

  function draw(time) {
    var t = time / 1000, P = function (v) { return v * U; };
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    var yC = cy + (VY - HC / ZN) * U, yF = cy + (VY + HF / ZN) * U, xo = P(0.46), xd = P(A);
    var yDt = cy + (VY - HC) * U, yDb = cy + (VY + HF) * U;

    // The walls facing the viewer, either side of the hall's opening; the code breathes a little
    var k = front.px / frontCell, breathe = 0.86 + 0.14 * Math.sin(t * 0.9);
    g.save();
    g.beginPath(); g.rect(0, yC, cx - xo, yF - yC); g.rect(cx + xo, yC, W - cx - xo, yF - yC); g.clip();
    g.globalAlpha = breathe;
    g.drawImage(front.c, (front.w - W * k) / 2, (front.h - H * k) / 2, W * k, H * k, 0, 0, W, H);
    g.restore();

    plane(ceil, HC, -1);
    plane(floor, HF, 1);
    wall(wallL, -1);
    wall(wallR, 1);

    // Depth: the hall's own walls and ceiling sit in shadow, deepest by the doorway
    var shade = function (x0, x1) {
      var gr = g.createLinearGradient(cx + x0, 0, cx + x1, 0);
      gr.addColorStop(0, "rgba(2,5,3,.2)"); gr.addColorStop(1, "rgba(2,5,3,.62)");
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(cx + x0, yC); g.lineTo(cx + x1, yDt); g.lineTo(cx + x1, yDb); g.lineTo(cx + x0, yF); g.closePath(); g.fill();
    };
    shade(-xo, -xd); shade(xo, xd);
    g.fillStyle = "rgba(2,5,3,.5)";
    g.beginPath(); g.moveTo(cx - xo, yC); g.lineTo(cx + xo, yC); g.lineTo(cx + xd, yDt); g.lineTo(cx - xd, yDt); g.closePath(); g.fill();

    // The room beyond the doorway, the brightest thing here
    g.drawImage(back.c, cx - xd, yDt, xd * 2, yDb - yDt);
    // darker right behind the mark, so the tubes read against it
    var dim = g.createRadialGradient(cx, cy, 0, cx, cy, P(0.24));
    dim.addColorStop(0, "rgba(2,6,4,.62)"); dim.addColorStop(1, "rgba(2,6,4,.1)");
    g.fillStyle = dim; g.fillRect(cx - xd, yDt, xd * 2, yDb - yDt);
    var glow = 0.72 + 0.28 * lvl;
    g.globalCompositeOperation = "lighter";
    var room = g.createRadialGradient(cx, cy, 0, cx, cy, P(0.3));
    room.addColorStop(0, "rgba(70,255,150," + 0.14 * glow + ")"); room.addColorStop(1, "rgba(0,200,90,0)");
    g.fillStyle = room; g.fillRect(cx - xd, yDt, xd * 2, yDb - yDt);

    // Its light on the floor in front of the doorway, and a wide soft halo on everything near it
    g.save();
    g.translate(cx, yDb + P(0.03)); g.scale(1, 0.42);
    var pool = g.createRadialGradient(0, 0, 0, 0, 0, P(0.5));
    pool.addColorStop(0, "rgba(120,255,180," + 0.5 * glow + ")"); pool.addColorStop(0.4, "rgba(30,230,110," + 0.18 * glow + ")"); pool.addColorStop(1, "rgba(0,200,90,0)");
    g.fillStyle = pool; g.beginPath(); g.arc(0, 0, P(0.5), 0, 6.3); g.fill();
    g.restore();
    var halo = g.createRadialGradient(cx, cy, P(0.12), cx, cy, P(0.75));
    halo.addColorStop(0, "rgba(40,240,120," + 0.13 * glow + ")"); halo.addColorStop(1, "rgba(0,200,90,0)");
    g.fillStyle = halo; g.fillRect(0, 0, W, H);

    // Energy moving through the code: one slow band down, one up
    var band = function (pos, alpha) {
      var y = cy + pos * U, hb = P(0.3), gr = g.createLinearGradient(0, y - hb, 0, y + hb);
      gr.addColorStop(0, "rgba(40,255,130,0)"); gr.addColorStop(0.5, "rgba(40,255,130," + alpha + ")"); gr.addColorStop(1, "rgba(40,255,130,0)");
      g.fillStyle = gr; g.fillRect(0, y - hb, W, hb * 2);
    };
    band(((t * 0.22) % 3.2) - 1.6, 0.09);
    band(1.6 - ((t * 0.15 + 1.1) % 3.2), 0.07);
    g.globalCompositeOperation = "source-over";

    // Edges: the opening, the doorway, and where the facing walls meet floor and ceiling
    g.strokeStyle = "rgba(0,0,0,.75)"; g.lineWidth = Math.max(1.5, U / 260);
    g.beginPath();
    g.moveTo(cx - xo, yC); g.lineTo(cx - xo, yF); g.moveTo(cx + xo, yC); g.lineTo(cx + xo, yF);
    g.moveTo(0, yF); g.lineTo(cx - xo, yF); g.moveTo(cx + xo, yF); g.lineTo(W, yF);
    g.moveTo(0, yC); g.lineTo(cx - xo, yC); g.moveTo(cx + xo, yC); g.lineTo(W, yC);
    g.rect(cx - xd, yDt, xd * 2, yDb - yDt);
    g.stroke();
    g.strokeStyle = "rgba(150,255,200,.28)"; g.lineWidth = Math.max(1, U / 500);
    g.strokeRect(cx - xd + 1, yDt + 1, xd * 2 - 2, yDb - yDt - 2);

    // Cables: a dark cord, then code running along it
    g.lineCap = "round";
    for (var i = 0; i < CABLES.length; i++) {
      var c = CABLES[i];
      g.beginPath(); g.moveTo(cx + P(c[0]), cy + P(c[1])); g.bezierCurveTo(cx + P(c[2]), cy + P(c[3]), cx + P(c[4]), cy + P(c[5]), cx + P(c[6]), cy + P(c[7]));
      g.setLineDash([]); g.strokeStyle = "rgba(1,4,2,.85)"; g.lineWidth = U / 170; g.stroke();
      g.setLineDash([U / 420, U / 260]); g.lineDashOffset = -ticks * U / 400 * (i % 2 ? 1 : 0.6);
      g.strokeStyle = "rgba(90,255,160,.8)"; g.lineWidth = U / 380; g.stroke();
    }
    g.setLineDash([]);

    // Glints
    g.globalCompositeOperation = "lighter";
    for (var j = 0; j < sparks.length; j++) {
      var s = sparks[j], b = Math.pow(Math.max(0, Math.sin(t * s.w + s.p)), 5);
      if (b < 0.03) continue;
      var r = s.r * U * (0.6 + 0.4 * b), sx = cx + s.x * U, sy = cy + s.y * U;
      if (sx < -r || sx > W + r || sy < -r || sy > H + r) continue;
      g.globalAlpha = b * 0.9;
      g.drawImage(spark, sx - r, sy - r, r * 2, r * 2);
    }
    // Bloom: the frame, shrunk and laid back over itself, so bright code glows
    if (soft) {
      var sx2 = soft.getContext("2d");
      sx2.globalCompositeOperation = "copy";
      sx2.drawImage(cv, 0, 0, soft.width, soft.height);
      g.globalAlpha = 0.55;
      g.drawImage(soft, 0, 0, W, H);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  }

  // Fit the canvas to the viewport. The hall's scale comes from the mark, so turning a phone or resizing a
  // window shows more or less of the hall and never rescales it
  var built = 0;
  function fit() {
    var s = markSize();
    document.body.style.setProperty("--s", s + "px");
    if (!g) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight; cx = W / 2; cy = H / 2;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    soft = soft || document.createElement("canvas");
    soft.width = Math.max(1, Math.round(W / 6)); soft.height = Math.max(1, Math.round(H / 6));
    if (s * 3 !== U || !front || front.w / (front.px / frontCell) < Math.max(W, H)) { U = s * 3; build(); built = U; }
    draw(performance.now());
  }

  var last = 0, frame = 0;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (now - last < 80) return;
    last = now;
    step();
    draw(now);
  }

  fit();
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 60); });
  if (g && !reduce) frame = requestAnimationFrame(loop);


  // --- The eighth tube ---

  var tube = document.getElementById("flick-on");
  var spot = document.getElementById("wall-flick");
  var poolEl = document.getElementById("wall-steady");
  var glass = document.getElementById("flick-top");
  if (!tube || reduce) return;

  var timer = 0;

  // One brightness for the tube, its pool of light, and the glow it lends the rest
  function level(v) {
    lvl = v;
    tube.style.opacity = v;
    spot.style.opacity = v * 0.9;
    poolEl.style.opacity = 0.88 + 0.12 * v;
    // The neighbors' reflections show in its glass only as it goes dark
    if (glass) glass.style.opacity = 1 - 0.9 * v;
  }

  // A quick stutter between dark and lit, ending lit
  function burst(done) {
    var n = 3 + Math.floor(Math.random() * 8), i = 0;
    (function next() {
      if (i++ >= n) { level(1); return done(); }
      level(i % 2 ? rand(0.02, 0.14) : rand(0.6, 1));
      timer = setTimeout(next, i % 2 ? rand(30, 110) : rand(30, 90));
    })();
  }

  // Goes dark for a moment, then strikes: a few weak flashes before it holds
  function outage(done) {
    level(0.02);
    timer = setTimeout(function () {
      var n = 2 + Math.floor(Math.random() * 3), i = 0;
      (function strike() {
        if (i++ >= n) { level(1); return done(); }
        level(rand(0.3, 0.75));
        timer = setTimeout(function () { level(0.03); timer = setTimeout(strike, rand(50, 190)); }, rand(35, 90));
      })();
    }, rand(220, 850));
  }

  // Half lit and unsteady for a moment, as the gas struggles
  function sputter(done) {
    var n = 4 + Math.floor(Math.random() * 6), i = 0;
    (function next() {
      if (i++ >= n) { level(1); return done(); }
      level(rand(0.28, 0.6));
      timer = setTimeout(next, rand(35, 80));
    })();
  }

  // Lit, with the odd small dip, then one of the three
  function run() {
    level(1);
    var hold = rand(350, 2600), dips = Math.random() < 0.5 ? 1 : 0;
    if (dips) timer = setTimeout(function () { level(rand(0.78, 0.9)); setTimeout(function () { level(1); }, rand(30, 60)); }, hold * rand(0.2, 0.7));
    setTimeout(function () {
      var r = Math.random();
      (r < 0.27 ? outage : r < 0.45 ? sputter : burst)(run);
    }, hold);
  }

  var running = 0;
  function start() { if (!running) { running = 1; run(); } }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
    else if (!frame && g) frame = requestAnimationFrame(loop);
  });
  start();
})();
