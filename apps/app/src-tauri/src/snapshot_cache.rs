//! Disposable PNG cache, outside the Space, following ADR-053's native
//! cache convention. No caller-supplied cache path or note writes.
//! One cross-process try-lock serializes mutation, reads and eviction. Lock
//! contention is a cache miss/failure, not a wait on the editor's thread.
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_fs::FsExt;

const PNG_LIMIT: u64 = 8 * 1024 * 1024;
const SPACE_LIMIT: u64 = 256 * 1024 * 1024;
const TOTAL_LIMIT: u64 = 1024 * 1024 * 1024;
const RETENTION: Duration = Duration::from_secs(90 * 24 * 60 * 60);
const SCAN_LIMIT: usize = 32_768;

fn invalid() -> io::Error { io::Error::other("Invalid snapshot cache entry") }

fn hex(s: &str, length: usize) -> bool {
    s.len() == length && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn digest(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn theme_ok(theme: &str) -> bool { matches!(theme, "light" | "dark") }

fn png_ok(bytes: &[u8]) -> bool {
    if bytes.len() < 33 || bytes.len() as u64 > PNG_LIMIT ||
        &bytes[..8] != b"\x89PNG\r\n\x1a\n" ||
        &bytes[8..12] != 13u32.to_be_bytes().as_slice() ||
        &bytes[12..16] != b"IHDR" { return false; }
    let width = u32::from_be_bytes(bytes[16..20].try_into().unwrap());
    let height = u32::from_be_bytes(bytes[20..24].try_into().unwrap());
    // Native capture owns the encoder. The SHA-256 in the filename verifies
    // every byte on read; this checks its transport geometry and terminator.
    width == 720 && (1..=901).contains(&height) &&
        bytes.ends_with(b"\x00\x00\x00\x00IEND\xaeB\x60\x82")
}

#[derive(Clone)]
struct Entry {
    path: PathBuf,
    space: String,
    page: String,
    theme: String,
    fingerprint: String,
    checksum: String,
    size: u64,
    used: SystemTime,
}

fn parse_name(name: &str) -> Option<(&str, &str, &str, &str)> {
    let mut parts = name.strip_suffix(".png")?.split('.');
    let (page, theme, fingerprint, checksum) =
        (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() || !hex(page, 64) || !theme_ok(theme) ||
        !hex(fingerprint, 64) || !hex(checksum, 64) { return None; }
    Some((page, theme, fingerprint, checksum))
}

fn safe_dir(path: &Path, create: bool) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(m) if m.is_dir() => Ok(true),
        Ok(_) => Err(invalid()),
        Err(e) if e.kind() == io::ErrorKind::NotFound && !create => Ok(false),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            let mut builder = fs::DirBuilder::new();
            #[cfg(unix)]
            { use std::os::unix::fs::DirBuilderExt; builder.mode(0o700); }
            match builder.create(path) {
                Ok(()) => Ok(true),
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => safe_dir(path, false),
                Err(e) => Err(e),
            }
        }
        Err(e) => Err(e),
    }
}

fn regular_single_link(m: &fs::Metadata) -> bool {
    if !m.is_file() { return false; }
    #[cfg(unix)]
    { use std::os::unix::fs::MetadataExt; if m.nlink() != 1 { return false; } }
    true
}

fn private_open(path: &Path, new: bool) -> io::Result<File> {
    if let Ok(m) = fs::symlink_metadata(path) {
        if new || !regular_single_link(&m) { return Err(invalid()); }
    }
    let mut options = OpenOptions::new();
    options.read(true).write(true);
    if new { options.create_new(true); } else { options.create(true); }
    #[cfg(unix)]
    { use std::os::unix::fs::OpenOptionsExt; options.mode(0o600); }
    let file = options.open(path)?;
    if !regular_single_link(&file.metadata()?) { return Err(invalid()); }
    Ok(file)
}

struct Cache { root: PathBuf, _lock: File }

impl Cache {
    fn open(root: PathBuf) -> io::Result<Self> {
        // The OS-provided application cache directory is trusted; below it
        // the generated namespace and Space directories must be real dirs.
        fs::create_dir_all(root.parent().ok_or_else(invalid)?)?;
        safe_dir(&root, true)?;
        let lock = private_open(&root.join(".lock"), false)?;
        lock.try_lock().map_err(|_| io::Error::other("Snapshot cache busy"))?;
        Ok(Self { root, _lock: lock })
    }

    fn space(&self, id: &str, create: bool) -> io::Result<Option<PathBuf>> {
        if !hex(id, 32) { return Err(invalid()); }
        let path = self.root.join(id);
        Ok(safe_dir(&path, create)?.then_some(path))
    }

    fn entries_in(&self, id: &str, scanned: &mut usize) -> io::Result<Vec<Entry>> {
        let Some(dir) = self.space(id, false)? else { return Ok(Vec::new()); };
        let mut entries = Vec::new();
        for item in fs::read_dir(dir)? {
            *scanned += 1;
            if *scanned > SCAN_LIMIT { return Err(io::Error::other("Snapshot cache scan limit")); }
            let item = item?;
            let name = item.file_name();
            let Some(name) = name.to_str() else { continue; };
            let path = item.path();
            let m = fs::symlink_metadata(&path)?;
            if !regular_single_link(&m) { continue; }
            // All writers hold the same lock from before creating the temp.
            // The fixed staging name therefore belongs only to an abandoned
            // writer when encountered by a later lock holder.
            if name == ".snapshot-write.tmp" {
                fs::remove_file(path)?;
                continue;
            }
            let Some((page, theme, fingerprint, checksum)) = parse_name(name) else { continue; };
            entries.push(Entry {
                path, space: id.to_owned(), page: page.to_owned(), theme: theme.to_owned(),
                fingerprint: fingerprint.to_owned(), checksum: checksum.to_owned(),
                size: m.len(), used: m.modified().unwrap_or(SystemTime::UNIX_EPOCH),
            });
        }
        Ok(entries)
    }

    fn all(&self) -> io::Result<Vec<Entry>> {
        let mut scanned = 0;
        let mut entries = Vec::new();
        for item in fs::read_dir(&self.root)? {
            scanned += 1;
            if scanned > SCAN_LIMIT { return Err(io::Error::other("Snapshot cache scan limit")); }
            let item = item?;
            let name = item.file_name();
            if let Some(id) = name.to_str().filter(|id| hex(id, 32)) {
                if item.file_type()?.is_dir() { entries.extend(self.entries_in(id, &mut scanned)?); }
            }
        }
        Ok(entries)
    }

    fn read(&self, id: &str, page: &str, theme: &str, fingerprint: &str) -> io::Result<Vec<u8>> {
        for entry in self.entries_in(id, &mut 0)? {
            if entry.page != page || entry.theme != theme || entry.fingerprint != fingerprint { continue; }
            let result = (|| {
                if entry.size > PNG_LIMIT { return Err(invalid()); }
                let mut file = private_open(&entry.path, false)?;
                let mut bytes = Vec::new();
                (&mut file).take(PNG_LIMIT + 1).read_to_end(&mut bytes)?;
                if !png_ok(&bytes) || digest(&bytes) != entry.checksum { return Err(invalid()); }
                // Last-use is a metadata update, not a second cache file.
                let _ = file.set_modified(SystemTime::now());
                Ok(bytes)
            })();
            match result {
                Ok(bytes) => return Ok(bytes),
                Err(_) => { let _ = fs::remove_file(&entry.path); }
            }
        }
        Ok(Vec::new())
    }

    fn write(&self, id: &str, page: &str, theme: &str, fingerprint: &str, bytes: &[u8]) -> io::Result<()> {
        if !png_ok(bytes) || !hex(page, 64) || !theme_ok(theme) || !hex(fingerprint, 64) {
            return Err(invalid());
        }
        let dir = self.space(id, true)?.ok_or_else(invalid)?;
        let name = format!("{page}.{theme}.{fingerprint}.{}.png", digest(bytes));
        let destination = dir.join(name);
        // Housekeeping and quotas run under the same lock. Do not admit new
        // data if cleanup cannot establish available space.
        self.prune(id, bytes.len() as u64, SystemTime::now(), SPACE_LIMIT, TOTAL_LIMIT)?;
        let temp = dir.join(".snapshot-write.tmp");
        if let Ok(m) = fs::symlink_metadata(&destination) {
            if !regular_single_link(&m) { return Err(invalid()); }
        }
        let mut file = private_open(&temp, true)?;
        let result = (|| -> io::Result<()> {
            file.write_all(bytes)?;
            file.sync_all()?;
            fs::rename(&temp, &destination)?;
            Ok(())
        })();
        if result.is_err() { let _ = fs::remove_file(&temp); }
        result?;
        // Keep only the newest successfully published revision for this
        // note/theme. Losing a cache entry is always a regenerable miss.
        for entry in self.entries_in(id, &mut 0)? {
            if entry.page == page && entry.theme == theme && entry.path != destination {
                fs::remove_file(entry.path)?;
            }
        }
        if let Ok(directory) = File::open(dir) { let _ = directory.sync_all(); }
        Ok(())
    }

    fn prune(&self, current: &str, incoming: u64, now: SystemTime, per_space: u64, global: u64) -> io::Result<()> {
        if incoming > per_space || incoming > global { return Err(invalid()); }
        let mut entries = self.all()?;
        let mut last_use = std::collections::HashMap::<String, SystemTime>::new();
        for entry in &entries {
            last_use.entry(entry.space.clone()).and_modify(|t| *t = (*t).max(entry.used)).or_insert(entry.used);
        }
        entries.sort_by(|a, b| a.used.cmp(&b.used).then(a.path.cmp(&b.path)));
        let mut total: u64 = entries.iter().map(|e| e.size).fold(0u64, u64::saturating_add);
        let mut local: u64 = entries.iter().filter(|e| e.space == current).map(|e| e.size).fold(0u64, u64::saturating_add);
        for entry in &mut entries {
            let expired = entry.space != current && now.duration_since(last_use[&entry.space]).is_ok_and(|age| age >= RETENTION);
            if expired || entry.size > PNG_LIMIT || (entry.space == current && local.saturating_add(incoming) > per_space) {
                fs::remove_file(&entry.path)?;
                total = total.saturating_sub(entry.size);
                if entry.space == current { local = local.saturating_sub(entry.size); }
                entry.size = 0;
            }
        }
        for entry in &entries {
            if total.saturating_add(incoming) <= global { break; }
            if entry.size == 0 { continue; }
            fs::remove_file(&entry.path)?;
            total = total.saturating_sub(entry.size);
        }
        if total.saturating_add(incoming) > global || local.saturating_add(incoming) > per_space {
            return Err(io::Error::other("Snapshot cache budget unavailable"));
        }
        Ok(())
    }

    fn remove(&self, id: &str, page: Option<&str>) -> io::Result<()> {
        for entry in self.entries_in(id, &mut 0)? {
            if page.is_none_or(|page| entry.page == page) { fs::remove_file(entry.path)?; }
        }
        if page.is_none() {
            if let Some(dir) = self.space(id, false)? { let _ = fs::remove_dir(dir); }
        }
        Ok(())
    }
}

fn cache_root(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_cache_dir().map(|dir| dir.join("snapshot-cache")).map_err(|_| "Snapshot cache unavailable".into())
}

fn authorized_id(app: &AppHandle, root: &str) -> Result<String, String> {
    let scope = app.fs_scope();
    let real = crate::fs_authorization::authorize(root, &|p| scope.is_allowed(p), &|p| scope.is_forbidden(p))
        .map_err(|_| "Space not authorized for snapshot cache")?;
    if !real.is_dir() { return Err("Space unavailable".into()); }
    Ok(crate::parse_cache::space_id(root))
}

fn key(page_id: &str, theme: &str, fingerprint: &str) -> Result<String, String> {
    if page_id.is_empty() || page_id.len() > 1024 || !theme_ok(theme) || !hex(fingerprint, 64) {
        return Err("Invalid snapshot cache key".into());
    }
    Ok(digest(page_id.as_bytes()))
}

fn main_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("Snapshot cache requires main window".into()) }
}

#[tauri::command]
pub async fn snapshot_cache_read(window: WebviewWindow, root_path: String, page_id: String, theme: String, fingerprint: String) -> Result<tauri::ipc::Response, String> {
    main_only(&window)?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let page = key(&page_id, &theme, &fingerprint)?;
        let id = authorized_id(&app, &root_path)?;
        let bytes = Cache::open(cache_root(&app)?).and_then(|c| c.read(&id, &page, &theme, &fingerprint)).unwrap_or_default();
        Ok(tauri::ipc::Response::new(bytes))
    }).await.map_err(|_| "Snapshot cache worker failed".to_string())?
}

#[tauri::command]
pub async fn snapshot_cache_write(window: WebviewWindow, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    main_only(&window)?;
    let header = |name: &str| -> Result<String, String> {
        let raw = request.headers().get(name).ok_or("Missing snapshot cache key")?;
        percent_encoding::percent_decode(raw.as_bytes()).decode_utf8().map(|s| s.into_owned()).map_err(|_| "Invalid snapshot cache key".into())
    };
    let (root, page_id, theme, fingerprint) = (header("root")?, header("page")?, header("theme")?, header("fingerprint")?);
    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) if bytes.len() as u64 <= PNG_LIMIT => bytes.clone(),
        _ => return Err("Invalid snapshot cache bytes".into()),
    };
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let page = key(&page_id, &theme, &fingerprint)?;
        let id = authorized_id(&app, &root)?;
        Cache::open(cache_root(&app)?).and_then(|c| c.write(&id, &page, &theme, &fingerprint, &bytes))
            .map_err(|_| "Snapshot cache write unavailable".into())
    }).await.map_err(|_| "Snapshot cache worker failed".to_string())?
}

#[tauri::command]
pub async fn snapshot_cache_remove(window: WebviewWindow, root_path: String, page_id: Option<String>) -> Result<(), String> {
    main_only(&window)?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Forgetting an unavailable Space must still be able to delete its
        // derived cache. This command can only remove hashed cache entries,
        // never disclose data or touch the original folder.
        if !Path::new(&root_path).is_absolute() || root_path.len() > 16384 ||
            Path::new(&root_path).components().any(|c| matches!(c, std::path::Component::ParentDir)) ||
            page_id.as_ref().is_some_and(|p| p.is_empty() || p.len() > 1024) {
            return Err("Invalid snapshot cache removal key".into());
        }
        let id = crate::parse_cache::space_id(&root_path);
        let page = page_id.map(|p| digest(p.as_bytes()));
        Cache::open(cache_root(&app)?).and_then(|c| c.remove(&id, page.as_deref()))
            .map_err(|_| "Snapshot cache removal unavailable".into())
    }).await.map_err(|_| "Snapshot cache worker failed".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static SCRATCH_SEQUENCE: AtomicU64 = AtomicU64::new(0);

    struct Scratch(PathBuf);
    impl Scratch {
        fn new() -> Self {
            Self::new_at(SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap().as_nanos())
        }

        fn new_at(nanos: u128) -> Self {
            // Parallel tests can observe the same wall-clock tick. A process-wide
            // sequence disambiguates them; exclusive creation also protects
            // against leftovers from an earlier process with a reused PID.
            for _ in 0..128 {
                let sequence = SCRATCH_SEQUENCE.fetch_add(1, Ordering::Relaxed);
                let path = std::env::temp_dir().join(format!(
                    "clutter-snapshot-cache-{}-{nanos}-{sequence}", std::process::id()));
                match fs::create_dir(&path) {
                    Ok(()) => return Self(path),
                    Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                    Err(e) => panic!("Unable to create snapshot cache test directory: {e}"),
                }
            }
            panic!("Unable to allocate unique snapshot cache test directory");
        }
    }
    impl Drop for Scratch { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    #[test]
    fn scratch_directories_are_isolated_at_the_same_clock_tick() {
        // Fix the timestamp so the previous PID/time-only naming scheme would
        // collide even on hosts with a high-resolution clock.
        let first = Scratch::new_at(0);
        let second = std::thread::spawn(|| Scratch::new_at(0)).join().unwrap();
        assert_ne!(first.0, second.0);
        let first_path = first.0.clone();
        let second_path = second.0.clone();
        fs::write(first_path.join("marker"), b"first").unwrap();
        fs::write(second_path.join("marker"), b"second").unwrap();
        drop(first);
        assert!(!first_path.exists());
        assert_eq!(fs::read(second_path.join("marker")).unwrap(), b"second");
        drop(second);
        assert!(!second_path.exists());
    }

    // Header-shaped fixture for cache transport/integrity tests, not proof
    // of image decoding or a substitute for real native capture evidence.
    fn png(marker: u8) -> Vec<u8> {
        let mut b = vec![0; 33];
        b[..8].copy_from_slice(b"\x89PNG\r\n\x1a\n");
        b[8..12].copy_from_slice(&13u32.to_be_bytes());
        b[12..16].copy_from_slice(b"IHDR");
        b[16..20].copy_from_slice(&720u32.to_be_bytes());
        b[20..24].copy_from_slice(&48u32.to_be_bytes());
        b[25] = marker;
        b.extend_from_slice(b"\x00\x00\x00\x00IEND\xaeB\x60\x82");
        b
    }

    #[test]
    fn exact_fingerprint_and_theme_only_and_replaces_old_revision() {
        let scratch = Scratch::new();
        let cache = Cache::open(scratch.0.join("snapshot-cache")).unwrap();
        let space = "a".repeat(32); let page = "b".repeat(64);
        let old = "c".repeat(64); let new = "d".repeat(64);
        cache.write(&space, &page, "light", &old, &png(1)).unwrap();
        cache.write(&space, &page, "dark", &old, &png(2)).unwrap();
        assert_eq!(cache.read(&space, &page, "dark", &old).unwrap(), png(2));
        assert!(cache.read(&space, &page, "dark", &new).unwrap().is_empty());
        cache.write(&space, &page, "dark", &new, &png(3)).unwrap();
        assert!(cache.read(&space, &page, "dark", &old).unwrap().is_empty());
        assert_eq!(cache.read(&space, &page, "dark", &new).unwrap(), png(3));
        assert_eq!(cache.read(&space, &page, "light", &old).unwrap(), png(1));
        cache.remove(&space, Some(&page)).unwrap();
        assert!(cache.entries_in(&space, &mut 0).unwrap().is_empty());
    }

    #[test]
    fn checksum_rejects_corruption_and_keeps_spaces_separate() {
        let scratch = Scratch::new();
        let cache = Cache::open(scratch.0.join("snapshot-cache")).unwrap();
        let a = "a".repeat(32); let b = "b".repeat(32);
        let page = "c".repeat(64); let revision = "d".repeat(64);
        cache.write(&a, &page, "dark", &revision, &png(1)).unwrap();
        cache.write(&b, &page, "dark", &revision, &png(2)).unwrap();
        let entry = cache.entries_in(&a, &mut 0).unwrap().pop().unwrap();
        fs::write(&entry.path, png(3)).unwrap();
        assert!(cache.read(&a, &page, "dark", &revision).unwrap().is_empty());
        assert!(!entry.path.exists());
        assert_eq!(cache.read(&b, &page, "dark", &revision).unwrap(), png(2));
        cache.remove(&a, None).unwrap();
        assert_eq!(cache.read(&b, &page, "dark", &revision).unwrap(), png(2));
    }

    #[test]
    fn evicts_oldest_and_never_follows_foreign_names() {
        let scratch = Scratch::new();
        let cache = Cache::open(scratch.0.join("snapshot-cache")).unwrap();
        let space = "a".repeat(32); let rev = "c".repeat(64);
        let a = "a".repeat(64); let b = "b".repeat(64);
        cache.write(&space, &a, "dark", &rev, &png(1)).unwrap();
        cache.write(&space, &b, "dark", &rev, &png(2)).unwrap();
        let entries = cache.entries_in(&space, &mut 0).unwrap();
        let old = entries.iter().find(|e| e.page == a).unwrap();
        File::options().write(true).open(&old.path).unwrap().set_modified(SystemTime::UNIX_EPOCH).unwrap();
        let unrelated = cache.root.join(&space).join("keep.txt");
        fs::write(&unrelated, "keep").unwrap();
        let size = png(1).len() as u64;
        cache.prune(&space, size, SystemTime::now(), size * 2, size * 2).unwrap();
        assert!(!old.path.exists());
        assert!(unrelated.exists());
        assert_eq!(cache.read(&space, &b, "dark", &rev).unwrap(), png(2));
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlink_namespace_and_space() {
        use std::os::unix::fs::symlink;
        let scratch = Scratch::new();
        let outside = scratch.0.join("outside");
        fs::create_dir(&outside).unwrap();
        let linked = scratch.0.join("linked");
        symlink(&outside, &linked).unwrap();
        assert!(Cache::open(linked).is_err());
        let cache = Cache::open(scratch.0.join("snapshot-cache")).unwrap();
        let id = "a".repeat(32);
        symlink(&outside, cache.root.join(&id)).unwrap();
        assert!(cache.space(&id, true).is_err());
        assert_eq!(fs::read_dir(outside).unwrap().count(), 0);
    }

    #[test]
    fn rejects_untrusted_keys_and_overlapping_lock() {
        let scratch = Scratch::new();
        let path = scratch.0.join("snapshot-cache");
        let _cache = Cache::open(path.clone()).unwrap();
        assert!(Cache::open(path).is_err());
        assert!(key("page", "../dark", &"a".repeat(64)).is_err());
        assert!(key("page", "light", "../").is_err());
        assert!(parse_name("../a.png").is_none());
    }
}
