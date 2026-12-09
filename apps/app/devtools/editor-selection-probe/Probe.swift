import AppKit
import WebKit
import Foundation

final class Probe: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    let file: URL
    var window: NSWindow!
    var web: WKWebView!
    init(file: URL) { self.file = file }
    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "trace")
        config.userContentController.add(self, name: "copyEvidence")
        web = WKWebView(frame: .zero, configuration: config)
        if #available(macOS 13.3, *) { web.isInspectable = true }
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1060, height: 900),
            styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "Clutter — isolated WebKit selection probe"
        window.contentView = web
        window.delegate = self
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        web.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let text = message.body as? String else { return }
        if message.name == "trace" { print(text); fflush(stdout) }
        if message.name == "copyEvidence" {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(text, forType: .string)
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fputs("Probe navigation failed: \(error)\n", stderr)
    }
    func windowWillClose(_ notification: Notification) { NSApp.terminate(nil) }
}
guard CommandLine.arguments.count == 2 else { fatalError("Expected local HTML path") }
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = Probe(file: URL(fileURLWithPath: CommandLine.arguments[1]))
app.delegate = delegate
app.run()
