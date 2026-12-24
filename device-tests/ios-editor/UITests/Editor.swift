// device-tests/ios-editor/UITests/Editor.swift - The document editor on an iPhone with the software keyboard.

import XCTest

// The document editor with the software keyboard up. Env: PAGE (required), TARGET safari|app, OUT,
// FIELDS "top label|middle label|end label". Zoom is a pinch scale: 1 (rest), 1.7, 3
final class Editor: XCTestCase {
  let env = ProcessInfo.processInfo.environment
  var out: String { env["OUT"] ?? "/private/tmp/editor-shots" }
  var app: XCUIApplication!
  var web: XCUIElement { app.webViews.firstMatch }
  var fields: [String] { (env["FIELDS"] ?? "Participants|Decision maker|Next step").components(separatedBy: "|") }
  var bar: XCUIElement { web.descendants(matching: .any).matching(identifier: "Formatting").firstMatch }

  override func setUpWithError() throws {
    continueAfterFailure = true
    let page = try XCTUnwrap(env["PAGE"].flatMap { URL(string: $0) }, "set PAGE")
    XCUIDevice.shared.orientation = .portrait
    if env["TARGET"] == "app" {
      app = XCUIApplication()
      app.launchEnvironment["URL"] = page.absoluteString
      app.launch()
    } else {
      app = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
      XCUIDevice.shared.system.open(page)
    }
    XCTAssert(web.waitForExistence(timeout: 30))
    Thread.sleep(forTimeInterval: 3)
  }

  func shot(_ name: String) throws {
    Thread.sleep(forTimeInterval: 0.8)
    try FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
    try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(out)/\(name).png"))
  }

  // Scrolls to the label and taps the answer line under it
  func focus(_ label: String) {
    let text = web.staticTexts[label].firstMatch
    for _ in 0..<20 where !(text.exists && text.isHittable) { web.swipeUp(velocity: .slow) }
    XCTAssert(text.exists, "no field labelled \(label)")
    text.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.5)).withOffset(CGVector(dx: 0, dy: 22)).tap()
    // (a new device's keyboard shows a typing tip first)
    let tip = app.buttons["Continue"].firstMatch
    if tip.waitForExistence(timeout: 2) { tip.tap() }
    XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 5), "keyboard did not open")
  }

  // (a button that opens a menu is a pop-up button to XCUITest)
  func tool(_ name: String) -> XCUIElement { web.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch }

  func checkBar(_ step: String) {
    XCTAssert(bar.exists, "\(step): no toolbar")
    let done = app.buttons["Done"].firstMatch, f = bar.frame
    XCTAssertEqual(f.width, app.windows.firstMatch.frame.width, accuracy: 2, "\(step): width \(f)")
    XCTAssert(f.height > 40 && f.height < 64, "\(step): height \(f)")
    // (the keyboard's bar is taller than its Done button)
    if done.exists { XCTAssertEqual(f.maxY, done.frame.minY, accuracy: 14, "\(step): not on the keyboard bar \(f) \(done.frame)") }
  }

  func checkMenus(_ step: String) throws {
    for (menu, item) in [("Bullets", "Dots"), ("Numbers", "Connected steps"), ("Add", "Field")] {
      tool(menu).tap()
      try shot("\(step)-menu-\(menu)")
      let first = web.descendants(matching: .any)[item].firstMatch
      XCTAssert(first.exists, "\(step): \(menu) did not open")
      if first.exists { XCTAssert(first.frame.maxY <= bar.frame.minY + 1, "\(step): \(menu) not above the toolbar") }
      XCTAssert(app.keyboards.firstMatch.exists, "\(step): \(menu) closed the keyboard")
      tool(menu).tap()
    }
  }

  func run(zoom: CGFloat) throws {
    for (at, label) in zip(["top", "middle", "end"], fields) {
      let step = "z\(zoom)-\(at)"
      focus(label)
      if zoom > 1 { web.pinch(withScale: zoom, velocity: 2) }
      try shot("\(step)-1-focused")
      checkBar(step)
      app.typeText("qa")
      try shot("\(step)-2-typed")
      let typed = web.staticTexts.matching(NSPredicate(format: "label CONTAINS 'qa'")).firstMatch
      XCTAssert(typed.exists && typed.frame.maxY <= bar.frame.minY, "\(step): typed line hidden")
      try checkMenus(step)
      web.pinch(withScale: 0.2, velocity: -2)
      try shot("\(step)-3-pinched-out")
      if app.buttons["Done"].firstMatch.exists { app.buttons["Done"].firstMatch.tap() }
    }
  }

  func testRest() throws { try run(zoom: 1) }
  func testZoom17() throws { try run(zoom: 1.7) }
  func testZoom3() throws { try run(zoom: 3) }

  func testRotate() throws {
    focus(fields[0])
    for (name, o) in [("landscape", UIDeviceOrientation.landscapeLeft), ("portrait", .portrait)] {
      XCUIDevice.shared.orientation = o
      try shot("rotate-\(name)")
      checkBar(name)
    }
  }

  // Return at the end of an item adds one; return on the empty one leaves
  func testEnter() throws {
    for (menu, item) in [("Bullets", "Dots"), ("Add", "Table")] {
      focus(fields[0])
      tool(menu).tap()
      web.descendants(matching: .any)[item].firstMatch.tap()
      if item == "Table" {
        for _ in 0..<8 { app.buttons["Next"].firstMatch.tap() }
      }
      app.typeText("qa")
      try shot("enter-\(item)-0")
      for n in 1...3 {
        app.typeText("\n")
        try shot("enter-\(item)-\(n)")
      }
      app.typeText("after")
      try shot("enter-\(item)-4-after")
      if item == "Table" {
        web.staticTexts["qa"].firstMatch.tap()
        tool("Table").tap()
        try shot("cell-menu")
        let add = web.descendants(matching: .any)["Add a line in the cell"].firstMatch
        XCTAssert(add.exists, "no Add a line in the cell")
        if add.exists { add.tap(); app.typeText("line2"); try shot("cell-line") }
      }
    }
  }

  func testNextPrevious() throws {
    focus(fields[0])
    for name in ["Next", "Next", "Previous"] {
      let b = app.buttons[name].firstMatch
      XCTAssert(b.exists && b.isEnabled, "\(name) unavailable")
      b.tap()
      try shot("keys-\(name)-\(Int(Date().timeIntervalSince1970))")
      checkBar(name)
    }
  }
}
