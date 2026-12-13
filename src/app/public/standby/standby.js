// standby/standby.js - Draws the hall of code behind the mark from one frame of the film, whose own symbols are
// left by the streaks that cross them and vanish when their time is up, pins the mark's size, and flickers the eighth tube (the rightmost) like a failing neon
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
  var cv = el("hall"), lightCv = el("light"), headCv = el("heads"), glowCv = el("glow"), kx = null;
  var g = cv && headCv && cv.getContext ? cv.getContext("2d") : null, gl = lightCv && g ? lightCv.getContext("2d") : null;
  var W = 0, H = 0, U = 0, cx = 0, cy = 0, dens = 1;
  var BG = "#020503";
  // The hall is the film's own corridor: one frame of it, FW by FH, sharp and with true blacks, the figures
  // taken out. (VX, VY) is its vanishing point, where the sign hangs: it sits at the center of the viewport,
  // and the picture's height on screen is U. Two more frames of the same shot, taken at other moments, carry
  // other symbols in the same places: SRC lists all three, the hall first. Each is laid out for the viewport
  // (LAID says where), with one more layout for the hall gone dark, and the code is these showing through
  // each other
  var FW = 2382, FH = 990, VX = 1219, VY = 423.5;
  var SRC = ["/standby/hall.webp", "/standby/hall-1.webp", "/standby/hall-2.webp"], LAID = [0, 2, 3];
  // The hall with nothing hanging in it, for the parts drawn past the picture's edges, so no wire shows twice.
  // For the other pictures those parts are this one a little larger or smaller (ALT), which puts other symbols
  // there
  // What hangs from the ceiling at the picture's top, alone: HX from the picture's left, and HUP above its
  // top, where each is fixed to the ceiling. Nothing under it ever changes (HELD, as parts of its width)
  var HANG = "/standby/hall-w.webp", HX = 800, HUP = 96, HELD = [[0, 310], [720, 810]], hung = null;
  var PLAIN = "/standby/hall-0.webp", ALT = [1, 1.13, 0.885], plain = null, edgeP = null, blobsP = null;
  var still = new Image(), pics = [still], ready = false, laid = [], have = [], edge = null, edgeX = null, spare = null;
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

  // A picture laid out for the viewport, with the sign's light on it: the hall (0), the hall dark (1), made
  // from it, and the other frames (2 on).
  // It is drawn at its own place, and first drawn larger about its vanishing point: lines that run to that
  // point stay on themselves and upright code stays upright, so the larger copies carry the floor, the
  // ceiling, and the walls on past the picture's edges, nearer and coarser, as they would be. The picture's
  // edges fade into them
  var ZOOMS = [1, 1.75, 3.1, 5.4], VIGNETTE = 0.12; var CRISP = "rgb(128,128,128)";
  function lay(k) {
    var c = laid[k] || (laid[k] = document.createElement("canvas"));
    c.width = cv.width; c.height = cv.height;
    var x = c.getContext("2d"), s = U / FH, src = pics[k < 2 ? 0 : k - 1];
    if (k === 1) {
      // Dark: what each place looks like with its symbol gone. A symbol is thin strokes, so the picture laid
      // over itself a stroke's width off in each direction, keeping the darker, loses its symbols and keeps
      // the light behind them. Past the picture's edges the symbols are larger, and so is the step
      var r = Math.max(1.5, U * dens * 0.0042), n, turn;
      x.drawImage(laid[0], 0, 0);
      x.globalCompositeOperation = "darken";
      for (n = 0; n < 16; n++) { turn = n * Math.PI / 4; x.drawImage(laid[0], Math.cos(turn) * r * (n < 8 ? 1 : 0.5), Math.sin(turn) * r * (n < 8 ? 1 : 0.5)); }
      x.save(); x.beginPath(); x.rect(0, 0, c.width, c.height);
      x.rect((cx - VX * s) * dens, (cy - VY * s) * dens, FW * s * dens, FH * s * dens); x.clip("evenodd");
      for (n = 0; n < 8; n++) { turn = n * Math.PI / 4; x.drawImage(laid[0], Math.cos(turn) * r * 2.4, Math.sin(turn) * r * 2.4); }
      x.restore(); x.globalCompositeOperation = "source-over";
      have[k] = true;
      return;
    }
    x.setTransform(dens, 0, 0, dens, 0, 0);
    x.fillStyle = BG; x.fillRect(0, 0, W, H);
    var put = function (img, m, alpha) {
      x.globalAlpha = alpha;
      x.drawImage(img, 0, 0, img.width, img.height, cx - VX * s * m, cy - VY * s * m, FW * s * m, FH * s * m);
    };
    var alt = plain ? ALT[k < 2 ? 0 : k - 1] : 1, wide = plain || src, far = plain ? edgeP : edge;
    edgeX.globalCompositeOperation = "copy"; edgeX.drawImage(src, 0, 0);
    edgeX.globalCompositeOperation = "destination-in";
    edgeX.fillStyle = edge.down; edgeX.fillRect(0, 0, FW, FH);
    edgeX.fillStyle = edge.across; edgeX.fillRect(0, 0, FW, FH);
    if (cx - VX * s > 0 || cx + (FW - VX) * s < W || cy - VY * s > 0 || cy + (FH - VY) * s < H) {
      put(wide, ZOOMS[3] * alt, 0.75); put(far, ZOOMS[2] * alt, 0.85); put(far, ZOOMS[1] * alt, 0.92);
      // Enlarged, a symbol's edge is soft. Laid over itself its darks go darker and its lights lighter, so
      // the edge is hard again; then it is lit back to where it was
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
      x.globalCompositeOperation = "overlay"; x.drawImage(c, 0, 0);
      x.globalCompositeOperation = "color-dodge"; x.fillStyle = CRISP; x.fillRect(0, 0, c.width, c.height);
      x.restore();
    }
    put(edge, 1, 1);
    x.globalAlpha = 1;
    // What hangs from the ceiling, whole to where it is fixed: the picture's edge fades, but these do not
    if (hung) x.drawImage(hung, cx + (HX - VX) * s, cy - (HUP + VY) * s, hung.width * s, hung.height * s);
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

  // The hall's symbols alone, on black: the hall at KEEP of its brightness, less what is behind the symbols
  // and never under nothing, so the haze goes and the symbols stay. The large symbols, the duct's and the
  // wires' are drawn from it. It is kept in the spare canvas, which laying a picture out borrows
  var KEEP = 0.6, tones = null, TILE = 64;
  // A head's tone: gray, by how bright the symbol is, then fifteen times as bright, then the head's pale color
  var TONE = [["saturation", "rgb(128,128,128)"], ["color-dodge", "rgb(238,238,238)"], ["multiply", "rgb(190,255,236)"]];
  function plate() {
    if (!have[0] || !have[1]) return;
    var y = spare.getContext("2d");
    y.setTransform(1, 0, 0, 1, 0, 0);
    y.globalCompositeOperation = "source-over"; y.globalAlpha = 1; y.fillStyle = "#000"; y.fillRect(0, 0, spare.width, spare.height);
    y.globalAlpha = KEEP; y.drawImage(laid[0], 0, 0); y.globalAlpha = 1;
    y.globalCompositeOperation = "lighten"; y.drawImage(laid[1], 0, 0);
    y.globalCompositeOperation = "difference"; y.drawImage(laid[1], 0, 0);
    y.globalCompositeOperation = "source-over";
    // The symbols the large streaks, the duct and the wires carry, each in its own tile, twice: toned as a
    // head is, for when one is at a head, and under that in the code's green
    if (!tones) { tones = document.createElement("canvas"); tones.width = 20 * TILE; tones.height = 32 * TILE; }
    var t = tones.getContext("2d"), n, q;
    t.globalCompositeOperation = "source-over"; t.fillStyle = "#000"; t.fillRect(0, 0, tones.width, tones.height);
    for (n = 0; n < spots.length; n++) {
      q = spots[n];
      q[4] = (n % 20) * TILE; q[5] = Math.floor(n / 20) * TILE; q[6] = Math.min(TILE - 2, q[2]); q[7] = Math.min(TILE - 2, q[3]);
      t.drawImage(spare, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]);
      t.drawImage(spare, q[0], q[1], q[2], q[3], q[4], q[5] + 16 * TILE, q[6], q[7]);
    }
    t.globalCompositeOperation = TONE[0][0]; t.fillStyle = TONE[0][1]; t.fillRect(0, 0, tones.width, tones.height);
    t.globalCompositeOperation = TONE[1][0];
    t.fillStyle = TONE[1][1]; t.fillRect(0, 0, tones.width, 16 * TILE);
    t.fillStyle = "rgb(170,170,170)"; t.fillRect(0, 16 * TILE, tones.width, 16 * TILE);
    t.globalCompositeOperation = "multiply";
    t.fillStyle = TONE[2][1]; t.fillRect(0, 0, tones.width, 16 * TILE);
    t.fillStyle = "rgb(36,255,104)"; t.fillRect(0, 16 * TILE, tones.width, 16 * TILE);
    t.globalCompositeOperation = "source-over";
  }

  // A picture with its edges faded out, as a canvas
  function faded(img) {
    var c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    var y = c.getContext("2d"), down = y.createLinearGradient(0, 0, 0, c.height), across = y.createLinearGradient(0, 0, c.width, 0);
    down.addColorStop(0, "rgba(0,0,0,0)"); down.addColorStop(0.1, "#000"); down.addColorStop(0.9, "#000"); down.addColorStop(1, "rgba(0,0,0,0)");
    across.addColorStop(0, "rgba(0,0,0,0)"); across.addColorStop(0.05, "#000"); across.addColorStop(0.95, "#000"); across.addColorStop(1, "rgba(0,0,0,0)");
    y.drawImage(img, 0, 0);
    y.globalCompositeOperation = "destination-in";
    y.fillStyle = down; y.fillRect(0, 0, c.width, c.height);
    y.fillStyle = across; y.fillRect(0, 0, c.width, c.height);
    return c;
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
  // other symbols over the picture hides the film's own. Here the film's own symbols are what move, by the
  // film's rules, at SLOW of its speed:
  //   - Each picture is read for its symbols: every lit shape in it, gathered into cells about a symbol
  //     across. A cell shows one picture's symbols or it is dark. Some cells never change, more of them on
  //     the ceiling than on the walls, as in the film; the wires, the duct, and the door frames never do.
  //   - Streaks run a column up or down the walls, or along the floor. A streak's head is the symbol it is
  //     over, pale and glowing in the symbol's own shape, and the few behind it are paler than the rest. It
  //     leaves a new symbol in every cell it crosses. Some streaks are two or three columns wide: theirs is
  //     one large symbol over the columns beneath, which go dark under it.
  //   - A symbol does not fade. It has a time to live, short for some streaks and long for others, and when
  //     that is up it is gone at once, so a place can stand black until a streak next crosses it.
  //   - Along the duct over the far room a column of code runs right to left, and one runs down each hanging
  //     wire, turning with it. Their symbols are the picture's own.
  // Nothing steps together and nothing repeats
  var SLOW = 0.37;
  // The film's pace: the share of cells lit at the start, how fast a streak runs
  // (symbols a second), and how fast the duct's and the wires' columns run (U a second)
  var FILL = 0.66, RUN = 24 * SLOW, FLOW = 0.19 * SLOW;
  // How bright a dark cell's place stays, and the share of cells that never change on each surface
  var HOLD = { wall: 0.33, floor: 0.6, ceiling: 0.9, room: 0.45 };
  // A cell is RING of its distance from the vanishing point across, and never under MINPX
  var RING = 0.03, MINPX = 4, CORE = 0.1;
  var N = 0, rings = [], inner = null;
  // What hangs in the hall, traced from the film at its own size (1862 across): the duct over the far room,
  // then the wires at the corridor's left. Each carries n columns of code at its pace, and nothing within
  // near of it, or in the boxes of HANGS where more wires hang, ever changes
  var HUNG = [
    { flow: FLOW, near: 13, pts: [[948, 188], [930, 203], [912, 215], [893, 226], [872, 234], [852, 240], [836, 244]], n: 2 },
    { flow: FLOW, near: 13, pts: [[940, 208], [922, 222], [903, 233], [884, 243], [862, 250], [842, 254], [808, 256]], n: 2 },
    { flow: FLOW * 0.8, near: 26, pts: [[700, 10], [702, 60], [706, 110], [710, 150], [716, 180], [722, 215], [722, 250], [714, 280], [702, 310], [690, 340], [688, 370], [696, 390], [704, 410], [712, 440], [716, 470], [712, 500]], n: 4 },
    { flow: FLOW * 0.8, near: 26, pts: [[704, 170], [680, 185], [664, 205], [662, 235], [672, 260], [690, 275], [700, 300], [694, 330], [684, 352]], n: 2 },
    { flow: FLOW * 0.8, near: 26, pts: [[668, 20], [664, 80], [668, 140], [682, 200], [700, 245], [716, 262]], n: 2 }
  ], HANGS = [[765, 0, 858, 182], [1200, 0, 1245, 70], [636, 0, 752, 64]];
  // Whether a point of the film is on something that hangs
  function hangs(fx, fy) {
    var i, j;
    for (i = 0; i < HANGS.length; i++) if (fx >= HANGS[i][0] && fx <= HANGS[i][2] && fy >= HANGS[i][1] && fy <= HANGS[i][3]) return true;
    for (i = 0; i < HUNG.length; i++) for (var q = HUNG[i].pts, r = HUNG[i].near, j = 1; j < q.length; j++) {
      var ax = q[j - 1][0], ay = q[j - 1][1], bx = q[j][0] - ax, by = q[j][1] - ay, t = Math.max(0, Math.min(1, ((fx - ax) * bx + (fy - ay) * by) / (bx * bx + by * by)));
      if (Math.hypot(fx - ax - bx * t, fy - ay - by * t) < r) return true;
    }
    return false;
  }
  var blobsOf = [], shown = [1], R = [], cellOf = null, glyphs = [], NC = 0, CX = null, CY = null, CW = null, CH = null, lit = null, free = null, fab = null, fb = [], stamped = null, moving = null, buckets = null, BW = 0, BH = 0, BS = 32, clock = 0;
  var heads = [], paths = [], hx = null, spots = [];
  var sym = null, yx = null, until = null, owner = null, mark = null, stamps = [], stampId = 0, pass = 0, kept = null, kx2 = null;

  // A picture's lit shapes, found once: each run of touching bright pixels, at half the picture's size, as
  // the box around it. A long one, such as a wire, is cut into lengths and marked as part of the hall's fabric.
  // The hall's own bright, symbol-sized shapes are also kept as the symbols the duct and the wires carry
  function shapes(img, keep) {
    var w = FW >> 1, h = FH >> 1, c = document.createElement("canvas"), i, x, y;
    c.width = w; c.height = h;
    var cx2 = c.getContext("2d", { willReadFrequently: true });
    cx2.drawImage(img, 0, 0, w, h);
    var d = cx2.getImageData(0, 0, w, h).data, lab = new Int32Array(w * h), par = new Int32Array((w * h >> 1) + 2), n = 0;
    var find = function (a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    // A pixel is lit if it stands out from what is around it, so symbols part from the haze and from each
    // other where the hall is bright. sum holds the totals that give the average around a pixel
    var sum = new Int32Array((w + 1) * (h + 1)), HALF = 6;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = d[(y * w + x) * 4 + 1] + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x];
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x;
      var v = d[i * 4 + 1];
      if (v < 34) continue;
      var xa = Math.max(0, x - HALF), xb = Math.min(w, x + HALF + 1), ya = Math.max(0, y - HALF), yb = Math.min(h, y + HALF + 1);
      if (v < 1.3 * (sum[yb * (w + 1) + xb] - sum[ya * (w + 1) + xb] - sum[yb * (w + 1) + xa] + sum[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya)) + 8) continue;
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
      var bw = x1[i] - x0[i], bh = y1[i] - y0[i], fabric = area[i] > 260 || (bw * bh > 120 && area[i] > 0.55 * bw * bh) || hangs((x0[i] + x1[i]) * 1862 / FW, (y0[i] + y1[i]) * 1862 / FW) ? 1 : 0;
      if (bw <= MAX && bh <= MAX) {
        out.push(x0[i] * 2, y0[i] * 2, x1[i] * 2, y1[i] * 2, fabric);
        if (keep && !fabric && glyphs.length < 320 && bw >= 5 && bw <= 13 && bh >= 7 && bh <= 15 && area[i] > 18 && d[(((y0[i] + y1[i]) >> 1) * w + ((x0[i] + x1[i]) >> 1)) * 4 + 1] + d[(y0[i] * w + ((x0[i] + x1[i]) >> 1)) * 4 + 1] > 150) glyphs.push([x0[i] * 2 - 1, y0[i] * 2 - 1, bw * 2 + 2, bh * 2 + 2]);
        continue;
      }
      for (var yy = y0[i]; yy < y1[i]; yy += MAX) for (var xx = x0[i]; xx < x1[i]; xx += MAX)
        out.push(xx * 2, yy * 2, Math.min(x1[i], xx + MAX) * 2, Math.min(y1[i], yy + MAX) * 2, 1);
    }
    return new Int32Array(out);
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

  // Every shape of picture f that shows, given to fn with its tile and its box on the screen. Past the
  // picture's edges they are the larger copies' shapes. Where two copies meet, the smaller has them
  function each(f, fn) {
    var s = U / FH, inL = 0, inT = 0, inR = 0, inB = 0;
    for (var l = 0; l < ZOOMS.length; l++) {
      var b = l && blobsP ? blobsP : blobsOf[f], z = s * ZOOMS[l], k = l && blobsP ? z * ALT[f] : z, left = cx - VX * k, top = cy - VY * k;
      if (l && inL <= 0 && inT <= 0 && inR >= W && inB >= H) break;
      for (var i = 0; i < b.length; i += 5) {
        var bx0 = left + b[i] * k, by0 = top + b[i + 1] * k, bx1 = left + b[i + 2] * k, by1 = top + b[i + 3] * k;
        if (bx1 < 0 || by1 < 0 || bx0 > W || by0 > H) continue;
        var mx2 = (bx0 + bx1) / 2, my2 = (by0 + by1) / 2;
        if (l && mx2 > inL && mx2 < inR && my2 > inT && my2 < inB) continue;
        var t = tileAt(mx2, my2);
        if (t >= 0) fn(t, bx0, by0, bx1, by1, b[i + 4]);
      }
      // The part of this copy that shows whole: inside where its edges fade
      inL = cx - VX * z + 0.03 * FW * z; inR = cx - VX * z + 0.97 * FW * z; inT = cy - VY * z + 0.06 * FH * z; inB = cy - VY * z + 0.94 * FH * z;
    }
  }

  // The cells: each tile that holds shapes of the hall, as the box around them on the screen, in the canvas's
  // own pixels. A cell with a piece of the hall's fabric in it never changes, nor does a share of the others
  function gather() {
    var x0 = new Float32Array(N).fill(1e9), y0 = new Float32Array(N).fill(1e9), x1 = new Float32Array(N).fill(-1e9), y1 = new Float32Array(N).fill(-1e9), fabric = new Uint8Array(N), i, t;
    each(0, function (t, bx0, by0, bx1, by1, fab) {
      if (bx0 < x0[t]) x0[t] = bx0; if (by0 < y0[t]) y0[t] = by0; if (bx1 > x1[t]) x1[t] = bx1; if (by1 > y1[t]) y1[t] = by1;
      if (fab) fabric[t] = 1;
    });
    var X = [], Y = [], Wd = [], Hg = [], mv = [], sc = U / FH; fb = [];
    cellOf = new Int32Array(N).fill(-1);
    BW = Math.ceil(W / BS); BH = Math.ceil(H / BS); buckets = [];
    for (i = 0; i < BW * BH; i++) buckets.push([]);
    for (t = 0; t < N; t++) {
      if (x1[t] < x0[t]) continue;
      var a0 = Math.max(0, Math.floor(x0[t] * dens) - 1), b0 = Math.max(0, Math.floor(y0[t] * dens) - 1), a1 = Math.min(cv.width, Math.ceil(x1[t] * dens) + 1), b1 = Math.min(cv.height, Math.ceil(y1[t] * dens) + 1);
      if (a1 <= a0 || b1 <= b0) continue;
      var id = X.length;
      X.push(a0); Y.push(b0); Wd.push(a1 - a0); Hg.push(b1 - b0);
      cellOf[t] = id;
      var mx = ((x0[t] + x1[t]) / 2 - cx) / sc + VX - HX, my = ((y0[t] + y1[t]) / 2 - cy) / sc + VY + HUP;
      if (hung && my > 0 && my < hung.height && ((mx > HELD[0][0] && mx < HELD[0][1]) || (mx > HELD[1][0] && mx < HELD[1][1]))) fabric[t] = 1;
      fb.push(fabric[t]);
      mv.push(!fabric[t] && Math.random() > HOLD[surface((x0[t] + x1[t]) / 2, (y0[t] + y1[t]) / 2)] ? 1 : 0);
      for (var by = Math.max(0, Math.floor(y0[t] / BS)); by <= Math.min(BH - 1, Math.floor(y1[t] / BS)); by++)
        for (var bx = Math.max(0, Math.floor(x0[t] / BS)); bx <= Math.min(BW - 1, Math.floor(x1[t] / BS)); bx++) buckets[by * BW + bx].push(id);
    }
    NC = X.length;
    CX = new Int32Array(X); CY = new Int32Array(Y); CW = new Int32Array(Wd); CH = new Int32Array(Hg);
    lit = new Uint8Array(NC); free = new Uint8Array(mv); fab = new Uint8Array(fb); stamped = new Float32Array(NC).fill(-9);
    until = new Float32Array(NC); owner = new Int32Array(NC).fill(-1); mark = new Int32Array(NC); stamps = [];
    if (!kept) kept = document.createElement("canvas");
    kept.width = cv.width; kept.height = cv.height; kx2 = kept.getContext("2d"); kx2.globalCompositeOperation = "lighter";
    moving = [];
    for (i = 0; i < NC; i++) if (mv[i]) moving.push(i);
    R = [];
    for (i = 0; i < pics.length; i++) if (blobsOf[i]) rects(i);
    // As many streaks as the film has, for as much of the hall as shows
    heads = [];
    for (i = 0, t = Math.max(40, Math.min(MOST, Math.round(BUSY * W * H / (U * U * FW / FH)))); i < t; i++) heads.push(streak());
  }

  // Picture f's shapes, cell by cell, in the canvas's own pixels, so a cell is drawn shape by shape and never
  // as one box across its neighbors. The other pictures' pieces of fabric are left out: the hall has its own
  function rects(f) {
    var count = new Int32Array(NC), of = [], box = [], i;
    each(f, function (t, bx0, by0, bx1, by1, fab) {
      var c = cellOf[t];
      if (c < 0 || (f && fab)) return;
      of.push(c); count[c]++;
      box.push(Math.max(0, Math.floor(bx0 * dens) - 1), Math.max(0, Math.floor(by0 * dens) - 1), Math.min(cv.width, Math.ceil(bx1 * dens) + 1), Math.min(cv.height, Math.ceil(by1 * dens) + 1));
    });
    var at = new Int32Array(NC + 1);
    for (i = 0; i < NC; i++) at[i + 1] = at[i] + count[i];
    var n = at[NC], fill = new Int32Array(NC), r = { at: at, x: new Int32Array(n), y: new Int32Array(n), w: new Int32Array(n), h: new Int32Array(n) };
    for (i = 0; i < of.length; i++) {
      var j = at[of[i]] + fill[of[i]]++;
      r.x[j] = box[i * 4]; r.y[j] = box[i * 4 + 1]; r.w[j] = Math.max(0, box[i * 4 + 2] - box[i * 4]); r.h[j] = Math.max(0, box[i * 4 + 3] - box[i * 4 + 1]);
    }
    R[f] = r;
  }

  // A cell's state is 0, dark; 1 to 3, the picture whose symbol it shows; or 4, under a large symbol. It
  // changes at once: what it showed is drawn dark, and the new symbol is drawn
  function paint(i, f, src) {
    var r = R[f];
    for (var j = r.at[i]; j < r.at[i + 1]; j++) if (r.w[j] && r.h[j]) g.drawImage(src, r.x[j], r.y[j], r.w[j], r.h[j], r.x[j], r.y[j], r.w[j], r.h[j]);
  }
  // The symbols showing, alone on black and toned as a head is, at half the size, kept in step with the hall
  // cell by cell: what the heads light
  function mirror(i, f, on) {
    var r = R[f], t = toned[f], j;
    for (j = r.at[i]; j < r.at[i + 1]; j++) {
      var x = r.x[j] >> 1, y = r.y[j] >> 1, w = ((r.x[j] + r.w[j] + 1) >> 1) - x, h = ((r.y[j] + r.h[j] + 1) >> 1) - y;
      if (w < 1 || h < 1) continue;
      if (on && t) yx.drawImage(t, x, y, w, h, x, y, w, h); else yx.fillRect(x, y, w, h);
    }
  }
  // Each picture's symbols alone, toned as a head is, at half the size: made once, so a cell that takes a
  // symbol only copies its piece
  var toned = [];
  function tone(f) {
    if (!have[1] || !have[LAID[f]]) return;
    var c = toned[f] || (toned[f] = document.createElement("canvas")), w = (cv.width + 1) >> 1, h = (cv.height + 1) >> 1;
    c.width = w; c.height = h;
    var t = c.getContext("2d");
    t.fillStyle = "#000"; t.fillRect(0, 0, w, h);
    t.globalAlpha = KEEP; t.drawImage(laid[LAID[f]], 0, 0, w, h);
    t.globalAlpha = 1; t.globalCompositeOperation = "lighten"; t.drawImage(laid[1], 0, 0, w, h);
    t.globalCompositeOperation = "difference"; t.drawImage(laid[1], 0, 0, w, h);
    for (var n = 0; n < 3; n++) { t.globalCompositeOperation = TONE[n][0]; t.fillStyle = TONE[n][1]; t.fillRect(0, 0, w, h); }
  }
  function set(i, st) {
    var was = lit[i];
    if (was === st) return;
    if (was && was < 4) { paint(i, was - 1, laid[1]); mirror(i, was - 1, false); }
    if (st) { paint(i, st - 1, laid[LAID[st - 1]]); mirror(i, st - 1, true); }
    lit[i] = st;
  }
  // A picture to show next, not the one showing if there is another
  function pick(not) {
    if (shown.length < 2) return shown[0];
    for (var st = not; st === not;) st = shown[Math.floor(Math.random() * shown.length)];
    return st;
  }

  // Every cell that a box of the screen touches, once each
  function under(ax, ay, bx, by, fn) {
    pass++;
    for (var v = Math.max(0, Math.floor(ay / BS)); v <= Math.min(BH - 1, Math.floor(by / BS)); v++)
      for (var u = Math.max(0, Math.floor(ax / BS)); u <= Math.min(BW - 1, Math.floor(bx / BS)); u++) {
        var list = buckets[v * BW + u];
        for (var n = 0; n < list.length; n++) {
          var i = list[n];
          if (mark[i] === pass) continue;
          mark[i] = pass;
          if (CX[i] < bx * dens && CX[i] + CW[i] > ax * dens && CY[i] < by * dens && CY[i] + CH[i] > ay * dens) fn(i);
        }
      }
  }

  // The trail. A streak's head leaves a new symbol in each cell it enters, in place of whatever was there.
  // The symbol holds for the streak's time to live and then is gone at once, so a trail goes out from its
  // far end, a symbol at a time, and the place stands dark until another streak comes by
  function leave(h, ax, ay, bx, by) {
    under(ax, ay, bx, by, function (i) {
      if (!free[i] || lit[i] === 4 || clock - stamped[i] < 1) return;
      stamped[i] = clock; set(i, pick(lit[i])); until[i] = clock + h.life * rand(0.85, 1.15);
    });
  }
  // A large streak's head leaves one symbol across the columns beneath it: the cells there go dark and stay
  // dark under it, and one of the hall's symbols shows over them all at twice the size, drawn with the heads.
  // It goes as one when its time is up
  function leaveBig(h, x, y, w, t, letter) {
    var cells = [], ok = true, n, keep = [];
    // A large symbol gives way to a letter, never a letter to a large symbol
    under(x, y, x + w, y + t, function (i) { if (!letter && (!free[i] || (lit[i] === 4 && worded[owner[i]]))) ok = false; cells.push(i); });
    if (!ok || !cells.length || !runes.length || !kx2) return false;
    // A letter leaves its own word's other letters be
    if (letter) cells = cells.filter(function (i) { return lit[i] !== 4 || worded[owner[i]] !== h.ends; });
    for (n = 0; n < cells.length; n++) if (lit[cells[n]] === 4) lapse(owner[cells[n]]);
    // Under a word's letter the symbols that never change go dark too, and come back when it goes
    for (n = 0; n < cells.length; n++) { if (!free[cells[n]]) keep.push(cells[n], lit[cells[n]]); set(cells[n], 0); }
    var from = letter || runes[Math.floor(Math.random() * runes.length)], k = Math.min(w * dens / from[2], t * dens / from[3]) * 0.9, dw = from[2] * k, dh = from[3] * k;
    var st = { id: ++stampId, g: from, x: (x + w / 2) * dens - dw / 2, y: (y + t / 2) * dens - dh / 2, w: dw, h: dh, until: clock + h.life * rand(0.85, 1.15), cells: cells, keep: keep };
    // It lies on its surface. On a wall its level lines run to the vanishing point; on the floor or the
    // ceiling it is seen from low, so it is short along the line to the vanishing point
    var ox = x + w / 2 - cx, oy = y + t / 2 - cy, od = Math.hypot(ox, oy) || 1, flat = h.plane > 0 ? 0.6 : -0.6;
    st.m = h.plane ? [1, 0, ox / od * flat, oy / od * flat] : [1, oy / ox, 0, 1];
    // A word goes out from its first letter, a letter at a time
    if (letter) { st.until = h.ends + h.n * 0.3; worded[st.id] = h.ends; }
    stamps.push(st); h.stamp = st;
    // It is drawn once, on a canvas of its own that the heads' layer takes whole each frame
    inked(kx2, st, TILE);
    for (n = 0; n < cells.length; n++) { lit[cells[n]] = 4; owner[cells[n]] = st.id; stamped[cells[n]] = clock; }
    return true;
  }

  // Now and then a large streak on a wall spells one of neon1's words down its column, a letter to a place,
  // in the sign's pale light. The letters go as the symbols do, each when its time is up. LETTERS holds each
  // letter twice, as the tones canvas holds the symbols: at a head, and after
  var WORDS = ["NEON1", "1NEON", "SOFTWARE", "WORKFLOW", "CLOUD", "DEVOPS", "AI", "MODERNIZE", "NETWORKS", "DEVICES", "SECURITY", "SUPPORT"], WORDY = 0.008;
  var letters = null, LETTER = {}, worded = {};
  // The medium and large streaks' symbols are drawn the same way, so they are as sharp at their size as the
  // small ones are at theirs: the film's set, katakana seen in a mirror and numerals, in the code's green.
  // Where the device has no katakana, numerals and signs alone
  var RUNES = "\uff71\uff72\uff73\uff74\uff75\uff76\uff77\uff78\uff79\uff7a\uff7b\uff7c\uff7d\uff7e\uff7f\uff80\uff81\uff82\uff83\uff84\uff85\uff86\uff87\uff88\uff89\uff8a\uff8b\uff8c\uff8d\uff8e\uff8f\uff90\uff91\uff92\uff93\uff94\uff95\uff97\uff98\uff9c", PLAIN_RUNES = "0123456789Z:*+=<>|\"", runes = [];
  function spell() {
    var all = "", n, c, SMALL = 30, FONT = "px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    for (n = 0; n < WORDS.length; n++) for (c = 0; c < WORDS[n].length; c++) if (all.indexOf(WORDS[n][c]) < 0) all += WORDS[n][c];
    // Two katakana that draw the same are both the missing-symbol box
    var probe = document.createElement("canvas"), px = probe.getContext("2d", { willReadFrequently: true }), same = true, a, b;
    probe.width = probe.height = 24; px.font = "18" + FONT; px.fillStyle = "#fff";
    px.fillText("\uff71", 2, 19); a = px.getImageData(0, 0, 24, 24).data;
    px.clearRect(0, 0, 24, 24); px.fillText("\uff82", 2, 19); b = px.getImageData(0, 0, 24, 24).data;
    for (n = 3; n < a.length; n += 4) if (a[n] !== b[n]) { same = false; break; }
    var set2 = (same ? "" : RUNES) + PLAIN_RUNES, count = all.length + set2.length;
    // Drawn small and then enlarged, so a letter is as soft as the film's symbols beside it
    var tiny = document.createElement("canvas"), t = tiny.getContext("2d");
    tiny.width = count * SMALL; tiny.height = 2 * SMALL;
    t.fillStyle = "#000"; t.fillRect(0, 0, tiny.width, tiny.height);
    t.textAlign = "center"; t.textBaseline = "middle";
    runes = [];
    for (n = 0; n < count; n++) {
      var word = n < all.length, ch = word ? all[n] : set2[n - all.length], at = [0, 0, TILE * 0.6, TILE, n * TILE, 0, TILE * 0.6, TILE];
      t.font = (word ? "600 " : "500 ") + Math.round(SMALL * 0.8) + FONT;
      for (c = 0; c < 2; c++) {
        t.fillStyle = c ? (word ? "#5fd6a0" : "#2bd070") : (word ? "#fff" : "#d2ffea");
        t.save(); t.translate(n * SMALL + SMALL * 0.3, SMALL * (c + 0.52));
        if (!word) t.scale(-1, 1);
        t.fillText(ch, 0, 0, SMALL * 0.58); t.restore();
      }
      if (word) LETTER[ch] = at; else runes.push(at);
    }
    letters = document.createElement("canvas"); letters.width = count * TILE; letters.height = 2 * TILE;
    letters.getContext("2d").drawImage(tiny, 0, 0, letters.width, letters.height);
  }
  // A large symbol's time is up
  function lapse(id) {
    for (var n = 0; n < stamps.length; n++) {
      var s = stamps[n];
      if (s.id !== id) continue;
      for (var m = 0; m < s.cells.length; m++) if (owner[s.cells[m]] === id) { lit[s.cells[m]] = 0; owner[s.cells[m]] = -1; }
      for (m = 0; m < s.keep.length; m += 2) if (!lit[s.keep[m]]) set(s.keep[m], s.keep[m + 1]);
      s.gone = true; delete worded[id];
      var hw = (Math.abs(s.m[0]) * s.w + Math.abs(s.m[2]) * s.h) / 2 + 1, hh = (Math.abs(s.m[1]) * s.w + Math.abs(s.m[3]) * s.h) / 2 + 1;
      kx2.clearRect(s.x + s.w / 2 - hw, s.y + s.h / 2 - hh, 2 * hw, 2 * hh);
      stamps.splice(n, 1);
      return;
    }
  }

  // A streak's head. On a wall it runs a column up or down; on the floor or the ceiling it runs a line to or
  // from the vanishing point, growing as it nears. As many go one way as the other. Streaks come in three
  // sizes (SIZES, in columns; SHARE of them small, then medium), and each leaves symbols of its own size.
  // Its symbols live a short time, so the trail shows going out behind it, or a long one, so the code it
  // wrote stands. The film has about 88 heads in its frame at once, most on the walls (WALLS), then the
  // ceiling (to CEIL), then the floor
  var MOST = 130, SIZES = [1, 1.8, 3], SHARE = [0.55, 0.85], BUSY = 88, WALLS = 0.7, CEIL = 0.86;
  function streak() {
    var r = Math.random(), q = Math.random(), m = SIZES[q < SHARE[0] ? 0 : q < SHARE[1] ? 1 : 2];
    var h = { big: m > 1, m: m, gone: 0, slot: -1e9, dir: Math.random() < 0.5 ? 1 : -1, life: Math.random() < 0.3 ? rand(1.4, 5) : rand(18, 60) };
    if (r < WALLS) {
      var side = Math.random() < 0.5 ? -1 : 1, a = side < 0 ? AL : AR, d = rand((side < 0 ? WL : WR) * U, Math.max(cx, (side < 0 ? WL : WR) * U + 1));
      h.size = Math.max(3, d * 0.026) * m;
      h.x = cx + side * d; h.top = Math.max(0, cy - HC * d / a); h.bottom = Math.min(H, cy + HF * d / a);
      h.y = h.was = rand(h.top, h.bottom);
      h.v = RUN * rand(0.7, 1.4) * h.size * 1.2 / m; h.left = rand(8, 46) * h.size * 1.2 / m;
      var room = Math.floor((h.bottom - h.top) / h.size), word = WORDS[Math.floor(Math.random() * WORDS.length)];
      if (letters && Math.random() < WORDY && room > word.length + 1) {
        // A word reads down its column whichever way its streak runs: one running up spells from its end
        var first = Math.floor(rand(0, room - word.length));
        h.word = word; h.n = 0; h.big = true; h.ends = clock + rand(6, 11); h.v = RUN * 0.55 * h.size; h.left = 1e9;
        h.y = h.was = h.top + (h.dir > 0 ? first + 0.01 : first + word.length - 0.01) * h.size;
      }
    } else {
      h.plane = r < CEIL ? -HC : HF; h.X = rand(-AL, AR); h.z = rand(0.2, 0.95);
      h.rate = RUN * rand(0.7, 1.4) * 0.0204; h.left = rand(8, 40);
      // The floor and the ceiling have fewer streaks for their size, so what one writes stands longer
      h.life = Math.random() < 0.1 ? rand(2, 6) : rand(60, 160);
      place(h); h.lx = h.x; h.ly = h.y;
    }
    return h;
  }
  function place(h) { h.x = cx + h.X / h.z * U; h.y = cy + h.plane / h.z * U; h.size = Math.max(3, 0.0105 / h.z * U) * h.m; }

  // The code moves on by dt seconds
  function advance(dt) {
    var i, j;
    if (!have[1] || !NC) return;
    clock += dt;
    // Symbols whose time is up are gone
    for (j = 0; j < moving.length; j++) { var c = moving[j]; if (lit[c] && lit[c] < 4 && until[c] < clock) set(c, 0); }
    for (j = stamps.length - 1; j >= 0; j--) if (stamps[j].until < clock) lapse(stamps[j].id);
    // Streaks run, and leave their trails
    for (i = 0; i < heads.length; i++) {
      var h = heads[i], step;
      if (h.plane) {
        step = h.rate * dt; h.z *= Math.exp(h.dir * step); h.left -= step / 0.0204;
        place(h);
        if (h.z > 0.98 || h.z < ZMIN) h.left = 0;
        if (!h.big) leave(h, h.x - h.size * 0.25, h.y - h.size * 0.25, h.x + h.size * 0.25, h.y + h.size * 0.25);
        else if (Math.hypot(h.x - h.lx, h.y - h.ly) > h.size * 0.9) { h.lx = h.x; h.ly = h.y; leaveBig(h, h.x - h.size / 2, h.y - h.size / 2, h.size, h.size); }
        h.gone += step / 0.0204 * h.size;
      } else {
        step = h.v * dt; h.was = h.y; h.y += h.dir * step; h.left -= step; h.gone += step;
        if (h.y < h.top || h.y > h.bottom) h.left = 0;
        else if (!h.big) leave(h, h.x - h.size * 0.25, Math.min(h.was, h.y), h.x + h.size * 0.25, Math.max(h.was, h.y));
        else {
          var slot = Math.floor((h.y - h.top) / h.size);
          if (slot !== h.slot) {
            h.slot = slot;
            if (!h.word) leaveBig(h, h.x - h.size / 2, h.top + slot * h.size, h.size, h.size);
            else if (h.n >= h.word.length || !leaveBig(h, h.x - h.size / 2, h.top + slot * h.size, h.size, h.size, LETTER[h.word[h.dir > 0 ? h.n++ : h.word.length - 1 - h.n++]])) h.left = 0;
          }
        }
      }
      if (h.left <= 0 || h.x < -20 || h.x > W + 20 || h.y < -20 || h.y > H + 20) heads[i] = streak();
    }
    // The duct's and the wires' columns run: each head gives the places it passes a symbol and a time to live
    for (i = 0; i < paths.length; i++) {
      var p = paths[i];
      for (j = 0; j < p.at.length; j++) {
        p.at[j] += p.v * dt;
        for (var k = Math.min(p.slots.length - 1, Math.floor(p.at[j] / p.gs)); p.was[j] < k;) {
          var q = p.slots[++p.was[j]];
          if (q && spots.length) { q.g = spots[Math.floor(Math.random() * spots.length)]; q.until = clock + rand(4, 13) * p.gs / p.v; }
        }
        if (p.at[j] > p.total * 1.05) { p.at[j] = -rand(0.1, 1.2) * p.total; p.was[j] = -1; }
      }
    }
  }

  // The streaks' heads, the large symbols, and the duct's and the wires' columns, redrawn every frame so they
  // glide. A head is no shape of its own: it is the symbol under it, as it lies on its surface, lit pale, and
  // the few symbols behind it brighter in steps (TRAIL). Only the symbols light, not what is behind them.
  // The glow is the same layer again, small and blurred, over the first: a glow in each symbol's own shape
  var TRAIL = [0.2, 0.14, 0.09, 0.05], GLOW = 6;
  function stops(gd, len, p, cell) {
    // lead runs from the head's front back along its trail
    var at = function (lead, a) { gd.addColorStop(Math.max(0, Math.min(1, lead / len)), "rgba(0,0,0," + a + ")"); };
    at(0, 0); at(0.2 * p, 1); at(0.85 * p, 1);
    for (var j = 0; p + j * cell < len && j < TRAIL.length; j++) { at(p + j * cell + 0.5, TRAIL[j]); at(Math.min(len, p + (j + 1) * cell) - 0.5, TRAIL[j]); }
  }
  function inked(to, s, row) {
    to.setTransform(s.m[0], s.m[1], s.m[2], s.m[3], s.x + s.w / 2, s.y + s.h / 2);
    to.drawImage(letters, s.g[4], s.g[5] + row, s.g[6], s.g[7], -s.w / 2, -s.h / 2, s.w, s.h);
    to.setTransform(1, 0, 0, 1, 0, 0);
  }
  function glide() {
    hx.setTransform(1, 0, 0, 1, 0, 0); hx.clearRect(0, 0, headCv.width, headCv.height);
    if (!have[1]) return;
    var i, j, n, s;
    // First where the small heads and their trails are, as a shape whose strength is how pale each part is;
    // then the symbols showing are drawn into that shape in one pass. One pass for them all, since each is slow to start and quick to do
    for (i = 0; i < heads.length; i++) {
      var h = heads[i];
      if (h.big) continue;
      // The way it runs: down or up a wall, or along the floor or the ceiling to or from the vanishing point
      var ux = 0, uy = h.dir, far = 1;
      if (h.plane) { far = Math.hypot(h.x - cx, h.y - cy) || 1; ux = -h.dir * (h.x - cx) / far; uy = -h.dir * (h.y - cy) / far; }
      var p = Math.ceil(h.size * 1.3 * dens), cell = Math.ceil(h.size * 1.2 * dens), tail = Math.max(0, Math.min(Math.floor(h.gone * dens), cell * TRAIL.length));
      var fx = h.x * dens + ux * p / 2, fy = h.y * dens + uy * p / 2, len = p + tail, bx = fx - ux * len, by = fy - uy * len, wx = -uy * p / 2, wy = ux * p / 2;
      if (p < 2) continue;
      var down = hx.createLinearGradient(fx, fy, bx, by);
      stops(down, len, p, cell);
      hx.fillStyle = down; hx.beginPath();
      hx.moveTo(fx + wx, fy + wy); hx.lineTo(fx - wx, fy - wy); hx.lineTo(bx - wx, by - wy); hx.lineTo(bx + wx, by + wy); hx.closePath(); hx.fill();
    }
    hx.globalCompositeOperation = "source-in"; hx.drawImage(sym, 0, 0, sym.width * 2, sym.height * 2);
    // The large symbols, each as long as it lives, and the one at a large streak's head pale
    hx.globalCompositeOperation = "lighter"; hx.globalAlpha = 1;
    hx.drawImage(kept, 0, 0);
    for (i = 0; i < heads.length; i++) {
      s = heads[i].big && heads[i].stamp;
      if (s && !s.gone) inked(hx, s, 0);
    }
    // The duct's and the wires' columns: each place's symbol, turned to the path, the one at each head pale
    for (i = 0; i < paths.length; i++) {
      var w = paths[i], q, dh = w.gs * 0.92, dw, co, si;
      for (j = 0; j < w.slots.length; j++) {
        q = w.slots[j];
        if (q.until <= clock || !q.g) continue;
        dw = Math.min(w.gs, dh * q.g[2] / q.g[3]); co = Math.cos(q.a) * dens; si = Math.sin(q.a) * dens;
        hx.setTransform(co, si, -si, co, q.x * dens, q.y * dens);
        hx.drawImage(tones, q.g[4], q.g[5] + 16 * TILE, q.g[6], q.g[7], -dw / 2, -dh / 2, dw, dh);
      }
      for (j = 0; j < w.at.length; j++) {
        q = w.slots[Math.floor(w.at[j] / w.gs)];
        if (!q || q.until <= clock || !q.g) continue;
        dw = Math.min(w.gs, dh * q.g[2] / q.g[3]); co = Math.cos(q.a) * dens; si = Math.sin(q.a) * dens;
        hx.setTransform(co, si, -si, co, q.x * dens, q.y * dens);
        hx.drawImage(tones, q.g[4], q.g[5], q.g[6], q.g[7], -dw / 2, -dh / 2, dw, dh);
      }
      hx.setTransform(1, 0, 0, 1, 0, 0);
    }
    hx.globalCompositeOperation = "source-over"; hx.globalAlpha = 1;
    // The glow: the heads at a sixth the size, five times a little apart, so each spreads into a soft light
    // in its own shape. Stretching it back over the hall softens it again
    if (kx) {
      var gw = glowCv.width, gh = glowCv.height;
      kx.globalCompositeOperation = "copy"; kx.globalAlpha = 0.8; kx.drawImage(headCv, 0, 0, gw, gh);
      kx.globalCompositeOperation = "lighter"; kx.globalAlpha = 0.55;
      kx.drawImage(headCv, -1.5, 0, gw, gh); kx.drawImage(headCv, 1.5, 0, gw, gh);
      kx.drawImage(headCv, 0, -1.5, gw, gh); kx.drawImage(headCv, 0, 1.5, gw, gh);
      kx.globalAlpha = 1;
    }
  }

  // The point a distance s along a path
  function along(p, s) {
    for (var n = 1; n < p.len.length - 1 && p.len[n] < s; n++);
    var t = (s - p.len[n - 1]) / (p.len[n] - p.len[n - 1]);
    return [p.pts[n - 1][0] + (p.pts[n][0] - p.pts[n - 1][0]) * t, p.pts[n - 1][1] + (p.pts[n][1] - p.pts[n - 1][1]) * t];
  }

  // The streaks, and the duct over the far room and the wires hanging at the corridor's left, traced from the
  // film at its own size about its vanishing point. A path is a row of places a symbol across, each turned
  // to the path there, so a column of code follows it
  function cast() {
    var S = U / 774, at = function (p) { return [cx + (p[0] - 953) * S, cy + (p[1] - 331) * S]; }, k = U / FH * dens;
    // The symbols the duct and the wires carry: the hall's bright ones that are on the screen, as they lie in
    // the canvas
    spots = [];
    for (var n = 0; n < glyphs.length; n++) {
      var gx = (cx - VX * U / FH) * dens + glyphs[n][0] * k, gy = (cy - VY * U / FH) * dens + glyphs[n][1] * k, gw = glyphs[n][2] * k, gh = glyphs[n][3] * k;
      if (gx >= 0 && gy >= 0 && gx + gw <= cv.width && gy + gh <= cv.height && gw >= 2 && gh >= 2) spots.push([gx, gy, gw, gh]);
    }
    paths = HUNG.map(function (p) {
      var pts = p.pts.map(at), len = [0];
      for (var i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      var total = len[len.length - 1], at0 = [], was = [], gs = 9.5 * S, slots = [], path = { pts: pts, len: len };
      for (var j = 0; j < p.n; j++) { at0.push(rand(-0.6, 1) * total); was.push(Math.floor(at0[j] / gs)); }
      for (var k = 0; (k + 1) * gs <= total; k++) {
        var a = along(path, k * gs), b = along(path, (k + 1) * gs);
        slots.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, a: Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2, g: null, until: -1 });
      }
      return { pts: pts, len: len, total: total, v: p.flow * U, at: at0, was: was, gs: gs, slots: slots };
    });
  }

  // The hall as it first shows. With reduced motion it is the picture whole; otherwise its cells start lit or
  // dark as they will go on
  function draw() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!have[0]) { g.fillStyle = BG; g.fillRect(0, 0, cv.width, cv.height); return; }
    if (reduce || !have[1]) g.drawImage(laid[0], 0, 0);
    else {
      g.drawImage(laid[0], 0, 0);
      yx.fillStyle = "#000"; yx.fillRect(0, 0, sym.width, sym.height);
      if (toned[0]) yx.drawImage(toned[0], 0, 0);
      lit.fill(1);
      // The floor and the ceiling start whole: few streaks cross them, so what goes dark there stays dark long
      for (var j = 0; j < moving.length; j++) {
        var c = moving[j], on = surface((CX[c] + CW[c] / 2) / dens, (CY[c] + CH[c] / 2) / dens);
        if (on === "floor" || on === "ceiling") until[c] = clock + rand(30, 150);
        else if (Math.random() > FILL) set(c, 0);
        else until[c] = clock + rand(2, 60);
      }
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
    if (!sym) sym = document.createElement("canvas");
    sym.width = reduce ? 1 : (cv.width + 1) >> 1; sym.height = reduce ? 1 : (cv.height + 1) >> 1; yx = sym.getContext("2d");
    if (glowCv) { glowCv.width = Math.ceil(cv.width / GLOW); glowCv.height = Math.ceil(cv.height / GLOW); kx = glowCv.getContext("2d"); }
    if (lightCv) lightCv.style.opacity = (1 - BAKED) * lvl;
    reachMap(); cast();
    have = [];
    if (ready) {
      lay(0);
      if (!reduce) { lay(1); for (var f = 1; f < pics.length; f++) if (pics[f]) lay(LAID[f]); plate(); for (f = 0; f < pics.length; f++) if (pics[f]) tone(f); tile(); gather(); }
    }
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
    // The hall shows as soon as its own picture is in. The other two follow one at a time, and their symbols
    // join the code as each arrives
    var more = function (f) {
      if (f >= SRC.length) return;
      var img = new Image();
      // Its work is spread over three turns, so no frame waits long on it. A resize in between does the rest
      img.onload = function () {
        pics[f] = img;
        var b = shapes(img, false);
        setTimeout(function () {
          lay(LAID[f]); plate(); tone(f);
          setTimeout(function () {
            blobsOf[f] = b;
            if (NC) rects(f);
            shown.push(f + 1);
            setTimeout(function () { more(f + 1); }, 400);
          }, 60);
        }, 60);
      };
      img.src = SRC[f];
    };
    still.onload = function () {
      ready = true;
      if (!reduce) { blobsOf[0] = shapes(still, true); spell(); }
      fit();
      // The code starts once the hall with nothing hanging in it is in
      var wide = new Image(), done = function () {
        fit();
        if (!reduce) { seen = performance.now(); frame = requestAnimationFrame(loop); setTimeout(function () { more(1); }, 600); }
      };
      var wires = new Image(), left = 2, one = function () { if (!--left) done(); };
      wide.onload = function () { edgeP = faded(wide); if (!reduce) blobsP = shapes(wide, false); plain = wide; one(); };
      wires.onload = function () { hung = wires; one(); };
      wide.onerror = wires.onerror = one;
      wide.src = PLAIN; wires.src = HANG;
    };
    still.src = SRC[0];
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
