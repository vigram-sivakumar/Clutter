#!/usr/bin/env bash
# Isolated feasibility probe only. No app entrypoint, production command, cache, or dependency changes.
# Run on macOS with existing npm dependencies: bash apps/app/devtools/collection-preview-snapshot.sh
# Optional --welcome (shipped guide notes), --tauri-welcome (disposable Tauri runtime),
# --visible-reference (nonactivating),
# --diagnose-hidden or --foreground-reference (focused diagnostic).
# Only --foreground-reference intentionally activates a synthetic test window. Never use that mode in production.
# No production styles are reimplemented. Only fixture host geometry/background is set here.
set -euo pipefail
if [[ $(uname -s) != Darwin ]]; then echo 'Requires real macOS WebKit/AppKit.' >&2; exit 1; fi
mode=hidden
case "${1:-}" in
  --visible-reference) mode=visible-reference; shift ;;
  --diagnose-hidden) mode=diagnose-hidden; shift ;;
  --welcome) mode=welcome; shift ;;
  --tauri-welcome) mode=tauri-welcome; shift ;;
  --tauri-focus) mode=tauri-focus; shift ;;
  --foreground-reference) mode=foreground-reference; shift ;;
esac
if [[ $# != 0 ]]; then echo 'Usage: collection-preview-snapshot.sh [--welcome|--tauri-welcome|--tauri-focus|--visible-reference|--diagnose-hidden|--foreground-reference]' >&2; exit 2; fi
app=$(cd "$(dirname "$0")/.." && pwd)
fixture=$(mktemp -d "$app/devtools/collection-preview-probe.XXXXXX")
out=$(mktemp -d "${TMPDIR:-/tmp}/clutter-preview-probe.XXXXXX")
server_pid=''
example=''
cleanup() { if [[ -n "$server_pid" ]]; then kill "$server_pid" 2>/dev/null || true; wait "$server_pid" 2>/dev/null || true; fi; if [[ -n "$example" ]]; then rm -f "$example"; fi; rm -rf "$fixture"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
echo "Evidence directory: $out"
port=17421
if ! command -v xcrun >/dev/null; then echo 'Xcode command-line tools are required.' >&2; exit 1; fi
cat > "$fixture/index.html" <<'HTML'
<!doctype html>
<html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Isolated body snapshot probe</title></head>
<body><main id="capture" class="markdown__editor" inert></main><script type="module" src="./fixture.ts"></script></body></html>
HTML
cat > "$fixture/fixture.ts" <<'TS'
import '@design-system/tokens.css';
import '@design-system/theme.css';
import '@design-system/syntax-tokens.css';
import '@styles/base.css';
import '@styles/font.css';
import '@styles/utilities.css';
import '@features/markdown/editor/MarkdownEditor.css';
import '@features/markdown/editor/codemirror/media-presentation/embedLayout.css';
import '@features/markdown/editor/codemirror/media-presentation/invalidEmbedCard.css';
import '@features/markdown/editor/codemirror/media-presentation/MediaFloatingControls.css';
import { forceParsing, syntaxTree } from '@codemirror/language';
import { historyField } from '@codemirror/commands';
import { buildEditorExtensions } from '@features/markdown/editor/codemirror/buildEditorExtensions';
import { createEditorView } from '@features/markdown/editor/codemirror/createEditorView';
import { fencedCodeVisualBounds } from '@features/markdown/editor/codemirror/fenced-code/fencedCodeBlockGeometry';
import { docRelativeBase } from '@features/markdown/editor/codemirror/editorGeometry';
import { bundledWelcomeManifest, WELCOME_GUIDE_FOLDER, WELCOME_GUIDE_ORDER } from '@core/application/welcome-content/welcomeContentManifest';
import { FrontmatterParser } from '@core/vault/ingest/FrontmatterParser';
import { fallbackWikiLinkResolution, type ResolveWikiLink } from '@features/markdown/editor/codemirror/wikilink/wikiLinkResolution';

// Only synthetic content or the repository's shipped guide files. No user Space, IPC or user files.
const host = document.querySelector<HTMLElement>('#capture')!;
host.style.marginInline = 'auto'; // Outside CM6-managed lines/blocks.
document.body.style.background = 'var(--surface-primary)';
const destination = 'https://example.invalid/specification?revision=123456789';
const short = '# Project checklist\n\n- [ ] Review [**design specification**](' + destination + ')\n- [x] Initial review\n\n| Task | Reference | Status |\n| :--- | :--- | ---: |\n| **Design** | [Specification](' + destination + ') | Pending |\n| Development | `buildEditor` | Done |\n\n> Review outstanding items.\n\n```ts\nconst ready = true;\n```';
const long = short + '\n\n' + Array.from({ length: 80 }, (_, i) => 'Paragraph ' + (i + 1) + ': The canonical editor width controls wrapping and layout.').join('\n\n');
const trailing = short + '\n';
const noop = () => undefined;
const welcomeMode = ['welcome', 'tauri-welcome', 'tauri-focus'].includes(new URLSearchParams(location.search).get('mode') ?? '');
const welcomeNotes = new Map<string, { title: string; path: string; body: string; id: string; emoji: string | null }>();
const welcomeResolver: ResolveWikiLink = (path, alias) => {
  // Test-only exact shipped identities, not an independent production path resolver.
  const target = Array.from(welcomeNotes.values()).find(n => n.path === path || n.title === path);
  return target ? { status: 'resolved', pageId: target.id, displayLabel: alias ?? target.title, icon: 'note', emoji: target.emoji, activate: noop }
    : fallbackWikiLinkResolution(path, alias);
};
async function loadWelcome() {
  const parser = new FrontmatterParser();
  const manifest = bundledWelcomeManifest();
  for (const [index, title] of WELCOME_GUIDE_ORDER.entries()) {
    const path = WELCOME_GUIDE_FOLDER + '/' + title + '.md';
    const entry = manifest.entries.find(e => e.kind === 'markdown' && e.path === path);
    if (!entry || entry.kind !== 'markdown') throw new Error('Missing shipped guide: ' + path);
    const raw = await entry.load();
    const parsed = parser.parse(raw);
    if (!parsed.frontmatter.id) throw new Error('Missing shipped note ID: ' + path);
    welcomeNotes.set('welcome-' + String(index + 1).padStart(2, '0'), { title, path: path.slice(0, -3), body: parsed.body, id: parsed.frontmatter.id, emoji: typeof parsed.frontmatter.icon === 'string' ? parsed.frontmatter.icon : null });
  }
}
let view: ReturnType<typeof createEditorView> | undefined;
let generation = 0;
let fontsReady = false;
let fixtureName = '';
let source = '';
let measureReads = 0;
let measureWrites = 0;
let frameCallbacks = 0;
let measureRequests = 0;
function requestDiagnosticMeasure(editor: NonNullable<typeof view>) {
  const current = generation;
  measureRequests++;
  editor.requestMeasure({
    read() { if (current === generation && editor === view) measureReads++; return null; },
    write() { if (current === generation && editor === view) measureWrites++; },
  });
  requestAnimationFrame(() => { if (current === generation && editor === view) frameCallbacks++; });
}
const probe = {
  fixtures() { return welcomeMode ? Array.from(welcomeNotes.keys()) : ['short', 'trailing', 'long']; },
  mount(name: string, theme: string) {
    const current = ++generation;
    view?.destroy();
    document.documentElement.dataset.theme = theme;
    fixtureName = name;
    const welcome = welcomeNotes.get(name);
    if (welcomeMode && !welcome) throw new Error('Unknown shipped fixture: ' + name);
    source = welcome ? welcome.body : name === 'long' ? long : name === 'trailing' ? trailing : short;
    fontsReady = false;
    measureReads = measureWrites = frameCallbacks = measureRequests = 0;
    view = createEditorView({ doc: source, parent: host, readOnly: true, enableHistory: false, enableFolding: false,
      extensions: buildEditorExtensions({ readOnly: true, hostPageId: welcome?.id ?? 'synthetic-preview-probe',
        resolveWikiLink: welcome ? () => welcomeResolver : noop, resolvePageEmbed: noop,
        resolveEmbedImage: () => () => ({ status: 'unresolved', alt: '' }),
        resolveEmbedPdf: () => () => ({ status: 'non-pdf' }),
        resolveImageSrc: noop, resolveDate: noop, resolveTag: noop,
        onImageClick: noop, onOpenImageMenu: noop, onPdfEmbedClick: noop, onOpenPdfMenu: noop,
      }),
    });
    forceParsing(view, view.state.doc.length, 100);
    requestDiagnosticMeasure(view);
    void document.fonts.ready.then(() => {
      if (generation !== current || !view) return;
      fontsReady = true;
      requestDiagnosticMeasure(view);
    });
    return current;
  },
  measure() {
    if (!view) return false;
    requestDiagnosticMeasure(view);
    // Public layout query that flushes pending measurement in the upstream CM6 implementation.
    // Unlike lineBlockAt(pos), elementAtHeight(height) calls readMeasured(). Verify the actual
    // installed version below and compare immediate pre/post states; no private API or visual changes.
    const before = { contentHeight: view.contentHeight, measureReads, measureWrites, frameCallbacks };
    const block = view.elementAtHeight(0);
    const after = { contentHeight: view.contentHeight, measureReads, measureWrites, frameCallbacks };
    return { before, after, block: { from: block.from, to: block.to, top: block.top, height: block.height } };
  },
  implementation() {
    if (!view) return null;
    return { lineBlockAt: view.lineBlockAt.toString(), elementAtHeight: view.elementAtHeight.toString(), requestMeasure: view.requestMeasure.toString() };
  },
  state() {
    if (!view) return { ready: false };
    const contentHeightBeforeRead = view.contentHeight;
    const measureBeforeRead = { measureReads, measureWrites, frameCallbacks, measureRequests };
    const rect = host.getBoundingClientRect();
    const widthToken = parseFloat(getComputedStyle(host).getPropertyValue('--editor-width-max'));
    const table = host.querySelector('.cm-table-widget table');
    const label = Array.from(host.querySelectorAll('.tok-strong')).some(node => node.textContent === 'design specification');
    const valid = view.state.readOnly && view.state.doc.toString() === source && !view.state.field(historyField, false)
      && view.contentDOM.getAttribute('contenteditable') === 'false' && host.hasAttribute('inert')
      && host.querySelectorAll('.cm-editor').length === 1 && (welcomeMode || (!!table && label && !host.textContent?.includes(destination)));
    // Read the existing renderer's geometry, not a second code-block painter.
    const describe = (element: Element) => {
      const r = element.getBoundingClientRect();
      const s = getComputedStyle(element);
      return { x: r.x - rect.x, y: r.y - rect.y, width: r.width, height: r.height,
        display: s.display, visibility: s.visibility, opacity: s.opacity, background: s.backgroundColor,
        border: s.border, zIndex: s.zIndex, position: s.position, overflow: s.overflow };
    };
    const fences: { from: number; to: number; top: number; bottom: number; visualTop: number; visualBottom: number }[] = [];
    syntaxTree(view.state).iterate({ enter(node) {
      if (node.name !== 'FencedCode' || !view) return;
      const top = view.lineBlockAt(node.from).top;
      const bottom = view.lineBlockAt(Math.max(node.from, node.to - 1)).bottom;
      const bounds = fencedCodeVisualBounds(view, node);
      fences.push({ from: node.from, to: node.to, top, bottom, visualTop: bounds.top, visualBottom: bounds.bottom });
    } });
    const markers = Array.from(host.querySelectorAll('.cm-fenced-code-bg')).map(describe);
    const codeLines = Array.from(host.querySelectorAll('.cm-code-block-line')).map(describe);
    const layers = Array.from(host.querySelectorAll('.cm-fenced-code-bg-layer')).map(describe);
    const expectedMarkers = welcomeMode ? (codeLines.length ? 1 : 0) : 1;
    const surfaceReady = markers.length === expectedMarkers && markers.every(m => m.width > 0 && m.height > 0 && m.display !== 'none' && m.visibility !== 'hidden' && m.opacity !== '0');
    const base = docRelativeBase(view);
    const contentRect = view.contentDOM.getBoundingClientRect();
    const geometryMatches = surfaceReady && (expectedMarkers === 0 || (codeLines.length > 0 && Math.abs(markers[0]!.y - codeLines[0]!.y) < 1 && Math.abs(markers[0]!.height - (codeLines[codeLines.length - 1]!.y + codeLines[codeLines.length - 1]!.height - codeLines[0]!.y)) < 1));
    return { fences, markers, codeLines, layers, surfaceReady, geometryMatches, visibleRanges: view.visibleRanges, viewport: view.viewport,
      inView: view.inView, documentTop: view.documentTop, documentPadding: view.documentPadding,
      baseTop: base.top - rect.y, contentDOMHeight: contentRect.height,
      contentHeightBeforeRead, measureBeforeRead, measureReads, measureWrites, frameCallbacks, measureRequests,
      contentHeight: view.contentHeight,
      ready: fontsReady && valid && Number.isFinite(widthToken) && Math.abs(rect.width - widthToken) < 0.5 && rect.height > 0,
      generation, fixtureName, noteTitle: welcomeNotes.get(fixtureName)?.title ?? fixtureName, notePath: welcomeNotes.get(fixtureName)?.path ?? null,
      theme: document.documentElement.dataset.theme, fontsReady, valid, label,
      blankLines: source.split('\n').filter(line => line.trim() === '').length,
      rows: table?.querySelectorAll('tr').length ?? 0, widthToken, x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      viewportWidth: innerWidth, viewportHeight: innerHeight, dpr: devicePixelRatio, sourceLength: source.length,
      visible: document.visibilityState, focused: document.hasFocus() };
  },
  dispose() { view?.destroy(); view = undefined; return host.querySelectorAll('.cm-editor').length; },
};
if (welcomeMode) {
  void loadWelcome().then(() => Object.assign(window, { snapshotProbe: probe })).catch(error => {
    Object.assign(window, { snapshotProbeError: String(error) });
    console.error(error);
  });
} else Object.assign(window, { snapshotProbe: probe });
TS
cat > "$out/probe.swift" <<'SWIFT'
import AppKit
import Foundation
import WebKit

// Native-only assertion: JS DOM tests cannot prove hidden WebKit rasterisation or window focus.
// This standalone harness uses Apple's public API; Tauri IPC/asset permissions remain a later gate.
enum ProbeError: Error { case failure(String) }

// Diagnostic only. Observe the activation lifecycle, without activating or restoring
// any application. Keep the trace on disk even if Tauri exits before capture.
private var focusTrace: FileHandle?
private var focusObservers: [NSObjectProtocol] = []
private var focusSequence = 0
private func recordFocus(_ stage: String, window: NSWindow? = nil, subject: NSRunningApplication? = nil) {
    guard let trace = focusTrace else { return }
    let front = NSWorkspace.shared.frontmostApplication
    let app = NSApp
    focusSequence += 1
    let row: [String: Any] = [
        "sequence": focusSequence, "uptime": ProcessInfo.processInfo.systemUptime, "stage": stage,
        "ownPID": ProcessInfo.processInfo.processIdentifier,
        "foregroundPID": front?.processIdentifier as Any? ?? NSNull(),
        "foregroundBundle": front?.bundleIdentifier as Any? ?? NSNull(),
        "foregroundName": front?.localizedName as Any? ?? NSNull(),
        "subjectPID": subject?.processIdentifier as Any? ?? NSNull(),
        "subjectBundle": subject?.bundleIdentifier as Any? ?? NSNull(),
        "applicationActive": app?.isActive as Any? ?? NSNull(),
        "activationPolicy": app?.activationPolicy().rawValue as Any? ?? NSNull(),
        "windowVisible": window?.isVisible as Any? ?? NSNull(),
        "windowKey": window?.isKeyWindow as Any? ?? NSNull(),
        "windowMain": window?.isMainWindow as Any? ?? NSNull()
    ]
    do {
        var data = try JSONSerialization.data(withJSONObject: row, options: [.sortedKeys])
        data.append(10)
        try trace.write(contentsOf: data)
    } catch {
        fputs("Focus trace write failed: \(error)\n", stderr)
    }
}
private func beginFocusTrace(_ directory: String) -> Int32 {
    let url = URL(fileURLWithPath: directory).appendingPathComponent("focus-timeline.jsonl")
    // Observe before creating NSApplication; do not initialise it just to sample it.
    do {
        try Data().write(to: url)
        focusTrace = try FileHandle(forWritingTo: url)
    } catch {
        fputs("Focus trace open failed: \(error)\n", stderr)
        return -1
    }
    let workspace = NSWorkspace.shared.notificationCenter
    for (notification, label) in [
        (NSWorkspace.didActivateApplicationNotification, "workspace.didActivate"),
        (NSWorkspace.didDeactivateApplicationNotification, "workspace.didDeactivate")
    ] {
        focusObservers.append(workspace.addObserver(forName: notification, object: nil, queue: .main) { note in
            recordFocus(label, subject: note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)
        })
    }
    let center = NotificationCenter.default
    for (notification, label) in [
        (NSApplication.didBecomeActiveNotification, "application.didBecomeActive"),
        (NSApplication.didResignActiveNotification, "application.didResignActive"),
        (NSWindow.didBecomeKeyNotification, "window.didBecomeKey"),
        (NSWindow.didResignKeyNotification, "window.didResignKey"),
        (NSWindow.didBecomeMainNotification, "window.didBecomeMain"),
        (NSWindow.didResignMainNotification, "window.didResignMain")
    ] {
        focusObservers.append(center.addObserver(forName: notification, object: nil, queue: .main) { note in
            recordFocus(label, window: note.object as? NSWindow)
        })
    }
    let initialPID = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1
    recordFocus("process.entry")
    return initialPID
}
// Shared capture logic: standalone and Tauri use the same readiness, PNG encoding and geometry assertions.
func runProbe(application: NSApplication, window: NSWindow, webview: WKWebView, mode: String,
              output: URL, urlString: String, frontBefore: pid_t?, previousApp: NSRunningApplication?,
              ownsWindow: Bool) -> Int32 {
let foregroundReference = mode == "foreground-reference"
let focusMode = mode == "tauri-focus"
let welcomeMode = mode == "welcome" || mode == "tauri-welcome" || focusMode
let diagnostic = foregroundReference || mode == "diagnose-hidden" || welcomeMode
let visibleReference = mode == "visible-reference"
func awaitCallback<T>(_ seconds: TimeInterval, _ start: (@escaping (Result<T, Error>) -> Void) -> Void) throws -> T {
    var result: Result<T, Error>?
    start { result = $0 }
    let deadline = Date().addingTimeInterval(seconds)
    while result == nil && Date() < deadline {
        RunLoop.current.run(until: Date().addingTimeInterval(0.025))
    }
    guard let result = result else { throw ProbeError.failure("Callback timed out") }
    return try result.get()
}
func js(_ expression: String) throws -> Any {
    try awaitCallback(10) { done in
        webview.evaluateJavaScript(expression) { value, error in
            if let error = error { done(.failure(error)) } else { done(.success(value ?? NSNull())) }
        }
    }
}
func waitFor(_ predicate: () throws -> Bool) throws {
    let deadline = Date().addingTimeInterval(30)
    while Date() < deadline {
        if try predicate() { return }
        RunLoop.current.run(until: Date().addingTimeInterval(0.15))
    }
    throw ProbeError.failure("Readiness deadline exceeded; hidden renderer may be throttled")
}
func number(_ state: [String: Any], _ key: String) throws -> CGFloat {
    guard let n = state[key] as? NSNumber, n.doubleValue.isFinite else { throw ProbeError.failure("Invalid geometry: \(key)") }
    return CGFloat(n.doubleValue)
}
var results: [[String: Any]] = []
var failures: [String] = []
var foregroundGate: [String: Any] = [:]
var implementation: [String: Any] = [:]
func writeReport() {
    let report: [String: Any] = ["mode": mode, "os": ProcessInfo.processInfo.operatingSystemVersionString,
        "architecture": ProcessInfo.processInfo.environment["HOSTTYPE"] ?? "see architecture.txt",
        "windowVisible": window.isVisible, "windowKey": window.isKeyWindow,
        "frontmostBefore": frontBefore as Any? ?? NSNull(),
        "frontmostAfter": NSWorkspace.shared.frontmostApplication?.processIdentifier as Any? ?? NSNull(),
        "results": results, "failures": failures, "foregroundGate": foregroundGate, "implementation": implementation]
    if let data = try? JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys]) {
        try? data.write(to: output.appendingPathComponent("report.json"), options: .atomic)
    }
}
do {
    guard let url = URL(string: urlString), url.scheme == "http", url.host == "127.0.0.1" else { throw ProbeError.failure("Expected loopback fixture URL") }
    recordFocus("fixture.beforeLoad", window: window)
    webview.load(URLRequest(url: url))
    try waitFor {
        if let error = try js("window.snapshotProbeError") as? String { throw ProbeError.failure(error) }
        return (try js("typeof window.snapshotProbe === 'object'")) as? Bool == true
    }
    guard let allFixtures = try js("window.snapshotProbe.fixtures()") as? [String], !allFixtures.isEmpty else { throw ProbeError.failure("No fixtures loaded") }
    if welcomeMode && allFixtures.count != 11 { throw ProbeError.failure("Expected 11 shipped guide notes") }
    let fixtures = focusMode ? allFixtures.filter { $0 == "welcome-09" } : allFixtures
    if focusMode && fixtures.count != 1 { throw ProbeError.failure("Expected Code blocks guide fixture") }
    recordFocus("fixture.ready", window: window)
    if foregroundReference {
        print("Foreground reference: keep this synthetic window active until the diagnostic finishes.")
        try waitFor {
            let visibility = try js("document.visibilityState") as? String
            foregroundGate = ["documentVisibility": visibility ?? "unknown", "applicationActive": application.isActive, "windowKey": window.isKeyWindow, "windowVisible": window.isVisible]
            return visibility == "visible" && application.isActive && window.isKeyWindow
        }
    }
    for theme in ["light", "dark"] {
        for name in fixtures {
            recordFocus("mount.before.\(theme).\(name)", window: window)
            _ = try js("window.snapshotProbe.mount('\(name)', '\(theme)')")
            var state: [String: Any] = [:]
            var previous = ""
            var stable = 0
            var initialState: [String: Any] = [:]
            var beforeExtraMeasure: [String: Any] = [:]
            var measurementFlush: [String: Any] = [:]
            do {
                try waitFor {
                    state = try js("window.snapshotProbe.state()") as? [String: Any] ?? [:]
                    if initialState.isEmpty { initialState = state }
                    guard state["ready"] as? Bool == true, welcomeMode || state["rows"] as? Int == 3 else { stable = 0; previous = ""; return false }
                    let geometry: [String: Any] = ["x": state["x"] ?? 0, "y": state["y"] ?? 0, "width": state["width"] ?? 0, "height": state["height"] ?? 0, "markers": state["markers"] ?? [], "codeLines": state["codeLines"] ?? [], "layers": state["layers"] ?? []]
                    let key = String(decoding: try JSONSerialization.data(withJSONObject: geometry, options: [.sortedKeys]), as: UTF8.self)
                    stable = key == previous ? stable + 1 : 0
                    previous = key
                    return stable >= 2
                }
                beforeExtraMeasure = state
                if diagnostic {
                    if implementation.isEmpty { implementation = try js("window.snapshotProbe.implementation()") as? [String: Any] ?? [:] }
                    measurementFlush = try js("window.snapshotProbe.measure()") as? [String: Any] ?? [:]
                    // Bounded second observation window. The goal is to measure whether scheduling progresses,
                    // not wait indefinitely for a missing marker or treat elapsed time as correctness.
                    let until = Date().addingTimeInterval(1)
                    while Date() < until {
                        RunLoop.current.run(until: Date().addingTimeInterval(0.1))
                    }
                    state = try js("window.snapshotProbe.state()") as? [String: Any] ?? [:]
                }
            } catch {
                results.append(["theme": theme, "fixture": name, "readiness": state, "error": String(describing: error)])
                failures.append("\(theme)/\(name): \(error)")
                continue
            }
            let x = try number(state, "x"), y = try number(state, "y")
            let width = try number(state, "width"), bodyHeight = try number(state, "height")
            // The 960px height is a candidate derived from the existing 3:4 card.
            for cap in (diagnostic ? [720] : [720, 960]) {
                let height = min(bodyHeight, CGFloat(cap))
                // WKSnapshotConfiguration takes a rect in the WebView coordinate system.
                // Map top-origin CSS geometry using the actual viewport/view sizes; verify scale rather than assume Retina pixels.
                let viewportWidth = try number(state, "viewportWidth"), viewportHeight = try number(state, "viewportHeight")
                let sx = webview.bounds.width / viewportWidth, sy = webview.bounds.height / viewportHeight
                let rect = CGRect(x: x * sx, y: webview.isFlipped ? y * sy : webview.bounds.height - (y + height) * sy, width: width * sx, height: height * sy)
                guard webview.bounds.contains(rect), height > 0 else { failures.append("Capture rectangle outside WebView: \(rect)"); continue }
                for targetPixels in (diagnostic ? [720] : [720, 960, 1440]) {
                    let config = WKSnapshotConfiguration()
                    config.rect = rect
                    let backingScale = try number(state, "dpr")
                    guard backingScale > 0 else { throw ProbeError.failure("Invalid backing scale") }
                    // V1 measured actual output = snapshotWidth * DPR. Verify this experimentally, not by assumption.
                    config.snapshotWidth = NSNumber(value: Double(targetPixels) / Double(backingScale))
                    config.afterScreenUpdates = true
                    let stem = "\(theme)-\(name)-cap\(cap)-target\(targetPixels)px"
                    recordFocus("capture.before.\(stem)", window: window)
                    let start = Date()
                    do {
                        let image: NSImage = try awaitCallback(15) { done in
                            webview.takeSnapshot(with: config) { image, error in
                                if let error = error { done(.failure(error)) }
                                else if let image = image { done(.success(image)) }
                                else { done(.failure(ProbeError.failure("No image returned"))) }
                            }
                        }
                        guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
                              let png = bitmap.representation(using: .png, properties: [:]) else { throw ProbeError.failure("PNG encoding failed") }
                        try png.write(to: output.appendingPathComponent(stem + ".png"), options: .atomic)
                        // Sample across the image: a flat/transparent image fails. This is not a pixel-parity assertion.
                        var colours = Set<String>()
                        for row in 0..<48 { for column in 0..<48 {
                            let px = min(bitmap.pixelsWide - 1, column * bitmap.pixelsWide / 48)
                            let py = min(bitmap.pixelsHigh - 1, row * bitmap.pixelsHigh / 48)
                            if let c = bitmap.colorAt(x: px, y: py)?.usingColorSpace(.deviceRGB), c.alphaComponent > 0.1 {
                                colours.insert("\(Int(c.redComponent * 255)),\(Int(c.greenComponent * 255)),\(Int(c.blueComponent * 255))")
                            }
                        } }
                        let aspectMatches = abs(Double(bitmap.pixelsWide) / Double(bitmap.pixelsHigh) - Double(width / height)) < 0.02
                        let hidden = !window.isVisible && !window.isKeyWindow && !application.isActive
                        let afterCapture = try js("window.snapshotProbe.state()") as? [String: Any] ?? [:]
                        let modeMatches = foregroundReference ? (window.isVisible && window.isKeyWindow && application.isActive && afterCapture["visible"] as? String == "visible" && state["visible"] as? String == "visible") : visibleReference ? (window.isVisible && !window.isKeyWindow && !application.isActive) : hidden
                        recordFocus("capture.after.\(stem)", window: window)
                        let frontUnchanged = frontBefore == NSWorkspace.shared.frontmostApplication?.processIdentifier
                        let focusMatches = foregroundReference ? modeMatches : frontUnchanged
                        let sourceUnchanged = afterCapture["valid"] as? Bool == true
                        let pixelWidthMatches = bitmap.pixelsWide == targetPixels
                        let surfaceReady = state["surfaceReady"] as? Bool == true
                        let geometryMatches = state["geometryMatches"] as? Bool == true && afterCapture["geometryMatches"] as? Bool == true
                        let pass = colours.count > 1 && aspectMatches && modeMatches && focusMatches && sourceUnchanged && pixelWidthMatches && surfaceReady && (!diagnostic || geometryMatches)
                        results.append(["file": stem + ".png", "pass": pass, "body": state, "captureHeightCSS": height,
                            "targetPixelWidth": targetPixels, "pixelWidthMatches": pixelWidthMatches, "surfaceReady": surfaceReady,
                            "pixelWidth": bitmap.pixelsWide, "pixelHeight": bitmap.pixelsHigh,
                            "pngBytes": png.count, "elapsedMs": Date().timeIntervalSince(start) * 1000,
                            "sampleColours": colours.count, "aspectMatches": aspectMatches, "hidden": hidden,
                            "modeMatches": modeMatches, "geometryMatches": geometryMatches, "focusMatches": focusMatches,
                            "frontUnchanged": frontUnchanged, "sourceUnchanged": sourceUnchanged,
                            "initialState": initialState, "beforeExtraMeasure": beforeExtraMeasure, "measurementFlush": measurementFlush, "afterCapture": afterCapture])
                        if !pass {
                            let checks = [
                                ("nonblank", colours.count > 1), ("aspect", aspectMatches),
                                ("window", modeMatches), ("focus", focusMatches), ("source", sourceUnchanged),
                                ("pixel-width", pixelWidthMatches), ("code-surface", surfaceReady),
                                ("geometry", !diagnostic || geometryMatches)
                            ]
                            failures.append("\(stem): failed \(checks.filter { !$0.1 }.map { $0.0 }.joined(separator: ", "))")
                        }
                    } catch { failures.append("\(stem): \(error)"); results.append(["file": stem, "error": String(describing: error)]) }
                }
            }
            let remaining = try js("window.snapshotProbe.dispose()") as? Int
            recordFocus("dispose.after.\(theme).\(name)", window: window)
            if remaining != 0 { failures.append("CM6 teardown failed for \(theme)/\(name)") }
        }
    }
} catch { failures.append(String(describing: error)) }
recordFocus("capture.complete", window: window)
writeReport()
if ownsWindow { window.close() }
if foregroundReference && application.isActive { _ = previousApp?.activate(options: []) }
print("\(results.count) capture records; \(failures.count) failures. Evidence: \(output.path)")
for failure in failures { print("FAIL: \(failure)") }
return failures.isEmpty && results.count == (focusMode ? 2 : welcomeMode ? 22 : diagnostic ? 6 : 36) ? 0 : 1
}

#if TAURI_PREVIEW_PROBE
// A test-only C ABI. Called synchronously on Tauri's actual main-thread WebView callback.
// The WKWebView and its window are borrowed; Rust/Tauri owns their lifetime.
@_cdecl("clutter_preview_begin_trace")
public func clutterPreviewBeginTrace(_ directory: UnsafePointer<CChar>) -> Int32 {
    beginFocusTrace(String(cString: directory))
}
@_cdecl("clutter_preview_trace")
public func clutterPreviewTrace(_ stage: UnsafePointer<CChar>) {
    recordFocus(String(cString: stage))
}
@_cdecl("clutter_preview_run")
public func clutterPreviewRun(_ pointer: UnsafeMutableRawPointer, _ url: UnsafePointer<CChar>,
                              _ directory: UnsafePointer<CChar>, _ initialPID: Int32) -> Int32 {
    guard Thread.isMainThread else { print("Expected main-thread Tauri callback"); return 1 }
    let webview = Unmanaged<WKWebView>.fromOpaque(pointer).takeUnretainedValue()
    guard let window = webview.window else { print("Tauri WKWebView has no attached NSWindow"); return 1 }
    recordFocus("webview.callback", window: window)
    let urlString = String(cString: url)
    let mode = URLComponents(string: urlString)?.queryItems?.first(where: { $0.name == "mode" })?.value == "tauri-focus" ? "tauri-focus" : "tauri-welcome"
    return runProbe(application: NSApplication.shared, window: window, webview: webview,
                    mode: mode, output: URL(fileURLWithPath: String(cString: directory), isDirectory: true),
                    urlString: String(cString: url), frontBefore: initialPID == -1 ? nil : initialPID,
                    previousApp: nil, ownsWindow: false)
}
#else
// Keep executable statements inside a declaration even in an inactive conditional branch:
// swiftc -emit-library still parses the standalone branch.
@main
struct StandalonePreviewProbe {
    static func main() {
        let application = NSApplication.shared
        let mode = CommandLine.arguments[3]
        let foregroundReference = mode == "foreground-reference"
        let visibleReference = mode == "visible-reference"
        let previousApp = NSWorkspace.shared.frontmostApplication
        let frontBefore = previousApp?.processIdentifier
        _ = application.setActivationPolicy(foregroundReference ? .regular : .accessory)
        let output = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let frame = CGRect(x: 0, y: 0, width: 1000, height: 1600)
        let window = NSWindow(contentRect: frame, styleMask: foregroundReference ? [.titled, .closable] : [.borderless], backing: .buffered, defer: false)
        window.title = "Clutter — synthetic snapshot diagnostic"
        window.isReleasedWhenClosed = false
        let webview = WKWebView(frame: frame, configuration: configuration)
        window.contentView = webview
        // Only the explicit foreground diagnostic may activate the app. Production must remain hidden.
        if foregroundReference {
            window.center()
            window.makeKeyAndOrderFront(nil)
            application.activate(ignoringOtherApps: true)
        } else if visibleReference { window.orderFrontRegardless() } else { window.orderOut(nil) }
        exit(runProbe(application: application, window: window, webview: webview, mode: mode,
                      output: output, urlString: CommandLine.arguments[1], frontBefore: frontBefore,
                      previousApp: previousApp, ownsWindow: true))
    }
}
#endif
SWIFT
cd "$app"
uname -m > "$out/architecture.txt"
node -p 'JSON.parse(require("node:fs").readFileSync(require.resolve("@codemirror/view/package.json"), "utf8")).version' > "$out/codemirror-view-version.txt" 2>/dev/null || npm ls @codemirror/view --depth=0 > "$out/codemirror-view-version.txt" 2>&1 || true
node ../../node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$port" --strictPort > "$out/vite.log" 2>&1 &
server_pid=$!
url="http://127.0.0.1:$port/devtools/$(basename "$fixture")/index.html?mode=$mode"
ready=0
for _ in $(seq 1 60); do
  if ! kill -0 "$server_pid" 2>/dev/null; then cat "$out/vite.log" >&2; exit 1; fi
  if curl --silent --fail --max-time 1 "$url" | grep -q 'Isolated body snapshot probe'; then ready=1; break; fi
  sleep 0.25
done
if [[ "$ready" != 1 ]]; then echo 'Fixture server did not become ready.' >&2; exit 1; fi
if [[ "$mode" == tauri-welcome || "$mode" == tauri-focus ]]; then
  # Temporary Cargo example in the existing app crate: same locked Tauri runtime, no new deps,
  # commands, capabilities, profile migration, plugins or app startup code. Never runs in ordinary builds.
  native="$app/src-tauri"
  mkdir -p "$native/examples"
  candidate="$native/examples/clutter_preview_probe.rs"
  if [[ -e "$candidate" ]]; then echo "Refusing to overwrite $candidate" >&2; exit 1; fi
  (set -o noclobber; : > "$candidate")
  example="$candidate"
  cat > "$example" <<'RUST'
#[cfg(target_os = "macos")]
fn main() {
    use std::{ffi::{c_char, c_void, CString}, time::Duration};
    use tauri::{ActivationPolicy, WebviewUrl, WebviewWindowBuilder};
    extern "C" {
        fn clutter_preview_begin_trace(directory: *const c_char) -> i32;
        fn clutter_preview_trace(stage: *const c_char);
        fn clutter_preview_run(view: *mut c_void, url: *const c_char, directory: *const c_char, front: i32) -> i32;
    }
    let args: Vec<String> = std::env::args().collect();
    let url: tauri::Url = args[1].parse().expect("fixture URL");
    assert_eq!(url.scheme(), "http");
    assert_eq!(url.host_str(), Some("127.0.0.1"));
    let url = CString::new(url.as_str()).expect("URL without NUL");
    let output = CString::new(args[2].as_str()).expect("output without NUL");
    fn trace(stage: &str) {
        let stage = CString::new(stage).expect("trace stage without NUL");
        unsafe { clutter_preview_trace(stage.as_ptr()) };
    }
    let front = unsafe { clutter_preview_begin_trace(output.as_ptr()) };
    assert_ne!(front, -1, "Could not establish focus trace and initial foreground PID");
    trace("context.before");
    let mut context = tauri::generate_context!();
    context.config_mut().identifier = "com.vigram.clutter.previewprobe".into();
    context.config_mut().app.windows.clear();
    trace("builder.beforeRun");
    tauri::Builder::default()
        .setup(move |app| {
            trace("setup.entry");
            trace("policy.before");
            let result = app.set_activation_policy(ActivationPolicy::Accessory);
            eprintln!("Accessory policy result: {result:?}");
            trace("policy.after");
            trace("window.beforeBuild");
            let window = WebviewWindowBuilder::new(app, "collection-preview-probe", WebviewUrl::External("about:blank".parse().unwrap()))
                .visible(false)
                .focused(false)
                .focusable(false)
                .decorations(false)
                .inner_size(1000.0, 1600.0)
                .incognito(true)
                .build()?;
            trace("window.afterBuild");
            let handle = app.handle().clone();
            // A watchdog bounds native test process lifetime, including a stalled bridge.
            let watchdog = handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(600));
                eprintln!("Tauri snapshot probe watchdog expired");
                watchdog.exit(1);
            });
            trace("webview.beforeCallback");
            window.with_webview(move |platform| {
                // SAFETY: Tauri dispatches with_webview to the UI thread and owns the view for
                // this callback. Swift checks the thread and borrows the view, never frees it.
                let code = unsafe { clutter_preview_run(platform.inner(), url.as_ptr(), output.as_ptr(), front) };
                trace("process.beforeExitRequest");
                handle.exit(code);
            })?;
            trace("setup.return");
            Ok(())
        })
        .run(context)
        .expect("run isolated Tauri snapshot probe");
}
#[cfg(not(target_os = "macos"))]
fn main() { eprintln!("Native WebKit probe requires macOS"); std::process::exit(1); }
RUST
  cp "$example" "$out/tauri-probe.rs"
  echo "Compiling Swift snapshot library..."
  xcrun swiftc -swift-version 5 -parse-as-library -D TAURI_PREVIEW_PROBE -emit-library -module-name ClutterPreviewProbe \
    "$out/probe.swift" -o "$out/libClutterPreviewProbe.dylib" 2>&1 | tee "$out/swift-build.log"
  # cargo rustc forwards linker flags to the example only, retaining the existing lockfile.
  # Cargo's JSON compiler-artifact supplies the actual executable path (custom target-dir safe).
  cd "$native"
  echo "Compiling Tauri snapshot probe..."
  cargo rustc --locked --example clutter_preview_probe --message-format=json-render-diagnostics -- \
    -L "native=$out" -l dylib=ClutterPreviewProbe -C "link-arg=-Wl,-rpath,$out" \
    > "$out/cargo-build.jsonl" 2> "$out/cargo-build.log" || {
      tail -50 "$out/cargo-build.log" >&2
      echo "Compile diagnostics: $out/cargo-build.jsonl" >&2
      exit 1
    }
  # Cargo emits newline-delimited JSON, not literal backslash-n sequences.
  # Require the exact example artifact and retain an actionable failure if discovery fails.
  executable=$(node -e '
    const fs = require("node:fs");
    const rows = fs.readFileSync(process.argv[1], "utf8").split(String.fromCharCode(10));
    let executable;
    for (const line of rows) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      if (row.reason === "compiler-artifact" && row.target?.name === "clutter_preview_probe" &&
          row.target.kind?.includes("example") && typeof row.executable === "string") {
        executable = row.executable;
      }
    }
    if (!executable) throw new Error("Cargo did not report the snapshot probe executable");
    process.stdout.write(executable);
  ' "$out/cargo-build.jsonl" 2>"$out/artifact-discovery.log") || {
    cat "$out/artifact-discovery.log" >&2
    echo "Snapshot probe executable discovery failed; evidence: $out" >&2
    exit 1
  }
  if [[ ! -x "$executable" ]]; then
    echo "Cargo-reported executable is missing or not executable: $executable" >&2
    exit 1
  fi
  echo "Launching Tauri snapshot probe..."
  "$executable" "$url" "$out" 2>&1 | tee "$out/native.log"
else
  xcrun swiftc -swift-version 5 -parse-as-library "$out/probe.swift" -o "$out/standalone-probe" 2>&1 | tee "$out/swift-build.log"
  "$out/standalone-probe" "$url" "$out" "$mode" 2>&1 | tee "$out/native.log"
fi
echo "Inspect report.json and PNG files in $out. This is feasibility evidence, not production acceptance."
