// standby/standby.js - Flickers the eighth tube (the rightmost) like a failing neon tube: long steady stretches,
// then a burst of fast on/off flutters, sometimes a dark spell and a stumbling restrike. Its light
// on the wall follows it, and the wall around the steady tubes shifts a little with it.
// Reduced motion keeps the dim, steady tube from standby.css.

(function () {
  // ?look=1..5 picks a variant to compare, and the keys 1 to 5 switch between them
  var look = /[?&]look=([1-5])/.exec(location.search);
  document.documentElement.setAttribute("data-look", look ? look[1] : "1");
  var scenes = { a: "ground", b: "room", c: "wall", d: "wallground", e: "wallroom", x: "none" };
  var sc = /[?&]scene=(wallground|wallroom|ground|room|wall)/.exec(location.search);
  if (sc) document.documentElement.setAttribute("data-scene", sc[1]);
  document.addEventListener("keydown", function (e) {
    if (/^[1-5]$/.test(e.key)) document.documentElement.setAttribute("data-look", e.key);
    if (scenes[e.key]) document.documentElement.setAttribute("data-scene", scenes[e.key]);
  });

  var tube = document.getElementById("flick-on");
  var spot = document.getElementById("wall-flick");
  var pool = document.getElementById("wall-steady");
  var seen = document.querySelector(".scene.flick");
  if (!tube || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;

  var timer = 0;
  var rand = function (a, b) { return a + Math.random() * (b - a); };

  // One brightness for the tube, its pool of light, and the glow it lends the rest
  function level(v) {
    tube.style.opacity = v;
    spot.style.opacity = v * 0.9;
    pool.style.opacity = 0.9 + 0.1 * v;
    if (seen) seen.style.opacity = v * 0.9;
  }

  // A quick flutter between dark and partly lit, ending lit
  function burst(done) {
    var n = 2 + Math.floor(Math.random() * 8), i = 0;
    (function step() {
      if (i++ >= n) { level(1); return done(); }
      level(i % 2 ? rand(0.03, 0.18) : rand(0.55, 1));
      timer = setTimeout(step, rand(25, 140));
    })();
  }

  // Goes dark for a spell, then strikes: two or three weak flashes before it holds
  function outage(done) {
    level(0.02);
    timer = setTimeout(function () {
      var i = 0, flashes = 2 + Math.floor(Math.random() * 2);
      (function strike() {
        if (i++ >= flashes) { level(1); return done(); }
        level(rand(0.4, 0.9));
        timer = setTimeout(function () { level(0.04); timer = setTimeout(strike, rand(60, 320)); }, rand(30, 110));
      })();
    }, rand(400, 2200));
  }

  // Holds lit, with a faint hum, then picks the next fault
  function run() {
    level(rand(0.92, 1));
    timer = setTimeout(function () {
      (Math.random() < 0.22 ? outage : burst)(run);
    }, rand(700, 4200));
  }

  // Stops while the tab is hidden
  document.addEventListener("visibilitychange", function () {
    clearTimeout(timer);
    if (!document.hidden) run();
  });
  run();
})();
