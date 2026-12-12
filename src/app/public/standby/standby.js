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

  var el = function (id) { return document.getElementById(id); };
  var cv = el("hall"), lightCv = el("light"), codeCv = el("rain"), headCv = el("heads");
  var g = cv && codeCv && headCv && cv.getContext ? cv.getContext("2d") : null, gl = lightCv && g ? lightCv.getContext("2d") : null;
  var W = 0, H = 0, U = 0, cx = 0, cy = 0;
  var BG = "#040806";
  // The hall is one still picture, FW by FH: what holds still across the film's frames, which is the corridor
  // and about a third of its code. (VX, VY) is the picture's vanishing point, where the sign hangs: it sits at
  // the center of the viewport. The picture's height on screen is U, which is PIC times the height the sign's
  // size implies, so the sign keeps its size against the far wall
  var FW = 2382, FH = 990, VX = 1219, VY = 423.5, PIC = 1;
  var still = new Image(), ready = false, cell = null, cellX = null;
  // The picture laid out for the viewport, once per size. No canvas holds more than PIXELS, so a large screen
  // stays quick
  var laid = null, PIXELS = 4e6;
  function density() { return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PIXELS / Math.max(1, W * H))); }
  // The same hall as a box, measured from the picture: one long corridor, seen from inside it, that runs to
  // the far wall. Units are U; the origin is the vanishing point; depth 1 is the far wall.
  //   HF, HC     floor and ceiling distance from eye level
  //   AL, AR     the corridor's left and right walls from the center line
  //   WL, WR     how far from the center line each wall is first seen: it stops short of the far wall, where
  //              the passage that crosses there opens to either side
  //   ZS         the sign's depth, on the far wall
  //   ZMIN       the nearest depth drawn
  var HF = 0.257, HC = 0.156, AL = 0.176, AR = 0.171, WL = 0.236, WR = 0.274, ZF = 1;
  var ZS = 1.06, ZMIN = 0.14;
  // How far below the ceiling line the ceiling's light and shade take to die away over the far wall's top
  var BEAM = 0.07;
  // How strongly the sign lights a surface: 1 - exp(-KL * irradiance)
  var KL = 0.22;
  var reach = null, tint = null, mx = null;

  // Irradiance at a point from the sign, for a surface whose normal faces the hall: h is the point's distance
  // from the sign along that normal, dd the squared distance
  function lightAlpha(h, dd) { return 1 - Math.exp(-KL * h / (dd * Math.sqrt(dd))); }

  // The floor's (dir 1) or ceiling's (dir -1) share of the reach map, a row of pixels at a time: each row is one
  // depth, as wide as the corridor there
  function plane(h, dir) {
    var stepPx = 2;
    for (var y = cy + dir * h / ZF * U; dir > 0 ? y < H : y > -stepPx; y += dir * stepPx) {
      var z0 = h * U / Math.max(1, Math.abs(y - cy));
      if (h * U / (Math.abs(y - cy) + stepPx) < ZMIN) break;
      if (z0 > ZF) continue;
      var n = 12, seg = (AL + AR) / n, dz = ZS - z0, yy = dir > 0 ? y : y - stepPx;
      for (var i = 0; i < n; i++) {
        var xm = -AL + seg * (i + 0.5), al = lightAlpha(h, xm * xm + h * h + dz * dz);
        if (al < 0.012) continue;
        mx.globalAlpha = al; mx.fillRect(cx + (-AL + seg * i) / z0 * U, yy, seg / z0 * U + 0.5, stepPx + 0.6);
      }
    }
  }

  // A side wall's share, a column of pixels at a time, from where the wall is first seen
  function wall(side, a, from) {
    var stepPx = 2;
    for (var xn = Math.min(a / ZMIN * U, Math.max(cx, W - cx) + stepPx); xn > from * U; xn -= stepPx) {
      var z0 = a * U / xn, dx = side < 0 ? cx - xn : cx + xn - stepPx, top = cy - HC / z0 * U, hh = (HC + HF) / z0 * U;
      var n = 6, dz = ZS - z0;
      for (var i = 0; i < n; i++) {
        var ym = -HC + (HC + HF) * (i + 0.5) / n, al = lightAlpha(a, a * a + ym * ym + dz * dz);
        if (al < 0.012) continue;
        mx.globalAlpha = al; mx.fillRect(dx, top + hh * i / n, stepPx + 0.6, hh / n + 0.5);
      }
    }
  }


  // --- The code ---

  // What moves is drawn here, over the picture, by the film's own rules, slowed to SLOW of the film's speed:
  //   - A symbol does not fade. It holds for a time, then is gone at once or is another symbol, so a place
  //     can stand black for a moment.
  //   - Streaks travel a column up or down, a bright symbol at the head, and leave symbols where they pass.
  //     Some are twice the size and cover two columns: what they leave overwrites the smaller code under it
  //     until it goes.
  //   - On the walls a column and its symbols are as large as the wall is near. The floor's and the ceiling's
  //     lie flat and run to the vanishing point.
  //   - Along the duct over the far wall the code runs right to left, and down the hanging wires, as dashes
  //     too small to read.
  // Every symbol keeps its own time and a streak's head moves by the frame, not by the row, so nothing steps
  // together and nothing repeats. A symbol is as bright as the picture is there
  var SLOW = 0.37;
  var CHARS = [];
  (function () {
    for (var i = 0; i < 45; i++) CHARS.push(String.fromCharCode(0xFF71 + i));
    "0123456789Z:.=*+-<>|".split("").forEach(function (c) { CHARS.push(c); });
  })();
  var NG = CHARS.length, APX = [12, 32], atl = null, glow = null;

  // The symbols, mirrored as the film's are, at two sizes, in green and in a head's near-white
  function atlases() {
    var make = function (px, color) {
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
    atl = { green: APX.map(function (p) { return make(p, "#3DF58C"); }), head: APX.map(function (p) { return make(p, "#E6FFF6"); }) };
    glow = document.createElement("canvas"); glow.width = glow.height = 64;
    var x = glow.getContext("2d"), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(150,255,235,0.85)"); gr.addColorStop(0.35, "rgba(70,235,200,0.4)"); gr.addColorStop(1, "rgba(40,200,170,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  }

  // How bright the picture is around a point of the screen, 0 to 1, from a small copy of it. Past the
  // picture's edges it is read from the larger copies drawn there
  var lumW = 397, lumH = 165, lum = null, ZOOMS = [1, 1.75, 3.1, 5.4];
  function lumMap() {
    var a = document.createElement("canvas"); a.width = lumW * 2; a.height = lumH * 2;
    a.getContext("2d").drawImage(still, 0, 0, a.width, a.height);
    var b = document.createElement("canvas"); b.width = lumW; b.height = lumH;
    var x = b.getContext("2d"); x.drawImage(a, 0, 0, lumW, lumH);
    var d = x.getImageData(0, 0, lumW, lumH).data;
    lum = new Float32Array(lumW * lumH);
    for (var i = 0; i < lum.length; i++) lum[i] = d[i * 4 + 1] / 255;
  }
  function lumAt(sx, sy) {
    var k = U / FH;
    for (var i = 0; i < ZOOMS.length; i++) {
      var px = VX + (sx - cx) / (k * ZOOMS[i]), py = VY + (sy - cy) / (k * ZOOMS[i]);
      if (px >= 0 && px < FW && py >= 0 && py < FH) return lum[Math.floor(py / FH * lumH) * lumW + Math.floor(px / FW * lumW)];
    }
    return 0.08;
  }
  // How bright a symbol is at a point: nothing where the picture is dark, so the corridor keeps its shadows,
  // and less the farther the point is from the sign, whose end of the corridor is the lit one
  function shine(sx, sy, lift) {
    var v = Math.min(1, Math.max(0, (lumAt(sx, sy) - DARK) * GAIN)), r = Math.hypot(sx - cx, sy - cy) / U;
    return Math.max(lift || 0, Math.pow(v, 1.3)) * (FAR + (1 - FAR) / (1 + r * r / 0.16));
  }

  // Every place a symbol can stand is a cell: where it is drawn (a unit square carried to the screen by
  // a, c, d, e, f, so the floor's cells can lean), how bright, and whether it is lit. Cells are kept by column,
  // and a column by its surface. A large column lies over two small ones
  var rx = null, hx = null, dens = 1;
  var N = 0, T = null, bright = null, lit = null, over = null, cols = [], heads = [], lasting = [], paths = [];
  var surfaces = [], until = {}, SHADE = 0.3, GAIN = 2.8, DARK = 0.07, FAR = 0.4, FILL = 0.5, VIGNETTE = 0.42, RECESS = 0.5;
  // The film's pace: how often a symbol changes, how fast a streak runs (rows a second), how long what a
  // large streak leaves lasts (seconds), and how fast the duct's and the wires' dashes run (U a second)
  var CHANGE = 2.2 * SLOW, RUN = 29 * SLOW, LAST = 0.9 / SLOW, FLOW = 0.19 * SLOW;

  function build() {
    var cellsT = [], cellsB = [], k = U / FH;
    cols = []; heads = []; lasting = []; surfaces = []; until = {};
    var column = function (surface, big, x, y, w, h, n, cb, lean, lift) {
      var col = { start: cellsB.length, n: n, big: big, surface: surface, x: x, y: y, w: w, h: h, under: null, on: null };
      for (var r = 0; r < n; r++) {
        if (lean) { var t = lean(r); cellsT.push(t[0], t[1], t[2], t[3], t[4]); cellsB.push(shine(t[3] + t[0] / 2, t[4] + t[2] / 2, lift) * cb); }
        else { cellsT.push(w, 0, h, x, y + r * h); cellsB.push(shine(x + w / 2, y + (r + 0.5) * h) * cb); }
      }
      cols.push(col);
      return col;
    };
    // Some columns run bright and some nearly dark, as the code does, and some carry none
    var shade = function () { var r = Math.random(); return r < 0.22 ? 0 : r < 0.42 ? rand(0.25, 0.45) : r < 0.66 ? rand(0.5, 0.75) : rand(0.8, 1); };

    // The walls: columns that widen with their distance from the vanishing point, each as tall as the wall
    // is there. Every pair of columns shares a large column of twice the size
    var wallCols = function (side, a, from) {
      var first = cols.length, d = from * U, edge = (side < 0 ? cx : W - cx) + 2, prev = null;
      while (d < edge) {
        var w = Math.max(3.4, d * 0.027), h = w * 1.22, x = side < 0 ? cx - d - w : cx + d;
        var top = Math.max(-h, cy - HC * (d + w / 2) / a), bottom = Math.min(H + h, cy + HF * (d + w / 2) / a);
        var cb = shade(), c = column(side < 0 ? 0 : 1, false, x, top, w, h, cb ? Math.ceil((bottom - top) / h) : 0, cb);
        if (prev) {
          var bx = Math.min(prev.x, c.x), bw = prev.w + c.w, bh = bw * 1.22;
          var b = column(side < 0 ? 0 : 1, true, bx, Math.min(prev.y, c.y), bw, bh, Math.ceil((bottom - top) / bh) + 1, 1);
          b.under = [prev, c]; prev.on = c.on = b; prev = null;
        } else prev = c;
        d += w;
      }
      return [first, cols.length];
    };
    var left = wallCols(-1, AL, WL), right = wallCols(1, AR, WR);

    // The floor (dir 1) and the ceiling (dir -1): columns that run to the vanishing point, their rows nearer
    // and larger by degrees, each cell leaning as the surface does
    var planeCols = function (surface, hgt, dir, cw, q, dim, lift) {
      var first = cols.length, nc = Math.round((AL + AR) / cw), rows = Math.ceil(Math.log(ZMIN / ZF) / Math.log(1 - q));
      cw = (AL + AR) / nc;
      for (var c = 0; c < nc; c++) {
        var X = -AL + c * cw, cb = shade() * dim, n = 0;
        // Rows that have left the viewport are not kept
        while (n < rows && Math.abs(hgt / (ZF * Math.pow(1 - q, n)) * U) < (dir > 0 ? H - cy : cy) + 40) n++;
        column(surface, false, 0, 0, 0, 0, cb ? n : 0, cb, function (r) {
          var z0 = ZF * Math.pow(1 - q, r), z1 = z0 * (1 - q);
          var x0 = cx + X / z0 * U, y0 = cy + dir * hgt / z0 * U, x1 = cx + X / z1 * U, y1 = cy + dir * hgt / z1 * U;
          return [cw / ((z0 + z1) / 2) * U, x1 - x0, y1 - y0, x0, y0];
        }, lift);
      }
      return [first, cols.length];
    };
    var fl = planeCols(2, HF, 1, 0.0105, 0.0204, 1, 0.14), ce = planeCols(3, HC, -1, 0.0085, 0.027, 0.9, 0.3);

    N = cellsB.length;
    T = new Float32Array(cellsT); bright = new Float32Array(cellsB); lit = new Uint8Array(N); over = new Int32Array(N);
    // Which large cell lies over each small one
    for (var i = 0; i < cols.length; i++) {
      var col = cols[i];
      for (var r = 0; r < col.n; r++) {
        var b = col.on, row = b ? Math.floor((col.y + (r + 0.5) * col.h - b.y) / b.h) : -1;
        over[col.start + r] = b && row >= 0 && row < b.n ? b.start + row : -1;
      }
    }
    // Each surface: its columns, how often its symbols change, and how many streaks run on it
    var surface = function (range, change, small, large) {
      var mine = cols.slice(range[0], range[1]).filter(function (c) { return c.n > 0; });
      var plain = mine.filter(function (c) { return !c.big; }), bigs = mine.filter(function (c) { return c.big; });
      var cells = 0; plain.forEach(function (c) { c.before = cells; cells += c.n; });
      surfaces.push({ cols: plain, bigs: bigs, cells: cells, change: change, owed: 0 });
      for (var i = 0; plain.length && i < Math.round(plain.length * small); i++) heads.push(streak(plain, false));
      for (var j = 0; bigs.length && j < Math.round(bigs.length * large); j++) heads.push(streak(bigs, true));
    };
    surface(left, CHANGE, 0.2, 0.12); surface(right, CHANGE, 0.2, 0.12);
    surface(fl, CHANGE * 0.45, 0.1, 0); surface(ce, CHANGE * 0.12, 0.05, 0);

    // The duct over the far wall and the wires hanging at the corridor's left, as the picture has them
    var S = U / 774, at = function (p) { return [cx + (p[0] - 953) * S, cy + (p[1] - 331) * S]; };
    paths = [
      { flow: FLOW, pts: [[948, 188], [930, 203], [912, 215], [893, 226], [872, 234], [852, 240], [836, 244]], n: 2 },
      { flow: FLOW, pts: [[940, 208], [922, 222], [903, 233], [884, 243], [862, 250], [842, 254], [808, 256]], n: 2 },
      { flow: FLOW * 0.8, pts: [[700, 10], [702, 60], [706, 110], [710, 150], [716, 180], [722, 215], [722, 250], [714, 280], [702, 310], [690, 340], [688, 370], [696, 390], [704, 410], [712, 440], [716, 470], [712, 500]], n: 4 },
      { flow: FLOW * 0.8, pts: [[704, 170], [680, 185], [664, 205], [662, 235], [672, 260], [690, 275], [700, 300], [694, 330], [684, 352]], n: 2 },
      { flow: FLOW * 0.8, pts: [[668, 20], [664, 80], [668, 140], [682, 200], [700, 245], [716, 262]], n: 2 }
    ].map(function (p) {
      var pts = p.pts.map(at), len = [0];
      for (var i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      var total = len[len.length - 1], at0 = [];
      for (var j = 0; j < p.n; j++) at0.push(rand(-0.6, 1) * total);
      return { pts: pts, len: len, total: total, v: p.flow * U, at: at0 };
    });

    // The code as it stands at the start
    rx.setTransform(1, 0, 0, 1, 0, 0); rx.clearRect(0, 0, codeCv.width, codeCv.height);
    surfaces.forEach(function (s) { s.cols.forEach(function (c) { for (var r = 0; r < c.n; r++) if (Math.random() < FILL) show(c.start + r, false); }); });
  }

  // A streak: a column, where its head is (in rows), which way and how fast it runs, and how far it has to go
  function streak(list, big) {
    var c = list[Math.floor(Math.random() * list.length)], down = Math.random() < 0.62, far = rand(5, 34) / (big ? 2 : 1);
    var from = rand(0, c.n);
    return { list: list, col: c, big: big, pos: from, dir: down ? 1 : -1, v: RUN * rand(0.7, 1.4) / (big ? 2 : 1), left: far, glyph: Math.floor(Math.random() * NG) };
  }

  // Draw a symbol in a cell, or with none clear it
  function paint(i, head) {
    var o = i * 5, px = T[o] * dens < 15 ? 0 : 1;
    rx.setTransform(T[o] * dens, 0, T[o + 1] * dens, T[o + 2] * dens, T[o + 3] * dens, T[o + 4] * dens);
    rx.clearRect(-0.02, -0.02, 1.04, 1.04);
    if (!lit[i]) return;
    rx.globalAlpha = head ? Math.min(1, bright[i] * 1.5) : bright[i];
    rx.drawImage(atl.green[px], Math.floor(Math.random() * NG) * APX[px], 0, APX[px], APX[px], 0.06, 0.04, 0.88, 0.92);
  }
  function show(i, head) { if (bright[i] < 0.04) return; lit[i] = 1; paint(i, head); }
  function hide(i) { if (lit[i]) { lit[i] = 0; paint(i, false); } }

  // What a large streak leaves: a large symbol over the two columns under it, whose own symbols go
  function stamp(col, row, now) {
    var i = col.start + row;
    if (row < 0 || row >= col.n) return;
    if (!col.big) { if (over[i] < 0 || !lit[over[i]]) show(i, true); return; }
    var y0 = col.y + row * col.h, y1 = y0 + col.h;
    col.under.forEach(function (u) {
      for (var r = Math.max(0, Math.floor((y0 - u.y) / u.h)); r < u.n && u.y + r * u.h < y1; r++) lit[u.start + r] = 0;
    });
    if (!lit[i]) lasting.push(i);
    bright[i] = Math.max(0.1, shine(col.x + col.w / 2, y0 + col.h / 2) * 1.15);
    show(i, true);
    until[i] = now + LAST * rand(0.4, 1.9);
  }

  // The code moves on by dt seconds
  function advance(dt, now) {
    var i, j;
    // Symbols change, each in its own time
    for (i = 0; i < surfaces.length; i++) {
      var s = surfaces[i];
      if (!s.cells) continue;
      s.owed += s.cells * s.change * dt;
      for (; s.owed >= 1; s.owed--) {
        var c = s.cols[Math.floor(Math.random() * s.cols.length)], at = c.start + Math.floor(Math.random() * c.n);
        if (over[at] >= 0 && lit[over[at]]) continue;
        if (Math.random() < FILL) show(at, false); else hide(at);
      }
    }
    // What the large streaks left goes when its time is up
    for (i = lasting.length - 1; i >= 0; i--) {
      if (until[lasting[i]] > now) continue;
      hide(lasting[i]); delete until[lasting[i]];
      lasting[i] = lasting[lasting.length - 1]; lasting.pop();
    }
    // Streaks run, leaving a symbol in every row they cross
    for (i = 0; i < heads.length; i++) {
      var h = heads[i], was = Math.floor(h.pos), step = h.v * dt;
      h.pos += h.dir * step; h.left -= step;
      var is = Math.floor(h.pos);
      if (is !== was) {
        for (j = was; j !== is; j += h.dir) stamp(h.col, j, now);
        h.glyph = Math.floor(Math.random() * NG);
      }
      if (h.left <= 0 || h.pos < -1 || h.pos > h.col.n + 1) heads[i] = streak(h.list, h.big);
    }
    for (i = 0; i < paths.length; i++) {
      var p = paths[i];
      for (j = 0; j < p.at.length; j++) { p.at[j] += p.v * dt; if (p.at[j] > p.total * 1.05) p.at[j] = -rand(0.1, 1.2) * p.total; }
    }
  }

  // The streaks' heads and the dashes, redrawn every frame so they glide
  function glide() {
    hx.setTransform(1, 0, 0, 1, 0, 0); hx.clearRect(0, 0, headCv.width, headCv.height);
    var i, j;
    for (i = 0; i < heads.length; i++) {
      var h = heads[i], row = Math.min(h.col.n - 1, Math.max(0, Math.floor(h.pos))), f = h.pos - row, o = (h.col.start + row) * 5;
      if (h.pos < 0 || h.pos > h.col.n) continue;
      var a = T[o], c = T[o + 1], d = T[o + 2], e = T[o + 3] + c * (f - 0.5), y = T[o + 4] + d * (f - 0.5);
      var b = Math.min(1, 0.35 + bright[h.col.start + row] * 1.2), size = Math.max(a, Math.abs(d)) * 2, px = a * dens < 15 ? 0 : 1;
      hx.setTransform(dens, 0, 0, dens, 0, 0);
      hx.globalAlpha = b * 0.6;
      hx.drawImage(glow, e + a / 2 + c / 2 - size / 2, y + d / 2 - size / 2, size, size);
      hx.setTransform(a * dens, 0, c * dens, d * dens, e * dens, y * dens);
      hx.globalAlpha = b;
      hx.drawImage(atl.head[px], h.glyph * APX[px], 0, APX[px], APX[px], 0.06, 0.04, 0.88, 0.92);
    }
    hx.setTransform(dens, 0, 0, dens, 0, 0); hx.lineCap = "round";
    var S = U / 774, point = function (p, s) {
      for (var n = 1; n < p.len.length - 1 && p.len[n] < s; n++);
      var t = (s - p.len[n - 1]) / (p.len[n] - p.len[n - 1]);
      return [p.pts[n - 1][0] + (p.pts[n][0] - p.pts[n - 1][0]) * t, p.pts[n - 1][1] + (p.pts[n][1] - p.pts[n - 1][1]) * t];
    };
    for (i = 0; i < paths.length; i++) {
      var p = paths[i];
      for (j = 0; j < p.at.length; j++) {
        var s0 = p.at[j], s1 = s0 + 9 * S;
        if (s1 <= 0 || s0 >= p.total) continue;
        var p0 = point(p, Math.max(0, s0)), p1 = point(p, Math.min(p.total, s1)), mid = point(p, Math.min(p.total, Math.max(0, (s0 + s1) / 2)));
        hx.globalAlpha = 1;
        hx.beginPath(); hx.moveTo(p0[0], p0[1]); hx.lineTo(mid[0], mid[1]); hx.lineTo(p1[0], p1[1]);
        hx.strokeStyle = "rgba(80,240,200,0.3)"; hx.lineWidth = 4 * S; hx.stroke();
        hx.strokeStyle = "rgba(215,255,240,0.75)"; hx.lineWidth = 1.5 * S; hx.stroke();
      }
    }
    hx.globalAlpha = 1;
  }

  // The picture laid out for the viewport. It is drawn at its own place, and first drawn larger about its
  // vanishing point: lines that run to that point stay on themselves and upright code stays upright, so the
  // larger copies carry the floor, the ceiling, and the walls on past the picture's edges, nearer and
  // coarser, as they would be. The picture's top and bottom edges fade into them
  function lay() {
    var c = laid || (laid = document.createElement("canvas")), cs = density();
    c.width = Math.round(W * cs); c.height = Math.round(H * cs);
    var x = c.getContext("2d"), k = U / FH, P = function (v) { return v * U; };
    x.setTransform(cs, 0, 0, cs, 0, 0);
    x.fillStyle = BG; x.fillRect(0, 0, W, H);
    var put = function (src, m, alpha) {
      x.globalAlpha = alpha;
      x.drawImage(src, 0, 0, FW, FH, cx - VX * k * m, cy - VY * k * m, FW * k * m, FH * k * m);
    };
    // The picture with its top and bottom edges faded
    cellX.globalCompositeOperation = "copy"; cellX.drawImage(still, 0, 0);
    cellX.globalCompositeOperation = "destination-in"; cellX.fillStyle = cell.fade; cellX.fillRect(0, 0, FW, FH);
    if (cx - VX * k > 0 || cx + (FW - VX) * k < W || cy - VY * k > 0 || cy + (FH - VY) * k < H) { put(still, ZOOMS[3], 0.7); put(cell, ZOOMS[2], 0.8); put(cell, ZOOMS[1], 0.9); }
    put(cell, 1, 1);
    x.globalAlpha = 1;
    // Held back wherever the code is drawn over it, which is everywhere but the far wall, so the two together
    // are as bright as the film
    x.save();
    x.beginPath(); x.rect(0, 0, W, H); x.rect(cx - P(AL), cy - P(HC), P(AL + AR), P(HC + HF)); x.clip("evenodd");
    x.fillStyle = "rgba(0,0,0," + SHADE + ")"; x.fillRect(0, 0, W, H);
    x.restore();
    // The holding back ends over the far wall's top by degrees, not at a line
    var ease = x.createLinearGradient(0, cy - P(HC), 0, cy - P(HC) + P(BEAM));
    for (var j = 0; j <= 6; j++) { var t = j / 6; ease.addColorStop(t, "rgba(0,0,0," + (SHADE * (1 - t) * (1 - t)).toFixed(3) + ")"); }
    x.fillStyle = ease; x.fillRect(cx - P(AL), cy - P(HC), P(AL + AR), P(BEAM));
    // The far wall is a recess the sign lights from within: dark, and darker toward its edges
    var rec = x.createRadialGradient(cx, cy, 0, cx, cy, P(0.3));
    rec.addColorStop(0, "rgba(0,0,0," + (RECESS * 0.7).toFixed(3) + ")"); rec.addColorStop(1, "rgba(0,0,0," + Math.min(0.9, RECESS * 1.5).toFixed(3) + ")");
    x.fillStyle = rec; x.fillRect(cx - P(AL), cy - P(HC), P(AL + AR), P(HC + HF));
    // The corridor darkens toward the viewer, away from the sign
    var vg = x.createRadialGradient(cx, cy, P(0.3), cx, cy, P(1.15));
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(0.45, "rgba(0,0,0," + (VIGNETTE * 0.6).toFixed(3) + ")"); vg.addColorStop(1, "rgba(0,0,0," + VIGNETTE + ")");
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
  }

  // The hall and the sign's light on it. Neither changes until the viewport does
  function draw() {
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    if (!ready) { g.fillStyle = BG; g.fillRect(0, 0, W, H); return; }
    g.drawImage(laid, 0, 0, W, H);
    if (gl) light();
  }

  // The sign's light, on its own layer over the hall so it can follow the flicker: the hall's own picture,
  // kept only where the light reaches and as strongly as it reaches, added back over the hall
  function light() {
    gl.globalAlpha = 1;
    gl.globalCompositeOperation = "copy"; gl.drawImage(cv, 0, 0, W, H);
    gl.globalCompositeOperation = "destination-in"; gl.drawImage(reach, 0, 0, W, H);
    gl.globalCompositeOperation = "source-over"; gl.drawImage(tint, 0, 0, W, H);
  }

  // Where the sign's light reaches, worked out once per size. Every surface that can see the sign gets the
  // light that falls on it there: brightest on the wall behind it and on the floor before it, then fading
  // down the corridor's floor, walls, and ceiling. The tint is the same map in the sign's green, plus the
  // sign's reflection in the floor
  function reachMap() {
    var P = function (v) { return v * U; };
    reach = reach || document.createElement("canvas"); tint = tint || document.createElement("canvas");
    reach.width = tint.width = Math.ceil(W); reach.height = tint.height = Math.ceil(H);
    mx = reach.getContext("2d");
    mx.fillStyle = "#fff";
    var dl = cx - P(AL), dr = cx + P(AR), dt = cy - P(HC), db = cy + P(HF);
    plane(HF, 1);
    plane(HC, -1);
    wall(-1, AL, WL);
    wall(1, AR, WR);
    // The far wall, where the sign hangs: brightest around the sign, falling off toward its corners
    var wallGlow = function (c, color) {
      var gr = c.createRadialGradient(cx, cy, 0, cx, cy, P(0.3)), dz = 0.1;
      for (var i = 0; i <= 12; i++) {
        var r = 0.3 * i / 12, al = 1 - Math.exp(-0.04 * dz / Math.pow(r * r + dz * dz, 1.5));
        gr.addColorStop(i / 12, "rgba(" + color + "," + al.toFixed(3) + ")");
      }
      c.fillStyle = gr; c.fillRect(dl, dt, dr - dl, db - dt);
    };
    mx.globalAlpha = 1; wallGlow(mx, "255,255,255");
    // The ceiling's light meets the far wall's along its top. It carries on down the wall and dies away
    // there, so the two meet without a line
    for (var i = 0, n = 24; i < n; i++) {
      var xm = -AL + (AL + AR) * (i + 0.5) / n, dz = ZS - ZF, top = lightAlpha(HC, xm * xm + HC * HC + dz * dz);
      var fade = mx.createLinearGradient(0, dt, 0, dt + P(BEAM));
      for (var j = 0; j <= 6; j++) { var t = j / 6; fade.addColorStop(t, "rgba(255,255,255," + (top * (1 - t) * (1 - t)).toFixed(3) + ")"); }
      mx.fillStyle = fade; mx.fillRect(dl + (dr - dl) * i / n, dt, (dr - dl) / n + 0.5, P(BEAM));
    }
    mx.fillStyle = "#fff"; mx.globalAlpha = 1;

    var tx = tint.getContext("2d");
    tx.globalAlpha = 0.3; tx.drawImage(reach, 0, 0);
    tx.globalAlpha = 1; tx.globalCompositeOperation = "source-in"; tx.fillStyle = "#3CFF8E"; tx.fillRect(0, 0, W, H);
    tx.globalCompositeOperation = "lighter";
    tx.globalAlpha = 0.35; wallGlow(tx, "60,255,142"); tx.globalAlpha = 1;
    // A polished floor mirrors the sign: a soft streak under it, drawn out toward the viewer and fading
    for (var y = cy + P(HF / ZF); y < H; y += 2) {
      var z = HF * U / (y - cy), sp = 0.4 * Math.exp(-(ZS - z) * 3.4), half = 0.085 / z * U;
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
    W = window.innerWidth; H = window.innerHeight; cx = W / 2; cy = H / 2;
    U = s / SIGN * PIC; dens = density();
    [cv, codeCv, headCv].forEach(function (c) { c.width = Math.round(W * dens); c.height = Math.round(H * dens); });
    g.setTransform(dens, 0, 0, dens, 0, 0);
    rx = codeCv.getContext("2d"); hx = headCv.getContext("2d");
    if (ready) { lay(); build(); }
    if (gl) { lightCv.width = cv.width; lightCv.height = cv.height; gl.setTransform(dens, 0, 0, dens, 0, 0); reachMap(); }
    draw();
  }

  // Every frame the code moves on by the time that has passed, never by more than a tenth of a second
  var seen = 0, frame = 0;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    var dt = Math.min(0.1, (now - seen) / 1000);
    seen = now;
    if (dt <= 0) return;
    advance(dt, now / 1000);
    glide();
  }

  if (g) {
    cell = document.createElement("canvas"); cell.width = FW; cell.height = FH;
    cellX = cell.getContext("2d");
    cell.fade = cellX.createLinearGradient(0, 0, 0, FH);
    cell.fade.addColorStop(0, "rgba(0,0,0,0)"); cell.fade.addColorStop(0.12, "#000"); cell.fade.addColorStop(0.88, "#000"); cell.fade.addColorStop(1, "rgba(0,0,0,0)");
    atlases();
    still.onload = function () { ready = true; lumMap(); fit(); if (!reduce) { seen = performance.now(); frame = requestAnimationFrame(loop); } };
    still.src = "/standby/hall.webp";
  }
  fit();
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 60); });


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
    else if (!frame && g) { seen = performance.now(); frame = requestAnimationFrame(loop); }
  });
  start();
})();
