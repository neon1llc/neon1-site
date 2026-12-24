// What the editor looks like at each frame, kept for the test to read, and a way for the test to ask the page things
(() => {
  const box = (e) => { if (!e || getComputedStyle(e).visibility === "hidden") return null; const r = e.getBoundingClientRect(); return r.width || r.height ? [r.left, r.top, r.right, r.bottom].map((n) => Math.round(n * 10) / 10) : null; };
  const caret = () => {
    const s = getSelection(), a = document.activeElement;
    if (!s.rangeCount || !a?.closest?.(".kc-sheet") || !a.isContentEditable) return null;
    const g = s.getRangeAt(0), r = [...g.getClientRects()].at(-1);
    if (r?.height) return [r.left, r.top, r.right, r.bottom].map(Math.round);
    const n = g.startContainer.nodeType === 1 ? g.startContainer.childNodes[g.startOffset] ?? g.startContainer : g.startContainer.parentElement;
    return box(n.nodeType === 1 ? n : n.parentElement);
  };
  const state = () => {
    const v = visualViewport, q = (s) => document.querySelector(s), m = q(".kc-menu:not([hidden])"), b = q(".kc-tool[aria-expanded=true]");
    return { inner: [innerWidth, innerHeight], root: document.documentElement.clientHeight, vv: [v.offsetLeft, v.offsetTop, v.width, v.height, v.scale].map((n) => Math.round(n * 100) / 100), dock: box(q(".kc-dock")), lifted: !!q(".kc-dock.is-lifted"), menu: box(m), from: box(b), name: b?.title, stage: box(q(".kc-stage")), fit: +(q(".kc-sheet")?.style.getPropertyValue("--fit") || 1), sheet: box(q(".kc-sheet")), caret: caret(), writing: !!document.activeElement?.closest?.(".kc-editing"), y: Math.round(scrollY), bar: q(".kc-toc-fold")?.classList.contains("docked") ? q(".kc-toc-fold summary span").textContent : null };
  };
  let frames = [], last = "", touch = null;
  addEventListener("touchstart", (e) => { touch = [...e.touches].map((t) => [Math.round(t.clientX), Math.round(t.clientY)]); }, { capture: true, passive: true });
  const tick = () => { try { const s = state(), k = JSON.stringify(s); if (k !== last) { last = k; frames.push({ t: Math.round(performance.now()), ...s }); if (frames.length > 900) frames.shift(); } } catch (e) { frames.push({ error: String(e) }); } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  window.__p = { state, box, touch: () => touch, take: () => { const f = frames; frames = []; last = ""; return f; } };
  const errors = [];
  addEventListener("error", (e) => errors.push(e.message));
  window.__p.errors = errors;
  // Whether the page itself stood still: the longest waits between two looks a tenth of a second apart
  let beat = performance.now(); const stalls = [];
  setInterval(() => { const n = performance.now(); if (n - beat > 500) stalls.push([Math.round(n), Math.round(n - beat)]); beat = n; }, 100);
  window.__p.stalls = stalls;
  let done = null;
  (async function listen() {
    for (;;) {
      try {
        const { id, js } = await (await fetch("/__next")).json();
        if (!id) continue;
        // (asked twice, it answers with what it found the first time)
        let out;
        if (done?.id === id) { await fetch("/__done", { method: "POST", body: JSON.stringify(done) }); continue; }
        try { out = await new Function("p", `return (async () => { ${js} })()`)(window.__p); } catch (e) { out = { error: String(e) }; }
        await fetch("/__done", { method: "POST", body: JSON.stringify(done = { id, out: out ?? null }) });
      } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
  })();
})();
