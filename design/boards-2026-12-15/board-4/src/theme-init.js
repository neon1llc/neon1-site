// board-4/src/theme-init.js - Sets the look before first paint: ?style= and ?mode= win, then the saved choice, then Sentinel light.
(() => {
  const root = document.documentElement, q = new URLSearchParams(location.search);
  let style = q.get("style"), mode = q.get("mode");
  try {
    style = style || localStorage.getItem("neon1.style");
    mode = mode || localStorage.getItem("neon1.mode");
  } catch { /* storage blocked: defaults below */ }
  root.dataset.style = style === "matrix" ? "matrix" : "sentinel";
  root.dataset.mode = mode === "dark" ? "dark" : "light";
  if (q.get("motion") === "off") root.dataset.motion = "off";
  root.classList.add("js");
})();
