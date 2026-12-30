import UIKit
import WebKit

final class WebViewController: UIViewController {
    private var webView: WKWebView!
    private let bleBridge = Flow8BleBridge()
    private let schemeHandler = LocalSchemeHandler()

    override var preferredStatusBarStyle: UIStatusBarStyle {
        .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 8/255, green: 11/255, blue: 17/255, alpha: 1.0)
        // Keep iPad screen awake during live mixing sessions
        UIApplication.shared.isIdleTimerDisabled = true

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(schemeHandler, forURLScheme: "flow8")

        let contentController = WKUserContentController()
        // Signal to the React app before any JS executes that native CoreBluetooth is active
        let bootScript = WKUserScript(
            source: "window.flow8NativeBle = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        contentController.addUserScript(bootScript)
        contentController.add(bleBridge, name: "flow8Ble")
        config.userContentController = contentController

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        bleBridge.webView = webView

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor)
        ])

        if let url = URL(string: "flow8://app/index.html") {
            webView.load(URLRequest(url: url))
        }
    }
}
