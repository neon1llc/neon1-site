// standby/standby.js - Plays the hall of falling code behind the mark, draws the code over it, pins the mark's size, and flickers the
// eighth tube (the rightmost) like a failing neon sign. With reduced motion the hall is one still frame and
// the tube stays dim.

(function () {
  const reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const coarse = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
  const rand = function (a, b) { return a + Math.random() * (b - a); };
  // The eighth tube's brightness, 0 to 1; the hall's light by the mark follows it
  let lvl = reduce ? 0.36 : 1;


  // --- The mark's size ---

  // The sign hangs at the far end of the hall, so it is small: SIGN of the framed view's height, which is FRAME
  // of the shorter side. Phones and tablets use the screen's shorter side, which turning the device doesn't
  // change (the viewport's does, as the browser's bars come and go), capped so it always fits
  const SIGN = 0.17, FRAME = 0.75;
  function markSize() {
    const view = Math.min(window.innerWidth, window.innerHeight);
    const short = coarse && window.screen ? Math.min(screen.width, screen.height) : view;
    return Math.round(Math.min(short, view * 1.25) * FRAME * SIGN);
  }


  // --- The hall ---

  const cv = document.getElementById("hall"), lightCv = document.getElementById("light"), tintCv = document.getElementById("tint");
  const rainCv = document.getElementById("rain"), shadeCv = document.getElementById("shade"), vineCv = document.getElementById("vine");
  const film = document.getElementById("film");
  const g = cv && cv.getContext ? cv.getContext("2d") : null, gl = lightCv && g ? lightCv.getContext("2d") : null;
  const rx = g ? rainCv.getContext("2d") : null, sx = g ? shadeCv.getContext("2d") : null;
  let W = 0, H = 0, U = 0, cx = 0, cy = 0;
  const BG = "#040806";
  // The hall is four seconds of film played in a loop: a video, with one frame of it as a picture for until
  // the video plays, and for where it never does. The film is cut into lanes along the code's fall, each lane
  // started at its own moment, so no two restart together. In the picture's own measure it is FW by FH;
  // (VX, VY) is its vanishing point, where the sign hangs: it sits at the center of the viewport, and the
  // picture's height is U on screen
  const FW = 2382, FH = 1000, VX = 1206, VY = 496;
  const still = new Image();
  let ready = false, playing = false, cell = null, cellX = null, raw = null, rawX = null;
  // The same hall as a box, measured from the picture, for working out where the sign's light falls. Units are
  // U; the origin is the vanishing point; depth 1 is the far doorway.
  //   HF, HC     floor and ceiling distance from eye level
  //   AL, AR     the hall's left and right walls from the center line
  //   ZL, ZR     depth where each wall ends at the near room, whose facing walls stand there
  //   ZS         the sign's depth, on the wall just past the doorway
  const HF = 0.22, HC = 0.26, AL = 0.168, AR = 0.184, ZF = 1, ZL = 0.44, ZR = 0.387;
  const ZS = 1.12, ZMIN = 0.14, XW = 0.8;
  // The right wall's dark door recess
  const DOOR0 = 0.4, DOOR1 = 0.548, DOORTOP = 0.2;
  // How far below the ceiling line the ceiling's light and shade take to die away over the doorway's beam
  const BEAM = 0.09;
  // How strongly the sign lights a surface: 1 - exp(-KL * irradiance)
  const KL = 0.22;
  let reach = null, tint = null, mx = null;

  // Irradiance at a point from the sign, for a surface whose normal faces the hall: h is the point's distance
  // from the sign along that normal, dd the squared distance
  function lightAlpha(h, dd) { return 1 - Math.exp(-KL * h / (dd * Math.sqrt(dd))); }

  // The floor's (dir 1) or ceiling's (dir -1) share of the reach map, a row of pixels at a time: each row is one
  // depth. Inside the hall a row is as wide as the hall there; nearer than a wall's end it runs out to that side
  // of the view, but only where the sign can be seen from through the hall's mouth
  function plane(h, dir) {
    const stepPx = 2;
    for (let y = cy + dir * h / ZF * U; dir > 0 ? y < H : y > -stepPx; y += dir * stepPx) {
      const z0 = h * U / Math.max(1, Math.abs(y - cy));
      if (h * U / (Math.abs(y - cy) + stepPx) < ZMIN) break;
      if (z0 > ZF) continue;
      const xl = z0 > ZL ? cx - AL / z0 * U : 0, xr = z0 > ZR ? cx + AR / z0 * U : W;
      let X0 = Math.max(-XW, (xl - cx) / U * z0), X1 = Math.min(XW, (xr - cx) / U * z0);
      if (z0 < ZL) X0 = Math.max(X0, -AL * (ZS - z0) / (ZS - ZL));
      if (z0 < ZR) X1 = Math.min(X1, AR * (ZS - z0) / (ZS - ZR));
      if (X1 <= X0) continue;
      const n = 12, seg = (X1 - X0) / n, dz = ZS - z0, yy = dir > 0 ? y : y - stepPx;
      for (let i = 0; i < n; i++) {
        const xm = X0 + seg * (i + 0.5), al = lightAlpha(h, xm * xm + h * h + dz * dz);
        if (al < 0.012) continue;
        mx.globalAlpha = al; mx.fillRect(cx + (X0 + seg * i) / z0 * U, yy, seg / z0 * U + 0.5, stepPx + 0.6);
      }
    }
  }

  // A side wall's share, a column of pixels at a time. The right wall's door recess is out of the light
  function wall(side, a, zn) {
    const stepPx = 2;
    for (let xn = a / zn * U; xn > a * U; xn -= stepPx) {
      const z0 = a * U / xn, dx = side < 0 ? cx - xn : cx + xn - stepPx, top = cy - HC / z0 * U, hh = (HC + HF) / z0 * U;
      const door = side > 0 && z0 > DOOR0 && z0 < DOOR1, n = 6, dz = ZS - z0;
      for (let i = 0; i < n; i++) {
        const ym = -HC + (HC + HF) * (i + 0.5) / n;
        if (door && ym > -DOORTOP) continue;
        const al = lightAlpha(a, a * a + ym * ym + dz * dz);
        if (al < 0.012) continue;
        mx.globalAlpha = al; mx.fillRect(dx, top + hh * i / n, stepPx + 0.6, hh / n + 0.5);
      }
    }
  }

  // Code glyphs: half-width katakana, digits, and marks, mirrored, in green and in the near-white of a stream's head
  const CHARS = [], atlases = {};
  (function () {
    for (let i = 0; i < 45; i++) CHARS.push(String.fromCharCode(0xFF71 + i));
    "0123456789Z:.=*+-<>|".split("").forEach(function (c) { CHARS.push(c); });
  })();
  const NG = CHARS.length;

  // One canvas of every glyph at a pixel size, in green and in the head's near-white; built once per size
  function atlas(px) {
    if (atlases[px]) return atlases[px];
    const make = function (color) {
      const c = document.createElement("canvas");
      c.width = NG * px; c.height = px;
      const x = c.getContext("2d");
      x.fillStyle = color; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = "700 " + Math.round(px * 0.98) + "px ui-monospace, Menlo, Consolas, monospace";
      for (let i = 0; i < NG; i++) {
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
    for (let c = 0; c < cols; c++) for (let k = 0; k < o.drops; k++) this.drops.push({ c: c, y: rand(-rows, rows), v: rand(0.5, 1.6) });
    this.twinkle = Math.round(cols * rows * o.twinkle);
    // Some columns run bright and some nearly dark, as the code does
    this.lit = [];
    for (let i = 0; i < cols; i++) { const r = Math.random(); this.lit.push(r < 0.22 ? rand(0.08, 0.3) : r < 0.5 ? rand(0.4, 0.7) : rand(0.75, 1)); }
  }

  Rain.prototype.put = function (img, col, row, alpha) {
    if (row < 0 || row >= this.rows) return;
    const x = this.x, px = this.px;
    x.globalAlpha = 1; x.fillStyle = BG; x.fillRect(col * px, row * px, px, px);
    x.globalAlpha = alpha * this.lit[col];
    x.drawImage(img, Math.floor(Math.random() * NG) * px, 0, px, px, col * px, row * px, px, px);
  };

  // One step of the film's clock, RATE of a tenth of a second: streams move on by that much of their speed,
  // and a whole step's fading and random lighting come as often as whole steps add up
  const RATE = 10 / 24;
  Rain.prototype.tick = function () {
    const x = this.x, o = this.o;
    this.due = (this.due || 0) + RATE;
    const whole = this.due >= 1;
    if (whole) { this.due -= 1; x.globalAlpha = o.fade; x.fillStyle = BG; x.fillRect(0, 0, this.w, this.h); }
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i], p = Math.floor(d.y);
      d.y += d.v * RATE;
      const q = Math.floor(d.y);
      if (q !== p) { this.put(this.a.green, d.c, p, 1); this.put(this.a.head, d.c, q, 1); }
      if (d.y > this.rows + 1) { d.y = rand(-this.rows * 0.7, 0); d.v = rand(0.5, 1.6); }
    }
    if (whole) for (let n = 0; n < this.twinkle; n++) this.put(this.a.green, Math.floor(Math.random() * this.cols), Math.floor(Math.random() * this.rows), rand(0.35, 0.9));
    x.globalAlpha = 1;
  };


  // The code itself. The picture is too soft to hold readable glyphs, so they fall here, on the picture's
  // own surfaces: the near room's facing walls, and the hall's floor, ceiling, and side walls, each in its
  // perspective. The layer dodges the picture: a glyph lifts the picture's own light where it falls, more where
  // the picture is bright and not at all where it is black, so the code takes the picture's shading. A second
  // layer under it holds the picture back a little between glyphs, so its light gathers into the code
  let front, floor, ceil, wallL, wallR, frontCell = 0;

  // Sizes the cells to the screen (device pixels capped at 2) and starts each surface's streams 96 ticks in, so the code is already falling
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    frontCell = U / 70;
    const px = Math.max(6, Math.min(14, Math.round(frontCell * dpr)));
    const side = Math.ceil(Math.max(W, H, coarse && window.screen ? Math.max(screen.width, screen.height) : 0) / frontCell) + 2;
    front = new Rain(side, side, px, { drops: 3, fade: 0.035, twinkle: 0.014 });
    floor = new Rain(Math.round(2 * XW / 0.009), Math.round((ZF - ZMIN) / 0.009), Math.max(5, Math.round(px * 0.7)), { drops: 3, fade: 0.04, twinkle: 0.014 });
    ceil = new Rain(Math.round(2 * XW / 0.011), Math.round((ZF - ZMIN) / 0.011), Math.max(5, Math.round(px * 0.6)), { drops: 3, fade: 0.04, twinkle: 0.012 });
    const wc = Math.round((ZF - ZR) / 0.006), wr = Math.round((HC + HF) / 0.006);
    wallL = new Rain(wc, wr, px, { drops: 3, fade: 0.035, twinkle: 0.014 });
    wallR = new Rain(wc, wr, px, { drops: 3, fade: 0.035, twinkle: 0.014 });
    for (let i = 0; i < 96; i++) step();
  }

  // Advances every surface's streams one tick
  function step() { front.tick(); floor.tick(); ceil.tick(); wallL.tick(); wallR.tick(); }

  // The floor's (dir 1) or ceiling's (dir -1) code, a row of pixels at a time
  function rainPlane(t, h, dir) {
    const stepPx = 2, sc = t.w / (2 * XW);
    for (let y = cy + dir * h / ZF * U; dir > 0 ? y < H : y > -stepPx; y += dir * stepPx) {
      const z0 = h * U / Math.max(1, Math.abs(y - cy)), z1 = h * U / (Math.abs(y - cy) + stepPx);
      if (z1 < ZMIN) break;
      const xl = z0 > ZL ? cx - AL / z0 * U : 0, xr = z0 > ZR ? cx + AR / z0 * U : W;
      const X0 = Math.max(-XW, (xl - cx) / U * z0), X1 = Math.min(XW, (xr - cx) / U * z0);
      const v0 = (ZF - z0) / (ZF - ZMIN) * t.h, sh = Math.min(Math.max(1, (z0 - z1) / (ZF - ZMIN) * t.h), t.h - v0);
      rx.drawImage(t.c, (X0 + XW) * sc, v0, (X1 - X0) * sc, sh, cx + X0 / z0 * U, dir > 0 ? y : y - stepPx, (X1 - X0) / z0 * U, stepPx + 0.6);
    }
  }

  // A side wall's code, a column of pixels at a time
  function rainWall(t, side, a, zn) {
    const stepPx = 2;
    for (let xn = a / zn * U; xn > a * U; xn -= stepPx) {
      const z0 = a * U / xn, z1 = a * U / Math.max(a * U, xn - stepPx);
      const u0 = (z0 - ZR) / (ZF - ZR) * t.w, uw = Math.min(Math.max(1, (z1 - z0) / (ZF - ZR) * t.w), t.w - u0);
      rx.drawImage(t.c, u0, 0, uw, t.h, side < 0 ? cx - xn : cx + xn - stepPx, cy - HC / z0 * U, stepPx + 0.6, (HC + HF) / z0 * U);
    }
  }

  // Advances the code by the given ticks and draws every surface in its perspective
  function rain(steps) {
    const P = function (v) { return v * U; }, k = front.px / frontCell;
    const xL = cx - P(AL / ZL), xR = cx + P(AR / ZR);
    for (let i = 0; i < steps; i++) step();
    rx.globalCompositeOperation = "source-over"; rx.globalAlpha = 1;
    rx.fillStyle = "#000"; rx.fillRect(0, 0, W, H);
    // The facing walls either side of the hall's mouth
    rx.save();
    rx.beginPath(); rx.rect(0, 0, xL, H); rx.rect(xR, 0, W - xR, H); rx.clip();
    rx.drawImage(front.c, (front.w - W * k) / 2, (front.h - H * k) / 2, W * k, H * k, 0, 0, W, H);
    rx.restore();
    rainPlane(ceil, HC, -1);
    rainPlane(floor, HF, 1);
    rainWall(wallL, -1, AL, ZL);
    rainWall(wallR, 1, AR, ZR);
    // Nothing falls across the doorway: the sign's wall stays the picture's
    rx.fillRect(cx - P(AL), cy - P(HC), P(AL + AR), P(HC + HF));
    // The holding back is the same code, with the doorway left alone; it ends over the doorway's beam by
    // degrees, not at a line
    sx.globalCompositeOperation = "copy"; sx.drawImage(rainCv, 0, 0, W, H);
    sx.globalCompositeOperation = "source-over";
    sx.fillStyle = "#fff"; sx.fillRect(cx - P(AL), cy - P(HC), P(AL + AR), P(HC + HF));
    sx.fillStyle = shadeCv.ease; sx.fillRect(cx - P(AL), cy - P(HC), P(AL + AR), P(BEAM));
  }

  // The film shows at its own place, as itself. Around it the hall carries on: the same frame drawn larger
  // about its vanishing point, where lines that run to that point stay on themselves and upright code stays
  // upright, so the larger copies carry the floor, the ceiling, and the near walls on past the picture's
  // edges, nearer and coarser, as they would be. The picture's top and bottom edges fade into them. The
  // copies are coarse, so they are drawn at half size and every other frame
  const HALF = 0.5;
  function draw() {
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    if (!ready && !playing) return;
    const k = U / FH;
    if (cy - VY * k <= 0 && cy + (FH - VY) * k >= H) return;
    const put = function (from, m, alpha) {
      g.globalAlpha = alpha;
      g.drawImage(from, cx - VX * k * m, cy - VY * k * m, FW * k * m, FH * k * m);
    };
    // The frame is taken from the film once, then again with its top and bottom edges faded
    rawX.drawImage(playing ? film : still, 0, 0, raw.width, raw.height);
    cellX.globalCompositeOperation = "copy"; cellX.drawImage(raw, 0, 0);
    cellX.globalCompositeOperation = "destination-in"; cellX.fillStyle = cell.fade; cellX.fillRect(0, 0, cell.width, cell.height);
    put(raw, 5.4, 0.7); put(cell, 3.1, 0.8); put(cell, 1.75, 0.9);
    g.globalAlpha = 1;
  }

  // The vine that hangs across the doorway sits out of the code's shade and in the sign's light, so it would
  // outshine the wires hanging at the hall's left corner, which the picture has no brighter. It is held back
  // to their level: a soft shade along its curve, in the picture's own coordinates
  const VINE = [[1188, 268], [1160, 296], [1128, 324], [1094, 342], [1060, 352], [1030, 356]];
  const VX0 = 990, VY0 = 240, VW = 240, VH = 150;
  function vineShade() {
    vineCv.width = VW; vineCv.height = VH;
    const v = vineCv.getContext("2d");
    v.lineCap = v.lineJoin = "round"; v.strokeStyle = "rgba(0,0,0,0.22)";
    for (let w = 64; w >= 24; w -= 8) {
      v.lineWidth = w; v.beginPath();
      VINE.forEach(function (pt, i) { v[i ? "lineTo" : "moveTo"](pt[0] - VX0, pt[1] - VY0); });
      v.stroke();
    }
  }

  // The sign's light is two still layers over the hall; their strength follows the flicker. One brightens
  // what is under it by as much again as the light reaches there, so the code in its reach shows stronger
  // and black stays black. The other adds the sign's own green
  function light() {
    const w = reach.width, h = reach.height, d = mx.getImageData(0, 0, w, h), p = d.data;
    // Dodging by r / (1 + r) multiplies what is under by 1 + r
    for (let i = 0; i < p.length; i += 4) { const r = p[i + 3] / 255, c = 255 * r / (1 + r); p[i] = p[i + 1] = p[i + 2] = c; p[i + 3] = 255; }
    lightCv.width = w; lightCv.height = h; gl.putImageData(d, 0, 0);
    tintCv.width = w; tintCv.height = h; tintCv.getContext("2d").drawImage(tint, 0, 0);
  }

  // Where the sign's light reaches, worked out once per size. Every surface that can see the sign gets the
  // light that falls on it there: brightest on the wall behind it and on the doorway's threshold, then
  // fading down the hall's floor, walls, and ceiling, with a wedge of the near room's floor lit through the
  // hall's mouth. The facing walls have their backs to the sign and get none. The tint is the same map in the
  // sign's green, plus the sign's reflection in the floor
  function reachMap() {
    const P = function (v) { return v * U; };
    reach = reach || document.createElement("canvas"); tint = tint || document.createElement("canvas");
    reach.width = tint.width = Math.ceil(W); reach.height = tint.height = Math.ceil(H);
    mx = reach.getContext("2d");
    mx.fillStyle = "#fff";
    const dl = cx - P(AL), dr = cx + P(AR), dt = cy - P(HC), db = cy + P(HF);
    plane(HF, 1);
    plane(HC, -1);
    wall(-1, AL, ZL);
    wall(1, AR, ZR);
    // What shows through the doorway is the wall the sign hangs on, a little behind it: brightest around
    // the sign, falling off toward the doorway's corners. It runs up to the ceiling line, lintel included,
    // so no unlit strip is left between the ceiling's light and the doorway's
    const wallGlow = function (c, color) {
      const gr = c.createRadialGradient(cx, cy, 0, cx, cy, P(0.34)), dz = 0.12;
      for (let i = 0; i <= 12; i++) {
        const r = 0.34 * i / 12, al = 1 - Math.exp(-0.04 * dz / Math.pow(r * r + dz * dz, 1.5));
        gr.addColorStop(i / 12, "rgba(" + color + "," + al.toFixed(3) + ")");
      }
      c.fillStyle = gr; c.fillRect(dl, dt, dr - dl, db - dt);
    };
    mx.globalAlpha = 1; wallGlow(mx, "255,255,255");
    // The ceiling's light meets the doorway's along the beam over the door. It carries on down the beam and
    // dies away there, so the two meet without a line
    for (let i = 0, n = 24; i < n; i++) {
      const xm = -AL + (AL + AR) * (i + 0.5) / n, dz = ZS - ZF, top = lightAlpha(HC, xm * xm + HC * HC + dz * dz);
      const fade = mx.createLinearGradient(0, dt, 0, dt + P(BEAM));
      for (let j = 0; j <= 6; j++) { const t = j / 6; fade.addColorStop(t, "rgba(255,255,255," + (top * (1 - t) * (1 - t)).toFixed(3) + ")"); }
      mx.fillStyle = fade; mx.fillRect(dl + (dr - dl) * i / n, dt, (dr - dl) / n + 0.5, P(BEAM));
    }
    mx.fillStyle = "#fff"; mx.globalAlpha = 1;

    const tx = tint.getContext("2d");
    tx.globalAlpha = 0.3; tx.drawImage(reach, 0, 0);
    tx.globalAlpha = 1; tx.globalCompositeOperation = "source-in"; tx.fillStyle = "#3CFF8E"; tx.fillRect(0, 0, W, H);
    tx.globalCompositeOperation = "lighter";
    tx.globalAlpha = 0.35; wallGlow(tx, "60,255,142"); tx.globalAlpha = 1;
    // A polished floor mirrors the sign: a soft streak under it, drawn out toward the viewer and fading
    for (let y = cy + P(HF / ZF); y < H; y += 2) {
      const z = HF * U / (y - cy), sp = 0.4 * Math.exp(-(ZS - z) * 3.4), half = 0.085 / z * U;
      if (sp < 0.012) break;
      const gr = tx.createLinearGradient(cx - half, 0, cx + half, 0);
      gr.addColorStop(0, "rgba(120,255,180,0)"); gr.addColorStop(0.5, "rgba(170,255,205," + sp + ")"); gr.addColorStop(1, "rgba(120,255,180,0)");
      tx.fillStyle = gr; tx.fillRect(cx - half, y, half * 2, 2.6);
    }
  }

  // Fit the layers to the viewport. The hall's scale comes from the screen, not the viewport, so turning a
  // phone or resizing a window shows more or less of the hall and never rescales it
  function fit() {
    const s = markSize();
    document.body.style.setProperty("--s", s + "px");
    if (!g) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight; cx = W / 2; cy = H / 2;
    const u = s / SIGN, k = u / FH;
    cv.width = Math.round(W * dpr * HALF); cv.height = Math.round(H * dpr * HALF);
    g.setTransform(dpr * HALF, 0, 0, dpr * HALF, 0, 0);
    rainCv.width = Math.round(W * dpr); rainCv.height = Math.round(H * dpr); rx.setTransform(dpr, 0, 0, dpr, 0, 0);
    shadeCv.width = Math.round(W * dpr * HALF); shadeCv.height = Math.round(H * dpr * HALF); sx.setTransform(dpr * HALF, 0, 0, dpr * HALF, 0, 0);
    shadeCv.ease = sx.createLinearGradient(0, cy - HC * u, 0, cy - HC * u + BEAM * u);
    for (let j = 0; j <= 6; j++) { const t = j / 6, v = Math.round(255 * (1 - (1 - t) * (1 - t))); shadeCv.ease.addColorStop(t, "rgb(" + v + "," + v + "," + v + ")"); }
    // The film's place, and the vine's on it: the vanishing point at the center of the view
    const place = function (el, x, y, w, h) {
      el.style.left = (cx + (x - VX) * k) + "px"; el.style.top = (cy + (y - VY) * k) + "px";
      el.style.width = w * k + "px"; el.style.height = h * k + "px";
    };
    place(film, 0, 0, FW, FH); place(vineCv, VX0, VY0, VW, VH);
    if (u !== U || !front || front.w / (front.px / frontCell) < Math.max(W, H)) { U = u; build(); }
    if (gl) { reachMap(); light(); }
    draw(); rain(0);
  }

  // The code falls on the film's clock, twenty-four steps a second however often the screen is drawn. The
  // hall around the film is redrawn at every other frame of it
  const STEP = 2 / 24, TICK = 1000 / 24;
  let frame = 0, prev = 0, owed = 0, last = -1;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    owed += Math.min(4 * TICK, now - (prev || now)); prev = now;
    if (owed >= TICK) { const n = Math.floor(owed / TICK); owed -= n * TICK; rain(n); }
    const t = film.currentTime;
    if (t >= last && t - last < STEP) return;
    last = t;
    draw();
  }

  // A device that will not start a video by itself (an iPhone saving power) shows the picture, and starts
  // the video at the first touch
  let waiting = false;
  function roll() {
    const p = film.play();
    if (p && p.catch) p.catch(function () {
      if (waiting) return;
      waiting = true;
      const again = function () { waiting = false; document.removeEventListener("pointerdown", again); document.removeEventListener("keydown", again); roll(); };
      document.addEventListener("pointerdown", again); document.addEventListener("keydown", again);
    });
  }

  if (g) {
    raw = document.createElement("canvas"); raw.width = 1432; raw.height = 600; rawX = raw.getContext("2d");
    cell = document.createElement("canvas"); cell.width = raw.width; cell.height = raw.height;
    cellX = cell.getContext("2d");
    cell.fade = cellX.createLinearGradient(0, 0, 0, cell.height);
    cell.fade.addColorStop(0, "rgba(0,0,0,0)"); cell.fade.addColorStop(0.12, "#000"); cell.fade.addColorStop(0.88, "#000"); cell.fade.addColorStop(1, "rgba(0,0,0,0)");
    vineShade();
    still.onload = function () { ready = true; draw(); };
    still.src = "/standby/hall.webp";
  }
  fit();
  if (g && !reduce) {
    film.addEventListener("playing", function () { playing = true; });
    film.src = "/standby/hall.mp4"; roll();
    frame = requestAnimationFrame(loop);
  }
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 60); });

  // --- The eighth tube ---

  const tube = document.getElementById("flick-on");
  const glass = document.getElementById("flick-top");
  if (!tube || reduce) return;

  let timer = 0;

  // One brightness for the tube, its pool of light, and the glow it lends the rest
  function level(v) {
    lvl = v;
    tube.style.opacity = v;
    // One tube of eight: the hall's light from the sign drops by that much, a little more on what is nearest it
    if (lightCv) lightCv.style.opacity = tintCv.style.opacity = 0.84 + 0.16 * v;
    // The neighbors' reflections show in its glass only as it goes dark
    if (glass) glass.style.opacity = 1 - 0.9 * v;
  }

  // A quick stutter between dark and lit, ending lit
  function burst(done) {
    const n = 3 + Math.floor(Math.random() * 8);
    let i = 0;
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
      const n = 2 + Math.floor(Math.random() * 3);
      let i = 0;
      (function strike() {
        if (i++ >= n) { level(1); return done(); }
        level(rand(0.3, 0.75));
        timer = setTimeout(function () { level(0.03); timer = setTimeout(strike, rand(50, 190)); }, rand(35, 90));
      })();
    }, rand(220, 850));
  }

  // Half lit and unsteady for a moment, as the gas struggles
  function sputter(done) {
    const n = 4 + Math.floor(Math.random() * 6);
    let i = 0;
    (function next() {
      if (i++ >= n) { level(1); return done(); }
      level(rand(0.28, 0.6));
      timer = setTimeout(next, rand(35, 80));
    })();
  }

  // Lit, with the odd small dip, then one of the three
  function run() {
    level(1);
    const hold = rand(350, 2600), dips = Math.random() < 0.5 ? 1 : 0;
    if (dips) timer = setTimeout(function () { level(rand(0.78, 0.9)); setTimeout(function () { level(1); }, rand(30, 60)); }, hold * rand(0.2, 0.7));
    setTimeout(function () {
      const r = Math.random();
      (r < 0.27 ? outage : r < 0.45 ? sputter : burst)(run);
    }, hold);
  }

  let running = 0;
  // Starts the loop once; a hidden tab pauses it and showing the tab resumes it
  function start() { if (!running) { running = 1; run(); } }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
    else if (!frame && g) frame = requestAnimationFrame(loop);
  });
  start();
})();
