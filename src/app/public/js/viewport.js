// src/app/public/js/viewport.js - Sets the page's viewport measures before the first paint.
//
// --vh is the visible height, which some mobile browsers report differently from
// CSS vh units. --sbw is the classic scrollbar's width, which 100vw includes, so
// full-bleed rows can span the page without widening it.

(() => {
  const root = document.documentElement;
  // A phone's keyboard shrinks the visible height, which would shrink every view and shift the page under the field being typed in;
  // while a text field has focus the height holds, and it updates once focus leaves (a turned phone, which changes the width, still does)
  let width = innerWidth, timer = 0;
  const coarse = matchMedia("(pointer: coarse)");
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && !/^(checkbox|radio|button|submit|reset|file|range|color|image)$/.test(a.type || ""); };
  const svh = () => {
    const p = document.createElement("div");
    p.style.cssText = "position:fixed;left:0;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none";
    (document.body || root).appendChild(p);
    const h = p.getBoundingClientRect().height;
    p.remove();
    return h;
  };
  const set = () => {
    // Pinch zoom shrinks the visible height only because the page is magnified
    if (window.visualViewport && visualViewport.scale > 1.01) return;
    const turned = innerWidth !== width;
    width = innerWidth;
    if (typing() && !turned && root.style.getPropertyValue("--vh")) return;
    // A phone's toolbar hides on the first scroll one way and shows on the first scroll back, changing only the height. Following it
    // grew the first screen and every view under it mid-scroll, and the page jumped by the toolbar's height each time. So on a touch
    // screen the height holds until the width changes (a turned phone), or the small viewport (CSS 100svh) changes by more than any
    // toolbar takes (a split screen opened, dragged, or closed)
    const held = parseFloat(root.style.getPropertyValue("--vh"));
    const small = coarse.matches ? svh() : 0;
    if (coarse.matches && !turned && held && (!small || Math.abs(small - held) < held / 4)) return;
    // What the height holds at on a touch screen is the small viewport (the CSS 100svh, which counts the bottom toolbar as taking
    // room however far it has collapsed), never by what the page reports once the toolbar has slid away or one that overlays the page
    // has been left out of it; where the unit isn't known, the reported height as before
    root.style.setProperty("--vh", (small || (window.visualViewport ? visualViewport.height : innerHeight)) + "px");
    root.style.setProperty("--sbw", Math.max(0, innerWidth - root.clientWidth) + "px");
  };
  set();
  addEventListener("resize", set);
  // The keyboard takes a moment to close after focus leaves
  addEventListener("focusout", () => { clearTimeout(timer); timer = setTimeout(set, 500); }, true);

  // While a person types on a touch screen, the bar and Neo's button fade out once and stay out, and return after the last field lets go.
  // The phone pans the page to keep the field above the keyboard, which drags fixed things in and out of sight on every move between fields.
  // Only while the keyboard is up: a field focused by the page (the landing's Enter, a section link that opens the form) can hold focus
  // with no keyboard, and nothing pans then, so the bar stays. The keyboard is what takes far more of the screen than any toolbar does
  const touch = matchMedia("(pointer: coarse)");
  const keyboard = () => !window.visualViewport || visualViewport.height * visualViewport.scale < (parseFloat(root.style.getPropertyValue("--vh")) || innerHeight) - 120;
  let typed = 0;
  const bar = () => {
    clearTimeout(typed);
    if (touch.matches && typing() && keyboard()) root.classList.add("n1-typing");
    else typed = setTimeout(() => { if (!typing() || !keyboard()) root.classList.remove("n1-typing"); }, 450);
  };
  addEventListener("focusin", bar, true);
  addEventListener("focusout", bar, true);
  if (window.visualViewport) visualViewport.addEventListener("resize", bar);

  // Going to the top wins. A tap on the phone's top bar, or any long jump, sends the page no press, only scrolling, and leaves the field
  // focused far below: the keyboard stays up and pulls the page back down at its next move. So a page that scrolls up to its top with
  // the focused field off the screen lets go of the field (its words stay). A field still on screen keeps the keyboard, and a scroll
  // down from the top, such as the browser's own bringing a field into sight, never counts
  let lastY = scrollY;
  addEventListener("scroll", () => {
    const up = scrollY < lastY;
    lastY = scrollY;
    if (!up || scrollY > 8 || !touch.matches || !typing()) return;
    const v = window.visualViewport, box = document.activeElement.getBoundingClientRect();
    if (box.top >= (v ? v.offsetTop + v.height : innerHeight) || box.bottom <= 0) document.activeElement.blur();
  }, { passive: true });
  if (window.visualViewport) visualViewport.addEventListener("resize", set);
  // The scrollbar only appears once the body exists and overflows
  addEventListener("DOMContentLoaded", set);

  // The page rests at its very top (css/site.css hides what lies under Matrix's first screen then). Some phone browsers draw the page behind
  // their own toolbar, so the window is taller than the first screen and shows the start of the next section
  const rest = () => root.classList.toggle("at-top", scrollY <= 8);
  rest();
  addEventListener("scroll", rest, { passive: true });
  addEventListener("pageshow", rest);

  // Opened at a section (/#services, from the Knowledge Center's bar for one), the page would first paint its top, the black
  // hero and wordmark, and only then scroll to the section. Until js/views.js has landed there (it removes this class), the page
  // shows blank paper. It is hidden (opacity 0, with no transition so focus still works), not faded: the browser's page transition is the only fade on a move. A timer clears it if that script never does.
  // A remembered position (Back, Forward, reload) holds the page the same way
  // (the entry's record from js/theme.js, which runs first)
  const memo = window.n1Entry && n1Entry.get(n1Entry.id());
  if (/^#(services|projects|products|process|why|work|craft|writing|articles|highlights|faq|contact|case-[\w-]+)$/.test(location.hash) || (memo && (memo.v || memo.dy > 2 || memo.y > 2))) {
    root.classList.add("arriving");
    setTimeout(() => root.classList.remove("arriving"), 2500);
    addEventListener("pageshow", (e) => { if (e.persisted) root.classList.remove("arriving"); });
  }
})();
