//! Disposable PDF byte transport for the existing isolated snapshot renderer.
//! Source access is limited to previously authorized local asset URLs. One
//! unlinked, process-owned spool contains exact immutable bytes for one job.
//! The renderer can read bounded ranges, not filenames or arbitrary files.
use serde::Serialize;
use tauri::{http::{Request, Response}, WebviewWindow};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfEntry {
    url: String,
    sha256: String,
    size: u64,
    transport_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfStage {
    id: String,
    entries: Vec<PdfEntry>,
}

fn main_ready(window: &WebviewWindow) -> bool {
    window.label() == "main" && crate::window_revealed()
}

#[tauri::command]
pub async fn snapshot_pdf_stage(window: WebviewWindow, urls: Vec<String>) -> Result<PdfStage, String> {
    if !main_ready(&window) { return Err("Snapshot PDF staging requires the ready main window".into()); }
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let app = window.app_handle().clone();
        return tauri::async_runtime::spawn_blocking(move || macos::stage(&app, urls))
            .await.map_err(|_| "Snapshot PDF worker failed".to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    Err("Snapshot PDF staging unavailable".into())
}

#[tauri::command]
pub async fn snapshot_pdf_verify(window: WebviewWindow, id: String) -> Result<(), String> {
    if !main_ready(&window) { return Err("Snapshot PDF verification requires the ready main window".into()); }
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let app = window.app_handle().clone();
        return tauri::async_runtime::spawn_blocking(move || macos::verify(&app, &id))
            .await.map_err(|_| "Snapshot PDF worker failed".to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    Err("Snapshot PDF verification unavailable".into())
}

#[tauri::command]
pub fn snapshot_pdf_release(window: WebviewWindow, id: String) -> Result<(), String> {
    if window.label() != "main" { return Err("Snapshot PDF release requires the main window".into()); }
    #[cfg(target_os = "macos")]
    macos::release(&id);
    Ok(())
}

pub(crate) fn reset() {
    #[cfg(target_os = "macos")]
    macos::reset();
}

fn response(status: u16, bytes: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().status(status)
        .header("Content-Type", "application/octet-stream")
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
        os::unix::fs::{FileExt, OpenOptionsExt},
        path::PathBuf,
        sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU64, Ordering::SeqCst}},
        time::{Duration, Instant, SystemTime, UNIX_EPOCH},
    };
    use tauri::Manager;

    const CHUNK: usize = 256 * 1024;
    const MAX_URLS: usize = 2048; // existing semantic observation bound
    const MAX_JOB_BYTES: usize = 2 * 1024 * 1024;
    const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
    static GENERATION: AtomicU64 = AtomicU64::new(0);
    static SEQUENCE: AtomicU64 = AtomicU64::new(0);
    static PREPARING: AtomicBool = AtomicBool::new(false);
    static READING: AtomicBool = AtomicBool::new(false);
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

    struct Entry { url: String, offset: u64, size: u64, digest: String }
    struct Stage { id: String, generation: u64, spool: File, entries: Vec<Entry> }

    fn io_error(_: std::io::Error) -> String { "Snapshot PDF I/O failed".into() }

    // Never publish a named file of user content. Unlink before any bytes
    // are written: release, failure and process death close the handle.
    fn anonymous_spool() -> Result<File, String> {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "Snapshot clock unavailable")?.as_nanos();
        for _ in 0..32 {
            let sequence = SEQUENCE.fetch_add(1, SeqCst);
            let path = std::env::temp_dir().join(format!("clutter-snapshot-pdf-{}-{stamp}-{sequence}", std::process::id()));
            match OpenOptions::new().read(true).write(true).create_new(true).mode(0o600).open(&path) {
                Ok(file) => {
                    fs::remove_file(&path).map_err(io_error)?;
                    return Ok(file);
                }
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(error) => return Err(io_error(error)),
            }
        }
        Err("Snapshot PDF spool unavailable".into())
    }

    fn source_path(app: &tauri::AppHandle, source: &str) -> Result<PathBuf, String> {
        let url = tauri::Url::parse(source).map_err(|_| "Invalid snapshot PDF URL")?;
        let local = (url.scheme() == "asset" && url.host_str() == Some("localhost"))
            || (url.scheme() == "http" && url.host_str() == Some("asset.localhost"));
        if !local || !url.username().is_empty() || url.password().is_some()
            || url.port().is_some() || url.query().is_some() || url.fragment().is_some() {
            return Err("Unverified snapshot PDF URL".into());
        }
        let encoded = url.path().strip_prefix('/').ok_or("Invalid snapshot PDF URL")?;
        let raw = percent_encoding::percent_decode_str(encoded).decode_utf8().map_err(|_| "Invalid snapshot PDF path")?;
        let real = crate::fs_authorization::resolved(&raw).ok_or("Snapshot PDF unavailable")?;
        let scope = app.asset_protocol_scope();
        if !scope.is_allowed(&real) || scope.is_forbidden(&real)
            || !real.extension().and_then(|v| v.to_str()).is_some_and(|v| v.eq_ignore_ascii_case("pdf"))
            || !fs::metadata(&real).map_err(io_error)?.is_file() {
            return Err("Snapshot PDF not authorized".into());
        }
        Ok(real)
    }

    fn check(generation: u64, started: Instant) -> Result<(), String> {
        if generation != GENERATION.load(SeqCst) { return Err("Snapshot PDF cancelled".into()); }
        // Bound wall time, not attachment size. A slow or failed volume
        // must not monopolize the serial capture indefinitely.
        if started.elapsed() > Duration::from_secs(30) { return Err("Snapshot PDF I/O deadline".into()); }
        Ok(())
    }

    fn stream(mut source: File, mut destination: Option<&mut File>, generation: u64, started: Instant) -> Result<(u64, String), String> {
        if !source.metadata().map_err(io_error)?.is_file() { return Err("Snapshot PDF is not a regular file".into()); }
        let mut buffer = vec![0u8; CHUNK];
        let mut size = 0u64;
        let mut digest = Sha256::new();
        loop {
            check(generation, started)?;
            let count = source.read(&mut buffer).map_err(io_error)?;
            if count == 0 { break; }
            size = size.checked_add(count as u64).filter(|v| *v <= MAX_SAFE_INTEGER).ok_or("Snapshot PDF length overflow")?;
            digest.update(&buffer[..count]);
            if let Some(file) = destination.as_deref_mut() { file.write_all(&buffer[..count]).map_err(io_error)?; }
        }
        check(generation, started)?;
        if size == 0 { return Err("Empty snapshot PDF".into()); }
        Ok((size, format!("{:x}", digest.finalize())))
    }

    pub(super) fn stage(app: &tauri::AppHandle, urls: Vec<String>) -> Result<PdfStage, String> {
        let _slot = Slot::take(&PREPARING).ok_or("Snapshot PDF staging busy")?;
        if urls.is_empty() || urls.len() > MAX_URLS || serde_json::to_vec(&urls).map_err(|_| "Invalid PDF request")?.len() > MAX_JOB_BYTES {
            return Err("Invalid snapshot PDF manifest".into());
        }
        let generation = GENERATION.load(SeqCst);
        if STAGED.lock().map_err(|_| "Snapshot PDF state unavailable")?.is_some() { return Err("Previous snapshot PDF stage retained".into()); }
        let started = Instant::now();
        let mut spool = anonymous_spool()?;
        let id = SEQUENCE.fetch_add(1, SeqCst).to_string();
        let mut offset = 0u64;
        let mut entries = Vec::with_capacity(urls.len());
        let mut manifest = Vec::with_capacity(urls.len());
        let mut seen = std::collections::HashSet::new();
        for (index, url) in urls.into_iter().enumerate() {
            check(generation, started)?;
            if !seen.insert(url.clone()) { return Err("Duplicate snapshot PDF URL".into()); }
            let source = File::open(source_path(app, &url)?).map_err(io_error)?;
            let (size, digest) = stream(source, Some(&mut spool), generation, started)?;
            manifest.push(PdfEntry { url: url.clone(), sha256: digest.clone(), size,
                transport_url: format!("clutter-snapshot-media://localhost/{id}/{index}/{size}") });
            entries.push(Entry { url, offset, size, digest });
            offset = offset.checked_add(size).ok_or("Snapshot PDF spool overflow")?;
        }
        let mut state = STAGED.lock().map_err(|_| "Snapshot PDF state unavailable")?;
        check(generation, started)?;
        if state.is_some() { return Err("Previous snapshot PDF stage retained".into()); }
        *state = Some(Arc::new(Stage { id: id.clone(), generation, spool, entries }));
        Ok(PdfStage { id, entries: manifest })
    }

    fn get(id: &str) -> Result<Arc<Stage>, String> {
        let state = STAGED.lock().map_err(|_| "Snapshot PDF state unavailable")?;
        state.as_ref().filter(|stage| stage.id == id && stage.generation == GENERATION.load(SeqCst))
            .cloned().ok_or_else(|| "Snapshot PDF stage expired".into())
    }

    pub(super) fn verify(app: &tauri::AppHandle, id: &str) -> Result<(), String> {
        let stage = get(id)?;
        let started = Instant::now();
        for item in &stage.entries {
            let source = File::open(source_path(app, &item.url)?).map_err(io_error)?;
            let (size, digest) = stream(source, None, stage.generation, started)?;
            if size != item.size || digest != item.digest { return Err("Snapshot PDF changed during capture".into()); }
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

    fn read_range(request: Request<Vec<u8>>) -> Response<Vec<u8>> {
        if request.method() != tauri::http::Method::GET || !request.body().is_empty() { return response(405, vec![]); }
        let Some((id, index, total, offset, count)) = range(request.uri()) else { return response(400, vec![]); };
        let Ok(stage) = get(id) else { return response(404, vec![]); };
        let Some(entry) = stage.entries.get(index).filter(|entry| entry.size == total) else { return response(404, vec![]); };
        let Some(position) = entry.offset.checked_add(offset) else { return response(400, vec![]); };
        let mut bytes = vec![0u8; count];
        if stage.spool.read_exact_at(&mut bytes, position).is_err() || get(id).is_err() { return response(404, vec![]); }
        response(200, bytes)
    }

    pub(super) fn serve(request: Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
        // At most one chunk buffer in the native protocol at a time.
        let Some(slot) = Slot::take(&READING) else { responder.respond(response(429, vec![])); return; };
        tauri::async_runtime::spawn_blocking(move || {
            let result = read_range(request);
            // Free the admission slot before the response can trigger
            // another request; the previous body has already been read.
            drop(slot);
            responder.respond(result);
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
