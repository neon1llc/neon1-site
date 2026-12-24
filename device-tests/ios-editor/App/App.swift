// A browser with an address bar at the top and a row of buttons at the foot, both going away as the page scrolls down and
// coming back as it scrolls up, as DuckDuckGo's do on an iPhone
import UIKit
import WebKit

@main final class App: UIResponder, UIApplicationDelegate {
  var window: UIWindow?
  func application(_ app: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    window = UIWindow(frame: UIScreen.main.bounds)
    window?.rootViewController = Browser()
    window?.makeKeyAndVisible()
    return true
  }
}

final class Browser: UIViewController, UIScrollViewDelegate {
  let web = WKWebView(), head = UILabel(), foot = UILabel()
  var headTop: NSLayoutConstraint!, footBottom: NSLayoutConstraint!, last: CGFloat = 0, away = false
  override func viewDidLoad() {
    view.backgroundColor = .systemBackground
    head.text = "address"; foot.text = "back   forward   tabs"
    for l in [head, foot] { l.textAlignment = .center; l.backgroundColor = .systemOrange }
    for v in [web, head, foot] as [UIView] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
    let safe = view.safeAreaLayoutGuide
    headTop = head.topAnchor.constraint(equalTo: safe.topAnchor)
    footBottom = foot.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
    NSLayoutConstraint.activate([headTop, footBottom, head.heightAnchor.constraint(equalToConstant: 52), foot.heightAnchor.constraint(equalToConstant: 49),
      web.topAnchor.constraint(equalTo: head.bottomAnchor), web.bottomAnchor.constraint(equalTo: foot.topAnchor)] + [web, head, foot].flatMap { [$0.leadingAnchor.constraint(equalTo: view.leadingAnchor), $0.trailingAnchor.constraint(equalTo: view.trailingAnchor)] })
    web.scrollView.delegate = self
    web.isInspectable = true
    let url = ProcessInfo.processInfo.environment["PAGE"] ?? "http://127.0.0.1:8090/knowledge/forms/discovery/"
    web.load(URLRequest(url: URL(string: url)!))
  }
  func scrollViewDidScroll(_ s: UIScrollView) {
    let y = s.contentOffset.y, d = y - last
    last = y
    guard s.isDragging, abs(d) > 2, y > 0 else { return }
    let go = d > 0
    guard go != away else { return }
    away = go
    headTop.constant = go ? -52 : 0
    footBottom.constant = go ? 49 : 0
    UIView.animate(withDuration: 0.2) { self.view.layoutIfNeeded() }
  }
}
