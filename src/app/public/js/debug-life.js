/* TEMPORARY lifecycle debug overlay. Does nothing unless the address has ?debug=life. Remove by reverting the commit that added it. */
(function () {
  if (!/[?&]debug=life(&|$)/.test(location.search)) return;
  var KEY = "n1-life-log", cur = [], t0 = performance.now();
  var prev = [];
  try { prev = JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch (e) {}
  var counts = {};
  var el = document.createElement("div");
  el.style.cssText = "position:fixed;left:4px;right:4px;top:56px;z-index:2147483647;pointer-events:none;font:9px/1.25 ui-monospace,Menlo,monospace;color:#0f0;background:rgba(0,0,0,.72);padding:3px 5px;white-space:pre-wrap;max-height:46vh;overflow:hidden;border-radius:3px";
  var lastY = -1, lastLog = 0;
  function stamp() { return ((performance.now() - t0) / 1000).toFixed(2); }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(cur.slice(-40))); } catch (e) {} }
  function draw() {
    var nav = performance.getEntriesByType("navigation")[0];
    var head = "nav:" + (nav ? nav.type : "?") + " y:" + Math.round(scrollY) + " ih:" + innerHeight + " vv:" + (visualViewport ? Math.round(visualViewport.height) : "-") + " | " + Object.keys(counts).map(function (k) { return k + "=" + counts[k]; }).join(" ");
    var lines = cur.slice(-14).map(function (l) { return l; });
    var p = prev.slice(-8).map(function (l) { return "prev load " + l; });
    el.textContent = head + "\n" + lines.join("\n") + (p.length ? "\n" + p.join("\n") : "");
    if (!el.parentNode && document.body) document.body.appendChild(el);
  }
  function log(m, force) { var n = performance.now(); cur.push(stamp() + " " + m); if (cur.length > 60) cur.shift(); save(); draw(); }
  window.__lifeTick = function (k) { counts[k] = (counts[k] || 0) + 1; log(k + " #" + counts[k]); };
  var nav0 = performance.getEntriesByType("navigation")[0];
  log("load nav=" + (nav0 ? nav0.type : "?") + " y=" + Math.round(scrollY) + " vis=" + document.visibilityState);
  addEventListener("pageshow", function (e) { log("pageshow persisted=" + e.persisted); });
  addEventListener("pagehide", function (e) { log("pagehide persisted=" + e.persisted); });
  document.addEventListener("visibilitychange", function () { log("visibility " + document.visibilityState); });
  addEventListener("resize", function () { log("resize ih=" + innerHeight + " iw=" + innerWidth + " vv=" + (visualViewport ? Math.round(visualViewport.height) : "-")); });
  if (visualViewport) visualViewport.addEventListener("resize", function () { log("vv resize " + Math.round(visualViewport.height)); });
  addEventListener("scrollend", function () { log("scrollend y=" + Math.round(scrollY)); });
  addEventListener("scroll", function () { var n = performance.now(); if (n - lastLog > 250) { lastLog = n; log("scroll y=" + Math.round(scrollY)); } }, { passive: true });
  var st = window.scrollTo;
  window.scrollTo = function () { counts.scrollTo = (counts.scrollTo || 0) + 1; var a = arguments[0]; var y = typeof a === "object" && a ? a.top : arguments[1]; if (y === 0 || y < 2) log("scrollTo(" + y + ") steer"); return st.apply(this, arguments); };
  setInterval(function () { if (Math.abs(scrollY - lastY) > 0.5) { lastY = scrollY; } draw(); }, 250);
  document.addEventListener("DOMContentLoaded", draw);
})();
