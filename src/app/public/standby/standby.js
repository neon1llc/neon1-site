// standby/standby.js - Draws the hall of code behind the mark from one frame of the film, whose own symbols light
// and vanish in place, pins the mark's size, and flickers the eighth tube (the rightmost) like a failing neon
// sign. With reduced motion the hall is still and the tube stays dim.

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
  var cv = el("hall"), lightCv = el("light"), headCv = el("heads");
  var g = cv && headCv && cv.getContext ? cv.getContext("2d") : null, gl = lightCv && g ? lightCv.getContext("2d") : null;
  var W = 0, H = 0, U = 0, cx = 0, cy = 0, dens = 1;
  var BG = "#020503";
  // The hall is the film's own corridor: one frame of it, FW by FH, sharp and with true blacks, the figures
  // taken out. (VX, VY) is its vanishing point, where the sign hangs: it sits at the center of the viewport,
  // and the picture's height on screen is U. It is laid out twice for the viewport, lit and dark, and the code
  // is the one showing through the other
  var FW = 2382, FH = 990, VX = 1219, VY = 423.5;
  var still = new Image(), ready = false, laid = [], have = [], edge = null, edgeX = null, spare = null;
  // No canvas holds more than PIXELS, so a large screen stays quick
  var PIXELS = 4e6;
  function density() { return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PIXELS / Math.max(1, W * H))); }
  // The same hall as a box, measured from the picture: one long corridor, seen from inside it, that runs to
  // the far room. Units are U; the origin is the vanishing point; depth 1 is the far room's wall.
  //   HF, HC     floor and ceiling distance from eye level
  //   AL, AR     the corridor's left and right walls from the center line
  //   WL, WR     how far from the center line each wall is first seen
  //   ZS         the sign's depth, on the far wall
  //   ZMIN       the nearest depth drawn
  var HF = 0.257, HC = 0.156, AL = 0.176, AR = 0.171, WL = 0.236, WR = 0.274, ZF = 1;
  var ZS = 1.06, ZMIN = 0.14;
  // How far below the ceiling line the ceiling's light takes to die away over the far wall's top
  var BEAM = 0.07;
  // How strongly the sign lights a surface: 1 - exp(-KL * irradiance)
  var KL = 0.1;
  // BAKED of the sign's light is part of the hall's picture; the rest is the light layer, which follows the
  // eighth tube
  var BAKED = 0.84;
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
    tx.globalAlpha = 0.1; tx.drawImage(reach, 0, 0);
    tx.globalAlpha = 1; tx.globalCompositeOperation = "source-in"; tx.fillStyle = "#3CFF8E"; tx.fillRect(0, 0, W, H);
    tx.globalCompositeOperation = "lighter";
    tx.globalAlpha = 0.2; wallGlow(tx, "60,255,142"); tx.globalAlpha = 1;
    // The far room's door jambs stand side-on to the sign: its light grazes them, strongest at the room
    [[-1, AL, WL], [1, AR, WR]].forEach(function (j) {
      var x0 = cx + j[0] * P(j[1]), x1 = cx + j[0] * P(j[2]), k = j[2] / j[1], gr = tx.createLinearGradient(x0, 0, x1, 0);
      gr.addColorStop(0, "rgba(60,255,142,0.2)"); gr.addColorStop(0.5, "rgba(60,255,142,0.06)"); gr.addColorStop(1, "rgba(60,255,142,0)");
      tx.fillStyle = gr;
      tx.beginPath(); tx.moveTo(x0, dt); tx.lineTo(x1, cy - P(HC * k)); tx.lineTo(x1, cy + P(HF * k)); tx.lineTo(x0, db); tx.closePath(); tx.fill();
    });
    // A polished floor mirrors the sign: a soft streak under it, drawn out toward the viewer and fading
    for (var y = cy + P(HF / ZF); y < H; y += 2) {
      var z = HF * U / (y - cy), sp = 0.34 * Math.exp(-(ZS - z) * 3.4), half = 0.085 / z * U;
      if (sp < 0.012) break;
      var gr = tx.createLinearGradient(cx - half, 0, cx + half, 0);
      gr.addColorStop(0, "rgba(120,255,180,0)"); gr.addColorStop(0.5, "rgba(170,255,205," + sp + ")"); gr.addColorStop(1, "rgba(120,255,180,0)");
      tx.fillStyle = gr; tx.fillRect(cx - half, y, half * 2, 2.6);
    }
  }

  // The picture laid out for the viewport, with the sign's light on it: lit (0), and dark (1), made from it.
  // It is drawn at its own place, and first drawn larger about its vanishing point: lines that run to that
  // point stay on themselves and upright code stays upright, so the larger copies carry the floor, the
  // ceiling, and the walls on past the picture's edges, nearer and coarser, as they would be. The picture's
  // edges fade into them
  var ZOOMS = [1, 1.75, 3.1, 5.4], VIGNETTE = 0.3;
  function lay(k) {
    var c = laid[k] || (laid[k] = document.createElement("canvas"));
    c.width = cv.width; c.height = cv.height;
    var x = c.getContext("2d"), s = U / FH, src = still;
    if (k) {
      // Dark: what each place looks like with its symbol gone. That is the lit picture's own haze, the picture
      // averaged over a few symbols and held down to DIM, and never brighter than the picture itself
      var a = document.createElement("canvas"), b = document.createElement("canvas");
      a.width = Math.ceil(c.width / 4); a.height = Math.ceil(c.height / 4); b.width = Math.ceil(a.width / 4); b.height = Math.ceil(a.height / 4);
      a.getContext("2d").drawImage(laid[0], 0, 0, a.width, a.height);
      b.getContext("2d").drawImage(a, 0, 0, b.width, b.height);
      x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
      x.globalAlpha = DIM; x.drawImage(b, 0, 0, c.width, c.height); x.globalAlpha = 1;
      x.globalCompositeOperation = "darken"; x.drawImage(laid[0], 0, 0); x.globalCompositeOperation = "source-over";
      have[k] = true;
      return;
    }
    x.setTransform(dens, 0, 0, dens, 0, 0);
    x.fillStyle = BG; x.fillRect(0, 0, W, H);
    var put = function (img, m, alpha) {
      x.globalAlpha = alpha;
      x.drawImage(img, 0, 0, FW, FH, cx - VX * s * m, cy - VY * s * m, FW * s * m, FH * s * m);
    };
    edgeX.globalCompositeOperation = "copy"; edgeX.drawImage(src, 0, 0);
    edgeX.globalCompositeOperation = "destination-in";
    edgeX.fillStyle = edge.down; edgeX.fillRect(0, 0, FW, FH);
    edgeX.fillStyle = edge.across; edgeX.fillRect(0, 0, FW, FH);
    if (cx - VX * s > 0 || cx + (FW - VX) * s < W || cy - VY * s > 0 || cy + (FH - VY) * s < H) { put(src, ZOOMS[3], 0.75); put(edge, ZOOMS[2], 0.85); put(edge, ZOOMS[1], 0.92); }
    put(edge, 1, 1);
    x.globalAlpha = 1;
    // The corridor darkens a little toward the viewer, away from the sign
    var vg = x.createRadialGradient(cx, cy, U * 0.35, cx, cy, U * 1.3);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0," + VIGNETTE + ")");
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
    // The sign's light: the picture's own where the light reaches, and the sign's green, added
    var sx = spare.getContext("2d");
    spare.width = c.width; spare.height = c.height;
    sx.drawImage(c, 0, 0);
    sx.globalCompositeOperation = "destination-in"; sx.drawImage(reach, 0, 0, c.width, c.height);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = "lighter"; x.globalAlpha = BAKED;
    x.drawImage(spare, 0, 0); x.drawImage(tint, 0, 0, c.width, c.height);
    x.globalCompositeOperation = "source-over"; x.globalAlpha = 1;
    have[k] = true;
  }

  // The rest of the sign's light, on its own layer over the hall so it can follow the flicker
  function light() {
    gl.setTransform(1, 0, 0, 1, 0, 0);
    gl.globalAlpha = 1;
    gl.globalCompositeOperation = "copy"; gl.drawImage(laid[0], 0, 0);
    gl.globalCompositeOperation = "destination-in"; gl.drawImage(reach, 0, 0, lightCv.width, lightCv.height);
    gl.globalCompositeOperation = "source-over"; gl.drawImage(tint, 0, 0, lightCv.width, lightCv.height);
  }


  // --- The code ---

  // The film's code moves in steps, a symbol at a time, so slowing the film cannot make it smooth, and drawing
  // other symbols over the picture hides the film's own. Here the picture's own symbols are what move, by the
  // film's rules, at SLOW of its speed:
  //   - The picture is read for its symbols: every lit shape in it, gathered into cells about a symbol
  //     across. A cell is lit or it is dark. It does not fade: it holds, then goes dark or lights at once, in
  //     its own time, so a place can stand black for a moment. Some cells never change, more of them on the
  //     ceiling than on the walls, as in the film; the wires, the duct, and the door frames never do.
  //   - Streaks run a column up or down the walls, or along the floor, a glow at the head, and light every
  //     cell they cross. Some are twice the size. Their heads glide by the frame, not by the row.
  //   - Along the duct over the far room the code runs right to left, and down the hanging wires.
  // Nothing steps together and nothing repeats
  var SLOW = 0.37;
  // The film's pace: how often a cell is set again (a second), the share of cells lit, how fast a streak runs
  // (symbols a second), and how fast the duct's and the wires' dashes run (U a second)
  var CHANGE = 3.2 * SLOW, FILL = 0.58, RUN = 24 * SLOW, FLOW = 0.19 * SLOW;
  // How bright a dark cell's place stays, and the share of cells that never change on each surface
  var DIM = 0.75, HOLD = { wall: 0.33, floor: 0.5, ceiling: 0.9, room: 0.45 };
  // A cell is RING of its distance from the vanishing point across, and never under MINPX
  var RING = 0.03, MINPX = 4, CORE = 0.1;
  var N = 0, rings = [], inner = null, owed = 0;
  var blobs = null, NC = 0, CX = null, CY = null, CW = null, CH = null, AT = null, RX = null, RY = null, RW = null, RH = null, flare = null, lit = null, moving = null, buckets = null, BW = 0, BH = 0, BS = 32;
  var heads = [], paths = [], hx = null, glow = null;

  // The glow at a streak's head
  function sprites() {
    glow = document.createElement("canvas"); glow.width = glow.height = 64;
    var y = glow.getContext("2d"), gr = y.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(215,255,245,1)"); gr.addColorStop(0.35, "rgba(150,245,220,0.6)"); gr.addColorStop(1, "rgba(40,200,170,0)");
    y.fillStyle = gr; y.fillRect(0, 0, 64, 64);
  }

  // The picture's lit shapes, found once: each run of touching bright pixels, at half the picture's size, as
  // the box around it. A long one, such as a wire, is cut into lengths and marked as part of the hall's fabric
  function shapes() {
    var w = FW >> 1, h = FH >> 1, c = document.createElement("canvas"), i, x, y;
    c.width = w; c.height = h;
    var cx2 = c.getContext("2d", { willReadFrequently: true });
    cx2.drawImage(still, 0, 0, w, h);
    var d = cx2.getImageData(0, 0, w, h).data, lab = new Int32Array(w * h), par = new Int32Array((w * h >> 1) + 2), n = 0;
    var find = function (a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x;
      if (d[i * 4 + 1] < 34) continue;
      var l = x ? lab[i - 1] : 0, u = y ? lab[i - w] : 0;
      if (l && u) { var a = find(l), b = find(u); if (a !== b) par[b] = a; lab[i] = a; }
      else if (l || u) lab[i] = l || u;
      else { n++; par[n] = n; lab[i] = n; }
    }
    var x0 = new Int32Array(n + 1).fill(w), y0 = new Int32Array(n + 1).fill(h), x1 = new Int32Array(n + 1), y1 = new Int32Array(n + 1), area = new Int32Array(n + 1);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = lab[y * w + x];
      if (!i) continue;
      i = find(i);
      if (x < x0[i]) x0[i] = x; if (x >= x1[i]) x1[i] = x + 1; if (y < y0[i]) y0[i] = y; if (y >= y1[i]) y1[i] = y + 1; area[i]++;
    }
    var out = [], MAX = 18;
    for (i = 1; i <= n; i++) {
      if (!area[i]) continue;
      var bw = x1[i] - x0[i], bh = y1[i] - y0[i], fabric = area[i] > 260 || (bw * bh > 120 && area[i] > 0.55 * bw * bh) ? 1 : 0;
      if (bw <= MAX && bh <= MAX) { out.push(x0[i] * 2, y0[i] * 2, x1[i] * 2, y1[i] * 2, fabric); continue; }
      for (var yy = y0[i]; yy < y1[i]; yy += MAX) for (var xx = x0[i]; xx < x1[i]; xx += MAX)
        out.push(xx * 2, yy * 2, Math.min(x1[i], xx + MAX) * 2, Math.min(y1[i], yy + MAX) * 2, 1);
    }
    blobs = new Int32Array(out);
  }

  // The tiles that gather the shapes into cells: a grid at the center, then square rings about it, each
  // ring's tiles as wide as the ring, so a tile is about the size of the symbols there
  function tile() {
    var r0 = CORE * U, n0 = Math.max(1, Math.round(2 * r0 / Math.max(MINPX, RING * r0 * 2)));
    N = n0 * n0;
    inner = { r: r0, n: n0, s: 2 * r0 / n0 };
    rings = [];
    for (var r = r0, far = Math.hypot(cx, cy) + 2; r < far;) {
      var w = Math.max(MINPX, r * RING), r1 = r + w, n = Math.max(1, Math.round(2 * r1 / (w * 1.2))), m = Math.max(1, Math.round(2 * r / w));
      rings.push({ r: r, r1: r1, n: n, hh: 2 * r1 / n, m: m, ww: 2 * r / m, at: N });
      N += 2 * n + 2 * m;
      r = r1;
    }
  }

  // The tile at a point of the screen, or -1
  function tileAt(px, py) {
    var dx = px - cx, dy = py - cy, ax = Math.abs(dx), ay = Math.abs(dy), ch = Math.max(ax, ay);
    if (ch < inner.r) return Math.floor((dy + inner.r) / inner.s) * inner.n + Math.floor((dx + inner.r) / inner.s);
    var lo = 0, hi = rings.length - 1;
    if (!rings.length || ch >= rings[hi].r1) return -1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (ch >= rings[mid].r1) lo = mid + 1; else hi = mid; }
    var q = rings[lo];
    if (ax >= q.r) return q.at + (dx < 0 ? 0 : q.n) + Math.min(q.n - 1, Math.floor((dy + q.r1) / q.hh));
    return q.at + 2 * q.n + (dy < 0 ? 0 : q.m) + Math.min(q.m - 1, Math.max(0, Math.floor((dx + q.r) / q.ww)));
  }

  // Which surface a point of the screen is on
  function surface(px, py) {
    var dx = px - cx, dy = py - cy, a = dx < 0 ? AL : AR, d = Math.max(Math.abs(dx), a * U);
    if (dy < -HC * d / a) return "ceiling";
    if (dy > HF * d / a) return "floor";
    return d > a * U ? "wall" : "room";
  }

  // The cells: the shapes of each tile, as the box around them on the screen, in the canvas's own pixels.
  // Past the picture's edges they are the larger copies' shapes. Where two copies meet, the smaller has them
  function gather() {
    var x0 = new Float32Array(N).fill(1e9), y0 = new Float32Array(N).fill(1e9), x1 = new Float32Array(N).fill(-1e9), y1 = new Float32Array(N).fill(-1e9), fabric = new Uint8Array(N);
    var i, t, s = U / FH, inL = 0, inT = 0, inR = 0, inB = 0, of = [], box = [], count = new Int32Array(N + 1);
    for (var l = 0; l < ZOOMS.length; l++) {
      var k = s * ZOOMS[l], left = cx - VX * k, top = cy - VY * k;
      if (l && inL <= 0 && inT <= 0 && inR >= W && inB >= H) break;
      for (i = 0; i < blobs.length; i += 5) {
        var bx0 = left + blobs[i] * k, by0 = top + blobs[i + 1] * k, bx1 = left + blobs[i + 2] * k, by1 = top + blobs[i + 3] * k;
        if (bx1 < 0 || by1 < 0 || bx0 > W || by0 > H) continue;
        var mx2 = (bx0 + bx1) / 2, my2 = (by0 + by1) / 2;
        if (l && mx2 > inL && mx2 < inR && my2 > inT && my2 < inB) continue;
        t = tileAt(mx2, my2);
        if (t < 0) continue;
        if (bx0 < x0[t]) x0[t] = bx0; if (by0 < y0[t]) y0[t] = by0; if (bx1 > x1[t]) x1[t] = bx1; if (by1 > y1[t]) y1[t] = by1;
        if (blobs[i + 4]) fabric[t] = 1;
        of.push(t); count[t]++;
        box.push(Math.max(0, Math.floor(bx0 * dens) - 1), Math.max(0, Math.floor(by0 * dens) - 1), Math.min(cv.width, Math.ceil(bx1 * dens) + 1), Math.min(cv.height, Math.ceil(by1 * dens) + 1));
      }
      // The part of this copy that shows whole: inside where its edges fade
      inL = left + 0.03 * FW * k; inR = left + 0.97 * FW * k; inT = top + 0.06 * FH * k; inB = top + 0.94 * FH * k;
    }
    var X = [], Y = [], Wd = [], Hg = [], mv = [], at = [0], cell = new Int32Array(N).fill(-1);
    BW = Math.ceil(W / BS); BH = Math.ceil(H / BS); buckets = [];
    for (i = 0; i < BW * BH; i++) buckets.push([]);
    for (t = 0; t < N; t++) {
      if (x1[t] < x0[t]) continue;
      var a0 = Math.max(0, Math.floor(x0[t] * dens) - 1), b0 = Math.max(0, Math.floor(y0[t] * dens) - 1), a1 = Math.min(cv.width, Math.ceil(x1[t] * dens) + 1), b1 = Math.min(cv.height, Math.ceil(y1[t] * dens) + 1);
      if (a1 <= a0 || b1 <= b0) continue;
      var id = X.length;
      X.push(a0); Y.push(b0); Wd.push(a1 - a0); Hg.push(b1 - b0);
      cell[t] = id; at.push(at[id] + count[t]);
      mv.push(!fabric[t] && Math.random() > HOLD[surface((x0[t] + x1[t]) / 2, (y0[t] + y1[t]) / 2)] ? 1 : 0);
      for (var by = Math.max(0, Math.floor(y0[t] / BS)); by <= Math.min(BH - 1, Math.floor(y1[t] / BS)); by++)
        for (var bx = Math.max(0, Math.floor(x0[t] / BS)); bx <= Math.min(BW - 1, Math.floor(x1[t] / BS)); bx++) buckets[by * BW + bx].push(id);
    }
    NC = X.length;
    // Each cell's shapes, side by side, so a cell is drawn shape by shape and never as one box across its neighbors
    AT = new Int32Array(at);
    var total = at[NC], fill = new Int32Array(NC);
    RX = new Int32Array(total); RY = new Int32Array(total); RW = new Int32Array(total); RH = new Int32Array(total);
    for (i = 0; i < of.length; i++) {
      var c = cell[of[i]];
      if (c < 0) continue;
      var j = AT[c] + fill[c]++, w2 = box[i * 4 + 2] - box[i * 4], h2 = box[i * 4 + 3] - box[i * 4 + 1];
      RX[j] = box[i * 4]; RY[j] = box[i * 4 + 1]; RW[j] = Math.max(0, w2); RH[j] = Math.max(0, h2);
    }
    CX = new Int32Array(X); CY = new Int32Array(Y); CW = new Int32Array(Wd); CH = new Int32Array(Hg);
    lit = new Uint8Array(NC);
    moving = [];
    for (i = 0; i < NC; i++) if (mv[i]) moving.push(i);
    owed = 0;
  }

  // A cell lights or goes dark, at once: its place is drawn again from the lit picture or the dark one
  function set(i, on) {
    if (lit[i] === on) return;
    lit[i] = on;
    for (var j = AT[i], src = laid[on ? 0 : 1]; j < AT[i + 1]; j++) if (RW[j] && RH[j]) g.drawImage(src, RX[j], RY[j], RW[j], RH[j], RX[j], RY[j], RW[j], RH[j]);
  }

  // Light every cell that a box of the screen touches
  function touch(ax, ay, bx, by) {
    for (var v = Math.max(0, Math.floor(ay / BS)); v <= Math.min(BH - 1, Math.floor(by / BS)); v++)
      for (var u = Math.max(0, Math.floor(ax / BS)); u <= Math.min(BW - 1, Math.floor(bx / BS)); u++) {
        var list = buckets[v * BW + u];
        for (var n = 0; n < list.length; n++) {
          var i = list[n];
          if (!lit[i] && CX[i] < bx * dens && CX[i] + CW[i] > ax * dens && CY[i] < by * dens && CY[i] + CH[i] > ay * dens) set(i, 1);
        }
      }
  }

  // A streak's head. On a wall it runs a column up or down; on the floor or the ceiling it runs a line to or
  // from the vanishing point, growing as it nears
  function streak() {
    var r = Math.random(), big = Math.random() < 0.3, down = Math.random() < 0.62, h = { big: big };
    if (r < 0.74) {
      var side = Math.random() < 0.5 ? -1 : 1, a = side < 0 ? AL : AR, d = rand((side < 0 ? WL : WR) * U, Math.max(cx, (side < 0 ? WL : WR) * U + 1));
      h.size = Math.max(3, d * 0.026) * (big ? 2 : 1);
      h.x = cx + side * d; h.top = Math.max(0, cy - HC * d / a); h.bottom = Math.min(H, cy + HF * d / a);
      h.y = h.was = rand(h.top, h.bottom); h.dir = down ? 1 : -1;
      h.v = RUN * rand(0.7, 1.4) * h.size * 1.2 / (big ? 2 : 1); h.left = rand(5, 34) * h.size * 1.2 / (big ? 2 : 1);
    } else {
      h.plane = r < 0.95 ? HF : -HC; h.X = rand(-AL, AR); h.z = rand(0.22, 0.95); h.dir = down ? -1 : 1;
      h.rate = RUN * rand(0.7, 1.4) * 0.0204; h.left = rand(5, 30);
      place(h);
    }
    return h;
  }
  function place(h) { h.x = cx + h.X / h.z * U; h.y = cy + h.plane / h.z * U; h.size = Math.max(3, 0.0105 / h.z * U) * (h.big ? 2 : 1); }

  // The code moves on by dt seconds
  function advance(dt) {
    var i, j;
    if (!have[1] || !NC) return;
    // Cells are set again, each in its own time
    owed += moving.length * CHANGE * dt;
    for (; owed >= 1; owed--) set(moving[Math.floor(Math.random() * moving.length)], Math.random() < FILL ? 1 : 0);
    // Streaks run, lighting every cell they cross
    for (i = 0; i < heads.length; i++) {
      var h = heads[i], step, half = h.size / 2;
      if (h.plane) {
        step = h.rate * dt; h.z *= Math.exp(h.dir * step); h.left -= step / 0.0204;
        place(h);
        if (h.z > 0.98 || h.z < ZMIN) h.left = 0;
        touch(h.x - half, h.y - half, h.x + half, h.y + half);
      } else {
        step = h.v * dt; h.was = h.y; h.y += h.dir * step; h.left -= step;
        if (h.y < h.top || h.y > h.bottom) h.left = 0;
        touch(h.x - half, Math.min(h.was, h.y) - half * 0.6, h.x + half, Math.max(h.was, h.y) + half * 0.6);
      }
      if (h.left <= 0 || h.x < -20 || h.x > W + 20 || h.y < -20 || h.y > H + 20) heads[i] = streak();
    }
    for (i = 0; i < paths.length; i++) {
      var p = paths[i];
      for (j = 0; j < p.at.length; j++) { p.at[j] += p.v * dt; if (p.at[j] > p.total * 1.05) p.at[j] = -rand(0.1, 1.2) * p.total; }
    }
  }

  // The streaks' heads and the dashes, redrawn every frame so they glide
  function glide() {
    hx.setTransform(dens, 0, 0, dens, 0, 0); hx.clearRect(0, 0, W, H);
    var i, j;
    // A head is the picture's own symbols there, flaring, and a small glow
    var fx = flare.getContext("2d");
    for (i = 0; i < heads.length; i++) {
      var h = heads[i], halo = h.size * 2.6, p = Math.min(flare.width, Math.ceil(h.size * 2.4 * dens)), px = Math.round(h.x * dens - p / 2), py = Math.round(h.y * dens - p / 2);
      hx.globalAlpha = 0.42; hx.drawImage(glow, h.x - halo / 2, h.y - halo / 2, halo, halo);
      if (!have[0] || p < 2) continue;
      fx.globalCompositeOperation = "copy"; fx.drawImage(laid[0], px, py, p, p, 0, 0, p, p);
      fx.globalCompositeOperation = "destination-in"; fx.drawImage(glow, 0, 0, p, p);
      hx.setTransform(1, 0, 0, 1, 0, 0);
      hx.globalAlpha = 1; hx.globalCompositeOperation = "lighter";
      for (var n = 0; n < 3; n++) hx.drawImage(flare, 0, 0, p, p, px, py, p, p);
      hx.globalCompositeOperation = "source-over";
      hx.setTransform(dens, 0, 0, dens, 0, 0);
    }
    hx.lineCap = "round";
    var S = U / 774, point = function (p, s) {
      for (var n = 1; n < p.len.length - 1 && p.len[n] < s; n++);
      var t = (s - p.len[n - 1]) / (p.len[n] - p.len[n - 1]);
      return [p.pts[n - 1][0] + (p.pts[n][0] - p.pts[n - 1][0]) * t, p.pts[n - 1][1] + (p.pts[n][1] - p.pts[n - 1][1]) * t];
    };
    hx.globalAlpha = 1;
    for (i = 0; i < paths.length; i++) {
      var p = paths[i];
      for (j = 0; j < p.at.length; j++) {
        var s0 = p.at[j], s1 = s0 + 9 * S;
        if (s1 <= 0 || s0 >= p.total) continue;
        var p0 = point(p, Math.max(0, s0)), p1 = point(p, Math.min(p.total, s1)), mid = point(p, Math.min(p.total, Math.max(0, (s0 + s1) / 2)));
        hx.beginPath(); hx.moveTo(p0[0], p0[1]); hx.lineTo(mid[0], mid[1]); hx.lineTo(p1[0], p1[1]);
        hx.strokeStyle = "rgba(80,240,200,0.3)"; hx.lineWidth = 4 * S; hx.stroke();
        hx.strokeStyle = "rgba(215,255,240,0.75)"; hx.lineWidth = 1.5 * S; hx.stroke();
      }
    }
  }

  // The streaks, and the duct over the far room and the wires hanging at the corridor's left, traced from the
  // film at its own size about its vanishing point
  function cast() {
    heads = [];
    for (var i = 0, n = Math.max(8, Math.min(30, Math.round(W * H / (U * U) * 7))); i < n; i++) heads.push(streak());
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
  }

  // The hall as it first shows. With reduced motion it is the picture whole; otherwise its cells start lit or
  // dark as they will go on
  function draw() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!have[0]) { g.fillStyle = BG; g.fillRect(0, 0, cv.width, cv.height); return; }
    if (reduce) g.drawImage(laid[0], 0, 0);
    else {
      g.drawImage(laid[0], 0, 0);
      lit.fill(1);
      for (var j = 0; j < moving.length; j++) if (Math.random() > FILL) set(moving[j], 0);
    }
    if (gl) light();
  }

  // Fit the canvases to the viewport. The hall's scale comes from the screen, not the viewport, so turning a
  // phone or resizing a window shows more or less of the hall and never rescales it
  function fit() {
    var s = markSize();
    document.body.style.setProperty("--s", s + "px");
    if (!g) return;
    W = window.innerWidth; H = window.innerHeight; cx = W / 2; cy = H / 2;
    U = s / SIGN; dens = density();
    [cv, headCv, lightCv].forEach(function (c) { if (c) { c.width = Math.round(W * dens); c.height = Math.round(H * dens); } });
    hx = headCv.getContext("2d");
    if (lightCv) lightCv.style.opacity = (1 - BAKED) * lvl;
    reachMap(); cast();
    have = [];
    if (ready) { lay(0); if (!reduce) { lay(1); tile(); gather(); } }
    draw();
  }

  // Every frame the code moves on by the time that has passed, never by more than a tenth of a second
  var seen = 0, frame = 0;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    var dt = Math.min(0.1, (now - seen) / 1000);
    seen = now;
    if (dt <= 0) return;
    advance(dt);
    glide();
  }

  if (g) {
    edge = document.createElement("canvas"); edge.width = FW; edge.height = FH;
    edgeX = edge.getContext("2d");
    edge.down = edgeX.createLinearGradient(0, 0, 0, FH);
    edge.down.addColorStop(0, "rgba(0,0,0,0)"); edge.down.addColorStop(0.1, "#000"); edge.down.addColorStop(0.9, "#000"); edge.down.addColorStop(1, "rgba(0,0,0,0)");
    edge.across = edgeX.createLinearGradient(0, 0, FW, 0);
    edge.across.addColorStop(0, "rgba(0,0,0,0)"); edge.across.addColorStop(0.05, "#000"); edge.across.addColorStop(0.95, "#000"); edge.across.addColorStop(1, "rgba(0,0,0,0)");
    spare = document.createElement("canvas");
    flare = document.createElement("canvas"); flare.width = flare.height = 192;
    sprites();
    still.onload = function () {
      ready = true;
      if (!reduce) shapes();
      fit();
      if (!reduce) { seen = performance.now(); frame = requestAnimationFrame(loop); }
    };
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
    // One tube of eight: the hall's light from the sign drops by about that much
    if (lightCv) lightCv.style.opacity = (1 - BAKED) * v;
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
