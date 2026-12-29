// src/app/public/js/doors.js - "Which doors are open?" on the security baseline guide (/knowledge/guides/security-baseline/).
// The corpus writes the section as one small table per attack: what happens, and the step that shuts that door. This script
// turns those tables into doors a reader shuts by pressing the ones their office already keeps shut. One step can shut doors in
// several attacks, so every attack's count moves together. The steps' names and guides come from the page's own ten-step table.
// Without scripts, and on paper, the tables stay as written.
//
// The answers say where an office is weak, so nothing is stored or sent: they ride on this tab's history entry, which brings
// them back on reload, Back, and Forward and ends with the tab. data-private keeps the whole part out of session recordings
// and click records.

const heading = document.getElementById("which-doors-are-open");

const make = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
};
const text = (el) => el.textContent.trim().replace(/\s+/g, " ");
const stepIn = (words) => Number(/^Step (\d+)/.exec(words)?.[1]);

// The ten steps, by number: what to do, and the cell that says how
function readSteps() {
  const table = [...document.querySelectorAll(".kc-text table")].find((t) => t.querySelectorAll("th").length === 4);
  return new Map([...(table?.querySelectorAll("tbody tr") ?? [])].map(({ cells }) =>
    [Number(text(cells[0])), { name: text(cells[1]), why: text(cells[2]), how: cells[3] }]));
}

// Each attack: its heading, and its doors in order. source is what the doors replace on the screen
function readAttacks() {
  const attacks = [], source = [];
  for (let el = heading.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) {
    if (el.tagName === "H3") attacks.push({ name: text(el), id: el.id, doors: [] });
    if (!attacks.length) continue;
    source.push(el);
    for (const { cells } of el.querySelectorAll("tbody tr")) attacks.at(-1).doors.push({ happens: text(cells[0]), shuts: text(cells[1]), step: stepIn(text(cells[1])) });
  }
  return { attacks, source };
}

function start() {
  const steps = readSteps();
  const { attacks, source } = readAttacks();
  // A table this script can't read is left as it is
  if (!steps.size || !attacks.length || attacks.some((a) => !a.doors.length || a.doors.some((d) => !steps.has(d.step)))) return;

  const shut = new Set((history.state?.doors ?? []).filter((n) => steps.has(n)));
  const save = () => history.replaceState({ ...history.state, doors: [...shut] }, "");

  const status = make("p", { className: "kc-sr", role: "status" });
  const tabs = make("div", { className: "doors-tabs", role: "tablist" });
  tabs.setAttribute("aria-labelledby", heading.id);
  const next = make("div", { className: "doors-next" });
  const copy = make("button", { type: "button", className: "btn btn-outline" });
  const clear = make("button", { type: "button", className: "btn btn-outline", textContent: "Start over" });

  // The headings' addresses move to the tabs, so a link to one attack opens it
  for (const el of source) el.removeAttribute("id");
  const parts = attacks.map((attack, i) => {
    const count = make("span", { className: "doors-count" });
    const tab = make("button", { type: "button", id: attack.id, role: "tab" }, make("span", { textContent: attack.name }), count);
    const doors = attack.doors.map((door) => {
      const state = make("span", { className: "doors-state" });
      const button = make("button", { type: "button", className: "door" },
        make("span", { className: "door-way", ariaHidden: "true" }, make("span", { className: "door-leaf" })),
        make("span", { className: "door-words" }, state, make("span", { className: "door-happens", textContent: door.happens }), make("span", { className: "door-shuts", textContent: door.shuts })));
      button.addEventListener("click", () => {
        shut.has(door.step) ? shut.delete(door.step) : shut.add(door.step);
        save();
        draw();
        say(i);
      });
      return { ...door, button, state };
    });
    const panel = make("div", { id: `${attack.id}-doors`, className: "doors-row", role: "tabpanel" }, ...doors.map((d) => d.button));
    panel.setAttribute("aria-labelledby", attack.id);
    tab.setAttribute("aria-controls", panel.id);
    tab.addEventListener("click", () => show(i));
    return { tab, count, panel, doors };
  });

  const shutIn = (part) => part.doors.filter((d) => shut.has(d.step)).length;
  const say = (i) => { status.textContent = `${attacks[i].name}: ${shutIn(parts[i])} of ${parts[i].doors.length} doors shut`; };

  function show(i) {
    parts.forEach(({ tab, panel }, at) => {
      tab.setAttribute("aria-selected", String(at === i));
      tab.tabIndex = at === i ? 0 : -1;
      panel.hidden = at !== i;
    });
  }

  function draw() {
    for (const part of parts) {
      part.count.textContent = `${shutIn(part)} of ${part.doors.length} shut`;
      for (const { step, button, state } of part.doors) {
        button.setAttribute("aria-pressed", String(shut.has(step)));
        state.textContent = shut.has(step) ? "Shut" : "Open";
      }
    }
    const left = [...steps].filter(([n]) => !shut.has(n));
    next.replaceChildren(...(left.length ? nextStep(left[0]) : done()));
    copy.hidden = !left.length;
    copy.textContent = "Copy what's left";
    clear.hidden = !shut.size;
  }

  // The first step not in place, in the guide's own order
  const nextStep = ([n, step]) => [
    make("p", { className: "doors-label", textContent: "Do this next" }),
    make("p", { className: "doors-step", textContent: `${n}. ${step.name}` }),
    make("p", { className: "doors-how" }, ...[...step.how.childNodes].map((c) => c.cloneNode(true))),
  ];
  const done = () => [
    make("p", { className: "doors-label", textContent: "All ten steps are in place" }),
    make("p", { className: "doors-how" }, make("a", { href: "#check-it-monthly", textContent: "Check them monthly" })),
  ];

  // The steps left, as plain text with full addresses, for an email or a to-do list
  const listLeft = () => [
    `Security steps left to do (${location.origin}${location.pathname})`, "",
    ...[...steps].filter(([n]) => !shut.has(n)).map(([n, step]) => {
      const link = step.how.querySelector("a");
      return `${n}. ${step.name}${link ? `\n   ${link.href}` : ""}`;
    }),
  ].join("\n");

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(listLeft());
      copy.textContent = status.textContent = "Copied";
    } catch {
      copy.textContent = status.textContent = "Couldn't copy";
    }
    setTimeout(() => { copy.textContent = "Copy what's left"; }, 2000);
  });
  clear.addEventListener("click", () => {
    shut.clear();
    save();
    draw();
    status.textContent = "All doors open";
    parts.find((p) => !p.panel.hidden).tab.focus(); // the button pressed is gone
  });

  tabs.addEventListener("keydown", (e) => {
    const at = parts.findIndex((p) => p.tab === document.activeElement);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: parts.length - 1 }[e.key];
    if (at < 0 || to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const i = (to + parts.length) % parts.length;
    show(i);
    parts[i].tab.focus();
  });
  const fromAddress = () => attacks.findIndex((a) => `#${a.id}` === location.hash);
  // A link within the page starts a new history entry, which takes the answers along
  addEventListener("hashchange", () => { save(); if (fromAddress() >= 0) show(fromAddress()); });

  tabs.append(...parts.map((p) => p.tab));
  const box = make("div", { className: "doors" },
    make("p", { className: "doors-ask", textContent: "Press each door your office already keeps shut. Your answers stay in this tab." }),
    tabs, ...parts.map((p) => p.panel), next, make("div", { className: "doors-actions" }, copy, clear), status);
  box.dataset.private = "";
  show(Math.max(0, fromAddress()));
  draw();
  source[0].before(box);
  for (const el of source) el.classList.add("doors-source");
  if (fromAddress() >= 0) parts[fromAddress()].tab.scrollIntoView();
}

if (heading) start();
