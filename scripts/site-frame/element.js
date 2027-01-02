// The site's bar, menu, footer, and landing background around a page of another neon1 product:
//   <n1-frame product="bright" landing> …the page… </n1-frame>
// product   names the product: its own look record, and where its bug reports say they came from
// landing   draws what is behind the landing's first screen in the look in use: the dot water, or Matrix's rain without the rabbit
// bar-only  is a stand-in for a page whose app is still on its way: the bar, its loading line running, and the background, from the page's own
//           HTML. The app's own frame takes the background over as it is drawn, moving as it was, and the app then takes the stand-in away
// base      goes before every link of the site, for a product on another host ("https://neon1.tech")
// The bar is ::part(bar), for a page that brings its own. Inside the page, [data-landing-center] is what the dots turn greener toward, and [data-landing-quiet] is what they and the rain keep clear of, by the shape of its words, logos, and icons.
// Prior art: GOV.UK Frontend and GitHub's Primer ship one header and footer to every service; the shadow root keeps the site's rules
// and a product's rules from reaching each other.

// What the stylesheets read on the root. A shadow root can't see the page's root, so each part's own box carries the same marks
const MARKS = ["data-pair", "data-pair-mode", "data-effects", "data-rule", "data-motion", "data-keys", "data-ctl-scale", "data-content-scale"];
const SIZES = ["--ctl-user", "--content-user"];
const root = document.documentElement;
const sheet = (text) => { const s = new CSSStyleSheet(); s.replaceSync(text); return s; };
// The site's own rem (scripts/site-frame.mjs): a real length, so it is worked out once at the top of each part and the same all the way down
try { CSS.registerProperty({ name: "--site-rem", syntax: "<length>", inherits: true, initialValue: "16px" }); } catch { /* defined already, or an old browser */ }
const STYLES = sheet(SHEET);
// Matrix's landing is dark in either mode, so the page behind the frame is too. LOGIN is the login box (login.css)
const PAGE = sheet("html[data-rain-screen], html[data-rain-screen] body { background: #0D0208; }" + LOGIN);

// The frame on the page now
let shown = null;

class N1Frame extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) this.#build();
    // From where the last page left it, which the page's own first script noted (the app's line may have read that note already)
    if (this.#alone) { const { phase, value } = window.n1Load.state(); window.n1Load.arrive(phase === "loading" ? value : parseFloat(root.style.getPropertyValue("--load-from")) || .08, { wait: true }); }
    if (!document.adoptedStyleSheets.includes(PAGE)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, PAGE];
    // A page that sets no look of its own takes the saved one, or Sentinel light
    if (!root.dataset.pair) { this.prefs.apply(); watch(this.prefs); }
    this.#takeOver();
    this.#watch = new MutationObserver(() => this.#mirror());
    this.#watch.observe(root, { attributes: true, attributeFilter: [...MARKS, "style"] });
    this.#mirror();
    addEventListener("scroll", this.#rest, { passive: true });
    for (const event of ["scroll", "resize"]) addEventListener(event, this.#giveWay, { passive: true });
    this.#hold();
    this.#rest();
  }
  disconnectedCallback() {
    removeEventListener("scroll", this.#rest);
    for (const event of ["scroll", "resize"]) removeEventListener(event, this.#giveWay);
    this.#watch?.disconnect(); this.#steps?.disconnect(); this.#size?.disconnect();
    if (this.#alone) window.n1Load.done();
    // The frame that took this one's place has set the page's marks already
    if (document.querySelector("n1-frame")) return;
    document.querySelector(".n1chat-launch")?.removeAttribute("data-covers");
    if (root.hasAttribute("data-rain-screen")) this.#mode(this.#picked());
    root.removeAttribute("data-rain-screen");
    shown = null;
    for (const ground of [this.#rain, this.#sea, this.#clear]) ground?.then((g) => g && g.stop());
    this.#rain = this.#sea = this.#clear = null;
  }

  // At its top the bar over the rain is glass; once the page moves under it, the site's rule makes it solid
  #rest = () => this.shadowRoot.querySelectorAll(".r").forEach((part) => part.classList.toggle("at-top", scrollY <= 8));
  // The login stands in the middle, so a step that is taller or shorter starts at another height: the group glides there instead of jumping.
  // Both observers report before the page is painted, so it is never seen at the new place first
  #hold() {
    let box = null, at = null, runs = [], wide = innerWidth, tall = innerHeight;
    const seen = () => {
      this.#giveWay();
      if (!box?.isConnected) return;
      // Where it stands with no glide of ours on it, and where it is seen: a height that eases reports on every frame, and a glide measured as a place would feed on itself
      const seenAt = parseFloat(getComputedStyle(box).translate.split(" ")[1]) || 0; for (const run of runs) run.cancel(); runs = [];
      const top = box.getBoundingClientRect().top + scrollY, by = at === null ? 0 : at + seenAt - top;
      const turned = wide !== innerWidth || tall !== innerHeight;
      at = top; wide = innerWidth; tall = innerHeight;
      // What is in it is easing its height, so the login moves to its new place by itself
      const easing = box.getAnimations({ subtree: true }).some((a) => a.playState === "running" && a.effect.getKeyframes().some((k) => "height" in k));
      if (turned || easing || Math.abs(by) < 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      runs = [...box.parentElement.children].map((el) => el.animate([{ translate: `0 ${by}px` }, { translate: "0 0" }], { duration: 260, easing: "cubic-bezier(.2, .7, .2, 1)" })); };
    this.#size = new ResizeObserver(seen);
    const find = () => {
      this.#giveWay();
      const now = this.querySelector(".n1-login");
      if (now === box) return;
      if (box) this.#size.unobserve(box);
      box = now;
      if (box) this.#size.observe(box); else at = null;
    };
    this.#steps = new MutationObserver(find);
    this.#steps.observe(this, { childList: true, subtree: true });
    // The chat button joins the page after the frame
    this.#steps.observe(document.body, { childList: true });
    find();
  }
  // The page's floating chat button never lies over something to press in the login
  #giveWay = () => {
    const chat = document.querySelector(".n1chat-launch"), login = this.querySelector(".n1-login")?.parentElement;
    if (!chat) return;
    const c = chat.getBoundingClientRect();
    const covers = login && c.width > 0 && [...login.querySelectorAll("a, button, input, select")].some((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.left < c.right + 4 && r.right > c.left - 4 && r.top < c.bottom && r.bottom > c.top;
    });
    chat.toggleAttribute("data-covers", Boolean(covers));
  };
  get #alone() { return this.hasAttribute("bar-only"); }
  #steps = null;
  #size = null;
  #watch = null;
  #rain = null;
  #sea = null;
  #clear = null;

  #build() {
    const product = this.getAttribute("product") || "site", base = this.getAttribute("base") || "";
    this.prefs = createPrefs({ product });
    const s = this.attachShadow({ mode: "open" });
    s.adoptedStyleSheets = [STYLES];
    s.innerHTML = `<div class="r" part="bar"><div class="b">${CHROME}</div></div>
      <div class="r ground" aria-hidden="true"><div class="b"><canvas id="rain"></canvas><canvas id="lens"></canvas><div class="veil"></div><div class="water"></div></div></div>
      <div class="page"><div class="first"><div class="fold"><div class="r" part="bar"><div class="under-bar"></div></div><div class="view"><slot></slot></div></div></div><div class="r"><div class="b"><div class="awake">${FOOTER}</div></div></div></div>`;
    s.querySelectorAll("n1-settings").forEach((el) => el.remove());
    s.querySelectorAll('a[href^="/"]').forEach((a) => a.setAttribute("href", base + a.getAttribute("href").replace("?from=site", `?from=${product}`)));
    s.getElementById("yr").textContent = new Date().getFullYear();
    wireMenu(s, () => [s.querySelector(".page")]);
    wireLoad(s.querySelector(".n1-bar"), loadLine);
    wireDrops(s, hoverMenu);
    s.querySelector(".theme-sw").addEventListener("click", () => this.prefs.set({ mode: this.prefs.resolved().dark ? "light" : "dark" }));
    s.querySelector(".skip").addEventListener("click", (e) => {
      const main = this.querySelector("main, [role=main], h1");
      if (!main) return;
      e.preventDefault();
      if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
      main.focus();
    });
    // The settings dialog is the product's own; a page without one gets the site's
    s.querySelector("[data-n1-settings-open]").addEventListener("click", async (e) => {
      const button = e.currentTarget;
      let dialog = document.querySelector("n1-settings");
      if (!dialog) {
        await import("./ui/settings.js");
        dialog = document.createElement("n1-settings");
        dialog.setAttribute("product", product); dialog.setAttribute("noun", "preferences"); dialog.setAttribute("lowercase", "");
        document.body.append(dialog);
      }
      dialog.open(button);
    });
  }

  // Matrix's landing is dark in either mode, so the product's page wears its dark colors there. The bar's logo and switch keep the mode picked
  #picked = () => (this.prefs.resolved().dark ? "dark" : "light");
  #mode(shown) {
    for (const mark of ["data-pair-mode", "data-theme"]) if (root.hasAttribute(mark) && root.getAttribute(mark) !== shown) root.setAttribute(mark, shown);
  }

  // The root's marks on each part, the switch's state, and the background that goes with them
  #mirror() {
    const s = this.shadowRoot, landing = this.hasAttribute("landing"), matrix = root.dataset.effects === "matrix";
    const rain = landing && matrix, mode = rain ? this.#picked() : root.dataset.pairMode || "light";
    if (rain) this.#mode("dark");
    // Its value is the mode picked, for a part of the page that follows it, as the logo does
    const mark = (el) => { if (!rain) el.removeAttribute("data-rain-screen"); else if (el.getAttribute("data-rain-screen") !== mode) el.setAttribute("data-rain-screen", mode); };
    mark(root);
    for (const part of s.querySelectorAll(".r")) {
      for (const mark of MARKS) if (root.hasAttribute(mark)) part.setAttribute(mark, root.getAttribute(mark)); else part.removeAttribute(mark);
      if (rain) part.setAttribute("data-pair-mode", mode);
      // The site hides its switch until a script has painted the look; here one has
      if (!root.hasAttribute("data-ctl-scale")) part.setAttribute("data-ctl-scale", "100");
      for (const size of SIZES) part.style.setProperty(size, root.style.getPropertyValue(size) || "1");
      mark(part);
    }
    mark(s.querySelector(".view"));
    s.querySelector(".n1-bar").classList.toggle("light", !rain);
    s.querySelector(".theme-sw").setAttribute("aria-checked", String(mode === "dark"));
    if (landing) this.#ground(matrix);
  }

  // A stand-in's background goes on in the frame that takes its place
  #takeOver() {
    const before = shown;
    shown = this;
    if (!before || before === this || !before.#alone || !this.hasAttribute("landing")) return;
    this.#rain = before.#rain; this.#sea = before.#sea;
    before.#rain = before.#sea = null;
    this.shadowRoot.querySelector(".ground").replaceWith(before.shadowRoot.querySelector(".ground"));
  }

  // Each background loads the first time its look shows, and rests while the other one is up
  #ground(matrix) {
    const s = this.shadowRoot;
    if (matrix) {
      this.#rain ||= import("./rain.js").then(({ rain }) => shown && rain({
        canvas: s.getElementById("rain"), lens: s.getElementById("lens"), panes: () => [shown?.shadowRoot.querySelector(".n1-bar")].filter(Boolean),
        idle: () => root.dataset.effects !== "matrix",
      })).catch(() => null);
      this.#rain.then((r) => r && r.wake());
      // The rain keeps clear of the page's words by their shape, as the dots do
      if (!this.#alone) this.#clear ||= import("./sea.js").then(({ clearing }) => this.isConnected && clearing({
        hero: s.querySelector(".page"), quiet: () => this.querySelectorAll("[data-landing-quiet]"), color: "#0D0208", shown: () => root.dataset.effects === "matrix",
      })).catch(() => null);
    } else {
      this.#sea ||= import("./sea.js").then(({ sea }) => sea({
        hero: s.querySelector(".water"), center: () => shown?.querySelector("[data-landing-center]"), quiet: () => shown?.querySelectorAll("[data-landing-quiet]") ?? [],
      })).catch(() => null);
    }
  }
}
if (!customElements.get("n1-frame")) customElements.define("n1-frame", N1Frame);
