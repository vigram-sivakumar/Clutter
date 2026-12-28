// Native window/navigation/close mechanism only. Shared UI/Core owns semantics.
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::{webview::DownloadEvent, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
#[cfg(target_os = "macos")]
mod macos_termination;

struct Guard {
    allow: bool,
    pending: Option<String>,
    count: u64,
    first_navigation: bool,
}
#[derive(Default)]
struct Windows {
    guards: HashMap<String, Guard>,
    requests: HashMap<(String, String), Value>,
    next: u64,
    quitting: bool,
    system_termination: bool,
}
type SharedWindows = Arc<Mutex<Windows>>;
#[derive(Debug, PartialEq)]
enum QuitRequest {
    Ready,
    Start,
    Waiting,
}
#[derive(Debug, PartialEq)]
enum CloseAction {
    Ignore,
    Waiting,
    Window,
    Quit { safe: bool, system: bool },
}
impl Windows {
    fn ready_to_exit(&self) -> bool {
        self.guards.values().all(|guard| guard.allow)
            && !self
                .requests
                .values()
                .any(|request| request["pending"] == true)
    }
    fn begin_quit(&mut self, system: bool) -> QuitRequest {
        if self.ready_to_exit() {
            return QuitRequest::Ready;
        }
        self.system_termination |= system;
        if self.quitting {
            return QuitRequest::Waiting;
        }
        self.quitting = true;
        QuitRequest::Start
    }
    fn close_response(&mut self, label: &str, nonce: Option<&str>, safe: bool) -> CloseAction {
        let Some(guard) = self.guards.get_mut(label) else {
            return CloseAction::Ignore;
        };
        if guard.pending.is_none() || nonce != guard.pending.as_deref() {
            return CloseAction::Ignore;
        }
        guard.pending = None;
        guard.allow = safe;
        if !self.quitting {
            return if safe {
                CloseAction::Window
            } else {
                CloseAction::Waiting
            };
        }
        if !safe {
            self.quitting = false;
            for guard in self.guards.values_mut() {
                guard.allow = false;
                guard.pending = None;
            }
            let system = std::mem::take(&mut self.system_termination);
            return CloseAction::Quit {
                safe: false,
                system,
            };
        }
        if self.ready_to_exit() {
            let system = std::mem::take(&mut self.system_termination);
            return CloseAction::Quit { safe: true, system };
        }
        CloseAction::Waiting
    }
}
fn close_all_windows(app: &AppHandle) {
    for window in app.webview_windows().values() {
        let _ = window.close();
    }
}
fn id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}
fn respond(app: &AppHandle, label: &str, request: &str, result: Value) {
    if let Some(window) = app.get_webview_window(label) {
        let message = json!({"requestId":request,"ok":result["ok"],"value":result["value"]});
        let _ = window.eval(&format!("globalThis.__clutterHostReply?.({message});"));
    }
}
// Private developer locator: IDs only, no token/body/save policy. Persist before reveal.
fn record_window(config: &Value, window_id: &str) -> Result<(), String> {
    let directory = PathBuf::from(
        config["windowsDirectory"]
            .as_str()
            .ok_or("WINDOW_DIRECTORY_REQUIRED")?,
    );
    let path = directory.join(format!("{window_id}.json"));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path).map_err(|_| "WINDOW_RECORD_CREATE")?;
    let bytes = serde_json::to_vec(&json!({
        "windowId":window_id,
        "initialPageId":config["initialPageId"],
        "initialSpaceId":config["initialSpaceId"]
    }))
    .map_err(|_| "WINDOW_RECORD_JSON")?;
    file.write_all(&bytes).map_err(|_| "WINDOW_RECORD_WRITE")?;
    file.sync_all().map_err(|_| "WINDOW_RECORD_SYNC")?;
    File::open(directory)
        .and_then(|f| f.sync_all())
        .map_err(|_| "WINDOW_DIRECTORY_SYNC")?;
    Ok(())
}
fn close_reply(app: &AppHandle, label: &str, message: &Value, windows: &SharedWindows) {
    let action = windows.lock().unwrap().close_response(
        label,
        message["guardNonce"].as_str(),
        message["safe"] == true,
    );
    match action {
        CloseAction::Quit { safe, system } => {
            if !safe {
                // A refused app quit must thaw peers that already prepared successfully.
                for window in app.webview_windows().values() {
                    let _ = window.eval("globalThis.__clutterResume?.();");
                }
            }
            #[cfg(target_os = "macos")]
            if system {
                macos_termination::reply(app, safe);
                return;
            }
            #[cfg(not(target_os = "macos"))]
            let _ = system;
            if safe {
                let handle = app.clone();
                std::thread::spawn(move || handle.exit(0));
            }
        }
        CloseAction::Window => {
            if let Some(window) = app.get_webview_window(label) {
                std::thread::spawn(move || {
                    let _ = window.close();
                });
            }
        }
        CloseAction::Ignore | CloseAction::Waiting => {}
    }
}
fn open_child(
    app: &AppHandle,
    source: &str,
    message: &Value,
    config: &Arc<Value>,
    windows: &SharedWindows,
) {
    let page = message["pageId"].as_str().unwrap_or("").to_owned();
    let request = message["requestId"].as_str().unwrap_or("").to_owned();
    let space = message["spaceId"].as_str().map(str::to_owned);
    if !id(&page)
        || !id(&request)
        || (config["spaceId"].is_null() && !space.as_deref().is_some_and(id))
    {
        return;
    }
    let key = (source.to_owned(), request.clone());
    let mut state = windows.lock().unwrap();
    if let Some(prior) = state.requests.get(&key) {
        let response = prior.clone();
        drop(state);
        respond(app, source, &request, response);
        return;
    }
    let pending = state
        .requests
        .values()
        .filter(|r| r["pending"] == true)
        .count();
    if state.quitting || state.guards.len() + pending >= 64 || state.requests.len() >= 4096 {
        drop(state);
        respond(app, source, &request, json!({"ok":false}));
        return;
    }
    state.next += 1;
    let number = state.next;
    // Reserve before dispatch so repeated request delivery cannot duplicate a window.
    state
        .requests
        .insert(key.clone(), json!({"ok":false,"pending":true}));
    drop(state);
    let app = app.clone();
    let shared = windows.clone();
    let mut child = (**config).clone();
    let source = source.to_owned();
    // Tauri window creation stays off synchronous navigation callbacks.
    std::thread::spawn(move || {
        let root_nonce = child["rootNonce"]
            .as_str()
            .unwrap_or(child["bootNonce"].as_str().unwrap())
            .to_owned();
        let child_id = format!("window_{root_nonce}_{number}");
        child["windowId"] = json!(child_id);
        child["bootNonce"] = json!(format!("{root_nonce}_{number}"));
        child["initialPageId"] = json!(page);
        child["initialSpaceId"] = json!(space);
        child["rootNonce"] = json!(root_nonce);
        let result = record_window(&child, &child_id)
            .and_then(|_| {
                create_window(
                    &app,
                    format!("window_{number}"),
                    Arc::new(child),
                    shared.clone(),
                )
            });
        let response = match result {
            Ok(()) => json!({"ok":true,"value":{"windowId":child_id}}),
            Err(_) => json!({"ok":false}),
        };
        shared
            .lock()
            .unwrap()
            .requests
            .insert(key, response.clone());
        respond(&app, &source, &request, response);
    });
}
fn is_cover_download(
    source: &tauri::Url,
    window_url: &tauri::Url,
    destination: &Path,
    download_dir: &Path,
) -> bool {
    if source.scheme() != "blob"
        || source.origin() != window_url.origin()
        || destination.parent() != Some(download_dir)
    {
        return false;
    }
    destination
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            name == "cover.png"
                || name
                    .strip_prefix("cover (")
                    .and_then(|suffix| suffix.strip_suffix(").png"))
                    .is_some_and(|number| {
                        !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit())
                    })
        })
}

#[cfg(target_os = "macos")]
fn position_traffic_lights(window: &tauri::WebviewWindow, x: f64, y: f64, duration: f64, curve: [f32; 4]) {
    use objc2::{class, msg_send};
    use objc2::runtime::{AnyObject, Bool, MessageReceiver, Sel};
    use objc2_foundation::{NSPoint, NSRect};
    // Called on AppKit's main thread. Keep the actual NSWindow buttons in their
    // original hierarchy so tracking, accessibility and system tiling survive.
    // macOS owns the transient fullscreen titlebar and its native buttons.
    if window.is_fullscreen().unwrap_or(false) { return; }
    let Ok(handle) = window.ns_window() else { return };
    let native = handle as *mut AnyObject;
    if native.is_null() { return; }
    unsafe {
        let content: *mut AnyObject = msg_send![native, contentView];
        let close: *mut AnyObject = msg_send![native, standardWindowButton: 0usize];
        let minimize: *mut AnyObject = msg_send![native, standardWindowButton: 1usize];
        let zoom: *mut AnyObject = msg_send![native, standardWindowButton: 2usize];
        if content.is_null() || close.is_null() || minimize.is_null() || zoom.is_null() { return; }
        let bounds: NSRect = msg_send![content, bounds];
        let flipped: Bool = msg_send![content, isFlipped];
        let first: NSRect = msg_send![close, frame];
        let second: NSRect = msg_send![minimize, frame];
        let spacing = second.origin.x - first.origin.x;
        let _: () = msg_send![class!(NSAnimationContext), beginGrouping];
        let context: *mut AnyObject = msg_send![class!(NSAnimationContext), currentContext];
        let _: () = msg_send![context, setDuration: duration];
        // The ObjC selector has three unnamed arguments, which msg_send!'s
        // named-argument syntax cannot express. Use its public receiver API.
        let timing: *mut AnyObject = class!(CAMediaTimingFunction).send_message(
            Sel::register(c"functionWithControlPoints::::"),
            (curve[0], curve[1], curve[2], curve[3]),
        );
        let _: () = msg_send![context, setTimingFunction: timing];
        for (index, button) in [close, minimize, zoom].into_iter().enumerate() {
            let frame: NSRect = msg_send![button, frame];
            let parent: *mut AnyObject = msg_send![button, superview];
            let centre = NSPoint::new(bounds.origin.x + x + index as f64 * spacing + frame.size.width / 2.0,
                bounds.origin.y + if flipped.as_bool() { y } else { bounds.size.height - y });
            let point: NSPoint = msg_send![parent, convertPoint: centre, fromView: content];
            let origin = NSPoint::new(point.x - frame.size.width / 2.0, point.y - frame.size.height / 2.0);
            let animator: *mut AnyObject = msg_send![button, animator];
            let _: () = msg_send![animator, setFrameOrigin: origin];
        }
        let _: () = msg_send![class!(NSAnimationContext), endGrouping];
    }
}

fn create_window(
    app: &AppHandle,
    label: String,
    config: Arc<Value>,
    windows: SharedWindows,
) -> Result<(), String> {
    let address = config["url"].as_str().ok_or("HOST_URL")?.to_owned();
    let url: tauri::Url = address.parse().map_err(|_| "HOST_URL")?;
    let download_window_url = url.clone();
    let window_id = config["windowId"].as_str().ok_or("WINDOW_ID")?.to_owned();
    let boot = config["bootNonce"].as_str().ok_or("BOOT_NONCE")?.to_owned();
    let public = json!({
        "url":url.origin().ascii_serialization(), "token":config["token"],
        "spaceId":config["spaceId"], "windowId":window_id, "bootNonce":boot,
        "initialPageId":config["initialPageId"], "initialSpaceId":config["initialSpaceId"],
        "titlebarOverlay":cfg!(target_os = "macos"),
        "allowDuplicateNoteInTab":config["allowDuplicateNoteInTab"].as_bool().unwrap_or(false)
    });
    let script = format!(
        "Object.defineProperty(globalThis,'__clutterNativeWindowConfig',{{value:{public}}});\n{}",
        config["script"].as_str().ok_or("HOST_SCRIPT")?
    );
    let handle = app.clone();
    let nav_label = label.clone();
    let nav_windows = windows.clone();
    let nav_config = config.clone();
    windows.lock().unwrap().guards.insert(
        label.clone(),
        Guard {
            allow: false,
            pending: None,
            count: 0,
            first_navigation: true,
        },
    );
    let builder = WebviewWindowBuilder::new(app, label.clone(), WebviewUrl::External(url))
        .title("Clutter Structured")
        .inner_size(1020., 920.)
        .min_inner_size(600., 500.)
        .resizable(true)
        .decorations(true)
        .theme(None)
        .visible(false)
        // App-private persistent WebView store: the HTTP cache keeps decoded
        // media sources across launches. SQLite remains the only durable product
        // store; WebView data is a disposable cache.
        .devtools(config["development"] == true)
        .initialization_script(script);
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        // The desktop presentation adapter aligns the real buttons after layout,
        // including resize/reveal. Do not rely on a creation-only inset.
        .traffic_light_position(tauri::LogicalPosition::new(16., 32.));
    let built = builder
        .on_download(move |webview, event| match event {
            DownloadEvent::Requested { url, destination } => {
                webview.app_handle().path().download_dir().is_ok_and(|directory| {
                    is_cover_download(&url, &download_window_url, destination, &directory)
                })
            }
            _ => true,
        })
        .on_navigation(move |url| {
            if url.scheme() == "clutter-structured53" && url.host_str() == Some("event") {
                if let Some((_, body)) = url.query_pairs().find(|(key, _)| key == "m") {
                    if body.len() <= 8192 {
                        if let Ok(message) = serde_json::from_str::<Value>(&body) {
                            if message["bootNonce"] != boot || message["windowId"] != window_id {
                                return false;
                            }
                            match message["event"].as_str() {
                                Some("loading" | "ready" | "error") => {
                                    if let Some(window) = handle.get_webview_window(&nav_label) {
                                        if matches!(window.is_visible(), Ok(false))
                                            && matches!(window.is_minimized(), Ok(false))
                                            && window.show().is_ok()
                                        {
                                            let _ = window.set_focus();
                                        }
                                    }
                                }
                                Some("open-window") => open_child(
                                    &handle,
                                    &nav_label,
                                    &message,
                                    &nav_config,
                                    &nav_windows,
                                ),
                                Some("close") => {
                                    close_reply(&handle, &nav_label, &message, &nav_windows)
                                }
                                Some("close-window") => {
                                    if let Some(window) = handle.get_webview_window(&nav_label) {
                                        std::thread::spawn(move || {
                                            let _ = window.close();
                                        });
                                    }
                                }
                                #[cfg(target_os = "macos")]
                                Some("traffic-lights") => {
                                    let values = (message["x"].as_f64(), message["y"].as_f64(), message["duration"].as_f64(), message["curve"].as_array());
                                    if let (Some(x), Some(y), Some(duration), Some(points)) = values {
                                        if x.is_finite() && y.is_finite() && x.abs() <= 10000.0 && y.abs() <= 10000.0 &&
                                            duration.is_finite() && (0.0..=1.0).contains(&duration) && points.len() == 4 {
                                            let curve: Option<Vec<f32>> = points.iter().map(|v| v.as_f64()
                                                .filter(|v| v.is_finite() && (0.0..=1.0).contains(v)).map(|v| v as f32)).collect();
                                            if let (Some(curve), Some(window)) = (curve, handle.get_webview_window(&nav_label)) {
                                                let win = window.clone();
                                                let _ = window.run_on_main_thread(move || {
                                                    position_traffic_lights(&win, x, y, duration, [curve[0], curve[1], curve[2], curve[3]]);
                                                });
                                            }
                                        }
                                    }
                                }
                                #[cfg(target_os = "macos")]
                                Some("open-unsplash-link") => {
                                    if let Some(url) = message["url"].as_str().and_then(|v| tauri::Url::parse(v).ok()) {
                                        if url.scheme() == "https"
                                            && matches!(url.host_str(), Some("unsplash.com" | "www.unsplash.com"))
                                            && url.port().is_none()
                                            && url.username().is_empty()
                                            && url.password().is_none()
                                        {
                                            std::thread::spawn(move || {
                                                let _ = std::process::Command::new("/usr/bin/open")
                                                    .arg(url.as_str())
                                                    .status();
                                            });
                                        }
                                    }
                                }
                                Some("dev-quit") if nav_config["development"] == true => {
                                    handle.exit(0);
                                }
                                _ => {}
                            }
                        }
                    }
                }
                return false;
            }
            let mut state = nav_windows.lock().unwrap();
            if let Some(guard) = state.guards.get_mut(&nav_label) {
                if guard.first_navigation && url.as_str() == address {
                    guard.first_navigation = false;
                    return true;
                }
            }
            false // Raw navigation/reload cannot discard an unprotected editor.
        })
        .build();
    let window = match built {
        Ok(window) => window,
        Err(_) => {
            windows.lock().unwrap().guards.remove(&label);
            return Err("NATIVE_WINDOW_BUILD".into());
        }
    };
    let close_windows = windows.clone();
    let close_window = window.clone();
    let close_label = label.clone();
    window.on_window_event(move |event| {
        #[cfg(target_os = "macos")]
        if matches!(event, tauri::WindowEvent::Focused(true) | tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
            let _ = close_window.eval("globalThis.__clutterSyncTrafficLights?.();");
        }
        if let tauri::WindowEvent::Destroyed = event {
            close_windows.lock().unwrap().guards.remove(&close_label);
        }
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            let mut state = close_windows.lock().unwrap();
            let Some(guard) = state.guards.get_mut(&close_label) else {
                api.prevent_close();
                return;
            };
            if guard.allow {
                return;
            }
            api.prevent_close();
            if guard.pending.is_some() {
                return;
            }
            guard.count += 1;
            let nonce = guard.count.to_string();
            guard.pending = Some(nonce.clone());
            drop(state);
            let script = format!(
                "globalThis.__clutterClose?.({});",
                serde_json::to_string(&nonce).unwrap()
            );
            if close_window.eval(&script).is_err() {
                if let Some(guard) = close_windows.lock().unwrap().guards.get_mut(&close_label) {
                    guard.pending = None;
                }
            }
        }
    });
    // An opening request may have preceded a quit, but completed after its snapshot.
    if windows.lock().unwrap().quitting {
        let window = window.clone();
        std::thread::spawn(move || {
            let _ = window.close();
        });
    }
    Ok(())
}
fn main() {
    let args: Vec<String> = std::env::args().collect();
    let generated;
    let path = if let Some(index) = args.iter().position(|a| a == "--host-config") {
        args.get(index + 1).expect("HOST_CONFIG_REQUIRED")
    } else {
        // Installed app startup composes the same Node owner used by CLI/MCP.
        let executable = std::env::current_exe().expect("APP_EXECUTABLE_REQUIRED");
        let contents = executable.parent().and_then(Path::parent).expect("APP_CONTENTS_REQUIRED");
        let resources = contents.join("Resources/CoreData");
        let output = std::process::Command::new(resources.join("runtime/node"))
            .arg(resources.join("native-start.mjs"))
            .arg(&resources)
            .output().expect("PROFILE_START_FAILED");
        assert!(output.status.success(), "PROFILE_START_FAILED {}", String::from_utf8_lossy(&output.stderr));
        generated = String::from_utf8(output.stdout).expect("HOST_CONFIG_PATH_REQUIRED").trim().to_owned();
        &generated
    };
    assert!(fs::metadata(path).expect("HOST_CONFIG_READ").len() < 1048576);
    let config: Value = serde_json::from_slice(&fs::read(path).expect("HOST_CONFIG_READ"))
        .expect("HOST_CONFIG_JSON");
    if !args.iter().any(|a| a == "--host-config") {
        fs::remove_file(path).expect("HOST_CONFIG_CLEANUP");
    }
    let url: tauri::Url = config["url"]
        .as_str()
        .expect("HOST_URL")
        .parse()
        .expect("HOST_URL");
    assert_eq!(url.scheme(), "http");
    assert_eq!(url.host_str(), Some("127.0.0.1"));
    assert_eq!(url.path(), "/");
    assert!(
        url.query().is_none()
            && url.fragment().is_none()
            && url.username().is_empty()
            && url.password().is_none()
    );
    let config = Arc::new(config);
    let windows = Arc::new(Mutex::new(Windows::default()));
    let exit_windows = windows.clone();
    tauri::Builder::default()
        .setup(move |app| {
            // Only the private frontend and our native windows may use titlebar gestures.
            let origin = config["url"].as_str().unwrap();
            app.add_capability(
                tauri::ipc::CapabilityBuilder::new("workspace-titlebar")
                    .local(false)
                    .remote(origin.to_owned())
                    .windows(["main", "window_*"])
                    .permission("core:window:allow-start-dragging")
                    .permission("core:window:allow-internal-toggle-maximize"),
            )?;
            if config["development"] == true {
                app.add_capability(
                    tauri::ipc::CapabilityBuilder::new("development-inspector")
                        .local(false)
                        .remote(origin.to_owned())
                        .windows(["main", "window_*"])
                        .permission("core:webview:allow-internal-toggle-devtools"),
                )?;
            }
            #[cfg(target_os = "macos")]
            macos_termination::install(app.handle(), windows.clone())?;
            create_window(
                app.handle(),
                "main".to_owned(),
                config.clone(),
                windows.clone(),
            )
            .map_err(std::io::Error::other)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("STRUCTURED_TAURI_BUILD")
        .run(move |app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                let request = exit_windows.lock().unwrap().begin_quit(false);
                if request == QuitRequest::Ready {
                    return;
                }
                api.prevent_exit();
                if request == QuitRequest::Start {
                    close_all_windows(app);
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cover_downloads_accept_only_window_blobs_in_downloads() {
        let window_url = tauri::Url::parse("http://127.0.0.1:43100/").unwrap();
        let image = tauri::Url::parse("blob:http://127.0.0.1:43100/image").unwrap();
        let foreign = tauri::Url::parse("blob:http://127.0.0.1:43101/image").unwrap();
        let download_dir = Path::new("/user/Downloads");
        let allowed = |url, name: &str| {
            is_cover_download(url, &window_url, &download_dir.join(name), download_dir)
        };
        assert!(allowed(&image, "cover.png"));
        assert!(allowed(&image, "cover (2).png"));
        assert!(!allowed(&foreign, "cover.png"));
        assert!(!allowed(&window_url, "cover.png"));
        assert!(!allowed(&image, "../cover.png"));
        assert!(!allowed(&image, "anything-else.png"));
    }

    fn guarded() -> Windows {
        let mut windows = Windows::default();
        for label in ["main", "child"] {
            windows.guards.insert(
                label.into(),
                Guard {
                    allow: false,
                    pending: Some("1".into()),
                    count: 1,
                    first_navigation: false,
                },
            );
        }
        windows
    }
    #[test]
    fn system_and_application_quit_join_one_preparation_and_require_every_window() {
        let mut windows = guarded();
        assert_eq!(windows.begin_quit(false), QuitRequest::Start);
        assert_eq!(windows.begin_quit(true), QuitRequest::Waiting);
        assert_eq!(windows.begin_quit(true), QuitRequest::Waiting);
        assert_eq!(
            windows.close_response("main", Some("1"), true),
            CloseAction::Waiting
        );
        assert!(!windows.ready_to_exit());
        assert_eq!(
            windows.close_response("child", Some("1"), true),
            CloseAction::Quit {
                safe: true,
                system: true
            }
        );
        assert_eq!(windows.begin_quit(false), QuitRequest::Ready);
        assert!(!windows.system_termination);
    }
    #[test]
    fn refused_system_quit_invalidates_peer_permissions_and_old_nonces() {
        let mut windows = guarded();
        assert_eq!(windows.begin_quit(true), QuitRequest::Start);
        assert_eq!(
            windows.close_response("main", Some("1"), true),
            CloseAction::Waiting
        );
        assert_eq!(
            windows.close_response("child", Some("1"), false),
            CloseAction::Quit {
                safe: false,
                system: true
            }
        );
        assert!(!windows.quitting && !windows.system_termination);
        assert!(windows
            .guards
            .values()
            .all(|guard| !guard.allow && guard.pending.is_none()));
        assert_eq!(
            windows.close_response("main", Some("1"), true),
            CloseAction::Ignore
        );
        assert_eq!(windows.begin_quit(false), QuitRequest::Start);
        assert!(
            !windows.system_termination,
            "a retry must not reply to an already-canceled OS request"
        );
    }
    #[test]
    fn system_quit_never_treats_an_opening_window_as_already_prepared() {
        let mut windows = guarded();
        for guard in windows.guards.values_mut() {
            guard.allow = true;
        }
        windows
            .requests
            .insert(("main".into(), "opening".into()), json!({"pending":true}));
        assert!(!windows.ready_to_exit());
        assert_eq!(windows.begin_quit(true), QuitRequest::Start);
        windows.requests.clear();
        assert_eq!(
            windows.close_response("child", Some("1"), true),
            CloseAction::Quit {
                safe: true,
                system: true
            }
        );
    }
    #[test]
    fn ordinary_close_stays_window_scoped_and_wrong_nonce_cannot_authorize_it() {
        let mut windows = guarded();
        assert_eq!(
            windows.close_response("main", Some("old"), true),
            CloseAction::Ignore
        );
        assert!(!windows.guards["main"].allow);
        assert_eq!(
            windows.close_response("main", Some("1"), true),
            CloseAction::Window
        );
        assert!(!windows.guards["child"].allow);
        assert!(!windows.quitting && !windows.system_termination);
    }
}
