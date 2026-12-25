// The document editor under a real iOS keyboard. Each step taps, then reads what every frame since looked like (probe.js)
import XCTest

final class EditorTests: XCTestCase {
  let out = "/tmp/editor-out", page = "http://127.0.0.1:8090/knowledge/forms/discovery/"
  var app: XCUIApplication!, kind = "", shot = 0, bad: [String] = [], log = "", off = CGPoint.zero
  typealias Look = [String: Any]

  override func setUp() { continueAfterFailure = true; try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true) }

  // ---- Talking to the page ----
  @discardableResult func js(_ code: String) -> Any {
    var q = URLRequest(url: URL(string: "http://127.0.0.1:8090/__do")!); q.httpMethod = "POST"; q.httpBody = code.data(using: .utf8); q.timeoutInterval = 20
    var got: Any = NSNull(); let done = DispatchSemaphore(value: 0)
    URLSession.shared.dataTask(with: q) { d, _, e in
      if let d, let o = try? JSONSerialization.jsonObject(with: d) as? Look { got = o["out"] ?? NSNull() } else { got = ["error": String(describing: e)] }
      done.signal()
    }.resume()
    done.wait()
    if let o = got as? Look, let e = o["error"] { note("     no answer: \(e) to \(code.prefix(60))") }
    return got
  }
  func nums(_ v: Any?) -> [Double]? { (v as? [NSNumber])?.map(\.doubleValue) }
  func look() -> Look { js("return p.state()") as? Look ?? [:] }
  func note(_ s: String) { log += s + "\n"; try? log.write(toFile: "\(out)/\(kind).log", atomically: true, encoding: .utf8) }
  func fail(_ s: String) { bad.append(s); note("BAD  " + s) }
  func snap(_ name: String) {
    shot += 1
    try? XCUIScreen.main.screenshot().image.jpegData(compressionQuality: 0.6)?.write(to: URL(fileURLWithPath: String(format: "%@/%@-%02d-%@.jpg", out, kind, shot, name.replacingOccurrences(of: " ", with: "-"))))
  }
  func rest(_ s: Double) { Thread.sleep(forTimeInterval: s) }

  // ---- Fingers ----
  func at(_ x: Double, _ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
  // Where a point of the page's window is on the screen, learnt from where a tap landed
  func learn(_ left: Int = 3) {
    if left == 0 { fail("the page felt no tap"); return }
    let s = nums(js("window.__stop = (e) => { e.preventDefault(); e.stopPropagation(); }; addEventListener('touchend', window.__stop, { capture: true, passive: false, once: true }); return [innerWidth / 2, innerHeight / 2]")) ?? [195, 300]
    at(s[0], s[1] + 100).tap(); rest(1.5)
    if let t = (js("return p.touch()") as? [[NSNumber]])?.first { off = CGPoint(x: s[0] - t[0].doubleValue, y: s[1] + 100 - t[1].doubleValue); note("page is at \(off)") } else { rest(3); learn(left - 1) }
  }
  func press(_ x: Double, _ y: Double) { at(x + off.x, y + off.y).tap() }
  func middle(_ r: [Double]) -> (Double, Double) { ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2) }

  // ---- What must hold ----
  var keyed: Bool { app.keyboards.firstMatch.exists && app.keyboards.firstMatch.frame.height > 100 }
  // A slow Mac takes its time over a tap: up to six seconds for what is looked for to come, and how long it took is kept
  func settle(menu: Bool, keys: Bool?) {
    let start = Date()
    while Date().timeIntervalSince(start) < 6 {
      let s = look()
      if (nums(s["menu"]) != nil) == menu && (keys == nil || keys == keyed) { break }
      rest(0.2)
    }
    let took = Date().timeIntervalSince(start)
    if took > 1.5 { note(String(format: "     waited %.1f s", took)) }
  }
  func check(_ when: String, menu: Bool = false, keys: Bool? = nil) {
    settle(menu: menu, keys: keys)
    let s = look()
    // The whole page with nothing being written has no toolbar, by design, and with something being written it must have one
    if nums(s["dock"]) == nil && nums(s["stage"]) == nil && (s["writing"] as? NSNumber)?.boolValue == false && keys != true { note("     \(when): whole page, no toolbar"); return }
    let vv = nums(s["vv"]) ?? [0, 0, 0, 0, 1], root = (s["root"] as? NSNumber)?.doubleValue ?? 0
    guard let dock = nums(s["dock"]) else { fail("\(when): no toolbar \(s)"); return }
    let up = keyed
    note("     \(when): dock \(dock) vv \(vv) root \(root) fit \(s["fit"] ?? 0) keys \(up) caret \(nums(s["caret"]) ?? []) stage \(nums(s["stage"]) ?? [])")
    // (an iPhone can report the view's own shift apart from what is fixed to the screen, so both are its place)
    let foot = up ? vv[1] + vv[3] : root
    if abs(dock[3] - foot) > 2 && !(up && abs(dock[3] - vv[3]) < 2) { fail("\(when): the toolbar's foot is at \(dock[3]), not \(foot)") }
    if abs(dock[2] - dock[0] - vv[2]) > 2 { fail("\(when): the toolbar is \(dock[2] - dock[0]) wide of \(vv[2])") }
    if dock[3] - dock[1] > 75 && vv[4] == 1 { fail("\(when): the toolbar is \(dock[3] - dock[1]) tall") }
    if abs(vv[4] - 1) > 0.02 { fail("\(when): the browser zoomed the page to \(vv[4])") }
    if let keys, keys != up { fail("\(when): the keyboard is \(up ? "up" : "down")") }
    if up {
      // On the screen itself: the toolbar's foot against the top of the keyboard and the bar over it
      let top = app.keyboards.firstMatch.frame.minY
      note("     keyboard top \(top), toolbar foot on screen \(dock[3] + off.y)")
      if let c = nums(s["caret"]) { let shift = abs(dock[3] - vv[3]) < 2 ? 0 : vv[1]; if c[3] > dock[1] + 2 || c[1] < shift - 2 { fail("\(when): the line being written is at \(c), under the toolbar at \(dock[1])") } }
    }
    if menu {
      if let m = nums(s["menu"]), let b = nums(s["from"]) {
        if abs(m[3] - dock[1]) > 12 { fail("\(when): the menu's foot is at \(m[3]), the toolbar's top at \(dock[1])") }
        if m[1] < (abs(dock[3] - vv[3]) < 2 ? 0 : vv[1]) - 1 { fail("\(when): the menu goes over the top of the screen") }
        if m[0] > b[0] + 2 || m[2] < b[0] { fail("\(when): the menu \(m) is not over its button \(b)") }
      } else { fail("\(when): the menu is not open") }
    } else if nums(s["menu"]) != nil { fail("\(when): a menu is still open") }
  }
  // Between two steps: did the toolbar ever sit anywhere else than at the foot or over the keyboard
  func frames(_ when: String) {
    guard let all = js("return p.take()") as? [Look] else { return }
    var worst = 0.0, what = "", away = 0.0
    for (i, f) in all.enumerated() {
      guard let d = nums(f["dock"]), let v = nums(f["vv"]), let r = (f["root"] as? NSNumber)?.doubleValue else { continue }
      let gap = min(abs(d[3] - r), abs(d[3] - v[1] - v[3]), abs(d[3] - v[3])) + abs(d[0] - v[0])
      if gap > 12, i + 1 < all.count, let a = (f["t"] as? NSNumber)?.doubleValue, let b = (all[i + 1]["t"] as? NSNumber)?.doubleValue { away += b - a }
      if gap > worst { worst = gap; what = "dock \(d) vv \(v) root \(r)" }
    }
    note("     \(when): \(all.count) frames, furthest from its place \(worst) \(what)")
    if when.hasSuffix("tapped") {
      // How the view and the toolbar moved, each change once: ms, view's top and height, toolbar's top or - while it's hidden
      var was = "", line = ""
      for f in all { guard let v = nums(f["vv"]) else { continue }; let k = "\(Int(v[1]))+\(Int(v[3])) \(nums(f["dock"]).map { String(Int($0[1])) } ?? "-")"; if k != was { was = k; line += "\(f["t"] ?? 0): \(k) | " } }
      note("     moves: \(line)")
    }
    if worst > 12 { fail("\(when): on the way the toolbar was \(worst)px off its place, \(away) ms in all, \(what)") }
  }
  func field(_ part: Double) -> (Double, Double)? {
    let r = js("const f = [...document.querySelectorAll('.kc-sheet .f-answer')], e = f[Math.min(f.length - 1, Math.floor(f.length * \(part)))]; e.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 500)); return p.box(e)")
    return nums(r).map(middle)
  }
  func tool(_ name: String) -> [Double]? { nums(js("const b = document.querySelector('.kc-tool[title=\"\(name)\"]'); if (!b || b.hidden) return null; b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 200)); return p.box(b)")) }
  func pinch(_ from: Double, _ to: Double, y: Double = 150) {
    let e = spread(CGPoint(x: 201 + off.x, y: y + off.y), from, to, 0.5) ?? ""
    if !e.isEmpty { fail("pinch: \(e)") }
    rest(0.9)
  }
  func menus(_ when: String, _ names: [String]) {
    for name in names {
      guard let b = tool(name) else { fail("\(when): no \(name)"); continue }
      js("p.take()")
      let was = look()
      press((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); settle(menu: true, keys: true); rest(0.4)
      snap("\(when) \(name)")
      check("\(when), \(name) open", menu: true, keys: true)
      let now = look()
      if (was["fit"] as? NSNumber) != (now["fit"] as? NSNumber) { fail("\(when), \(name): the zoom changed") }
      if let a = nums(was["caret"]), let c = nums(now["caret"]) { if abs(a[1] - c[1]) > 3 { fail("\(when), \(name): the line moved from \(a) to \(c)") } } else { fail("\(when), \(name): the cursor went") }
      press((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); rest(0.4)
      check("\(when), \(name) closed", keys: true)
      frames("\(when), \(name)")
    }
  }
  func close(_ when: String) {
    js("p.take()")
    let l = nums(js("return p.box(document.querySelector('.kc-lens'))"))
    if let l { press(middle(l).0, middle(l).1) } else { fail("\(when): no button back to the whole page") }
    rest(1.2)
    let s = look()
    if nums(s["stage"]) != nil { fail("\(when): the page did not go back to whole") }
    snap("\(when) whole again"); check("\(when), whole again"); frames("\(when), whole again")
  }

  // ---- The rounds ----
  func round(_ open: () -> Void) {
    open(); rest(2)
    let ready = js("for (let i = 0; i < 60 && !document.querySelector('.kc-sheet[data-ready] .kc-editing'); i++) await new Promise((r) => setTimeout(r, 200)); return !!document.querySelector('.kc-editing')")
    note("ready \(ready)")
    // What an earlier run wrote is still there, so it starts from a blank form
    js("setTimeout(() => { localStorage.clear(); sessionStorage.clear(); location.reload(); }, 50)"); rest(4)
    js("for (let i = 0; i < 60 && !document.querySelector('.kc-sheet[data-ready] .kc-editing'); i++) await new Promise((r) => setTimeout(r, 200))")
    note("starts blank: \(js("return !document.querySelector('.kc-editing').textContent.includes('Words')"))")
    learn(); snap("open")
    for (part, name) in [(0.1, "top"), (0.5, "middle"), (0.95, "foot")] {
      guard let f = field(part) else { fail("no field at \(name)"); continue }
      js("p.take()")
      press(f.0, f.1); settle(menu: false, keys: true); rest(1)
      // (a new simulator's first keyboard is covered by a tip)
      for q in [app.buttons["Continue"], XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Continue"]] where q.exists { q.tap(); rest(1); note("the keyboard's tip closed") }
      snap("\(name) tapped"); check("\(name) tapped", keys: true); frames("\(name) tapped")
      app.typeText("Words"); rest(0.4); check("\(name) typed", keys: true)
      if !((js("return document.querySelector('.kc-editing').textContent.includes('Words')") as? NSNumber)?.boolValue ?? false) { fail("\(name): the words did not arrive") }
      menus(name, name == "middle" ? ["Bullets", "Numbers", "Add"] : ["Bullets"])
      if name == "middle" {
        for (by, size) in [(1.7, "larger"), (3.0, "largest"), (0.5, "smaller")] {
          let was = (look()["fit"] as? NSNumber)?.doubleValue ?? 0
          js("p.take()"); if by > 1 { pinch(90, 90 * by) } else { pinch(300, 300 * by) }
          let s = look(); let now = (s["fit"] as? NSNumber)?.doubleValue ?? 0
          if by > 1 ? now < was * 1.2 : now > was * 0.8 { fail("pinched \(size): from \(was) to \(now)") }
          note("     pinched \(size): fit \(s["fit"] ?? 0)")
          snap("pinched \(size)"); check("pinched \(size)"); frames("pinched \(size)")
          if nums(s["stage"]) != nil && app.keyboards.firstMatch.exists { menus("pinched \(size)", ["Bullets", "Add"]) }
        }
      }
      if name == "foot" {
        js("p.take()"); pinch(320, 60)
        if nums(look()["stage"]) != nil { fail("pinched in: the page did not go back to whole") }
        snap("pinched in"); check("pinched in"); frames("pinched in")
        // Opened by two fingers, with no keyboard, moved about, and closed again
        js("document.querySelector('.kc-sheet').scrollIntoView({ block: 'start', behavior: 'instant' })"); rest(0.5)
        js("p.take()"); pinch(80, 330, y: 350); snap("opened by a pinch"); check("opened by a pinch", keys: false)
        if nums(look()["stage"]) == nil { fail("a pinch out did not open the page") }
        at(300, 500).press(forDuration: 0.05, thenDragTo: at(120, 300)); rest(1); snap("moved about"); check("moved about", keys: false)
        pinch(330, 60, y: 350); frames("pinched out and in")
        if nums(look()["stage"]) != nil { fail("without a keyboard, pinched in: the page did not go back to whole") }
        snap("closed by a pinch"); check("closed by a pinch", keys: false)
      }
      if nums(look()["stage"]) != nil { close(name) }
      js("p.take()")
    }
    // Enter, by the keyboard's own key
    if let f = field(0.3) {
      press(f.0, f.1); rest(1.4)
      if let b = tool("Bullets") {
        press((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); rest(0.5)
        if let i = nums(js("return p.box(document.querySelector('.kc-menu-item'))")) { press(middle(i).0, middle(i).1); rest(0.5) }
        check("a bullet picked", keys: true)
        app.typeText("one\ntwo\n\nafter"); rest(0.6)
        note("     list: \(js("const l = [...document.querySelectorAll('.kc-editing ul')].find((u) => u.textContent.includes('one')); return [l?.children.length, l?.nextElementSibling?.textContent, l?.parentElement.className]"))")
        snap("list left"); check("list left", keys: true)
      }
      close("list")
    }
    // A table's last cell
    let cell = nums(js("const c = [...document.querySelectorAll('.kc-sheet table')].at(-1).querySelectorAll('td.write'), e = c[c.length - 1]; window.__rows = e.closest('table').rows.length; e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 500)); return p.box(e)"))
    if let cell {
      press(middle(cell).0, middle(cell).1); rest(1.4)
      menus("in a table", ["Table"])
      let rows = "return [...document.querySelectorAll('.kc-sheet table')].at(-1).rows.length - window.__rows"
      app.typeText("end\n"); rest(0.5); let one = js(rows); snap("row added"); check("row added", keys: true)
      app.typeText("\n"); rest(0.5); let two = js(rows); check("row left", keys: true)
      if "\(one)" != "1" || "\(two)" != "0" { fail("Enter in the last cell: rows \(one), then \(two)") }
      close("table")
    } else { fail("no table cell") }
    // The first-time user's findings that a finger and the keyboard's own keys reach
    let names = "return [...document.querySelectorAll('.kc-tool')].filter((b) => b.offsetWidth).map((b) => b.title).join()"
    if let r = nums(js("const e = [...document.querySelectorAll('.kc-sheet .f')].find((f) => f.dataset.lines > 1 && !f.textContent.includes('one')).querySelector('.f-answer'); window.__long = e.parentElement.querySelector('.f-label')?.textContent ?? ''; window.__fields = document.querySelectorAll('.f').length; e.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 500)); return p.box(e)")) {
      press(middle(r).0, middle(r).1); rest(1.6)
      app.typeText("first\n\nsecond"); rest(0.8)
      let kept = "\(js("const e = [...document.querySelectorAll('.f-answer')].find((a) => a.textContent.includes('first')); return e.textContent.includes('second') && e.children.length"))"
      note("     two paragraphs in a long answer: \(kept) lines"); if kept != "3" { fail("two paragraphs did not stay in one answer: \(kept)") }
      snap("long answer"); check("long answer", keys: true)
      close("long answer"); rest(0.5)
      let short = "\(js(names))"; note("     whole page keeps: \(short)")
      if short != "Zoom in to write,Undo,Redo" { fail("the whole page keeps \(short)") }
      check("whole page's short toolbar", keys: false)
      if let u = tool("Undo") { press(middle(u).0, middle(u).1); rest(1) }
      check("undone on the whole page", keys: false)
      if "\(js("return [...document.querySelectorAll('.f-answer')].some((a) => a.textContent.includes('second'))"))" != "0" { fail("Undo on the whole page did not undo") }
      snap("undone")
    } else { fail("no long answer") }
    // A date already there is selected by the keyboard's Return from the field before, so typing replaces it
    if let f = field(0) {
      press(f.0, f.1); rest(1.4); app.typeText("\nMay 1"); rest(0.6)
      let got = "\(js("return document.querySelectorAll('.kc-sheet .f-answer')[1].textContent.trim()"))"
      note("     the date reads \(got)"); if got != "May 1" { fail("the date reads \(got), not May 1") }
      close("date")
    }
    // Written by another tab while this one slept
    js("const k = Object.keys(localStorage).find((k) => k.startsWith('neon1.fill.forms')); localStorage.setItem(k, localStorage.getItem(k).replace('May 1', 'May 1st'))")
    XCUIDevice.shared.press(.home); rest(2); app.activate(); rest(2)
    let woke = "\(js("return document.querySelectorAll('.kc-sheet .f-answer')[1].textContent.trim()"))"
    note("     woken, the date reads \(woke)"); if woke != "May 1st" { fail("the woken page kept \(woke)") }
    snap("woken")
    // Turned on its side while writing, and back
    if let f = field(0.4) {
      press(f.0, f.1); rest(1.4); js("p.take()")
      XCUIDevice.shared.orientation = .landscapeLeft; rest(2); snap("on its side"); let side = look(); note("     on its side \(side)")
      // With the keyboard put away, every choice in Add shows at once
      js("document.activeElement.blur()"); rest(1.5); learn()
      if let b = tool("Add") { press(middle(b).0, middle(b).1); rest(0.8); let m = js("const m = document.querySelector('.kc-menu'); return [m.scrollHeight - m.clientHeight, m.scrollWidth - m.clientWidth, m.clientHeight]"); note("     Add on its side: \(m)"); if let n = nums(m), n[0] > 0 || n[1] > 0 { fail("Add on its side hides \(n)") }; snap("Add on its side"); press(middle(b).0, middle(b).1); rest(0.4) }
      XCUIDevice.shared.orientation = .portrait; rest(2); learn(); snap("upright again"); check("upright again")
      if nums(look()["stage"]) != nil { close("turned") }
    }
    // The section bar while the page is moved with a finger
    js("scrollTo(0, 0)"); rest(0.5)
    for i in 1...8 {
      let w = app.frame.width, h = app.frame.height
      at(w * 0.97, h * 0.6).press(forDuration: 0.05, thenDragTo: at(w * 0.97, h * 0.25)); rest(1.2)
      let r = js("const f = document.querySelector('.kc-toc-fold'), d = f.classList.contains('docked'), e = document.querySelector('.n1-bar').getBoundingClientRect().bottom + (d ? f.offsetHeight : 0), h = [...document.querySelectorAll('.kc-editing h2')]; let i = h.filter((x) => x.getBoundingClientRect().top <= e + 56).length - 1; if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) i = h.length - 1; return [d, f.querySelector('summary span').textContent, i < 0 ? '' : `${i + 1} of ${h.length} \\u00b7 ${h[i].textContent.trim()}`]") as? [Any] ?? []
      note("     section bar \(i): \(r)")
      if r.count == 3, (r[0] as? NSNumber)?.boolValue == true, let says = r[1] as? String, let should = r[2] as? String, !should.isEmpty, says != should { fail("the section bar says \(says), not \(should)") }
      snap("scrolled \(i)"); check("scrolled \(i)")
    }
    note("page stood still (at, for, ms): \(js("return p.stalls"))")
    note("page errors: \(js("return p.errors"))")
    note("\(bad.count) bad")
    XCTAssert(bad.isEmpty, bad.joined(separator: "\n"))
  }
  func testSafari() {
    XCUIApplication().terminate()
    kind = "safari"; app = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    round { app.activate(); _ = app.wait(for: .runningForeground, timeout: 20) }
  }
  func testBars() {
    // (Safari's page would answer in the app's place)
    XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").terminate()
    kind = "bars"; app = XCUIApplication()
    app.launchEnvironment["PAGE"] = page
    round { app.launch() }
  }
}
