// scripts/dev-page/mark.js - On a preview's pages only (deploy.py adds it to them): names the preview, so a choice that
// stuck isn't mistaken for dev, and links to /__refresh, which drops it.
(() => {
  const a = document.createElement("a");
  a.href = "/__refresh";
  a.textContent = `preview ${document.currentScript.dataset.preview} · back to dev`;
  // Set on the element, since the CSP refuses style attributes and inline sheets
  Object.assign(a.style, {
    position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: "max(8px, env(safe-area-inset-bottom))", zIndex: "2147483647",
    maxWidth: "90vw", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", padding: "8px 12px", borderRadius: "999px",
    background: "#FFD54A", color: "#1A1400", font: "600 13px/1.4 system-ui, sans-serif", textDecoration: "none", boxShadow: "0 2px 8px rgb(0 0 0 / .35)",
  });
  document.body.append(a);
})();
