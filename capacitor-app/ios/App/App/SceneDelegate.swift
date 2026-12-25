import UIKit
import WebKit

// Handles iOS Home Screen Quick Actions without intercepting openURLContexts (App.swift owns .onOpenURL).
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let map: [String: String] = [
            "com.dtbrand.app.shop": "https://dt.dt-brands.workers.dev/shop",
            "com.dtbrand.app.cart": "https://dt.dt-brands.workers.dev/cart",
            "com.dtbrand.app.track": "https://dt.dt-brands.workers.dev/track",
            "com.dtbrand.app.account": "https://dt.dt-brands.workers.dev/account",
        ]
        guard let target = map[shortcutItem.type], let url = URL(string: target) else {
            completionHandler(false)
            return
        }
        DispatchQueue.main.async {
            if let rootView = windowScene.windows.first?.rootViewController?.view,
               let webView = Self.findWebView(in: rootView) {
                webView.load(URLRequest(url: url))
                completionHandler(true)
                return
            }
            UIApplication.shared.open(url, options: [:], completionHandler: completionHandler)
        }
    }

    private static func findWebView(in view: UIView) -> WKWebView? {
        if let webView = view as? WKWebView {
            return webView
        }
        for subview in view.subviews {
            if let found = findWebView(in: subview) {
                return found
            }
        }
        return nil
    }
}
