// Theme-only relay for the paired admin and website origins. It carries no identity or business data.
(() => {
  const pairs = {
    "dev.neon1.tech": "https://admin-dev.neon1.tech",
    "neon1.tech": "https://admin.neon1.tech",
  };
  const adminOrigin = pairs[location.hostname];
  const KEYS = ["neon1.style", "neon1.mode", "neon1.theme.shared", "neon1.theme.revision.v1"];
  const validTheme = (theme) => theme && typeof theme === "object" &&
    ["matrix", "sentinel"].includes(theme.style) && ["light", "dark"].includes(theme.mode) &&
    theme.revision && Number.isSafeInteger(theme.revision.counter) && theme.revision.counter >= 0 &&
    ["site", "admin"].includes(theme.revision.source);
  const compare = (a, b) => a.counter !== b.counter ? a.counter - b.counter : a.source === b.source ? 0 : a.source === "site" ? 1 : -1;
  const read = () => {
    try {
      if (localStorage.getItem("neon1.theme.shared") !== "1") return null;
      const style = localStorage.getItem("neon1.style");
      const mode = localStorage.getItem("neon1.mode");
      const revision = JSON.parse(localStorage.getItem("neon1.theme.revision.v1") || "null");
      const theme = { style: ["matrix", "sentinel"].includes(style) ? style : "sentinel", mode: mode === "dark" ? "dark" : "light", revision };
      return validTheme(theme) ? theme : null;
    } catch { return null; }
  };
  const send = (type, theme, target = adminOrigin) => parent.postMessage({ version: 1, type, ...(theme ? { theme } : {}) }, target);
  if (!adminOrigin || parent === window) return;
  send("neon1:theme:ready");
  addEventListener("message", (event) => {
    if (event.origin !== adminOrigin || event.source !== parent || !event.data || event.data.version !== 1) return;
    if (event.data.type === "neon1:theme:get") {
      const theme = read();
      send(theme ? "neon1:theme:value" : "neon1:theme:none", theme, event.origin);
      return;
    }
    if (event.data.type !== "neon1:theme:set" || !validTheme(event.data.theme)) return;
    try {
      const current = read();
      if (current && compare(current.revision, event.data.theme.revision) > 0) {
        send("neon1:theme:value", current, event.origin);
        return;
      }
      localStorage.setItem("neon1.style", event.data.theme.style);
      localStorage.setItem("neon1.mode", event.data.theme.mode);
      localStorage.setItem("neon1.theme.revision.v1", JSON.stringify(event.data.theme.revision));
      localStorage.setItem("neon1.theme.shared", "1");
      send("neon1:theme:value", event.data.theme, event.origin);
    } catch { send("neon1:theme:unavailable", null, event.origin); }
  });
  addEventListener("storage", (event) => {
    if (event.key === null || KEYS.includes(event.key)) {
      const theme = read();
      if (theme) send("neon1:theme:value", theme);
    }
  });
})();
