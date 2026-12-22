/* docs/design/motion/demo.js - Progressive enhancement for the service motion studies. */

/* Keep a selected service available by direct choice instead of requiring a swipe */
function selectService(root, id) {
  const cards = [...root.querySelectorAll(".service-card")];
  const selected = cards.find((card) => card.id === id);
  if (!selected) return;
  const index = cards.indexOf(selected);
  root.dataset.selected = id;
  cards.forEach((card) => card.classList.toggle("is-selected", card === selected));
  root.querySelectorAll("[data-select-service]").forEach((control) => {
    const active = control.dataset.selectService === id;
    control.setAttribute("aria-selected", String(active));
    control.setAttribute("aria-current", String(active));
    if (control.matches("[role=tab]")) control.tabIndex = active ? 0 : -1;
  });
  const selectedTab = root.querySelector(`[data-select-service="${id}"][role=tab]`);
  if (selectedTab) root.querySelector(".service-list")?.setAttribute("aria-labelledby", selectedTab.id);
  root.querySelectorAll("[data-card-count]").forEach((count) => { count.textContent = `${index + 1} of ${cards.length}`; });
  if (root.dataset.pattern === "picker" || root.dataset.pattern === "tabs") {
    cards.forEach((card) => { card.hidden = card !== selected; });
  }
  if (root.dataset.pattern === "snap") {
    selected.scrollIntoView({ block: "nearest", inline: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
}

/* Add list-to-detail behavior while leaving useful source markup visible without JavaScript */
document.querySelectorAll(".demo").forEach((root) => {
  const cards = [...root.querySelectorAll(".service-card")];
  if (!cards.length) return;
  root.classList.add("enhanced");
  root.querySelector(".picker-label")?.removeAttribute("hidden");
  root.querySelector(".service-tabs")?.removeAttribute("hidden");
  root.querySelector(".choice-grid")?.removeAttribute("hidden");
  root.querySelector(".jump-list")?.removeAttribute("hidden");
  const first = cards[0];
  root.dataset.selected = first.id;
  if (root.dataset.pattern === "picker") {
    const picker = root.querySelector("select");
    picker?.addEventListener("change", () => selectService(root, picker.value));
    cards.slice(1).forEach((card) => { card.hidden = true; });
  }
  if (root.dataset.pattern === "tabs") {
    cards.slice(1).forEach((card) => { card.hidden = true; });
    root.querySelectorAll("[role=tab]").forEach((tab) => {
      tab.addEventListener("click", () => selectService(root, tab.dataset.selectService));
      tab.addEventListener("keydown", (event) => {
        const tabs = [...root.querySelectorAll("[role=tab]")];
        const index = tabs.indexOf(tab);
        const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length : -1;
        if (next < 0) return;
        event.preventDefault(); tabs[next].focus(); tabs[next].click();
      });
    });
  }
  if (root.dataset.pattern === "grid") {
    const view = root.querySelector(".detail-view");
    const heading = view?.querySelector("h2");
    const description = view?.querySelector("[data-detail-description]");
    const list = root.querySelector(".choice-grid");
    root.querySelectorAll("[data-grid-choice]").forEach((link) => link.addEventListener("click", (event) => {
      const card = document.getElementById(link.dataset.gridChoice);
      if (!card || !view || !heading || !description) return;
      event.preventDefault();
      heading.textContent = card.querySelector("h2").textContent;
      description.textContent = card.querySelector("p").textContent;
      const bullets = view.querySelector("ul");
      bullets.replaceChildren(...[...card.querySelectorAll("details li")].map((item) => item.cloneNode(true)));
      const showDetail = () => {
        list.hidden = true; view.hidden = false; root.querySelector(".service-list").hidden = true;
        root.dataset.selected = card.id; view.querySelector("button").focus();
        history.replaceState(null, "", `#${card.id}`);
      };
      if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(showDetail);
      else showDetail();
    }));
    view?.querySelector("button")?.addEventListener("click", () => {
      const showGrid = () => {
        view.hidden = true; list.hidden = false; root.querySelector(".service-list").hidden = false;
        root.querySelector(`[data-grid-choice="${root.dataset.selected}"]`)?.focus();
        history.replaceState(null, "", "#services");
      };
      if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(showGrid);
      else showGrid();
    });
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && view && !view.hidden) view.querySelector("button").click();
    });
  }
  if (root.dataset.pattern === "snap") {
    root.querySelectorAll("[data-select-service]").forEach((button) => button.addEventListener("click", () => selectService(root, button.dataset.selectService)));
  }
  const count = root.querySelector("[data-card-count]");
  if (count) count.textContent = `1 of ${cards.length}`;
});
