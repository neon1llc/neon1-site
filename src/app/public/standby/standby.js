// standby/standby.js - Flickers the eighth tube like a failing neon tube: long steady stretches,
// then a burst of fast on/off flutters, sometimes a dark spell and a stumbling restrike. Its light
// on the wall follows it, and the wall around the steady tubes shifts a little with it.
// Reduced motion keeps the dim, steady tube from standby.css.

(function () {
  var tube = document.getElementById("flick-on");
  var spot = document.getElementById("wall-flick");
  var pool = document.getElementById("wall-steady");
  if (!tube || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;

  var timer = 0;
  var rand = function (a, b) { return a + Math.random() * (b - a); };

  // One brightness for the tube, its pool of light, and the glow it lends the rest
  function level(v) {
    tube.style.opacity = v;
    spot.style.opacity = v * 0.9;
    pool.style.opacity = 0.9 + 0.1 * v;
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
