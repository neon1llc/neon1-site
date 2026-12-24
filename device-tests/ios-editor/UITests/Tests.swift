import XCTest

// device-tests/ios-editor/UITests/Tests.swift - Pinch in and out, in Safari and in the app.
// PAGE picks the address (default example.com), OUT the folder screenshots go to.
final class Tests: XCTestCase {
  let env = ProcessInfo.processInfo.environment
  var page: String { env["PAGE"] ?? "https://example.com" }
  var out: String { env["OUT"] ?? "/private/tmp/editor-shots" }

  func shot(_ name: String) throws {
    Thread.sleep(forTimeInterval: 1)
    try FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
    try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(out)/\(name).png"))
  }

  func testSafariPinch() throws {
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    XCUIDevice.shared.system.open(URL(string: page)!)
    let web = safari.webViews.firstMatch
    XCTAssert(web.waitForExistence(timeout: 30))
    Thread.sleep(forTimeInterval: 3)
    try shot("safari-1-loaded")
    web.pinch(withScale: 3, velocity: 2)
    try shot("safari-2-zoomed-in")
    web.pinch(withScale: 0.3, velocity: -2)
    try shot("safari-3-zoomed-out")
  }

  func testAppPinch() throws {
    let app = XCUIApplication()
    app.launchEnvironment["URL"] = page
    app.launch()
    let web = app.webViews.firstMatch
    XCTAssert(web.waitForExistence(timeout: 30))
    Thread.sleep(forTimeInterval: 3)
    try shot("app-1-loaded")
    web.pinch(withScale: 3, velocity: 2)
    try shot("app-2-zoomed-in")
    web.pinch(withScale: 0.3, velocity: -2)
    try shot("app-3-zoomed-out")
  }
}
