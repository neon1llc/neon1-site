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

  // The sign hangs at the far end of the hall, so it is small: SIGN of the framed view's height, which is FRAME
  // of the shorter side. Phones and tablets use the screen's shorter side, which turning the device doesn't
  // change (the viewport's does, as the browser's bars come and go), capped so it always fits
  var SIGN = 0.17, FRAME = 0.75;
  function markSize() {
    var view = Math.min(window.innerWidth, window.innerHeight);
    var short = coarse && window.screen ? Math.min(screen.width, screen.height) : view;
    return Math.round(Math.min(short, view * 1.25) * FRAME * SIGN);
  }


  // --- The hall ---

  var cv = document.getElementById("hall"), lightCv = document.getElementById("light");
  var g = cv && cv.getContext ? cv.getContext("2d") : null, gl = lightCv && g ? lightCv.getContext("2d") : null;
  var W = 0, H = 0, U = 0, cx = 0, cy = 0, ticks = 0;
  var BG = "#040806";
  // The hall as a box seen from its near end. Units are U, the height of the framed view (three quarters of the
  // screen's shorter side); the origin is the vanishing point, where the sign hangs; depth 1 is the far doorway.
  //   HF, HC     floor and ceiling distance from eye level
  //   AL, AR     the hall's left and right walls from the center line
  //   ZL, ZR     depth where each wall ends at the near room, whose facing walls stand there
  //   LINT       how far the doorway's lintel hangs below the ceiling line
  //   ZB, BW     the far room's back wall depth and half width; ZS the sign's depth, inside that room
  var HF = 0.22, HC = 0.26, AL = 0.168, AR = 0.184, ZF = 1, ZL = 0.44, ZR = 0.387, LINT = 0.216;
  var ZB = 1.7, BW = 0.34, ZS = 1.2, ZMIN = 0.14, XW = 0.8;
  // The right wall's bright pilaster and the dark door recess nearer than it; the left wall's bright edge
  var PIL0 = 0.558, PIL1 = 0.634, DOOR0 = 0.4, DOOR1 = 0.548, DOORTOP = 0.2, EDGE0 = 0.8, EDGE1 = 0.84;
  // How strongly the sign lights a surface: 1 - exp(-KL * irradiance)
  var KL = 0.5;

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
      x.font = "700 " + Math.round(px * 0.98) + "px ui-monospace, Menlo, Consolas, monospace";
      for (var i = 0; i < NG; i++) {
        x.save(); x.translate(i * px + px / 2, px / 2); x.scale(-1, 1); x.fillText(CHARS[i], 0, px * 0.04, px); x.restore();
      }
      return c;
    };
    return (atlases[px] = { green: make("#38FF88"), head: make("#E8FFF0") });
  }

  // One surface of falling code: a grid of glyphs that fade, streams whose bright heads move down the rows, and
  // glyphs that light at random so the surface stays covered. Streams run close together, so they read as streaks
  function Rain(cols, rows, px, o) {
    this.cols = cols; this.rows = rows; this.px = px; this.o = o;
    this.c = document.createElement("canvas");
    this.w = this.c.width = cols * px; this.h = this.c.height = rows * px;
    this.x = this.c.getContext("2d");
    this.x.fillStyle = BG; this.x.fillRect(0, 0, this.w, this.h);
    this.a = atlas(px);
    this.drops = [];
    for (var c = 0; c < cols; c++) for (var k = 0; k < o.drops; k++) this.drops.push({ c: c, y: rand(-rows, rows), v: rand(0.5, 1.6) });
    this.twinkle = Math.round(cols * rows * o.twinkle);
    // Some columns run bright and some nearly dark, as the code does
    this.lit = [];
    for (var i = 0; i < cols; i++) { var r = Math.random(); this.lit.push(r < 0.22 ? rand(0.08, 0.3) : r < 0.5 ? rand(0.4, 0.7) : rand(0.75, 1)); }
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
      if (q !== p) { this.put(this.a.green, d.c, p, 1); this.put(this.a.head, d.c, q, 1); }
      if (d.y > this.rows + 1) { d.y = rand(-this.rows * 0.7, 0); d.v = rand(0.5, 1.6); }
    }
    for (var n = 0; n < this.twinkle; n++) this.put(this.a.green, Math.floor(Math.random() * this.cols), Math.floor(Math.random() * this.rows), rand(0.35, 0.9));
    x.globalAlpha = 1;
  };

  var front, floor, ceil, wallL, wallR, back, frontCell = 0, spark, sparks = [], soft = null, vines = null, vineBox = null, reach = null, tint = null, mx = null;

  // The surfaces, sized for the largest viewport seen so far, and warmed up so the first frame is already full
  function build() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    frontCell = U / 96;
    var px = Math.max(6, Math.min(14, Math.round(frontCell * dpr)));
    var side = Math.ceil(Math.max(W, H, coarse && window.screen ? Math.max(screen.width, screen.height) : 0) / frontCell) + 2;
    front = new Rain(side, side, px, { drops: 3, fade: 0.035, twinkle: 0.014 });
    floor = new Rain(Math.round(2 * XW / 0.006), Math.round((ZB - ZMIN) / 0.006), Math.max(5, Math.round(px * 0.7)), { drops: 3, fade: 0.04, twinkle: 0.014 });
    ceil = new Rain(Math.round(2 * XW / 0.008), Math.round((ZB - ZMIN) / 0.008), Math.max(5, Math.round(px * 0.6)), { drops: 3, fade: 0.04, twinkle: 0.012 });
    var wc = Math.round((ZF - ZR) / 0.004), wr = Math.round((HC + HF) / 0.004);
    wallL = new Rain(wc, wr, px, { drops: 3, fade: 0.035, twinkle: 0.014 });
    wallR = new Rain(wc, wr, px, { drops: 3, fade: 0.035, twinkle: 0.014 });
    back = new Rain(56, 44, Math.max(5, Math.round(px * 0.7)), { drops: 3, fade: 0.04, twinkle: 0.03 });
    for (var i = 0; i < 40; i++) step();

    // A soft blue-white glint, drawn once and stamped wherever one shows
    spark = document.createElement("canvas");
    spark.width = spark.height = 48;
    var s = spark.getContext("2d"), gr = s.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, "rgba(225,248,255,1)"); gr.addColorStop(0.25, "rgba(150,235,225,.55)"); gr.addColorStop(1, "rgba(80,220,170,0)");
    s.fillStyle = gr; s.fillRect(0, 0, 48, 48);
    sparks = [];
    for (var k = 0; k < 90; k++) {
      var sx = rand(0.4, 2.6) * (Math.random() < 0.5 ? -1 : 1);
      sparks.push({ x: sx, y: rand(-1.4, 1.4), r: rand(0.008, 0.024), p: rand(0, 6.28), w: rand(0.5, 1.7) });
    }
    cables();
  }

  function step() {
    front.tick(); floor.tick(); ceil.tick(); wallL.tick(); wallR.tick(); back.tick();
    ticks++;
  }

  // The cables, drawn once: vines of code hanging from the ceiling by the hall's left corner, cords draped under
  // the doorway's lintel, and single drops. Every strand is rooted on the ceiling or the lintel
  function cables() {
    vineBox = { x: -0.6, y: -0.72, w: 1.2, h: 0.95 };
    var k = Math.min(Math.min(window.devicePixelRatio || 1, 2), 1700 / (vineBox.w * U));
    vines = document.createElement("canvas");
    vines.width = Math.round(vineBox.w * U * k); vines.height = Math.round(vineBox.h * U * k);
    var x = vines.getContext("2d"), seed = 7331;
    var r = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    var X = function (v) { return (v - vineBox.x) * U * k; }, Y = function (v) { return (v - vineBox.y) * U * k; };
    x.lineCap = "round"; x.lineJoin = "round";
    var strand = function (pts, w) {
      var path = function () { x.beginPath(); for (var i = 0; i < pts.length; i++) x[i ? "lineTo" : "moveTo"](X(pts[i][0]), Y(pts[i][1])); };
      var b = 0.35 + r() * 0.65;
      path(); x.strokeStyle = "rgba(0,5,2,.75)"; x.lineWidth = (w + U / 380) * k; x.stroke();
      path(); x.strokeStyle = "rgba(40,255,130," + 0.14 * b + ")"; x.lineWidth = w * 3 * k; x.stroke();
      path(); x.strokeStyle = "rgba(70,235,135," + 0.85 * b + ")"; x.lineWidth = w * k; x.stroke();
      path(); x.setLineDash([w * k * 1.1, w * k * (2 + r() * 5)]); x.strokeStyle = "rgba(205,255,225," + 0.8 * b + ")"; x.lineWidth = w * 0.7 * k; x.stroke(); x.setLineDash([]);
    };
    // A hanging vine: from a root down to an end, swaying wider the lower it gets
    var hang = function (x0, y0, x1, y1, sway, w) {
      var len = Math.abs(y1 - y0), pts = [], f1 = (2 + r() * 3) * len, f2 = (5 + r() * 5) * len, p1 = r() * 6.3, p2 = r() * 6.3;
      for (var i = 0; i <= 60; i++) {
        var t = i / 60, e = sway * (0.25 + 0.75 * t);
        pts.push([x0 + (x1 - x0) * t + e * (Math.sin(f1 * 6.3 * t + p1) + 0.45 * Math.sin(f2 * 6.3 * t + p2)), y0 + (y1 - y0) * t]);
      }
      strand(pts, w);
    };
    // A draped cord: a sagging curve between two points
    var drape = function (x0, y0, x1, y1, sag, w) {
      var pts = [];
      for (var i = 0; i <= 40; i++) { var t = i / 40; pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + sag * 4 * t * (1 - t)]); }
      strand(pts, w);
    };
    var i;
    // Roots on the ceiling near the left corner: nearer roots sit higher and farther left
    for (i = 0; i < 11; i++) {
      var z = 0.44 + r() * 0.14, rx = -(0.125 + r() * 0.04) / z, ry = -HC / z;
      hang(rx, ry, rx + (r() - 0.4) * 0.06, -0.14 + r() * 0.3, 0.01 + r() * 0.02, U / (330 + r() * 300));
    }
    // Under the lintel: a thick bundle rising from the left jamb to the beam, a shorter one below it
    for (i = 0; i < 7; i++) drape(-AL + 0.004, -0.165 + r() * 0.012, 0.0 + r() * 0.03, -0.25 + r() * 0.012, 0.012 + r() * 0.01, U / (340 + r() * 220));
    for (i = 0; i < 4; i++) drape(-AL + 0.01, -0.125 + r() * 0.01, -0.05 + r() * 0.03, -0.205 + r() * 0.01, 0.014 + r() * 0.008, U / (400 + r() * 220));
    for (i = 0; i < 3; i++) drape(0.0, -0.245 + r() * 0.01, AR, -0.25 + r() * 0.012, 0.01 + r() * 0.008, U / (400 + r() * 220));
    // Single drops from the ceiling
    hang(0.128, -0.5, 0.132, -0.27, 0.003, U / 460);
    hang(0.33, -HC / 0.55, 0.34, -0.39, 0.004, U / 420);
  }

  // Irradiance at a point from the sign, for a surface whose normal faces the hall: h is the point's distance
  // from the sign along that normal, dd the squared distance
  function lightAlpha(h, dd) { return 1 - Math.exp(-KL * h / (dd * Math.sqrt(dd))); }

  // The floor (dir 1) or ceiling (dir -1), a row of pixels at a time: each row is one depth, so the code shrinks
  // toward the doorway and on into the far room. Inside the hall a row is as wide as the hall there; nearer than
  // a wall's end it runs out to that side of the view. With lit, the same rows go into the reach map instead,
  // each piece as strong as the sign's light is there, and only where the sign can be seen from
  function plane(t, h, dir, lit) {
    var stepPx = 2, sc = t.w / (2 * XW);
    for (var y = cy + dir * h / ZB * U; dir > 0 ? y < H : y > -stepPx; y += dir * stepPx) {
      var z0 = Math.min(ZB, h * U / Math.abs(y - cy)), z1 = h * U / (Math.abs(y - cy) + stepPx);
      if (z1 < ZMIN) break;
      var xl, xr;
      if (z0 > ZF) {
        if (dir < 0 && y < cy - LINT * U) continue;
        xl = Math.max(cx - BW / z0 * U, cx - AL * U); xr = Math.min(cx + BW / z0 * U, cx + AR * U);
      } else { xl = z0 > ZL ? cx - AL / z0 * U : 0; xr = z0 > ZR ? cx + AR / z0 * U : W; }
      var X0 = Math.max(-XW, (xl - cx) / U * z0), X1 = Math.min(XW, (xr - cx) / U * z0);
      var v0 = (ZB - z0) / (ZB - ZMIN) * t.h, sh = Math.min(Math.max(1, (z0 - z1) / (ZB - ZMIN) * t.h), t.h - v0);
      var yy = dir > 0 ? y : y - stepPx;
      if (!lit) { g.drawImage(t.c, (X0 + XW) * sc, v0, (X1 - X0) * sc, sh, cx + X0 / z0 * U, yy, (X1 - X0) / z0 * U, stepPx + 0.6); continue; }
      if (z0 < ZL) X0 = Math.max(X0, -AL * (ZS - z0) / (ZS - ZL));
      if (z0 < ZR) X1 = Math.min(X1, AR * (ZS - z0) / (ZS - ZR));
      if (X1 <= X0) continue;
      var n = 12, seg = (X1 - X0) / n, dz = ZS - z0;
      for (var i = 0; i < n; i++) {
        var xm = X0 + seg * (i + 0.5), al = lightAlpha(h, xm * xm + h * h + dz * dz);
        if (al < 0.012) continue;
        var dx = cx + (X0 + seg * i) / z0 * U, dw = seg / z0 * U + 0.5;
        mx.globalAlpha = al; mx.fillRect(dx, yy, dw, stepPx + 0.6);
      }
    }
  }

  // A side wall of the hall, a column of pixels at a time, growing taller toward the viewer. The left wall
  // (side -1) is plain and in shadow with one bright edge; the right has a bright pilaster and a dark door recess
  function wall(t, side, a, zn, lit) {
    var stepPx = 2;
    for (var xn = a / zn * U; xn > a * U; xn -= stepPx) {
      var z0 = a * U / xn, z1 = a * U / Math.max(a * U, xn - stepPx);
      var u0 = (z0 - ZR) / (ZF - ZR) * t.w, uw = Math.min(Math.max(1, (z1 - z0) / (ZF - ZR) * t.w), t.w - u0);
      var dx = side < 0 ? cx - xn : cx + xn - stepPx, top = cy - HC / z0 * U, hh = (HC + HF) / z0 * U;
      var door = side > 0 && z0 > DOOR0 && z0 < DOOR1, bright = side > 0 ? (z0 > PIL0 && z0 < PIL1) : (z0 > EDGE0 && z0 < EDGE1);
      if (!lit) {
        g.drawImage(t.c, u0, 0, uw, t.h, dx, top, stepPx + 0.6, hh);
        if (bright) { g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.9; g.drawImage(t.c, u0, 0, uw, t.h, dx, top, stepPx + 0.6, hh); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; continue; }
        g.fillStyle = side < 0 ? "rgba(1,4,2,.6)" : "rgba(1,4,2,.48)"; g.fillRect(dx, top, stepPx + 0.6, hh);
        if (door) { g.fillStyle = "rgba(0,2,1,.6)"; g.fillRect(dx, cy - DOORTOP / z0 * U, stepPx + 0.6, (DOORTOP + HF) / z0 * U); }
        continue;
      }
      var n = 6, dz = ZS - z0;
      for (var i = 0; i < n; i++) {
        var ym = -HC + (HC + HF) * (i + 0.5) / n;
        if (door && ym > -DOORTOP) continue;
        var al = lightAlpha(a, a * a + ym * ym + dz * dz);
        if (al < 0.012) continue;
        mx.globalAlpha = al; mx.fillRect(dx, top + hh * i / n, stepPx + 0.6, hh / n + 0.5);
      }
    }
  }

  function draw(time) {
    var t = time / 1000, P = function (v) { return v * U; };
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    // Where the facing walls stand: their inner edges, tops, and bases, left and right
    var xL = cx - P(AL / ZL), xR = cx + P(AR / ZR);
    var tL = cy - P(HC / ZL), bL = cy + P(HF / ZL), tR = cy - P(HC / ZR), bR = cy + P(HF / ZR);
    var dl = cx - P(AL), dr = cx + P(AR), dt = cy - P(LINT), db = cy + P(HF);

    // The near room's walls, facing the viewer either side of the hall; the code breathes a little
    var k = front.px / frontCell, breathe = 0.88 + 0.12 * Math.sin(t * 0.9);
    var face = function () { g.drawImage(front.c, (front.w - W * k) / 2, (front.h - H * k) / 2, W * k, H * k, 0, 0, W, H); };
    g.save();
    g.beginPath(); g.rect(0, tL, xL, bL - tL); g.rect(xR, tR, W - xR, bR - tR); g.clip();
    g.globalAlpha = breathe; face();
    g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.5 * breathe; face();
    g.restore();
    // The right wall's end pillar and the left wall's last edge are the brightest code in the room
    g.save();
    g.beginPath(); g.rect(xR, tR, P(0.085), bR - tR); g.rect(xL - P(0.02), tL, P(0.02), bL - tL); g.clip();
    g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.85; face();
    g.restore();

    plane(ceil, HC, -1, false);
    plane(floor, HF, 1, false);
    wall(wallL, -1, AL, ZL, false);
    wall(wallR, 1, AR, ZR, false);
    // The hall's ceiling sits in shadow
    g.fillStyle = "rgba(1,4,2,.42)";
    g.beginPath(); g.moveTo(xL, tL); g.lineTo(xR, tR); g.lineTo(dr, cy - P(HC)); g.lineTo(dl, cy - P(HC)); g.closePath(); g.fill();

    // The far room's back wall, seen through the doorway, and the lintel across the doorway's top
    g.save();
    g.beginPath(); g.rect(dl, dt, dr - dl, db - dt); g.clip();
    var bx = cx - P(BW / ZB), by = cy - P(HC / ZB), bw = P(2 * BW / ZB), bh = P((HC + HF) / ZB);
    g.drawImage(back.c, bx, by, bw, bh);
    g.fillStyle = "rgba(1,4,2,.5)"; g.fillRect(bx, by, bw, bh);
    g.restore();
    var beam = function () { g.drawImage(front.c, front.w / 2, front.h / 2, (dr - dl) * k, P(HC - LINT) * k, dl, cy - P(HC), dr - dl, P(HC - LINT)); };
    beam(); g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.35; beam(); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    g.fillStyle = "rgba(0,3,1,.55)"; g.fillRect(dl, dt - P(0.008), dr - dl, P(0.008));

    // Energy moving through the code on the facing walls: one slow band down, one up
    g.save();
    g.beginPath(); g.rect(0, tL, xL, bL - tL); g.rect(xR, tR, W - xR, bR - tR); g.clip();
    g.globalCompositeOperation = "lighter";
    var band = function (pos, alpha) {
      var y = cy + pos * U, hb = P(0.3), gr = g.createLinearGradient(0, y - hb, 0, y + hb);
      gr.addColorStop(0, "rgba(40,255,130,0)"); gr.addColorStop(0.5, "rgba(40,255,130," + alpha + ")"); gr.addColorStop(1, "rgba(40,255,130,0)");
      g.fillStyle = gr; g.fillRect(0, y - hb, W, hb * 2);
    };
    band(((t * 0.22) % 3.2) - 1.6, 0.1);
    band(1.6 - ((t * 0.15 + 1.1) % 3.2), 0.08);
    g.restore();

    // Corners: the facing walls' inner edges, in shadow where they turn into the hall
    var edge = function (x, y0, y1, dir) {
      var gr = g.createLinearGradient(x, 0, x + dir * P(0.03), 0);
      gr.addColorStop(0, "rgba(0,2,1,.7)"); gr.addColorStop(1, "rgba(0,2,1,0)");
      g.fillStyle = gr; g.fillRect(Math.min(x, x + dir * P(0.03)), y0, P(0.03), y1 - y0);
    };
    edge(xL, tL, bL, 1); edge(xR, tR, bR, -1);

    g.drawImage(vines, cx + P(vineBox.x), cy + P(vineBox.y), P(vineBox.w), P(vineBox.h));

    // Glints on the facing walls
    g.globalCompositeOperation = "lighter";
    for (var j = 0; j < sparks.length; j++) {
      var s = sparks[j], b = Math.pow(Math.max(0, Math.sin(t * s.w + s.p)), 5);
      if (b < 0.03) continue;
      var r = s.r * U * (0.6 + 0.4 * b), sx = cx + s.x * U, sy = cy + s.y * U;
      if (sx < -r || sx > W + r || sy < -r || sy > H + r) continue;
      g.globalAlpha = b * 0.85;
      g.drawImage(spark, sx - r, sy - r, r * 2, r * 2);
    }
    // Bloom: the frame, shrunk and laid back over itself, so bright code glows
    if (soft) {
      var sx2 = soft.getContext("2d");
      sx2.globalCompositeOperation = "copy";
      sx2.drawImage(cv, 0, 0, soft.width, soft.height);
      g.globalAlpha = 0.75;
      g.drawImage(soft, 0, 0, W, H);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    if (gl) light();
  }

  // The sign's light, on its own layer over the hall so it can follow the flicker between frames: the hall's
  // own picture, kept only where the light reaches and as strongly as it reaches, added back over the hall
  function light() {
    gl.globalAlpha = 1;
    gl.globalCompositeOperation = "copy"; gl.drawImage(cv, 0, 0, W, H);
    gl.globalCompositeOperation = "lighter"; gl.globalAlpha = 0.7; gl.drawImage(cv, 0, 0, W, H);
    gl.globalAlpha = 1;
    gl.globalCompositeOperation = "destination-in"; gl.drawImage(reach, 0, 0, W, H);
    gl.globalCompositeOperation = "source-over"; gl.drawImage(tint, 0, 0, W, H);
  }

  // Where the sign's light reaches, worked out once per size. Every surface that can see the sign gets the
  // light that falls on it there: brightest in the far room and on the doorway's threshold and frame, then
  // fading down the hall's floor, walls, and ceiling, with a wedge of the near room's floor lit through the
  // hall's mouth. The facing walls have their backs to the sign and get none. The tint is the same map in the
  // sign's green, plus the sign's reflection in the floor
  function reachMap() {
    var P = function (v) { return v * U; };
    reach = reach || document.createElement("canvas"); tint = tint || document.createElement("canvas");
    reach.width = tint.width = Math.ceil(W); reach.height = tint.height = Math.ceil(H);
    mx = reach.getContext("2d");
    mx.fillStyle = "#fff";
    var dl = cx - P(AL), dr = cx + P(AR), dt = cy - P(LINT), db = cy + P(HF);
    plane(floor, HF, 1, true);
    plane(ceil, HC, -1, true);
    wall(wallL, -1, AL, ZL, true);
    wall(wallR, 1, AR, ZR, true);
    // The back wall, in pieces
    mx.save();
    mx.beginPath(); mx.rect(dl, dt, dr - dl, db - dt); mx.clip();
    var n = 16, dz = ZB - ZS;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var X = -BW + 2 * BW * (i + 0.5) / n, Y = -HC + (HC + HF) * (j + 0.5) / n;
      mx.globalAlpha = lightAlpha(dz, X * X + Y * Y + dz * dz);
      mx.fillRect(cx + P((-BW + 2 * BW * i / n) / ZB), cy + P((-HC + (HC + HF) * j / n) / ZB), P(2 * BW / n / ZB) + 0.5, P((HC + HF) / n / ZB) + 0.5);
    }
    mx.restore();
    mx.globalAlpha = 1;

    var tx = tint.getContext("2d");
    tx.globalAlpha = 0.34; tx.drawImage(reach, 0, 0);
    tx.globalAlpha = 1; tx.globalCompositeOperation = "source-in"; tx.fillStyle = "#3CFF8E"; tx.fillRect(0, 0, W, H);
    tx.globalCompositeOperation = "lighter";
    // The doorway's frame catches the light edge-on: the jambs' inner faces and the lintel's underside
    tx.globalAlpha = 0.3;
    tx.fillRect(dl - P(0.004), dt, P(0.004), db - dt); tx.fillRect(dr, dt, P(0.004), db - dt); tx.fillRect(dl, dt - P(0.004), dr - dl, P(0.004));
    tx.globalAlpha = 1;
    // A polished floor mirrors the sign: a soft streak under it, drawn out toward the viewer and fading
    for (var y = cy + P(HF / ZS); y < H; y += 2) {
      var z = HF * U / (y - cy), sp = 0.5 * Math.exp(-(ZS - z) * 3.4), half = 0.085 / z * U;
      if (sp < 0.012) break;
      var gr = tx.createLinearGradient(cx - half, 0, cx + half, 0);
      gr.addColorStop(0, "rgba(120,255,180,0)"); gr.addColorStop(0.5, "rgba(170,255,205," + sp + ")"); gr.addColorStop(1, "rgba(120,255,180,0)");
      tx.fillStyle = gr; tx.fillRect(cx - half, y, half * 2, 2.6);
    }
  }

  // Fit the canvases to the viewport. The hall's scale comes from the screen, not the viewport, so turning a
  // phone or resizing a window shows more or less of the hall and never rescales it
  function fit() {
    var s = markSize();
    document.body.style.setProperty("--s", s + "px");
    if (!g) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight; cx = W / 2; cy = H / 2;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (gl) { lightCv.width = cv.width; lightCv.height = cv.height; gl.setTransform(dpr, 0, 0, dpr, 0, 0); }
    soft = soft || document.createElement("canvas");
    soft.width = Math.max(1, Math.round(W / 6)); soft.height = Math.max(1, Math.round(H / 6));
    var u = s / SIGN;
    if (u !== U || !front || front.w / (front.px / frontCell) < Math.max(W, H)) { U = u; build(); }
    if (gl) reachMap();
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
  var glass = document.getElementById("flick-top");
  if (!tube || reduce) return;

  var timer = 0;

  // One brightness for the tube, its pool of light, and the glow it lends the rest
  function level(v) {
    lvl = v;
    tube.style.opacity = v;
    // One tube of eight: the hall's light from the sign drops by that much, a little more on what is nearest it
    if (lightCv) lightCv.style.opacity = 0.84 + 0.16 * v;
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
