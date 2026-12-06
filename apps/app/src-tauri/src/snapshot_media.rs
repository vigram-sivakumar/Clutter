//! Disposable local media transport for the existing isolated snapshot renderer.
//! Source access is limited to previously authorized local asset URLs. One
//! unlinked, process-owned spool contains exact immutable bytes for one job.
//! The renderer can read bounded ranges, not filenames or arbitrary files.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind { Pdf, Image, Svg }

#[derive(Deserialize, Serialize)]
pub struct MediaRequest {
    url: String,
    kind: MediaKind,
}
use tauri::{http::{Request, Response}, WebviewWindow};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaEntry {
    url: String,
    sha256: String,
    size: u64,
    transport_size: u64,
    mime: String,
    transport_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStage {
    id: String,
    entries: Vec<MediaEntry>,
}

fn main_ready(window: &WebviewWindow) -> bool {
    window.label() == "main" && crate::window_revealed()
}

#[tauri::command]
pub async fn snapshot_media_stage(window: WebviewWindow, requests: Vec<MediaRequest>) -> Result<MediaStage, String> {
    if !main_ready(&window) { return Err("Snapshot media staging requires the ready main window".into()); }
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let app = window.app_handle().clone();
        return tauri::async_runtime::spawn_blocking(move || macos::stage(&app, requests))
            .await.map_err(|_| "Snapshot media worker failed".to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    Err("Snapshot media staging unavailable".into())
}

#[tauri::command]
pub async fn snapshot_media_verify(window: WebviewWindow, id: String) -> Result<(), String> {
    if !main_ready(&window) { return Err("Snapshot media verification requires the ready main window".into()); }
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let app = window.app_handle().clone();
        return tauri::async_runtime::spawn_blocking(move || macos::verify(&app, &id))
            .await.map_err(|_| "Snapshot media worker failed".to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    Err("Snapshot media verification unavailable".into())
}

#[tauri::command]
pub fn snapshot_media_release(window: WebviewWindow, id: String) -> Result<(), String> {
    if window.label() != "main" { return Err("Snapshot media release requires the main window".into()); }
    #[cfg(target_os = "macos")]
    macos::release(&id);
    Ok(())
}

pub(crate) fn reset() {
    #[cfg(target_os = "macos")]
    macos::reset();
}

fn response(status: u16, bytes: Vec<u8>) -> Response<Vec<u8>> {
    typed_response(status, "application/octet-stream", bytes)
}

fn typed_response(status: u16, mime: &'static str, bytes: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().status(status)
        .header("Content-Type", mime)
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store")
        .header("Access-Control-Allow-Origin", "*")
        .body(bytes).expect("static snapshot response headers")
}

pub(crate) fn serve(label: &str, request: Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
    // This is a read-only custom protocol, not a renderer IPC capability.
    // Requests from main or any other webview cannot read staged content.
    if label != "snapshot-renderer" {
        responder.respond(response(403, vec![]));
        return;
    }
    #[cfg(target_os = "macos")]
    macos::serve(request, responder);
    #[cfg(not(target_os = "macos"))]
    responder.respond(response(403, vec![]));
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::{
        fs::{self, File, OpenOptions},
        io::{Read, Write},
        ffi::c_void,
        os::{fd::AsRawFd, unix::fs::{FileExt, OpenOptionsExt}},
        path::PathBuf,
        sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU64, Ordering::SeqCst}},
        time::{Duration, Instant, SystemTime, UNIX_EPOCH},
    };
    use tauri::Manager;

    const CHUNK: usize = 256 * 1024;
    // Bound a rendered derivative, not the original image file. The native
    // ImageIO bridge also enforces 1800 pixels per side and this encoded bound.
    const MAX_IMAGE_BYTES: usize = 16 * 1024 * 1024;
    const MAX_URLS: usize = 2048; // existing semantic observation bound
    const MAX_JOB_BYTES: usize = 2 * 1024 * 1024;
    const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
    static GENERATION: AtomicU64 = AtomicU64::new(0);
    static SEQUENCE: AtomicU64 = AtomicU64::new(0);
    static PREPARING: AtomicBool = AtomicBool::new(false);
    static READING: Mutex<()> = Mutex::new(());
    static STAGED: Mutex<Option<Arc<Stage>>> = Mutex::new(None);

    struct Slot(&'static AtomicBool);
    impl Slot {
        fn take(flag: &'static AtomicBool) -> Option<Self> {
            flag.compare_exchange(false, true, SeqCst, SeqCst).ok().map(|_| Self(flag))
        }
    }
    impl Drop for Slot {
        fn drop(&mut self) { self.0.store(false, SeqCst); }
    }

    struct Entry {
        url: String,
        kind: MediaKind,
        offset: u64,
        size: u64,
        transport_size: u64,
        digest: String,
    }
    struct Stage { id: String, generation: u64, spool: File, entries: Vec<Entry> }

    fn io_error(_: std::io::Error) -> String { "Snapshot media I/O failed".into() }

    // Never publish a named file of user content. Unlink before any bytes
    // are written: release, failure and process death close the handle.
    fn anonymous_spool() -> Result<File, String> {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "Snapshot clock unavailable")?.as_nanos();
        for _ in 0..32 {
            let sequence = SEQUENCE.fetch_add(1, SeqCst);
            let path = std::env::temp_dir().join(format!("clutter-snapshot-media-{}-{stamp}-{sequence}", std::process::id()));
            match OpenOptions::new().read(true).write(true).create_new(true).mode(0o600).open(&path) {
                Ok(file) => {
                    fs::remove_file(&path).map_err(io_error)?;
                    return Ok(file);
                }
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(error) => return Err(io_error(error)),
            }
        }
        Err("Snapshot media spool unavailable".into())
    }

    fn source_path(app: &tauri::AppHandle, source: &str, kind: MediaKind) -> Result<PathBuf, String> {
        let url = tauri::Url::parse(source).map_err(|_| "Invalid snapshot media URL")?;
        let local = (url.scheme() == "asset" && url.host_str() == Some("localhost"))
            || (url.scheme() == "http" && url.host_str() == Some("asset.localhost"));
        if !local || !url.username().is_empty() || url.password().is_some()
            || url.port().is_some() || url.query().is_some() || url.fragment().is_some() {
            return Err("Unverified snapshot media URL".into());
        }
        let encoded = url.path().strip_prefix('/').ok_or("Invalid snapshot media URL")?;
        let raw = percent_encoding::percent_decode_str(encoded).decode_utf8().map_err(|_| "Invalid snapshot media path")?;
        let real = crate::fs_authorization::resolved(&raw).ok_or("Snapshot media unavailable")?;
        let scope = app.asset_protocol_scope();
        // A narrow native admission guard for the currently supported
        // raster codecs. Resource classification remains with the Vault.
        let extension = real.extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase();
        let permitted = match kind {
            MediaKind::Pdf => extension == "pdf",
            MediaKind::Svg => extension == "svg",
            MediaKind::Image => matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp"),
        };
        if !scope.is_allowed(&real) || scope.is_forbidden(&real)
            || !permitted || !fs::metadata(&real).map_err(io_error)?.is_file() {
            return Err("Snapshot media not authorized".into());
        }
        Ok(real)
    }

    fn check(generation: u64, started: Instant) -> Result<(), String> {
        if generation != GENERATION.load(SeqCst) { return Err("Snapshot media cancelled".into()); }
        // Bound wall time, not attachment size. A slow or failed volume
        // must not monopolize the serial capture indefinitely.
        if started.elapsed() > Duration::from_secs(30) { return Err("Snapshot media I/O deadline".into()); }
        Ok(())
    }

    fn stream(mut source: File, mut destination: Option<&mut File>, generation: u64, started: Instant) -> Result<(u64, String), String> {
        if !source.metadata().map_err(io_error)?.is_file() { return Err("Snapshot media is not a regular file".into()); }
        let mut buffer = vec![0u8; CHUNK];
        let mut size = 0u64;
        let mut digest = Sha256::new();
        loop {
            check(generation, started)?;
            let count = source.read(&mut buffer).map_err(io_error)?;
            if count == 0 { break; }
            size = size.checked_add(count as u64).filter(|v| *v <= MAX_SAFE_INTEGER).ok_or("Snapshot media length overflow")?;
            digest.update(&buffer[..count]);
            if let Some(file) = destination.as_deref_mut() { file.write_all(&buffer[..count]).map_err(io_error)?; }
        }
        check(generation, started)?;
        if size == 0 { return Err("Empty snapshot media".into()); }
        Ok((size, format!("{:x}", digest.finalize())))
    }

    extern "C" {
        fn clutter_snapshot_image_derivative(
            fd: i32, length: u64, context: *mut c_void,
            completion: extern "C" fn(*mut c_void, *const u8, usize),
        );
    }

    extern "C" fn image_complete(context: *mut c_void, bytes: *const u8, length: usize) {
        if context.is_null() || bytes.is_null() || length == 0 || length > MAX_IMAGE_BYTES { return; }
        // The Objective-C bridge calls synchronously and borrows NSData only
        // for this callback. Copy only the bounded derived PNG.
        let result = unsafe { &mut *context.cast::<Vec<u8>>() };
        result.extend_from_slice(unsafe { std::slice::from_raw_parts(bytes, length) });
    }

    fn image_derivative(file: &File, length: u64) -> Result<Vec<u8>, String> {
        let mut bytes = Vec::<u8>::new();
        unsafe {
            clutter_snapshot_image_derivative(file.as_raw_fd(), length,
                (&mut bytes as *mut Vec<u8>).cast(), image_complete);
        }
        if bytes.len() < 33 || !bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) ||
            &bytes[12..16] != b"IHDR" {
            return Err("Snapshot image decode failed".into());
        }
        let width = u32::from_be_bytes(bytes[16..20].try_into().unwrap());
        let height = u32::from_be_bytes(bytes[20..24].try_into().unwrap());
        if width == 0 || height == 0 || width > 1800 || height > 1800 {
            return Err("Snapshot image derivative geometry invalid".into());
        }
        Ok(bytes)
    }

    pub(super) fn stage(app: &tauri::AppHandle, requests: Vec<MediaRequest>) -> Result<MediaStage, String> {
        let _slot = Slot::take(&PREPARING).ok_or("Snapshot media staging busy")?;
        if requests.is_empty() || requests.len() > MAX_URLS ||
            serde_json::to_vec(&requests).map_err(|_| "Invalid media request")?.len() > MAX_JOB_BYTES {
            return Err("Invalid snapshot media manifest".into());
        }
        let generation = GENERATION.load(SeqCst);
        if STAGED.lock().map_err(|_| "Snapshot media state unavailable")?.is_some() { return Err("Previous snapshot media stage retained".into()); }
        let started = Instant::now();
        let mut spool = anonymous_spool()?;
        let id = SEQUENCE.fetch_add(1, SeqCst).to_string();
        let mut offset = 0u64;
        let mut entries = Vec::with_capacity(requests.len());
        let mut manifest = Vec::with_capacity(requests.len());
        let mut seen = std::collections::HashSet::new();
        for (index, MediaRequest { url, kind }) in requests.into_iter().enumerate() {
            check(generation, started)?;
            if !seen.insert(url.clone()) { return Err("Duplicate snapshot media URL".into()); }
            let source = File::open(source_path(app, &url, kind)?).map_err(io_error)?;
            let (size, digest, transport_size, mime, transport_url) = match kind {
                MediaKind::Pdf => {
                    let (size, digest) = stream(source, Some(&mut spool), generation, started)?;
                    (size, digest, size, "application/pdf",
                        format!("clutter-snapshot-media://localhost/{id}/{index}/{size}"))
                }
                MediaKind::Svg => {
                    // Stream exact vector bytes; no ImageIO approximation
                    // or full-size native/JavaScript response allocation.
                    let (size, digest) = stream(source, Some(&mut spool), generation, started)?;
                    (size, digest, size, "image/svg+xml",
                        format!("clutter-snapshot-vector://localhost/{id}/{index}/{size}"))
                }
                MediaKind::Image => {
                    // Freeze exact source bytes in an unlinked file first.
                    // No raw image bytes go into the JS job or the renderer.
                    let mut original = anonymous_spool()?;
                    let (size, digest) = stream(source, Some(&mut original), generation, started)?;
                    let derived = image_derivative(&original, size)?;
                    check(generation, started)?;
                    let transport_size = derived.len() as u64;
                    spool.write_all(&derived).map_err(io_error)?;
                    (size, digest, transport_size, "image/png",
                        format!("clutter-snapshot-media://localhost/image/{id}/{index}/{transport_size}"))
                }
            };
            manifest.push(MediaEntry { url: url.clone(), sha256: digest.clone(), size,
                transport_size, mime: mime.into(), transport_url });
            entries.push(Entry { url, kind, offset, size, transport_size, digest });
            offset = offset.checked_add(transport_size).ok_or("Snapshot media spool overflow")?;
        }
        let mut state = STAGED.lock().map_err(|_| "Snapshot media state unavailable")?;
        check(generation, started)?;
        if state.is_some() { return Err("Previous snapshot media stage retained".into()); }
        *state = Some(Arc::new(Stage { id: id.clone(), generation, spool, entries }));
        Ok(MediaStage { id, entries: manifest })
    }

    fn get(id: &str) -> Result<Arc<Stage>, String> {
        let state = STAGED.lock().map_err(|_| "Snapshot media state unavailable")?;
        state.as_ref().filter(|stage| stage.id == id && stage.generation == GENERATION.load(SeqCst))
            .cloned().ok_or_else(|| "Snapshot media stage expired".into())
    }

    pub(super) fn verify(app: &tauri::AppHandle, id: &str) -> Result<(), String> {
        let stage = get(id)?;
        let started = Instant::now();
        for item in &stage.entries {
            let source = File::open(source_path(app, &item.url, item.kind)?).map_err(io_error)?;
            let (size, digest) = stream(source, None, stage.generation, started)?;
            if size != item.size || digest != item.digest { return Err("Snapshot media changed during capture".into()); }
        }
        get(id)?;
        Ok(())
    }

    pub(super) fn release(id: &str) {
        if let Ok(mut state) = STAGED.lock() {
            if state.as_ref().is_some_and(|stage| stage.id == id) { *state = None; }
        }
    }

    pub(super) fn reset() {
        GENERATION.fetch_add(1, SeqCst);
        if let Ok(mut state) = STAGED.lock() { *state = None; }
    }

    fn vector_path(uri: &tauri::http::Uri) -> Option<(&str, usize, u64)> {
        if uri.scheme_str() != Some("clutter-snapshot-vector") ||
            uri.authority()?.as_str() != "localhost" || uri.query().is_some() { return None; }
        let mut parts = uri.path().strip_prefix('/')?.split('/');
        let id = parts.next()?;
        let index = parts.next()?.parse::<usize>().ok()?;
        let size = parts.next()?.parse::<u64>().ok()?;
        if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) ||
            parts.next().is_some() || size == 0 || size > MAX_SAFE_INTEGER { return None; }
        Some((id, index, size))
    }

    struct VectorRead { stage: Arc<Stage>, offset: u64, size: u64 }

    // Only the private native WKURLSchemeHandler calls these functions.
    // The handle pins immutable spool bytes but does not override expiry.
    // No original file path or general read primitive crosses this seam.
    #[no_mangle]
    pub unsafe extern "C" fn clutter_snapshot_vector_open(
        bytes: *const u8, length: usize, size: *mut u64,
    ) -> *mut c_void {
        if bytes.is_null() || size.is_null() || length == 0 || length > 256 {
            return std::ptr::null_mut();
        }
        let raw = match std::str::from_utf8(std::slice::from_raw_parts(bytes, length)) {
            Ok(raw) => raw, Err(_) => return std::ptr::null_mut(),
        };
        let Ok(uri) = raw.parse::<tauri::http::Uri>() else { return std::ptr::null_mut(); };
        let Some((id, index, total)) = vector_path(&uri) else { return std::ptr::null_mut(); };
        let Ok(stage) = get(id) else { return std::ptr::null_mut(); };
        let Some(entry) = stage.entries.get(index).filter(|entry|
            entry.kind == MediaKind::Svg && entry.transport_size == total)
            else { return std::ptr::null_mut(); };
        let offset = entry.offset;
        *size = total;
        Box::into_raw(Box::new(VectorRead { stage, offset, size: total })).cast()
    }

    #[no_mangle]
    pub unsafe extern "C" fn clutter_snapshot_vector_read(
        handle: *const c_void, offset: u64, bytes: *mut u8, count: usize,
    ) -> bool {
        if handle.is_null() || bytes.is_null() || count == 0 || count > CHUNK { return false; }
        let read = &*handle.cast::<VectorRead>();
        if offset.checked_add(count as u64).map_or(true, |end| end > read.size) ||
            get(&read.stage.id).is_err() { return false; }
        let Some(position) = read.offset.checked_add(offset) else { return false; };
        read.stage.spool.read_exact_at(std::slice::from_raw_parts_mut(bytes, count), position).is_ok()
            && get(&read.stage.id).is_ok()
    }

    #[no_mangle]
    pub unsafe extern "C" fn clutter_snapshot_vector_close(handle: *mut c_void) {
        if !handle.is_null() { drop(Box::from_raw(handle.cast::<VectorRead>())); }
    }

    fn range(uri: &tauri::http::Uri) -> Option<(&str, usize, u64, u64, usize)> {
        if uri.scheme_str() != Some("clutter-snapshot-media") || uri.authority()?.as_str() != "localhost" || uri.query().is_some() { return None; }
        let mut parts = uri.path().strip_prefix('/')?.split('/');
        let id = parts.next()?;
        let index = parts.next()?.parse::<usize>().ok()?;
        let total = parts.next()?.parse::<u64>().ok()?;
        let offset = parts.next()?.parse::<u64>().ok()?;
        let count = parts.next()?.parse::<usize>().ok()?;
        if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) || parts.next().is_some()
            || count == 0 || count > CHUNK || total == 0 || offset.checked_add(count as u64)? > total { return None; }
        Some((id, index, total, offset, count))
    }

    fn image_path(uri: &tauri::http::Uri) -> Option<(&str, usize, usize)> {
        if uri.scheme_str() != Some("clutter-snapshot-media") ||
            uri.authority()?.as_str() != "localhost" || uri.query().is_some() { return None; }
        let mut parts = uri.path().strip_prefix("/image/")?.split('/');
        let id = parts.next()?;
        let index = parts.next()?.parse::<usize>().ok()?;
        let size = parts.next()?.parse::<usize>().ok()?;
        if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) ||
            parts.next().is_some() || size == 0 || size > MAX_IMAGE_BYTES { return None; }
        Some((id, index, size))
    }

    fn read_media(request: Request<Vec<u8>>) -> Response<Vec<u8>> {
        if request.method() != tauri::http::Method::GET || !request.body().is_empty() { return response(405, vec![]); }
        let uri = request.uri();
        let (id, index, total, offset, count, kind, mime) =
            if let Some((id, index, size)) = image_path(uri) {
                (id, index, size as u64, 0, size, MediaKind::Image, "image/png")
            } else if let Some((id, index, total, offset, count)) = range(uri) {
                (id, index, total, offset, count, MediaKind::Pdf, "application/octet-stream")
            } else { return response(400, vec![]); };
        let Ok(stage) = get(id) else { return response(404, vec![]); };
        let Some(entry) = stage.entries.get(index).filter(|entry|
            entry.kind == kind && entry.transport_size == total) else { return response(404, vec![]); };
        let Some(position) = entry.offset.checked_add(offset) else { return response(400, vec![]); };
        let mut bytes = vec![0u8; count];
        if stage.spool.read_exact_at(&mut bytes, position).is_err() || get(id).is_err() { return response(404, vec![]); }
        typed_response(200, mime, bytes)
    }

    pub(super) fn serve(request: Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
        // Existing editor widgets may probe several images concurrently.
        // Serialize the native read/response, rather than fail valid sibling
        // requests with 429. Each response is a bounded derivative or range.
        tauri::async_runtime::spawn_blocking(move || {
            let Ok(_guard) = READING.lock() else { responder.respond(response(500, vec![])); return; };
            responder.respond(read_media(request));
        });
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn range_protocol_rejects_paths_and_unbounded_or_out_of_file_reads() {
            let parse = |s: &str| s.parse::<tauri::http::Uri>().unwrap();
            let valid = parse("clutter-snapshot-media://localhost/1/0/52428800/52428500/300");
            assert_eq!(range(&valid), Some(("1", 0, 52428800, 52428500, 300)));
            for bad in [
                "clutter-snapshot-media://localhost/1/0/52428800/0/262145",
                "clutter-snapshot-media://localhost/1/0/10/9/2",
                "clutter-snapshot-media://localhost/1/0/10/0/0",
                "clutter-snapshot-media://localhost/1/0/10/0/1?path=secret",
                "clutter-snapshot-media://localhost/../0/10/0/1",
                "clutter-snapshot-media://other/1/0/10/0/1",
            ] { assert!(range(&parse(bad)).is_none(), "{bad}"); }
        }

        #[test]
        fn vector_route_has_no_attachment_cap_and_cannot_address_pdf_or_raster_ranges() {
            let parse = |s: &str| s.parse::<tauri::http::Uri>().unwrap();
            let valid = parse("clutter-snapshot-vector://localhost/1/2/52428800");
            assert_eq!(vector_path(&valid), Some(("1", 2, 52428800)));
            assert!(image_path(&valid).is_none());
            assert!(range(&valid).is_none());
            for bad in [
                "clutter-snapshot-vector://localhost/1/2/0",
                "clutter-snapshot-vector://localhost/1/2/10/0/10",
                "clutter-snapshot-vector://localhost/1/2/10?file=secret",
                "clutter-snapshot-vector://other/1/2/10",
                "clutter-snapshot-media://localhost/1/2/10",
            ] { assert!(vector_path(&parse(bad)).is_none(), "{bad}"); }
        }

        #[test]
        fn image_route_is_separate_and_bounded_by_derived_size() {
            let parse = |s: &str| s.parse::<tauri::http::Uri>().unwrap();
            let valid = parse("clutter-snapshot-media://localhost/image/1/2/1000000");
            assert_eq!(image_path(&valid), Some(("1", 2, 1000000)));
            assert!(range(&valid).is_none());
            for bad in [
                "clutter-snapshot-media://localhost/image/1/2/16777217",
                "clutter-snapshot-media://localhost/image/1/2/0",
                "clutter-snapshot-media://localhost/image/1/2/8/0/8",
                "clutter-snapshot-media://localhost/image/1/2/8?path=secret",
            ] { assert!(image_path(&parse(bad)).is_none(), "{bad}"); }
        }

        #[test]
        fn native_imageio_encodes_a_bounded_png_from_anonymous_frozen_bytes() {
            let mut spool = anonymous_spool().unwrap();
            let source = include_bytes!("../icons/icon.png");
            spool.write_all(source).unwrap();
            let derivative = image_derivative(&spool, source.len() as u64).unwrap();
            assert!(derivative.len() <= MAX_IMAGE_BYTES);
            let width = u32::from_be_bytes(derivative[16..20].try_into().unwrap());
            let height = u32::from_be_bytes(derivative[20..24].try_into().unwrap());
            assert_eq!(width, height);
            assert!(width > 0 && width <= 1800);
            let mut unchanged = vec![0u8; source.len()];
            spool.read_exact_at(&mut unchanged, 0).unwrap();
            assert_eq!(unchanged.as_slice(), source);
        }

        #[test]
        fn streams_and_rechecks_more_than_the_former_attachment_budget() {
            let mut original = anonymous_spool().unwrap();
            let chunk = vec![7u8; CHUNK];
            for _ in 0..9 { original.write_all(&chunk).unwrap(); }
            let mut spool = anonymous_spool().unwrap();
            use std::io::{Seek, SeekFrom};
            original.seek(SeekFrom::Start(0)).unwrap();
            let generation = GENERATION.load(SeqCst);
            let (size, digest) = stream(original.try_clone().unwrap(), Some(&mut spool), generation, Instant::now()).unwrap();
            assert_eq!(size, 9 * CHUNK as u64);
            let mut last = [0u8; 1];
            spool.read_exact_at(&mut last, size - 1).unwrap();
            assert_eq!(last, [7]);
            original.seek(SeekFrom::Start(0)).unwrap();
            original.write_all(&[8]).unwrap();
            original.seek(SeekFrom::Start(0)).unwrap();
            let (next_size, next_digest) = stream(original, None, generation, Instant::now()).unwrap();
            assert_eq!(next_size, size);
            assert_ne!(next_digest, digest);
        }
    }
}
