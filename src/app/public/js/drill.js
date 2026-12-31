// src/app/public/js/drill.js - "Try the first hour" on the first-hour guide (/knowledge/guides/first-hour/).
// The corpus writes the section as one table per morning: when, what you see, the guide's step, and the tempting move. This
// script turns each row into a moment to answer. The tempting move costs twenty minutes on the clock, and a step of the guide
// taken too early costs nothing and is told "not yet". The end shows where the time went. No countdown and no score.
// Without scripts, and on paper, the tables stay as written. The box and its tabs are the doors' (css/doors.css).
//
// The answers say how an office would act under pressure, so nothing is stored or sent: they ride on this tab's history entry,
// which brings them back on reload, Back, and Forward and ends with the tab. data-private keeps the whole part out of session
// recordings and click records.

const heading = document.getElementById("try-the-first-hour");
const COST = 20; // minutes the tempting move takes
const QUIET = 400; // ms after the card changes in which a second tap is taken for the first

const make = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
};
const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
const text = (el) => el.textContent.trim().replace(/\s+/g, " ");
// "Call the bank. A recall works in hours." is a move and its reason
const split = (words) => {
  const at = words.indexOf(". ");
  return at < 0 ? [words, ""] : [words.slice(0, at + 1), words.slice(at + 2)];
};
const minutes = (clock) => {
  const [, h, m, half] = /^(\d+):(\d+) (AM|PM)$/.exec(clock) ?? [];
  return h === undefined ? NaN : (Number(h) % 12 + (half === "PM" ? 12 : 0)) * 60 + Number(m);
};
const clock = (min) => `${(Math.floor(min / 60) + 11) % 12 + 1}:${String(min % 60).padStart(2, "0")} ${min % 1440 < 720 ? "AM" : "PM"}`;

// The guide's steps by number, from its own list
function readSteps() {
  const items = document.querySelectorAll("#the-first-hour + ol > li");
  return new Map([...items].map((li, i) => [i + 1, text(li.querySelector("strong") ?? li)]));
}

// Each morning: its heading, and its moments in order. source is what the drill replaces on the screen
function readMornings() {
  const mornings = [], source = [];
  for (let el = heading.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) {
    if (el.tagName === "H3") mornings.push({ name: text(el), id: el.id, moments: [] });
    if (!mornings.length) continue;
    source.push(el);
    for (const { cells } of el.querySelectorAll("tbody tr")) {
      const [, n, rest] = /^Step (\d+): (.*)$/.exec(text(cells[2])) ?? [];
      const [move, why] = split(rest ?? "");
      const [tempting, cost] = split(text(cells[3]));
      mornings.at(-1).moments.push({ when: minutes(text(cells[0])), sees: text(cells[1]), step: Number(n), move, why, tempting, cost });
    }
  }
  return { mornings, source };
}

// A moment's moves: the guide's (r), the tempting one (t), and, until the last moment, the guide's own name for the
// step this morning reaches next (l). Their order turns with the moment, so the guide's move has no fixed place
function choices(morning, i, steps, turn) {
  const m = morning.moments[i], next = morning.moments[i + 1];
  const all = [{ key: "r", says: m.move }, { key: "t", says: m.tempting }, ...(next ? [{ key: "l", says: steps.get(next.step), step: next.step }] : [])];
  return all.map((_, at) => all[(at + turn) % all.length]);
}

function start() {
  const steps = readSteps();
  const { mornings, source } = readMornings();
  // A table this script can't read is left as it is
  const whole = (m) => !Number.isNaN(m.when) && steps.has(m.step) && m.move && m.tempting;
  if (!steps.size || !mornings.length || mornings.some((a) => !a.moments.length || !a.moments.every(whole))) return;

  // Per morning: the moves made at each moment, in order ("tr" is the tempting one, then the guide's), and how many
  // moments have been left behind with Next
  const blank = () => mornings.map((a) => ({ picks: a.moments.map(() => ""), at: 0 }));
  const kept = history.state?.drill;
  const fits = Array.isArray(kept) && kept.length === mornings.length && kept.every((k, i) => k.picks?.length === mornings[i].moments.length);
  const state = fits ? kept : blank();
  const shown = () => parts.findIndex((p) => !p.panel.hidden);
  const save = () => history.replaceState({ ...history.state, drill: state, drillOn: shown() }, "");

  const status = make("p", { className: "kc-sr", role: "status" });
  const tabs = make("div", { className: "doors-tabs", role: "tablist" });
  tabs.setAttribute("aria-labelledby", heading.id);

  // Minutes lost before moment i, and within it so far
  const lostBefore = (mi, i) => state[mi].picks.slice(0, i).join("").replace(/[^t]/g, "").length * COST;
  const lostAt = (mi, i) => state[mi].picks[i].replace(/[^t]/g, "").length * COST;
  const done = (mi) => state[mi].at >= mornings[mi].moments.length;

  for (const el of source) el.removeAttribute("id");
  const parts = mornings.map((morning, mi) => {
    const count = make("span", { className: "doors-count" });
    const tab = make("button", { type: "button", id: morning.id, role: "tab" }, make("span", { textContent: morning.name }), count);
    const panel = make("div", { id: `${morning.id}-drill`, className: "drill-panel", role: "tabpanel" });
    panel.setAttribute("aria-labelledby", morning.id);
    tab.setAttribute("aria-controls", panel.id);
    tab.addEventListener("click", () => { show(mi); save(); });
    return { tab, count, panel };
  });

  // The clock: a face whose hands only ever turn forward within a morning, and the time in figures beside it
  function face(min) {
    const hand = (cls, len, deg) => {
      const line = svg("line", { class: cls, x1: 24, y1: 24, x2: 24, y2: 24 - len });
      line.style.transform = `rotate(${deg}deg)`;
      return line;
    };
    const ticks = Array.from({ length: 12 }, (_, i) => svg("line", { class: "drill-tick", x1: 24, y1: 5, x2: 24, y2: i % 3 ? 7 : 9, transform: `rotate(${i * 30} 24 24)` }));
    const art = svg("svg", { viewBox: "0 0 48 48", class: "drill-face", "aria-hidden": "true" },
      svg("circle", { cx: 24, cy: 24, r: 22 }), ...ticks, hand("drill-hand-h", 10, min / 2), hand("drill-hand-m", 16, min * 6), svg("circle", { class: "drill-pin", cx: 24, cy: 24, r: 1.6 }));
    return make("div", { className: "drill-clock" }, art, make("span", { className: "drill-time", textContent: clock(min) }));
  }
  const turn = (el, min) => {
    el.querySelector(".drill-hand-h").style.transform = `rotate(${min / 2}deg)`;
    el.querySelector(".drill-hand-m").style.transform = `rotate(${min * 6}deg)`;
    el.querySelector(".drill-time").textContent = clock(min);
  };

  function show(mi) {
    parts.forEach(({ tab, panel }, at) => {
      tab.setAttribute("aria-selected", String(at === mi));
      tab.tabIndex = at === mi ? 0 : -1;
      panel.hidden = at !== mi;
    });
  }

  // A tap that lands just after the card changed was meant for what was there before
  let quietUntil = 0;
  function draw(mi, focus) {
    const morning = mornings[mi], part = parts[mi], { at } = state[mi];
    part.count.textContent = done(mi) ? "Done" : `${at} of ${morning.moments.length}`;
    // The card never gets shorter under a finger: what follows it on the page stays where it was
    part.panel.style.minHeight = focus ? `${part.panel.offsetHeight}px` : "";
    part.panel.replaceChildren(...(done(mi) ? hour(mi) : moment(mi, at)));
    if (!focus) return;
    quietUntil = performance.now() + QUIET;
    part.panel.querySelector("[tabindex='-1']")?.focus({ preventScroll: true });
    part.panel.scrollIntoView({ block: "start" });
  }

  // One moment: the clock, what you see, the moves, and what the last move led to
  function moment(mi, i) {
    const morning = mornings[mi], m = morning.moments[i], picks = state[mi].picks[i];
    const now = () => m.when + lostBefore(mi, i) + lostAt(mi, i);
    const dial = face(now());
    const said = make("div", { className: "drill-said" });
    const ask = make("p", { className: "drill-ask", textContent: "What do you do first?" });
    const next = make("button", { type: "button", className: "btn btn-primary drill-next", textContent: i + 1 < morning.moments.length ? "Next moment" : "See your first hour" });
    next.addEventListener("click", () => { state[mi].at = i + 1; save(); draw(mi, true); actions(); status.textContent = ""; });

    const tell = (c) => {
      const right = c.key === "r";
      const soon = c.key === "l";
      const label = right ? "The guide's move" : soon ? "Not yet" : `${COST} minutes gone`;
      const lead = right ? `Step ${m.step} of the guide.` : soon ? `That's step ${c.step} of the guide, and it's coming.` : "";
      const rest = right ? m.why : soon ? "Something else comes first here. No time lost." : m.cost;
      said.replaceChildren(
        make("p", { className: `doors-label${right || soon ? "" : " drill-gone"}`, textContent: label }),
        make("p", { className: "drill-why" }, ...(lead ? [make("strong", { textContent: lead }), " "] : []), rest),
        ...(right ? [next] : []));
      // The reason sits under the move it answers, so it's in view wherever the card is on the screen
      buttons.find((b) => b.key === c.key).button.after(said);
      ask.textContent = right || soon ? "What do you do first?" : `It is now ${clock(now())}. What do you do?`;
      return `${label}. ${lead} ${rest}`;
    };

    const buttons = choices(morning, i, steps, mi + i).map((c) => {
      const button = make("button", { type: "button", className: "drill-move" }, make("span", { textContent: c.says }));
      button.addEventListener("click", () => {
        if (state[mi].picks[i].includes(c.key) || state[mi].picks[i].endsWith("r")) return;
        state[mi].picks[i] += c.key;
        save();
        mark();
        turn(dial, now());
        status.textContent = tell(c);
        if (c.key === "r") next.focus({ preventScroll: true });
        said.scrollIntoView({ block: "nearest" });
      });
      return { ...c, button };
    });
    // A move made stays in view, marked, and can't be made twice. Once the guide's is made the others rest
    const mark = () => {
      const made = state[mi].picks[i];
      for (const { key, button } of buttons) {
        const tried = made.includes(key);
        button.classList.toggle("is-guide", tried && key === "r");
        button.classList.toggle("is-late", tried && key === "t");
        button.classList.toggle("is-soon", tried && key === "l");
        button.setAttribute("aria-disabled", String(tried || made.endsWith("r")));
      }
    };
    mark();
    if (picks) tell(buttons.find((b) => b.key === picks.at(-1)));

    const sees = make("p", { className: "drill-sees", tabIndex: -1, textContent: m.sees });
    return [
      make("div", { className: "drill-now" }, dial, make("div", {}, make("p", { className: "doors-label", textContent: `Moment ${i + 1} of ${morning.moments.length}` }), sees)),
      ask,
      make("div", { className: "drill-moves" }, ...buttons.map((b) => b.button)),
    ];
  }

  // The hour as it went: when each step was reached, and at which moments the time went
  const rows = (mi) => mornings[mi].moments.map((m, i) => ({ ...m, at: m.when + lostBefore(mi, i) + lostAt(mi, i), lost: lostAt(mi, i) }));
  const total = (mi) => lostBefore(mi, mornings[mi].moments.length);
  const went = (r) => `${r.lost} minutes went on "${r.tempting.replace(/\.$/, "")}"`;
  const sum = (mi) => (total(mi) ? `${total(mi)} minutes later than the guide.` : "Every step at the guide's time.");
  function hour(mi) {
    const to = mornings.findIndex((_, at) => !done(at));
    const list = make("ol", { className: "drill-hour" }, ...rows(mi).map((r) => make("li", {},
      make("span", { className: "drill-at", textContent: clock(r.at) }),
      make("span", { className: "drill-did" }, make("span", { textContent: r.move }), ...(r.lost ? [make("span", { className: "drill-late", textContent: went(r) })] : [])))));
    const more = make("button", { type: "button", className: "btn btn-primary drill-more", textContent: to < 0 ? "" : `Next: ${mornings[to].name}` });
    more.addEventListener("click", () => { show(to); save(); draw(to, true); actions(); });
    return [
      make("p", { className: "doors-label", tabIndex: -1, textContent: "Your first hour" }),
      list,
      make("p", { className: "drill-sum", textContent: sum(mi) }),
      make("p", { className: "doors-how" }, "A real one also needs the numbers. ", make("a", { href: "#who-to-call", textContent: "Fill in who to call" }), "."),
      ...(to < 0 ? [] : [more]),
    ];
  }

  // The hour as plain text, for an email or a staff meeting
  const asText = (mi) => [
    `My first hour: ${mornings[mi].name} (${location.origin}${location.pathname}#${mornings[mi].id})`, "",
    ...rows(mi).map((r) => `${clock(r.at)}  ${r.move}${r.lost ? ` (${went(r)})` : ""}`), "",
    sum(mi),
  ].join("\n");

  const copy = make("button", { type: "button", className: "btn btn-outline", textContent: "Copy my hour" });
  const clear = make("button", { type: "button", className: "btn btn-outline", textContent: "Start over" });
  const actions = () => {
    copy.hidden = !done(shown());
    clear.hidden = !state[shown()].picks.join("");
  };
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(asText(shown()));
      copy.textContent = status.textContent = "Copied";
    } catch {
      copy.textContent = status.textContent = "Couldn't copy";
    }
    setTimeout(() => { copy.textContent = "Copy my hour"; }, 2000);
  });
  clear.addEventListener("click", () => {
    const mi = shown();
    state[mi] = blank()[mi];
    save();
    for (const at of mornings.keys()) if (at === mi || done(at)) draw(at); // a finished morning names the next one to try
    actions();
    status.textContent = `${mornings[mi].name}: back to the first moment`;
    parts[mi].tab.focus(); // the button pressed is gone
  });

  tabs.addEventListener("keydown", (e) => {
    const at = parts.findIndex((p) => p.tab === document.activeElement);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: parts.length - 1 }[e.key];
    if (at < 0 || to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const i = (to + parts.length) % parts.length;
    show(i);
    save();
    actions();
    parts[i].tab.focus();
  });
  const fromAddress = () => mornings.findIndex((a) => `#${a.id}` === location.hash);
  // A link within the page starts a new history entry, which takes the answers along
  addEventListener("hashchange", () => { save(); if (fromAddress() >= 0) { show(fromAddress()); actions(); } });

  tabs.append(...parts.map((p) => p.tab));
  const box = make("div", { className: "doors drill" },
    make("p", { className: "doors-ask", textContent: "The clock moves only when you choose. Your answers stay in this tab." }),
    tabs, ...parts.map((p) => p.panel), make("div", { className: "doors-actions" }, copy, clear), status);
  box.dataset.private = "";
  box.addEventListener("click", (e) => { if (performance.now() < quietUntil) { e.stopPropagation(); e.preventDefault(); } }, true);
  box.addEventListener("click", actions);
  const on = history.state?.drillOn;
  show(fromAddress() >= 0 ? fromAddress() : on >= 0 && on < mornings.length ? on : 0);
  mornings.forEach((_, mi) => draw(mi));
  actions();
  source[0].before(box);
  for (const el of source) el.classList.add("doors-source");
  if (fromAddress() >= 0) parts[fromAddress()].tab.scrollIntoView();
}

if (heading) start();
