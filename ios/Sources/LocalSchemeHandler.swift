import Foundation
import WebKit

/// Serves the bundled Vite production build (`www/`) via custom `flow8://app/...` URL scheme
/// so ES modules, localStorage, and offline gig usage all work natively with zero Wi-Fi needed.
final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    private let wwwRoot: URL?

    override init() {
        self.wwwRoot = Bundle.main.resourceURL?.appendingPathComponent("www", isDirectory: true)
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let reqUrl = urlSchemeTask.request.url, let root = wwwRoot else {
            urlSchemeTask.didFailWithError(NSError(domain: "Flow8Scheme", code: 404))
            return
        }

        var path = reqUrl.path
        if path.isEmpty || path == "/" {
            path = "/index.html"
        }
        let relative = path.hasPrefix("/") ? String(path.dropFirst()) : path
        var fileUrl = root.appendingPathComponent(relative)

        if !FileManager.default.fileExists(atPath: fileUrl.path) {
            // SPA fallback to index.html
            fileUrl = root.appendingPathComponent("index.html")
        }

        do {
            let data = try Data(contentsOf: fileUrl)
            let mime = Self.mimeType(for: fileUrl.pathExtension.lowercased())
            let response = HTTPURLResponse(
                url: reqUrl,
                statusCode: 200,
                httpVersion: "HTTP/1.1",
                headerFields: [
                    "Content-Type": mime,
                    "Content-Length": "\(data.count)",
                    "Cache-Control": "no-cache",
                    "Access-Control-Allow-Origin": "*"
                ]
            )!
            urlSchemeTask.didReceive(response)
            urlSchemeTask.didReceive(data)
            urlSchemeTask.didFinish()
        } catch {
            urlSchemeTask.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private static func mimeType(for ext: String) -> String {
        switch ext {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "json": return "application/json; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "woff2": return "font/woff2"
        default: return "application/octet-stream"
        }
    }
}
