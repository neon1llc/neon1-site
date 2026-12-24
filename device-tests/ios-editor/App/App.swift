// device-tests/ios-editor/App/App.swift - A bare web view that loads the address in URL.

import SwiftUI
import WebKit

struct Web: UIViewRepresentable {
  func makeUIView(context: Context) -> WKWebView {
    let v = WKWebView()
    v.isInspectable = true
    let s = ProcessInfo.processInfo.environment["URL"] ?? "https://example.com"
    v.load(URLRequest(url: URL(string: s)!))
    return v
  }
  func updateUIView(_ v: WKWebView, context: Context) {}
}

@main struct Host: App {
  var body: some Scene { WindowGroup { Web().ignoresSafeArea(.container, edges: .bottom) } }
}
