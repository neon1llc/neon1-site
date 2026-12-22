// src/app/public/js/knowledge.js - The knowledge center's search. It fetches one local index file on first use and
// lists matching documents with a snippet and a link to the section. Nothing leaves the browser. Without JavaScript
// the box does nothing and the page lists every document. The box is in the page's HTML, so it is there from the first
// paint instead of appearing when this script has run.
import { prepare, search } from "./knowledge-search-core.js";

const box = document.querySelector(".kc-search");
const input = document.getElementById("kc-q");
const status = document.getElementById("kc-results");
const found = document.getElementById("kc-found");
const list = document.getElementById("kc-found-list");
const none = document.getElementById("kc-none");
const browse = document.getElementById("kc-browse");

if (box && input && status && found && list && none && browse) {
  box.hidden = false;
  // The index is fetched once, on the first focus or keystroke
  let prepared = null;
  let loading = null;
  const load = () => {
    loading ??= fetch("/knowledge/search-index.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((index) => { prepared = prepare(index); })
      // A failed fetch (offline for a moment) isn't kept: the next keystroke or Enter tries again (AS-10)
      .catch((err) => { loading = null; throw err; });
    return loading;
  };

  // Small element builder for the result list
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };

  // Marks come from text nodes, so nothing from the index is ever parsed as HTML
  function resultItem(r) {
    const item = make("li", "kc-hit");
    const link = make("a");
    link.href = r.url;
    link.append(make("span", "kc-card-title", r.title));
    // Where the match landed. No score is shown: the ranking's similarity is not a chance the page answers the
    // question, so a number such as "98%" would claim more than it knows; the groups below say how close it is
    const where = r.section ? `${r.shelf} · ${r.section}` : `${r.shelf} · ${r.type}`;
    link.append(make("span", "kc-hit-where", where));
    const p = make("span", "kc-card-summary");
    for (const part of r.snippet) {
      if (part.hit) p.append(make("mark", "", part.text));
      else p.append(document.createTextNode(part.text));
    }
    link.append(p);
    item.append(link);
    return item;
  }

  // Results in three groups, each best first: pages about the search (its words in a title or heading), pages
  // that only mention it, and, when no page holds every word, pages with some of them (search-core's strength)
  const GROUPS = [["strong", "Best matches"], ["partial", "Also mentioned in"], ["weak", "Partial matches"]];
  function groups(results) {
    return GROUPS.map(([key, label]) => [label, results.filter((r) => r.strength === key)])
      .filter(([, rs]) => rs.length)
      .map(([label, rs]) => {
        const group = make("div", "kc-rgroup");
        group.append(make("h2", "kc-rgroup-title", label));
        const ol = make("ol", "kc-hits");
        ol.append(...rs.map(resultItem));
        group.append(ol);
        return group;
      });
  }

  let token = 0;
  // Searches the box's words and shows the results; a newer keystroke's run wins (token)
  async function run() {
    const q = input.value.trim();
    const mine = ++token;
    if (!q) return clearUrl(), show(null); // Backspace to empty, the native clear, and Escape all end the same
    try { await load(); } catch {
      status.textContent = "Search couldn't load. The full list below still works.";
      return show(null, true);
    }
    if (mine !== token) return;
    show(search(prepared, q), false, q);
  }

  // Swaps the catalog for results while there is a query; the count is announced through the status region
  function show(res, failed = false, q = "") {
    const active = Boolean(res);
    browse.hidden = active;
    found.hidden = !active || !res.results.length;
    // When no page holds every word, the suggestions show too, above the pages with only some of the words
    none.hidden = !active || (res.results.length > 0 && !res.relaxed);
    list.replaceChildren(...(active ? groups(res.results) : []));
    if (!active) { if (!failed) status.textContent = ""; return; }
    const n = res.results.length;
    const docs = (k) => `${k} ${k === 1 ? "page" : "pages"}`;
    status.textContent = !n ? `No pages match "${q}"`
      : res.relaxed ? `No page has all your words. ${docs(res.total)} ${res.total === 1 ? "has" : "have"} some of them.`
      : docs(res.total);
    try {
      const url = new URL(location.href);
      url.searchParams.set("q", q);
      history.replaceState(null, "", url);
    } catch { /* the address bar is a convenience only */ }
  }

  input.addEventListener("input", run);
  input.addEventListener("focus", () => { load().catch(() => {}); }, { once: true });
  // The form has no other job, so Enter just searches
  box.addEventListener("submit", (e) => { e.preventDefault(); run(); });

  // Suggested terms in the empty state run a search in place
  for (const a of none.querySelectorAll("[data-term]")) {
    a.addEventListener("click", (e) => { e.preventDefault(); input.value = a.dataset.term; input.focus(); run(); });
  }

  // Drops ?q= from the address without adding a history entry
  function clearUrl() {
    try { const url = new URL(location.href); url.searchParams.delete("q"); history.replaceState(null, "", url); } catch { /* as above */ }
  }
  // Empties the box and shows the full list again
  function clear() {
    input.value = "";
    run();
  }

  // From the box, the arrow keys step through the results, and Escape clears the search
  addEventListener("keydown", (e) => {
    // Ctrl+K (Cmd+K on a Mac) jumps to the search box. A bare "/" did, but a single-character shortcut
    // catches speech input and other character keys (WCAG 2.1.4, AS-05); Tab still reaches the box
    if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) { e.preventDefault(); input.focus(); input.select(); return; }
    if (e.key === "Escape" && document.activeElement === input && input.value) { clear(); return; }
    const links = [...list.querySelectorAll("a")];
    const at = links.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && links.length && (document.activeElement === input || at !== -1)) {
      e.preventDefault();
      links[Math.min(at + 1, links.length - 1)].focus();
    } else if (e.key === "ArrowUp" && at !== -1) {
      e.preventDefault();
      (at === 0 ? input : links[at - 1]).focus();
    }
  });

  // A ?q= link opens with the search filled in
  const q = new URLSearchParams(location.search).get("q");
  if (q) { input.value = q; run(); }
}
