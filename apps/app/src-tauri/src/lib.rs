use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Manager, RunEvent, Url, WebviewWindow};

mod app_menu;
mod sparkle_update;
#[cfg(all(target_os = "macos", feature = "sparkle-updates"))]
mod direct_profile;
mod dock_badge;
mod launch_at_login;
// The atomic vault writer and its commands (ADR-063). Compiled in only with the `atomic-writes` Cargo feature, which
// is on by default and is the only way Clutter saves (a release build refuses to compile without it: see build.rs).
// Callable only from the `main` window (checked in the commands themselves).
#[cfg(all(target_os = "macos", feature = "atomic-writes"))]
mod atomic_replace;
#[cfg(all(target_os = "macos", feature = "atomic-writes"))]
mod atomic_commands;
#[cfg(target_os = "macos")]
mod mailto_handler;
mod export_file;
mod fs_authorization;
mod macos_trash;
mod move_no_clobber;
mod new_file_no_clobber;
mod parse_cache;
mod snapshot_capture;
mod snapshot_pdf_media;
mod snapshot_cache;
mod recovery_store;
mod space_access;
mod space_folder;
mod vault_entries;
mod startup_notice;
mod documents_permission;
mod traffic_lights;
mod vault_asset_scope;
mod vault_watcher;

/// The main window is declared `"visible": false` in tauri.conf.json: a
/// WKWebView paints white until its page's first frame, so the window is only
/// shown once the frontend has rendered its first screen (see
/// src/app/frontendReady.ts) and nothing else ever shows it — not a timeout,
/// not a failure: a blank or broken webview is never revealed.
static WINDOW_REVEALED: AtomicBool = AtomicBool::new(false);

/// Whether the frontend has reported ready and the window was shown: from then on the page is running, so it can take
/// requests such as Quit (see app_menu::request_quit).
pub(crate) fn window_revealed() -> bool {
    WINDOW_REVEALED.load(Ordering::SeqCst)
}

/// Which startup attempt is current. Bumped on every Retry, so a watchdog or a
/// failure report that belongs to an earlier attempt can tell it is stale.
static STARTUP_ATTEMPT: AtomicU64 = AtomicU64::new(1);

/// True while the recovery dialog is on screen: at most one is ever shown, so
/// a watchdog firing and a failure report arriving together can't stack two.
static RECOVERY_OPEN: AtomicBool = AtomicBool::new(false);

/// True from the moment Retry is chosen until the retried navigation starts
/// loading. The page being replaced may still be running in that gap and can
/// report another failure; that report belongs to the old attempt and must not
/// open a prompt over the new one.
static RETRY_PENDING: AtomicBool = AtomicBool::new(false);

/// How long the frontend gets to report ready before the user is asked what to
/// do. Measured packaged-app time to ready is ~0.6s warm and ~1.5s for the
/// first run of a freshly signed binary (the dev server's cold start is ~4s),
/// so this leaves a wide margin. Ready is sent at the first render — it does
/// not wait for the vault — so vault size never counts against it.
const STARTUP_TIMEOUT: Duration = Duration::from_secs(15);

// Startup recovery and reveal belong only to the user-facing main WebView.
// Internal render surfaces must never participate, even if a command or
// navigation reaches these handlers accidentally.
fn owns_startup(label: &str) -> bool {
    label == "main"
}

/// Called by the frontend once its initial screen has rendered. Idempotent:
/// later calls (e.g. after a webview reload) leave the window alone, so a
/// reload never re-steals focus.
#[tauri::command]
fn frontend_ready(window: WebviewWindow) -> Result<(), String> {
    if !owns_startup(window.label()) {
        return Err("only the main window may report frontend readiness".into());
    }
    if WINDOW_REVEALED.load(Ordering::SeqCst) {
        return Ok(());
    }
    // Marked revealed only once the window really is shown: if `show` failed
    // after the flag was set, nothing would ever show it and the watchdog
    // would already be disarmed.
    window.show().map_err(|error| error.to_string())?;
    if !WINDOW_REVEALED.swap(true, Ordering::SeqCst) {
        // Startup succeeded: a recovery prompt still on screen is now wrong.
        startup_notice::cancel_active();
        window.set_focus().map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Called by the page itself (index.html) for a fatal startup error — an
/// uncaught exception or a module script that failed to load — so recovery is
/// offered at once instead of after the watchdog. Ignored once the window is
/// revealed: from then on the app owns its own error handling.
#[tauri::command]
fn frontend_failed(window: WebviewWindow, app: AppHandle, reason: String) {
    if !owns_startup(window.label()) {
        return;
    }
    if WINDOW_REVEALED.load(Ordering::SeqCst) || RETRY_PENDING.load(Ordering::SeqCst) {
        return;
    }
    let attempt = STARTUP_ATTEMPT.load(Ordering::SeqCst);
    std::thread::spawn(move || {
        offer_recovery(&app, attempt, &format!("frontend reported: {reason}"))
    });
}

/// Where a Retry sends the webview: the dev server in dev builds, the bundled
/// frontend otherwise.
fn startup_url(app: &AppHandle) -> Option<Url> {
    if cfg!(dev) {
        app.config().build.dev_url.clone()
    } else {
        "tauri://localhost".parse().ok()
    }
}

/// Starts the watchdog for one attempt. If that attempt is still the current
/// one and nothing has been revealed when the timer ends, ask what to do.
fn spawn_startup_watchdog(app: AppHandle, attempt: u64) {
    std::thread::spawn(move || {
        std::thread::sleep(STARTUP_TIMEOUT);
        offer_recovery(&app, attempt, "frontend did not report ready in time");
    });
}

/// Asks the user to retry or quit, then acts on the answer. Runs on its own
/// thread (the dialog blocks). Never reveals the window: that is only ever
/// `frontend_ready`'s job, so a blank webview can't appear after a failure.
///
/// Retry navigates the webview to the startup URL, which — unlike evaluating
/// `location.reload()` — works when the first navigation never produced a
/// page and so no JavaScript context exists.
fn offer_recovery(app: &AppHandle, attempt: u64, reason: &str) {
    if WINDOW_REVEALED.load(Ordering::SeqCst) || STARTUP_ATTEMPT.load(Ordering::SeqCst) != attempt {
        return;
    }
    if RECOVERY_OPEN.swap(true, Ordering::SeqCst) {
        return;
    }
    log::error!("startup recovery offered: {reason}");
    let choice = startup_notice::ask(
        app,
        "Clutter couldn't start",
        "Clutter didn't finish starting. You can try again or quit.",
        "Retry",
        "Quit",
        || WINDOW_REVEALED.load(Ordering::SeqCst),
    );

    match choice {
        // Startup succeeded (or the app is exiting) while the prompt was up.
        startup_notice::Choice::Cancelled => {
            RECOVERY_OPEN.store(false, Ordering::SeqCst);
            return;
        }
        startup_notice::Choice::Quit => {
            RECOVERY_OPEN.store(false, Ordering::SeqCst);
            app.exit(1);
            return;
        }
        startup_notice::Choice::Retry => {}
    }
    // The page came up while the prompt was open: nothing left to retry.
    if WINDOW_REVEALED.load(Ordering::SeqCst) {
        RECOVERY_OPEN.store(false, Ordering::SeqCst);
        return;
    }
    // Start the new attempt before releasing the prompt slot, so a report or
    // watchdog from the attempt being replaced can't slip in between and open
    // a second prompt.
    let next_attempt = STARTUP_ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
    RETRY_PENDING.store(true, Ordering::SeqCst);
    RECOVERY_OPEN.store(false, Ordering::SeqCst);
    match (app.get_webview_window("main"), startup_url(app)) {
        (Some(window), Some(url)) => {
            if let Err(error) = window.navigate(url) {
                log::error!("startup retry: navigation failed: {error}");
            }
            spawn_startup_watchdog(app.clone(), next_attempt);
        }
        _ => {
            log::error!("startup retry: no main window or startup URL");
            app.exit(1);
        }
    }
}

/// The app's real context (config, assets, and the generated permission tables). One call site: the macro embeds
/// symbols, so a second expansion in this crate does not link. Tests that need the real ACL use this too.
pub(crate) fn app_context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = app_context();
    #[cfg(all(target_os = "macos", feature = "sparkle-updates"))]
    if !space_access::is_sandboxed() {
        let home = space_access::real_home().expect("find account home for direct profile");
        direct_profile::prepare(&home, &context.config().identifier).expect("preserve previous Clutter profile");
    }
    let builder = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("clutter-snapshot-media", |context, request, responder| {
            snapshot_pdf_media::serve(context.webview_label(), request, responder);
        })
        .on_page_load(|webview, payload| {
            if owns_startup(webview.label()) {
                if let tauri::webview::PageLoadEvent::Started = payload.event() {
                    RETRY_PENDING.store(false, Ordering::SeqCst);
                }
            }
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                snapshot_capture::shutdown(window.app_handle());
            }
        })
        .on_menu_event(app_menu::handle_event)
        .manage(vault_watcher::VaultWatcherState::default())
        .manage(app_menu::ZoomState::default())
        .invoke_handler(tauri::generate_handler![
            frontend_ready,
            traffic_lights::align_traffic_lights,
            sparkle_update::sparkle_update,
            frontend_failed,
            dock_badge::set_dock_badge,
            launch_at_login::get_launch_at_login_status,
            launch_at_login::set_launch_at_login_enabled,
            launch_at_login::open_login_items_settings,
            app_menu::set_copy_page_link_enabled,
            #[cfg(all(target_os = "macos", feature = "atomic-writes"))]
            atomic_commands::atomic_write_file,
            #[cfg(all(target_os = "macos", feature = "atomic-writes"))]
            atomic_commands::atomic_inspect_write,
            #[cfg(all(target_os = "macos", feature = "atomic-writes"))]
            atomic_commands::atomic_confirm_durability,
            #[cfg(all(target_os = "macos", feature = "atomic-writes"))]
            atomic_commands::check_space_filesystem,
            #[cfg(all(target_os = "macos", feature = "atomic-writes"))]
            atomic_commands::initialize_space,
            #[cfg(target_os = "macos")]
            mailto_handler::should_use_gmail_for_support_email,
            export_file::export_pick_destination,
            export_file::export_copy_file,
            export_file::export_write_file,
            move_no_clobber::move_file_no_clobber,
            new_file_no_clobber::copy_file_no_clobber,
            new_file_no_clobber::write_file_no_clobber,
            parse_cache::parse_cache_read,
            parse_cache::parse_cache_write,
            parse_cache::parse_cache_remove,
            snapshot_capture::snapshot_capture,
            snapshot_capture::snapshot_reset,
            snapshot_pdf_media::snapshot_pdf_stage,
            snapshot_pdf_media::snapshot_pdf_verify,
            snapshot_pdf_media::snapshot_pdf_release,
            snapshot_cache::snapshot_cache_read,
            snapshot_cache::snapshot_cache_write,
            snapshot_cache::snapshot_cache_remove,
            recovery_store::recovery_write,
            recovery_store::recovery_remove,
            vault_entries::create_directory,
            vault_entries::delete_path,
            vault_entries::trash_path,
            space_folder::canonical_space_path,
            space_access::sandbox_info,
            space_access::restore_space_access,
            space_access::remember_space_access,
            space_access::forget_space_access,
            space_access::documents_access,
            documents_permission::documents_permission_status,
            documents_permission::show_documents_permission_alert,
            space_access::request_documents_access,
            space_folder::create_space_folder,
            space_folder::ensure_space_access,
            space_folder::rename_space_folder,
            space_access::check_rename_parent_access,
            space_access::request_rename_parent_access,
            vault_asset_scope::allow_vault_asset_scope,
            vault_watcher::start_vault_watcher,
            vault_watcher::stop_vault_watcher,
        ])
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(space_access::runtime_scope_plugin(space_access::is_sandboxed()))
        .plugin(vault_asset_scope::asset_exclusions())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init());

    builder.setup(|app| {
            // Which folders the user authorized in the App Sandbox (empty state outside it); see space_access.rs.
            app.manage(space_access::build_state(app.handle()));
            app.manage(space_access::SpaceScopeGrants::default());
            app.manage(space_access::ProtectedFolders::default());
            // The destinations the user has chosen in a Save panel and not yet written to; see export_file.rs.
            app.manage(export_file::ExportTickets::default());
            // Automation/testing only — never reachable in an ordinary build:
            // the crate itself doesn't exist in the dependency graph unless
            // Cargo's `automation` feature is explicitly enabled (see
            // Cargo.toml), which nothing but packages/automation's own build
            // invocation does. Even then, this only starts if the harness
            // opts in via TAURI_AUTOMATION, so an ordinary `npm run desktop`
            // session never runs a WebDriver server. See
            // packages/automation/AUTOMATION.md.
            #[cfg(feature = "automation")]
            if std::env::var("TAURI_AUTOMATION").is_ok() {
                app.handle().plugin(tauri_plugin_wdio_webdriver::init())?;
            }

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            app_menu::install(app.handle())?;
            spawn_startup_watchdog(app.handle().clone(), STARTUP_ATTEMPT.load(Ordering::SeqCst));
            Ok(())
        })
        .build(context)
        .expect("error while building tauri application")
        .run(|app, event| {
            // An alert owned by the system outlives the app unless cancelled.
            if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
                startup_notice::cancel_active();
                snapshot_capture::shutdown(app);
            }
        });
}


#[cfg(test)]
mod startup_owner_tests {
    use super::owns_startup;

    #[test]
    fn only_the_exact_main_label_can_own_startup() {
        assert!(owns_startup("main"));
        for label in ["snapshot-renderer", "preview", "main-preview", "MAIN", ""] {
            assert!(!owns_startup(label));
        }
    }
}
