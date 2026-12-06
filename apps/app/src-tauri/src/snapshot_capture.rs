//! Narrow native raster bridge. Only the existing main frontend may request a
//! capture. The renderer has no capabilities and accepts no caller-selected
//! URL, executable script, path or persistent data.
use tauri::{AppHandle, WebviewWindow};

const MAX_JOB_BYTES: usize = 2 * 1024 * 1024;

fn allowed_caller(label: &str) -> bool {
    label == "main"
}

#[tauri::command]
pub async fn snapshot_capture(window: WebviewWindow, job: serde_json::Value) -> Result<tauri::ipc::Response, String> {
    if !allowed_caller(window.label()) || !crate::window_revealed() {
        return Err("Snapshot capture requires the ready main window".into());
    }
    let payload = serde_json::to_vec(&job).map_err(|_| "Invalid snapshot request")?;
    if payload.len() > MAX_JOB_BYTES || !job.is_object() {
        return Err("Snapshot request exceeds its bounds".into());
    }
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let app = window.app_handle().clone();
        return tauri::async_runtime::spawn_blocking(move || macos::capture(&app, payload))
            .await.map_err(|_| "Snapshot capture worker failed".to_string())?
            .map(tauri::ipc::Response::new);
    }
    #[cfg(not(target_os = "macos"))]
    Err("Native snapshot capture unavailable".into())
}

#[tauri::command]
pub async fn snapshot_reset(window: WebviewWindow) -> Result<(), String> {
    if !allowed_caller(window.label()) {
        return Err("Snapshot reset requires the main window".into());
    }
    crate::snapshot_media::reset();
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let app = window.app_handle().clone();
        return tauri::async_runtime::spawn_blocking(move || macos::reset(&app))
            .await.map_err(|_| "Snapshot reset worker failed".to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    Ok(())
}

pub(crate) fn shutdown(app: &AppHandle) {
    crate::snapshot_media::reset();
    #[cfg(target_os = "macos")]
    macos::shutdown(app);
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
    use std::sync::mpsc::{self, Sender};
    use std::time::{Duration, Instant};
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, webview::NewWindowResponse};

    const LABEL: &str = "snapshot-renderer";
    const ENTRY: &str = "snapshot-renderer.html";
    const MAX_PNG_BYTES: usize = 8 * 1024 * 1024;
    static BUSY: AtomicBool = AtomicBool::new(false);
    static EPOCH: AtomicU64 = AtomicU64::new(0);
    static STOPPED: AtomicBool = AtomicBool::new(false);
    // Permanent seal is reserved for demonstrated isolation failure. A
    // timed-out native operation instead remains quarantined until its
    // outstanding dispatch/callback has actually settled and discard succeeds.
    static DISABLED: AtomicBool = AtomicBool::new(false);
    static WORK_PENDING: AtomicBool = AtomicBool::new(false);
    static RECOVERY_REQUIRED: AtomicBool = AtomicBool::new(false);

    struct NativeWork;
    impl NativeWork {
        fn begin() -> Result<Self, String> {
            WORK_PENDING.compare_exchange(false, true, SeqCst, SeqCst)
                .map(|_| Self).map_err(|_| "Previous snapshot native work is still pending".into())
        }
    }
    impl Drop for NativeWork {
        fn drop(&mut self) { WORK_PENDING.store(false, SeqCst); }
    }

    fn recovery_admissible(pending: bool, disabled: bool, stopped: bool) -> bool {
        !pending && !disabled && !stopped
    }

    // Requires the existing serial Slot. Never create or reuse a renderer
    // while a timed-out dispatch or native callback may still execute.
    fn recover(app: &AppHandle) -> Result<(), String> {
        if !recovery_admissible(WORK_PENDING.load(SeqCst), DISABLED.load(SeqCst), STOPPED.load(SeqCst)) {
            return Err("Snapshot native work or isolation prevents admission".into());
        }
        if RECOVERY_REQUIRED.load(SeqCst) {
            discard(app)?;
            RECOVERY_REQUIRED.store(false, SeqCst);
        }
        Ok(())
    }

    struct Slot;
    impl Slot {
        fn take() -> Option<Self> {
            BUSY.compare_exchange(false, true, SeqCst, SeqCst).ok().map(|_| Self)
        }
    }
    impl Drop for Slot {
        fn drop(&mut self) { BUSY.store(false, SeqCst); }
    }

    fn renderer(app: &AppHandle) -> Result<WebviewWindow, String> {
        if let Some(existing) = app.get_webview_window(LABEL) { return Ok(existing); }
        let entry = crate::startup_url(app).and_then(|url| url.join(ENTRY).ok())
            .ok_or("Missing trusted renderer URL")?;
        let handle = app.clone();
        let epoch = EPOCH.load(SeqCst);
        let (tx, rx) = mpsc::channel();
        // The configuration is freshly created on AppKit's thread. Wry
        // retains the provided data store, so it MUST be nonpersistent.
        let work = NativeWork::begin()?;
        app.run_on_main_thread(move || {
            let result = (|| {
                if STOPPED.load(SeqCst) || DISABLED.load(SeqCst) || epoch != EPOCH.load(SeqCst) {
                    return Err("Snapshot renderer cancelled".to_string());
                }
                let config = unsafe {
                    objc2::rc::Retained::<objc2_web_kit::WKWebViewConfiguration>::from_raw(
                        clutter_snapshot_renderer_configuration().cast())
                }.ok_or("Could not create isolated renderer configuration")?;
                let window = WebviewWindowBuilder::new(&handle, LABEL, WebviewUrl::App(ENTRY.into()))
                    .with_webview_configuration(config)
                    .visible(false)
                    .focused(false)
                    .focusable(false)
                    .decorations(false)
                    .resizable(false)
                    .inner_size(1000.0, 1600.0)
                    .incognito(true)
                    .devtools(false)
                    .initialization_script("window.__CLUTTER_SNAPSHOT_RENDERER__ = true;")
                    .on_navigation(move |url| url == &entry)
                    .on_new_window(|_, _| NewWindowResponse::Deny)
                    .build().map_err(|_| "Could not create hidden renderer".to_string())?;
                if STOPPED.load(SeqCst) || DISABLED.load(SeqCst) || epoch != EPOCH.load(SeqCst) {
                    let _ = window.destroy();
                    return Err("Snapshot renderer cancelled".to_string());
                }
                Ok(window)
            })();
            drop(work);
            let _ = tx.send(result);
        }).map_err(|_| "Could not configure hidden renderer")?;
        rx.recv_timeout(Duration::from_secs(5)).map_err(|_| {
            // Invalidate a queued or partially built configuration, but do
            // not assume the main-thread closure has stopped executing.
            EPOCH.fetch_add(1, SeqCst);
            RECOVERY_REQUIRED.store(true, SeqCst);
            "Hidden renderer configuration deadline".to_string()
        })?
    }

    // Called only from blocking workers; do not spin or block AppKit's thread.
    fn discard(app: &AppHandle) -> Result<(), String> {
        if let Some(window) = app.get_webview_window(LABEL) {
            let _ = window.hide();
            window.destroy().map_err(|_| "Could not discard snapshot renderer")?;
        }
        let until = Instant::now() + Duration::from_secs(2);
        while app.get_webview_window(LABEL).is_some() {
            if Instant::now() >= until {
                return Err("Snapshot renderer did not close".into());
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        Ok(())
    }

    type CaptureResult = Result<Vec<u8>, String>;

    struct CaptureOutcome {
        result: CaptureResult,
        reusable: bool,
    }

    fn requires_discard(outcome: &Result<CaptureOutcome, String>, cancelled: bool) -> bool {
        cancelled || !matches!(outcome, Ok(value) if value.reusable)
    }

    extern "C" {
        fn clutter_snapshot_renderer_configuration() -> *mut c_void;
        fn clutter_snapshot_trace_begin();
        fn clutter_snapshot_trace_end();
        fn clutter_snapshot_capture(
            webview: *mut c_void, payload: *const u8, length: usize,
            context: *mut c_void,
            completion: extern "C" fn(*mut c_void, *const u8, usize, bool),
        );
    }

    struct CompletionContext {
        sender: Sender<CaptureOutcome>,
        work: NativeWork,
    }

    extern "C" fn complete(context: *mut c_void, bytes: *const u8, length: usize, reusable: bool) {
        // Native bridge completes exactly once, on the UI thread. Copy the
        // borrowed NSData before the callback returns.
        let CompletionContext { sender, work } = *unsafe { Box::from_raw(context.cast::<CompletionContext>()) };
        let result = if !reusable || bytes.is_null() || length == 0 || length > MAX_PNG_BYTES {
            Err("Hidden snapshot capture failed".into())
        } else {
            Ok(unsafe { std::slice::from_raw_parts(bytes, length) }.to_vec())
        };
        // Acknowledgement happens only at native completion, after copying
        // the result. A dropped receiver does not imply native settlement.
        drop(work);
        let _ = sender.send(CaptureOutcome { result, reusable });
    }

    // Diagnostic sampling is opt-in in debug builds only. Bracket the
    // actual creation/reuse/capture/discard path on the AppKit thread.
    fn trace(app: &AppHandle, begin: bool) {
        if !cfg!(debug_assertions) ||
            std::env::var("CLUTTER_SNAPSHOT_TRACE").as_deref() != Ok("1") {
            return;
        }
        let (tx, rx) = mpsc::channel();
        if app.run_on_main_thread(move || {
            unsafe {
                if begin { clutter_snapshot_trace_begin(); }
                else { clutter_snapshot_trace_end(); }
            }
            let _ = tx.send(());
        }).is_err() || rx.recv_timeout(Duration::from_secs(2)).is_err() {
            eprintln!("SNAPSHOT_TRACE boundary_unavailable");
        }
    }

    pub(super) fn capture(app: &AppHandle, payload: Vec<u8>) -> CaptureResult {
        let _slot = Slot::take().ok_or("Snapshot renderer is busy")?;
        let epoch = EPOCH.load(SeqCst);
        if STOPPED.load(SeqCst) || DISABLED.load(SeqCst) || app.get_webview_window("main").is_none() {
            return Err("Snapshot renderer unavailable".into());
        }
        recover(app)?;
        trace(app, true);
        let outcome: Result<CaptureOutcome, String> = (|| {
            let window = renderer(app)?;
            if epoch != EPOCH.load(SeqCst) || STOPPED.load(SeqCst) {
                return Err("Snapshot cancelled".into());
            }
            if window.is_visible().unwrap_or(true) || window.is_focused().unwrap_or(true) {
                DISABLED.store(true, SeqCst);
                return Err("Snapshot renderer isolation failure".into());
            }
            let (tx, rx) = mpsc::channel::<CaptureOutcome>();
            let work = NativeWork::begin()?;
            window.with_webview(move |platform| {
                // Tauri dispatches this to the AppKit main thread. The
                // bridge copies the JSON before this closure ends.
                let context = Box::into_raw(Box::new(CompletionContext { sender: tx, work })).cast::<c_void>();
                unsafe { clutter_snapshot_capture(platform.inner().cast(), payload.as_ptr(), payload.len(), context, complete) };
            }).map_err(|_| "Could not access hidden renderer")?;
            match rx.recv_timeout(Duration::from_secs(20)) {
                Ok(result) => Ok(result),
                Err(_) => {
                    // The callback still owns NativeWork. Quarantine this
                    // renderer until that callback acknowledges settlement.
                    RECOVERY_REQUIRED.store(true, SeqCst);
                    Err("Snapshot capture exceeded native deadline".into())
                }
            }
        })();
        let cancelled = epoch != EPOCH.load(SeqCst) || STOPPED.load(SeqCst);
        if requires_discard(&outcome, cancelled) {
            RECOVERY_REQUIRED.store(true, SeqCst);
            // Do not race the outstanding native closure or capture. An
            // eventual retry will discard under the same exclusive Slot.
            if !WORK_PENDING.load(SeqCst) && discard(app).is_ok() {
                RECOVERY_REQUIRED.store(false, SeqCst);
            }
        }
        trace(app, false);
        let result = outcome.and_then(|value| value.result);
        if cancelled { return result.and(Err("Snapshot cancelled".into())); }
        result
    }

    #[cfg(test)]
    #[test]
    fn recovery_never_admits_outstanding_or_unsafe_native_work() {
        assert!(recovery_admissible(false, false, false));
        assert!(!recovery_admissible(true, false, false));
        assert!(!recovery_admissible(false, true, false));
        assert!(!recovery_admissible(false, false, true));
    }

    #[cfg(test)]
    #[test]
    fn only_confirmed_clean_outcomes_can_reuse_the_renderer() {
        let failed_clean = Ok(CaptureOutcome { result: Err("job failed".into()), reusable: true });
        let failed_unclean = Ok(CaptureOutcome { result: Err("job failed".into()), reusable: false });
        let success = Ok(CaptureOutcome { result: Ok(vec![1]), reusable: true });
        assert!(!requires_discard(&failed_clean, false));
        assert!(!requires_discard(&success, false));
        assert!(requires_discard(&failed_clean, true));
        assert!(requires_discard(&success, true));
        assert!(requires_discard(&failed_unclean, false));
        assert!(requires_discard(&Err("native deadline".into()), false));
    }

    pub(super) fn reset(app: &AppHandle) -> Result<(), String> {
        EPOCH.fetch_add(1, SeqCst);
        // An in-flight command keeps the slot and discards its own renderer
        // before settling. An idle renderer can be discarded immediately.
        if let Some(_slot) = Slot::take() {
            RECOVERY_REQUIRED.store(true, SeqCst);
            if WORK_PENDING.load(SeqCst) {
                return Err("Snapshot native work has not settled".into());
            }
            discard(app)?;
            RECOVERY_REQUIRED.store(false, SeqCst);
        }
        Ok(())
    }

    pub(super) fn shutdown(app: &AppHandle) {
        STOPPED.store(true, SeqCst);
        EPOCH.fetch_add(1, SeqCst);
        if let Some(window) = app.get_webview_window(LABEL) {
            let _ = window.destroy();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(target_os = "macos")]
    #[test]
    fn native_pixel_proof_rejects_blank_rasters_without_rejecting_solid_media() {
        unsafe extern "C" {
            fn clutter_snapshot_has_pixels(rgba: *const u8, pixels: usize, expects_foreground: bool) -> bool;
        }
        let transparent = [0u8; 8];
        let solid = [29, 29, 29, 255, 29, 29, 29, 255];
        let varied = [29, 29, 29, 255, 250, 250, 250, 255];
        unsafe {
            assert!(!clutter_snapshot_has_pixels(transparent.as_ptr(), 2, false));
            assert!(!clutter_snapshot_has_pixels(solid.as_ptr(), 2, true));
            assert!(clutter_snapshot_has_pixels(solid.as_ptr(), 2, false));
            assert!(clutter_snapshot_has_pixels(varied.as_ptr(), 2, true));
        }
    }

    #[test]
    fn only_main_can_request_or_reset_capture() {
        assert!(allowed_caller("main"));
        assert!(!allowed_caller("snapshot-renderer"));
        assert!(!allowed_caller("main-copy"));
        assert!(!allowed_caller(""));
    }
}
