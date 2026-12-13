// standby/standby.js - Plays the hall of falling code behind the mark, pins the mark's size, and flickers the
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
  var W = 0, H = 0, U = 0, cx = 0, cy = 0;
  var BG = "#040806";
  // The hall is four seconds of the film, FW by FH, played in a loop: a video, with one frame of it as a
  // picture for until the video plays, and for where it never does. The film is cut into lanes along the
  // code's fall, each lane started at its own moment, so no two restart together. (VX, VY) is the picture's
  // vanishing point, where the sign hangs: it sits at the center of the viewport, and the picture's height
  // is U on screen
  var FW = 1862, FH = 774, VX = 953, VY = 331;
  var film = document.getElementById("film"), still = new Image(), ready = false, playing = false, cell = null, cellX = null, raw = null, rawX = null;
  // The same hall as a box, measured from the picture, for working out where the sign's light falls. Units are
  // U; the origin is the vanishing point; depth 1 is the far doorway.
  //   HF, HC     floor and ceiling distance from eye level
  //   AL, AR     the hall's left and right walls from the center line
  //   ZL, ZR     depth where each wall ends at the near room, whose facing walls stand there
  //   ZS         the sign's depth, on the wall just past the doorway
  var HF = 0.296, HC = 0.11, AL = 0.169, AR = 0.169, ZF = 1, ZL = 0.14, ZR = 0.14;
  var ZS = 1.12, ZMIN = 0.14, XW = 0.8;
  // The right wall's dark door recess
  var DOOR0 = 0.62, DOOR1 = 0.95, DOORTOP = 0.1;
  // How far below the ceiling line the ceiling's light and shade take to die away over the doorway's beam
  var BEAM = 0.09;
  // How strongly the sign lights a surface: 1 - exp(-KL * irradiance)
  var KL = 0.22;
  var reach = null, tint = null, mx = null;

  // Irradiance at a point from the sign, for a surface whose normal faces the hall: h is the point's distance
  // from the sign along that normal, dd the squared distance
  function lightAlpha(h, dd) { return 1 - Math.exp(-KL * h / (dd * Math.sqrt(dd))); }

  // The floor's (dir 1) or ceiling's (dir -1) share of the reach map, a row of pixels at a time: each row is one
  // depth. Inside the hall a row is as wide as the hall there; nearer than a wall's end it runs out to that side
  // of the view, but only where the sign can be seen from through the hall's mouth
  function plane(h, dir) {
    var stepPx = 2;
    for (var y = cy + dir * h / ZF * U; dir > 0 ? y < H : y > -stepPx; y += dir * stepPx) {
      var z0 = h * U / Math.max(1, Math.abs(y - cy));
      if (h * U / (Math.abs(y - cy) + stepPx) < ZMIN) break;
      if (z0 > ZF) continue;
      var xl = z0 > ZL ? cx - AL / z0 * U : 0, xr = z0 > ZR ? cx + AR / z0 * U : W;
      var X0 = Math.max(-XW, (xl - cx) / U * z0), X1 = Math.min(XW, (xr - cx) / U * z0);
      if (z0 < ZL) X0 = Math.max(X0, -AL * (ZS - z0) / (ZS - ZL));
      if (z0 < ZR) X1 = Math.min(X1, AR * (ZS - z0) / (ZS - ZR));
      if (X1 <= X0) continue;
      var n = 12, seg = (X1 - X0) / n, dz = ZS - z0, yy = dir > 0 ? y : y - stepPx;
      for (var i = 0; i < n; i++) {
        var xm = X0 + seg * (i + 0.5), al = lightAlpha(h, xm * xm + h * h + dz * dz);
        if (al < 0.012) continue;
        mx.globalAlpha = al; mx.fillRect(cx + (X0 + seg * i) / z0 * U, yy, seg / z0 * U + 0.5, stepPx + 0.6);
      }
    }
  }

  // A side wall's share, a column of pixels at a time. The right wall's door recess is out of the light
  function wall(side, a, zn) {
    var stepPx = 2;
    for (var xn = a / zn * U; xn > a * U; xn -= stepPx) {
      var z0 = a * U / xn, dx = side < 0 ? cx - xn : cx + xn - stepPx, top = cy - HC / z0 * U, hh = (HC + HF) / z0 * U;
      var door = side > 0 && z0 > DOOR0 && z0 < DOOR1, n = 6, dz = ZS - z0;
      for (var i = 0; i < n; i++) {
        var ym = -HC + (HC + HF) * (i + 0.5) / n;
        if (door && ym > -DOORTOP) continue;
        var al = lightAlpha(a, a * a + ym * ym + dz * dz);
        if (al < 0.012) continue;
        mx.globalAlpha = al; mx.fillRect(dx, top + hh * i / n, stepPx + 0.6, hh / n + 0.5);
      }
    }
  }

  // The film shows at its own place, as itself. Around it the hall carries on: the same frame drawn larger
  // about its vanishing point, where lines that run to that point stay on themselves and upright code stays
  // upright, so the larger copies carry the floor, the ceiling, and the near walls on past the picture's
  // edges, nearer and coarser, as they would be. The picture's top and bottom edges fade into them. The
  // copies are coarse, so they are drawn at half size and every other frame
  var HALF = 0.5;
  function draw() {
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    if (!ready && !playing) return;
    var k = U / FH;
    var put = function (from, m, alpha) {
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

  // The sign's light is a layer over the hall that brightens what is under it, so the code in its reach
  // shows stronger and black stays black. It is still; its strength follows the flicker
  function light() {
    gl.globalCompositeOperation = "source-over"; gl.globalAlpha = 1;
    gl.fillStyle = "#000"; gl.fillRect(0, 0, W, H);
    gl.globalAlpha = 0.3; gl.drawImage(reach, 0, 0, W, H);
    gl.globalAlpha = 0.45; gl.globalCompositeOperation = "lighter"; gl.drawImage(tint, 0, 0, W, H);
    gl.globalAlpha = 1;
    gl.globalCompositeOperation = "source-over";
  }

  // Where the sign's light reaches, worked out once per size. Every surface that can see the sign gets the
  // light that falls on it there: brightest on the wall behind it and on the doorway's threshold, then
  // fading down the hall's floor, walls, and ceiling, with a wedge of the near room's floor lit through the
  // hall's mouth. The facing walls have their backs to the sign and get none. The tint is the same map in the
  // sign's green, plus the sign's reflection in the floor
  function reachMap() {
    var P = function (v) { return v * U; };
    reach = reach || document.createElement("canvas"); tint = tint || document.createElement("canvas");
    reach.width = tint.width = Math.ceil(W); reach.height = tint.height = Math.ceil(H);
    mx = reach.getContext("2d");
    mx.fillStyle = "#fff";
    var dl = cx - P(AL), dr = cx + P(AR), dt = cy - P(HC), db = cy + P(HF);
    plane(HF, 1);
    plane(HC, -1);
    wall(-1, AL, ZL);
    wall(1, AR, ZR);
    // What shows through the doorway is the wall the sign hangs on, a little behind it: brightest around
    // the sign, falling off toward the doorway's corners. It runs up to the ceiling line, lintel included,
    // so no unlit strip is left between the ceiling's light and the doorway's
    var wallGlow = function (c, color) {
      var gr = c.createRadialGradient(cx, cy, 0, cx, cy, P(0.34)), dz = 0.12;
      for (var i = 0; i <= 12; i++) {
        var r = 0.34 * i / 12, al = 1 - Math.exp(-0.04 * dz / Math.pow(r * r + dz * dz, 1.5));
        gr.addColorStop(i / 12, "rgba(" + color + "," + al.toFixed(3) + ")");
      }
      c.fillStyle = gr; c.fillRect(dl, dt, dr - dl, db - dt);
    };
    mx.globalAlpha = 1; wallGlow(mx, "255,255,255");
    // The ceiling's light meets the doorway's along the beam over the door. It carries on down the beam and
    // dies away there, so the two meet without a line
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
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight; cx = W / 2; cy = H / 2;
    U = s / SIGN;
    cv.width = Math.round(W * dpr * HALF); cv.height = Math.round(H * dpr * HALF);
    g.setTransform(dpr * HALF, 0, 0, dpr * HALF, 0, 0);
    // The film's place: its vanishing point at the center of the view
    if (film) {
      var k = U / FH;
      film.style.left = (cx - VX * k) + "px"; film.style.top = (cy - VY * k) + "px";
      film.style.width = FW * k + "px"; film.style.height = FH * k + "px";
    }
    if (gl) { lightCv.width = Math.round(W * dpr); lightCv.height = Math.round(H * dpr); gl.setTransform(dpr, 0, 0, dpr, 0, 0); reachMap(); light(); }
    draw();
  }

  var last = -1, frame = 0;
  // The hall around the film is redrawn at every other frame of it
  var STEP = 2 / 24;
  function loop() {
    frame = requestAnimationFrame(loop);
    var t = film.currentTime;
    if (t >= last && t - last < STEP) return;
    last = t;
    draw();
  }

  if (g) {
    raw = document.createElement("canvas"); raw.width = FW / 2; raw.height = FH / 2; rawX = raw.getContext("2d");
    cell = document.createElement("canvas"); cell.width = raw.width; cell.height = raw.height;
    cellX = cell.getContext("2d");
    cell.fade = cellX.createLinearGradient(0, 0, 0, cell.height);
    cell.fade.addColorStop(0, "rgba(0,0,0,0)"); cell.fade.addColorStop(0.12, "#000"); cell.fade.addColorStop(0.88, "#000"); cell.fade.addColorStop(1, "rgba(0,0,0,0)");
    still.onload = function () { ready = true; draw(); };
    still.src = "/standby/hall.webp";
    if (film && !reduce) {
      // Phones take the smaller film
      film.src = coarse ? "/standby/hall-s.mp4" : "/standby/hall.mp4";
      film.addEventListener("playing", function () { if (!playing) { playing = true; frame = requestAnimationFrame(loop); } });
      // A device that will not start a video by itself (an iPhone saving power) starts it at the first touch
      var start = function () {
        var p = film.play();
        if (p && p.catch) p.catch(function () {
          var again = function () { document.removeEventListener("pointerdown", again); document.removeEventListener("keydown", again); start(); };
          document.addEventListener("pointerdown", again); document.addEventListener("keydown", again);
        });
      };
      start();
    }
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
    else if (!frame && g) frame = requestAnimationFrame(loop);
  });
  start();
})();
