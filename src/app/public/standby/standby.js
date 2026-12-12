// standby/standby.js - Flickers the mark's last line like a failing neon tube: long steady stretches,
// then a burst of fast on/off flutters, sometimes a dark spell and a stumbling restrike.
// Reduced motion keeps the dim, steady line from standby.css.

(function () {
  var last = document.getElementById("last");
  if (!last || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;

  var timer = 0;
  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var level = function (v) { last.style.opacity = v; };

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
    level(rand(0.9, 1));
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
