// src/app/public/js/search.js - The search box on the Knowledge Center and the blog (scripts/page-shell.mjs, searchBox). The finding is in
// js/search-core.js, fetched with the page's search-index.json when someone first reaches for the box. Everything happens in the browser:
// nothing typed is sent, and the address keeps it after the #, which a browser never sends either. Without JavaScript the box isn't shown
// and the page lists everything.

const box = document.querySelector(".kc-search");
const input = document.getElementById("kc-q");
const status = document.getElementById("kc-results");
const found = document.getElementById("kc-found");
const none = document.getElementById("kc-none");
const browse = box && document.getElementById(box.dataset.browse);

if (box && input && status && found && none && browse) {
  const STEP = 10; // results shown at once; a button shows the next ones
  let core = null;

  // Each index is fetched once. A failed fetch (offline for a moment) isn't kept, so the next keystroke tries again
  const loading = new Map();
  const load = (url) => {
    if (!loading.has(url)) {
      const index = fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
      const ready = Promise.all([import("/js/search-core.js"), index]).then(([module, data]) => { core = module; return core.prepare(data); });
      ready.catch(() => loading.delete(url));
      // The bar's loading line follows a search's first read (js/frame.js)
      window.n1Load?.hold(ready);
      loading.set(url, ready);
    }
    return loading.get(url);
  };

  // ---- Drawing the results ----
  // Text goes in as text nodes, so nothing from the index is ever read as HTML
  const make = (tag, className, ...children) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.append(...children.filter((c) => c || c === 0));
    return el;
  };
  const link = (url, ...children) => { const a = make("a", "", ...children); a.href = url; return a; };
  // Opens at the matching line where the browser can, and at its heading everywhere else
  const addressOf = ({ url, text }) => (text && "fragmentDirective" in document && !url.startsWith("/#") ? core.toText(url, text) : url);
  const words = (parts) => parts.map((p) => (p.hit ? make("mark", "", p.text) : p.text));

  // The line above, the matching line, and the line below
  const passage = (tag, place) => {
    const line = (className, parts) => parts.length > 0 && make("span", className, ...words(parts));
    return place.match.length > 0 && make(tag, "kc-pass", line("kc-near", place.before), line("", place.match), line("kc-near", place.after));
  };

  function resultItem(r, level) {
    const [best, ...others] = r.places;
    const where = make("p", "kc-find-where", ...[r.on, r.shelf, best.section ? words(best.heading) : r.type !== "Post" && r.type].filter(Boolean).map((t) => make("span", "", ...[t].flat())), r.draft && make("span", "kc-find-draft", "Draft"));
    if (r.missing.length) where.append(make("span", "", `Without ${r.missing.map((w) => `"${w}"`).join(", ")}`));
    const item = make("li", "kc-find", make(`h${level + 1}`, "", link(addressOf(best), ...words(r.titled))), where, passage("p", best));
    if (others.length) {
      const places = make("details", "n1-fold n1-more kc-places", make("summary", "", `${others.length} more ${others.length === 1 ? "place" : "places"} on this page`));
      places.append(make("ul", "", ...others.map((p) => make("li", "", link(addressOf(p), make("b", "", ...(p.section ? words(p.heading) : [r.title])), passage("span", p))))));
      item.append(places);
    }
    return item;
  }

  // Results in three groups, each best first: pages about the search, pages that only mention it, and pages with some of its words
  const GROUPS = [["strong", "Best matches"], ["partial", "Also mentioned in"], ["weak", "Some of your words"]];
  function draw(into, results, level = 2, limit = STEP) {
    const shown = results.slice(0, limit);
    const groups = (rs) => GROUPS.map(([key, label]) => [label, rs.filter((r) => r.strength === key)]).filter(([, of]) => of.length)
      .map(([label, of]) => make("div", "kc-rgroup", make(`h${level}`, "kc-rgroup-title", label), make("ol", "kc-finds", ...of.map((r) => resultItem(r, level)))));
    into.replaceChildren(...groups(shown));
    const more = make("button", "kc-more");
    more.type = "button";
    // The button says how many come next, and goes once none are left
    const next = () => { const left = results.length - limit; if (left > 0) { more.textContent = `Show ${Math.min(left, STEP)} more`; if (!more.isConnected) into.append(more); } else more.remove(); };
    more.addEventListener("click", () => {
      const from = limit;
      limit += STEP;
      // The new ones join the end of their group; what is already read stays as it is
      for (const g of groups(results.slice(from, limit))) {
        const same = [...into.querySelectorAll(".kc-rgroup")].find((o) => o.firstChild.textContent === g.firstChild.textContent);
        if (same) same.lastChild.append(...g.lastChild.children); else more.before(g);
      }
      [...into.querySelectorAll(".kc-find")][from]?.querySelector("a")?.focus(); // the first new one, so the keyboard keeps its place
      next();
    });
    next();
  }

  // ---- Searching ----
  const here = make("div", "kc-here"), there = make("div", "kc-other");
  found.append(here, there);
  let token = 0, both = false, saying = 0;
  // Said once the typing pauses, so a screen reader isn't interrupted by every letter
  const say = (text) => { clearTimeout(saying); if (!text) status.textContent = ""; else saying = setTimeout(() => { status.textContent = text; }, 250); };

  const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const NOUN = box.dataset.browse === "bl-browse" ? "post" : "page";
  function summary(res, q) {
    const n = res.total;
    if (!n) return `No ${NOUN}s match "${q}"`;
    const read = res.read.length ? `Nothing says ${res.read.map((r) => `"${r.from}"`).join(" or ")}. Showing ${res.read.map((r) => `"${r.to}"`).join(" and ")}. ` : "";
    const phrase = res.unquoted ? `No ${NOUN} has that exact phrase. ` : "";
    if (res.relaxed) return `${read}${phrase}No ${NOUN} has all your words. ${count(n, NOUN)} ${n === 1 ? "has" : "have"} some of them.`;
    return `${read}${phrase}${count(n, NOUN)}`;
  }

  // A search is counted once, when the typing has settled or a result is pressed: how many pages matched, never the words
  let counted = "", unsent = null, settling = 0;
  function tally(q, matches) {
    clearTimeout(settling);
    unsent = q === counted ? null : () => {
      clearTimeout(settling);
      counted = q;
      unsent = null;
      document.dispatchEvent(new CustomEvent("n1:searched", { detail: { found: matches } }));
    };
    if (unsent) settling = setTimeout(unsent, 1500);
  }
  found.addEventListener("click", () => unsent?.(), true);
  addEventListener("pagehide", () => unsent?.());

  // Searches the box's words and shows the results; a newer keystroke's run wins (token)
  async function run({ keepAddress = false } = {}) {
    const q = input.value.trim(), mine = ++token;
    if (!q) { if (!keepAddress) remember(""); return close(); } // Backspace to empty, the native clear, and Escape all end the same
    let index;
    try { index = await load(box.dataset.index); } catch {
      if (mine === token) { close(); say("Search couldn't load. The full list below still works."); }
      return;
    }
    if (mine !== token) return;
    const res = core.search(index, q);
    draw(here, res.results);
    browse.hidden = true;
    found.hidden = false;
    // When no page holds every word, the suggestions show too, above the pages with only some of the words
    none.hidden = res.results.length > 0;
    say(summary(res, q));
    tally(q, res.total);
    remember(q);
    await other(q, mine);
  }

  // The other index (the blog's from the Knowledge Center, and the other way round): a button at the end, then its results under their own
  // heading for as long as this page is open
  async function other(q, mine) {
    const { other: url, otherName: name } = box.dataset;
    if (!both) {
      if (there.firstChild) return;
      const ask = make("button", "kc-more", `Search ${name} too`);
      ask.type = "button";
      ask.addEventListener("click", async () => {
        both = true;
        await other(input.value.trim(), token);
        const heading = there.querySelector("h2");
        if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      });
      return there.replaceChildren(ask);
    }
    const title = make("h2", "", `From ${name}`);
    let res;
    try { res = core.search(await load(url), q); } catch { if (mine === token) there.replaceChildren(title, make("p", "", "That search couldn't load.")); return; }
    if (mine !== token) return;
    const list = make("div");
    draw(list, res.results, 3);
    there.replaceChildren(title, res.results.length ? list : make("p", "", "Nothing there either."));
  }

  // The full list again
  function close() { say(""); clearTimeout(settling); unsent = null; found.hidden = none.hidden = true; browse.hidden = false; }

  // ---- The address ----
  // The search rides after the #, so a reload, Back, or a shared link finds it again and no server ever sees it. An older ?q= address is moved
  // there. The entry keeps its state, which holds its scroll spot (js/scroll-memory.js)
  const asked = () => (location.hash.startsWith("#q=") ? new URLSearchParams(location.hash.slice(1)).get("q") : null);
  function remember(q) {
    try {
      const url = new URL(location.href);
      url.searchParams.delete("q");
      if (q) url.hash = new URLSearchParams({ q }).toString(); else if (asked() !== null) url.hash = "";
      const to = url.href.replace(/#$/, "");
      if (to !== location.href) history.replaceState(history.state, "", to);
    } catch { /* the address bar is a convenience only */ }
  }
  addEventListener("hashchange", () => {
    const q = asked();
    if (q !== null) { if (q !== input.value.trim()) { input.value = q; run(); } return; }
    if (!input.value) return;
    // A link to a section of the page (from the menu) puts the list back and goes there
    input.value = "";
    run({ keepAddress: true });
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  });

  // ---- Keys and presses ----
  input.addEventListener("input", () => run());
  input.addEventListener("focus", () => { load(box.dataset.index).catch(() => {}); }, { once: true });
  // Enter steps onto the first result, which also puts a phone's keyboard away; Enter again opens it
  box.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = input.value;
    await run();
    if (input.value === q && document.activeElement === input && !found.hidden) found.querySelector(".kc-find a")?.focus();
  });
  for (const b of none.querySelectorAll("[data-term]")) b.addEventListener("click", () => { input.value = b.dataset.term; input.focus(); run(); });

  // From the box, the arrow keys step through the results, and Escape clears the search
  addEventListener("keydown", (e) => {
    // Ctrl+K (Cmd+K on a Mac) jumps to the search box. A bare "/" did, but a single-character shortcut
    // catches speech input and other character keys (WCAG 2.1.4, AS-05); Tab still reaches the box
    if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) { e.preventDefault(); input.focus(); input.select(); return; }
    if (e.key === "Escape" && document.activeElement === input && input.value) { input.value = ""; run(); return; }
    if (found.hidden || (e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.altKey || e.ctrlKey || e.metaKey) return;
    const links = [...found.querySelectorAll(".kc-find :is(h3, h4) a")], at = links.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && links.length && (document.activeElement === input || at !== -1)) {
      e.preventDefault();
      links[Math.min(at + 1, links.length - 1)].focus();
    } else if (e.key === "ArrowUp" && at !== -1) {
      e.preventDefault();
      (at === 0 ? input : links[at - 1]).focus();
    }
  });

  // An address that carries a search opens with it filled in
  const q = asked() ?? new URLSearchParams(location.search).get("q");
  if (q) { input.value = q; run(); }
}
