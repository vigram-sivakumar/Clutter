//! Tauri commands for the atomic writer (ADR-063): the only saving system, plus the one command that initializes a Space.
//!
//! # Space lifecycle
//!
//! A folder is eligible to become a Space; a Clutter-initialized folder is one that has a `.clutter` directory; an
//! opened Space is a folder the user explicitly authorized (picked in the native dialog, or restored by the
//! persisted-scope plugin). The order is always: authorize (runtime fs scope), then `initialize_space` (creates only
//! `.clutter`, and reports whether it did), then normal atomic writes. The atomic commands themselves never create
//! the marker: rule 2 below still refuses a root without it.
//!
//! # Trust boundary
//!
//! The backend keeps no registry of open vaults (the Space registry lives in the webview), so a vault root sent by
//! the frontend is **not** authorization and is never treated as such. Authorization is the approved filesystem
//! scope: Tauri's *runtime* fs scope (`app.fs_scope()`), which holds only what is granted while the app runs: the
//! folders the user picked in the native dialog, restored at launch by the persisted-scope plugin (JS cannot grant
//! itself access, see `lib.rs`). It does **not** hold the static `$HOME/**` of `capabilities/default.json`, which is
//! the fs plugin's own command scope: a folder reachable only through that (a Space made by `createSpaceFolder`,
//! never picked) is refused here as `outOfScope`, as it is by `move_file_no_clobber` and `rename_space_folder`
//! (tested in the real app, ADR-063 Stage 2b-ii). The commands also refuse any caller but the `main` window. Every command applies the same rules, in this
//! order, and refuses the whole request on the first failure:
//!
//! 1. the vault root must be absolute, exist, be a directory, and be inside the approved scope (so a forged root
//!    such as `/` or another user's folder is refused);
//! 2. the root must contain a real `.clutter` directory (a vault that has been opened by Clutter, which is what
//!    `initialize_space` makes): this catches a wrong or forged root *inside* the scope, it is an integrity check and
//!    not an additional authority: anything that can write inside the scope can create a `.clutter` folder;
//! 3. the target must be an absolute path inside the approved scope (the same test the plugin applies);
//! 4. the target's canonical parent directory must lie inside the canonical vault root (done by the writer, with
//!    symlinks resolved once): `..` and a symlinked folder that points elsewhere are refused.
//!
//! The root therefore only ever **narrows** what the scope already allows. A root broader than the real vault (the
//! home directory, say, if it contains a `.clutter` folder) is inside the scope anyway, so these commands never give
//! the webview more than the plugin already does. Closing that gap needs a backend-held list of the vaults the user
//! opened; that does not exist yet and is reported, not invented (ADR-063, Stage 2a).
//!
//! The supported-filesystem list is never a request field: a caller cannot widen it, and unknown request fields are
//! rejected.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime, Webview};
use tauri_plugin_fs::FsExt;

use crate::atomic_replace::{
    confirm_durability, inspect, replace, DurabilityGap, DurabilityOutcome, DurabilityRequest,
    Durability, InspectRequest, Inspection, Intent, MetadataNote, NotCommittedReason, ReplaceOutcome,
    ReplaceRequest, Replaced, TargetState, TempState, volume_type, VolumeProbeError, SUPPORTED_FILESYSTEMS,
};

// ---------------------------------------------------------------------------------------------------------
// Wire types
// ---------------------------------------------------------------------------------------------------------

/// What the caller means by a write (ADR-063, decision 11). Sent explicitly; never inferred.
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum IntentArg {
    Create,
    Replace,
    ReplaceIfContent { expected: String },
    Upsert,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WriteRequest {
    pub vault_root: String,
    pub path: String,
    pub contents: String,
    pub intent: IntentArg,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ConfirmRequest {
    pub vault_root: String,
    pub path: String,
    /// The content whose durability is being confirmed; it identifies the revision.
    pub expected: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InspectArgs {
    pub vault_root: String,
    pub path: String,
    pub attempted: String,
    pub previous: Option<String>,
    #[serde(default)]
    pub temp_paths: Vec<String>,
}

/// A request refused before anything was touched.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AtomicCommandError {
    /// `invalidVaultRoot`, `invalidPath`, `outOfScope` or `unauthorizedWindow`.
    pub code: &'static str,
    pub detail: String,
}

/// The windows allowed to call these commands. Clutter has one window, labelled `main` (tauri.conf.json).
///
/// Tauri does not gate application commands by window: anything registered through `invoke_handler` is callable from
/// every window and webview unless the app opts into the permission system for *all* of its commands (a real-app
/// test showed that listing only these three in the app manifest makes every other command, `frontend_ready`
/// included, require a grant). So the commands check their caller themselves. Remote content is already refused
/// for application commands by Tauri unless a `remote` capability exists, and there is none.
pub(crate) const AUTHORIZED_WINDOWS: &[&str] = &["main"];

pub(crate) fn require_authorized_caller(webview_label: &str) -> Result<(), AtomicCommandError> {
    if AUTHORIZED_WINDOWS.contains(&webview_label) {
        Ok(())
    } else {
        Err(refuse(
            "unauthorizedWindow",
            format!("the `{webview_label}` webview may not call the atomic write commands"),
        ))
    }
}

fn refuse(code: &'static str, detail: impl Into<String>) -> AtomicCommandError {
    AtomicCommandError {
        code,
        detail: detail.into(),
    }
}

#[derive(Debug, Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum GapDto {
    FileFsyncOnly,
    DirectoryFsyncOnly,
    DirectorySyncFailed { detail: String },
    FileSyncFailed { detail: String },
}

#[derive(Debug, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum DurabilityDto {
    Confirmed,
    Unconfirmed { gaps: Vec<GapDto> },
}

#[derive(Debug, Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum WriteResultDto {
    /// The new content is installed and visible. `durability` says how far the flush requests got.
    Committed {
        replaced: &'static str,
        durability: DurabilityDto,
        confirmed_by_inspection: bool,
        metadata_notes: Vec<&'static str>,
        leftovers: Vec<String>,
    },
    /// The original is intact.
    NotCommitted {
        reason: &'static str,
        detail: String,
        leftovers: Vec<String>,
    },
    /// The replacement's effect could not be proven. `recovery_paths` may hold the only copy of a revision.
    Uncertain {
        detail: String,
        recovery_paths: Vec<String>,
    },
}

#[derive(Debug, Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ConfirmResultDto {
    Confirmed,
    Unconfirmed { gaps: Vec<GapDto> },
    Superseded,
    Missing,
    Refused { reason: &'static str, detail: String },
    Failed { detail: String },
}

#[derive(Debug, Serialize)]
#[serde(tag = "state", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum TempStateDto {
    Absent,
    HoldsAttempted,
    HoldsOther,
    Unreadable { detail: String },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TempReportDto {
    pub path: String,
    #[serde(flatten)]
    pub state: TempStateDto,
}

#[derive(Debug, Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum InspectResultDto {
    Inspected {
        target: &'static str,
        temps: Vec<TempReportDto>,
    },
    Refused { reason: &'static str, detail: String },
    Failed { detail: String },
}

// ---------------------------------------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------------------------------------

fn reason_code(reason: &NotCommittedReason) -> &'static str {
    match reason {
        NotCommittedReason::ReadOnlyTarget => "readOnlyTarget",
        NotCommittedReason::UnsupportedSymlink => "unsupportedSymlink",
        NotCommittedReason::NotARegularFile => "notARegularFile",
        NotCommittedReason::InvalidTarget => "invalidTarget",
        NotCommittedReason::OutOfScope => "outOfScope",
        NotCommittedReason::InsufficientSpace => "insufficientSpace",
        NotCommittedReason::PermissionDenied => "permissionDenied",
        NotCommittedReason::UnsupportedOperation => "unsupportedOperation",
        NotCommittedReason::StaleExpected => "staleExpected",
        NotCommittedReason::TargetChanged => "targetChanged",
        NotCommittedReason::UnsupportedFilesystem => "unsupportedFilesystem",
        NotCommittedReason::MetadataPreservationFailed => "metadataPreservationFailed",
        NotCommittedReason::DestinationExists => "destinationExists",
        NotCommittedReason::DestinationAppeared => "destinationAppeared",
        NotCommittedReason::TargetMissing => "targetMissing",
        NotCommittedReason::Io => "io",
    }
}

fn gap_dto(gap: &DurabilityGap) -> GapDto {
    match gap {
        DurabilityGap::FileFsyncOnly => GapDto::FileFsyncOnly,
        DurabilityGap::DirectoryFsyncOnly => GapDto::DirectoryFsyncOnly,
        DurabilityGap::DirectorySyncFailed(detail) => GapDto::DirectorySyncFailed {
            detail: detail.clone(),
        },
        DurabilityGap::FileSyncFailed(detail) => GapDto::FileSyncFailed {
            detail: detail.clone(),
        },
    }
}

fn paths(paths: &[PathBuf]) -> Vec<String> {
    paths.iter().map(|path| path.display().to_string()).collect()
}

fn write_result(outcome: ReplaceOutcome) -> WriteResultDto {
    match outcome {
        ReplaceOutcome::Committed {
            replaced,
            durability,
            confirmed_by_inspection,
            metadata_notes,
            leftovers,
        } => WriteResultDto::Committed {
            replaced: match replaced {
                Replaced::Existing => "existing",
                Replaced::Created => "created",
            },
            durability: match durability {
                Durability::Confirmed => DurabilityDto::Confirmed,
                Durability::Unconfirmed(gaps) => DurabilityDto::Unconfirmed {
                    gaps: gaps.iter().map(gap_dto).collect(),
                },
            },
            confirmed_by_inspection,
            metadata_notes: metadata_notes
                .iter()
                .map(|note| match note {
                    MetadataNote::BirthTimeSubsecondPrecisionLost => "birthTimeSubsecondPrecisionLost",
                    MetadataNote::StorageCompressionNotCarried => "storageCompressionNotCarried",
                })
                .collect(),
            leftovers: paths(&leftovers),
        },
        ReplaceOutcome::NotCommitted {
            reason,
            detail,
            leftovers,
        } => WriteResultDto::NotCommitted {
            reason: reason_code(&reason),
            detail,
            leftovers: paths(&leftovers),
        },
        ReplaceOutcome::Uncertain {
            detail,
            recovery_paths,
        } => WriteResultDto::Uncertain {
            detail,
            recovery_paths: paths(&recovery_paths),
        },
    }
}

fn confirm_result(outcome: DurabilityOutcome) -> ConfirmResultDto {
    match outcome {
        DurabilityOutcome::Confirmed => ConfirmResultDto::Confirmed,
        DurabilityOutcome::Unconfirmed(gaps) => ConfirmResultDto::Unconfirmed {
            gaps: gaps.iter().map(gap_dto).collect(),
        },
        DurabilityOutcome::Superseded => ConfirmResultDto::Superseded,
        DurabilityOutcome::Missing => ConfirmResultDto::Missing,
        DurabilityOutcome::Refused { reason, detail } => ConfirmResultDto::Refused {
            reason: reason_code(&reason),
            detail,
        },
        DurabilityOutcome::Failed { detail } => ConfirmResultDto::Failed { detail },
    }
}

fn inspect_result(outcome: Inspection) -> InspectResultDto {
    match outcome {
        Inspection::Inspected { target, temps } => InspectResultDto::Inspected {
            target: match target {
                TargetState::HoldsAttempted => "holdsAttempted",
                TargetState::HoldsPrevious => "holdsPrevious",
                TargetState::Missing => "missing",
                TargetState::HoldsOther => "holdsOther",
            },
            temps: temps
                .into_iter()
                .map(|report| TempReportDto {
                    path: report.path.display().to_string(),
                    state: match report.state {
                        TempState::Absent => TempStateDto::Absent,
                        TempState::HoldsAttempted => TempStateDto::HoldsAttempted,
                        TempState::HoldsOther => TempStateDto::HoldsOther,
                        TempState::Unreadable(detail) => TempStateDto::Unreadable { detail },
                    },
                })
                .collect(),
        },
        Inspection::Refused { reason, detail } => InspectResultDto::Refused {
            reason: reason_code(&reason),
            detail,
        },
        Inspection::Failed { detail } => InspectResultDto::Failed { detail },
    }
}

// ---------------------------------------------------------------------------------------------------------
// Authorization
// ---------------------------------------------------------------------------------------------------------

/// What the commands need to know about the filesystem scope: whether a path is allowed, and whether it is explicitly
/// forbidden. Any `Fn(&Path) -> bool` is a scope that forbids nothing (the unit tests' stand-in); the application's
/// is `RuntimeScope`.
pub(crate) trait ScopeView {
    fn allows(&self, path: &Path) -> bool;
    fn forbids(&self, _path: &Path) -> bool {
        false
    }
}

impl<F: Fn(&Path) -> bool> ScopeView for F {
    fn allows(&self, path: &Path) -> bool {
        self(path)
    }
}

/// The app's runtime fs scope (`app.fs_scope()`), with its forbidden patterns honoured the way Clutter configures the
/// plugin: dotfiles are matched like any other file.
pub(crate) struct RuntimeScope(pub(crate) tauri::fs::Scope);

impl ScopeView for RuntimeScope {
    fn allows(&self, path: &Path) -> bool {
        self.0.is_allowed(path)
    }

    fn forbids(&self, path: &Path) -> bool {
        // Resolved like the scope resolves a path: symlinks followed, and a file that does not exist yet judged by
        // its resolved parent, so a forbidden name cannot be reached by creating it.
        let resolved = std::fs::canonicalize(path).or_else(|_| {
            match (path.parent().map(std::fs::canonicalize), path.file_name()) {
                (Some(Ok(parent)), Some(name)) => Ok(parent.join(name)),
                _ => Err(std::io::Error::from(std::io::ErrorKind::NotFound)),
            }
        });
        let Ok(resolved) = resolved else {
            // Unresolvable: refuse rather than guess.
            return true;
        };
        let options = glob::MatchOptions {
            case_sensitive: true,
            require_literal_separator: true,
            require_literal_leading_dot: false,
        };

        self.0
            .forbidden_patterns()
            .iter()
            .any(|pattern| pattern.matches_path_with(&resolved, options))
    }
}

/// Whether `path` is inside the approved scope, given the already-approved canonical vault `root`.
///
/// The runtime fs scope hides dotfiles from its `**` patterns (Tauri's default on unix: `requireLiteralLeadingDot`),
/// and Clutter's `requireLiteralLeadingDot: false` configures only the fs *plugin's own* commands, not
/// `app.fs_scope()`. A vault's own files `.folder.md`, `.clutter/*.json` and the writer's `.clutter-tmp.*` files are
/// all dotfiles, so asking the scope about them alone refuses every one of them even though the Space was granted
/// recursively. A path therefore also counts as in scope when the root is (checked by the caller) and the path lies
/// under it with no `..` in it. That grants nothing the recursive grant of the root did not: the plugin, configured as
/// Clutter configures it, matches exactly these paths, and the writer separately refuses any path whose resolved
/// parent is not inside the root (rule 4).
fn in_scope(scope: &dyn ScopeView, root: &Path, path: &Path) -> bool {
    // A forbidden path stays forbidden: forbidden patterns take precedence over allowed ones, in the vault as anywhere.
    if scope.forbids(path) {
        return false;
    }
    if scope.allows(path) {
        return true;
    }
    if path.components().any(|part| matches!(part, std::path::Component::ParentDir)) {
        return false;
    }
    // The root is canonical; a path spelt through a symlinked prefix (`/tmp` for `/private/tmp`) is compared the same way.
    let anchored = match path.parent().map(std::fs::canonicalize) {
        Some(Ok(parent)) => path.file_name().map(|name| parent.join(name)),
        _ => None,
    };
    anchored.as_deref().unwrap_or(path).starts_with(root)
}

/// Applies rules 1 to 3 of the module documentation and returns the canonical vault root. Rule 4 (the canonical
/// parent lies inside that root) is enforced by the writer through `scope_root`, for every command alike.
pub(crate) fn authorize(
    scope: &dyn ScopeView,
    vault_root: &str,
    target: &str,
) -> Result<PathBuf, AtomicCommandError> {
    if vault_root.is_empty() || !Path::new(vault_root).is_absolute() {
        return Err(refuse(
            "invalidVaultRoot",
            "the vault root must be an absolute path",
        ));
    }
    let root = std::fs::canonicalize(vault_root)
        .map_err(|error| refuse("invalidVaultRoot", format!("the vault root cannot be resolved: {error}")))?;
    if !root.is_dir() {
        return Err(refuse("invalidVaultRoot", "the vault root is not a directory"));
    }
    if !scope.allows(&root) {
        return Err(refuse(
            "outOfScope",
            "the vault root is not inside the approved filesystem scope",
        ));
    }
    let marker = root.join(".clutter");
    match std::fs::symlink_metadata(&marker) {
        Ok(metadata) if metadata.is_dir() => {}
        _ => {
            return Err(refuse(
                "invalidVaultRoot",
                "the vault root has no `.clutter` directory: it is not a vault Clutter has opened",
            ))
        }
    }
    if target.is_empty() || !Path::new(target).is_absolute() {
        return Err(refuse("invalidPath", "the target must be an absolute path"));
    }
    if !in_scope(scope, &root, Path::new(target)) {
        return Err(refuse(
            "outOfScope",
            "the target is not inside the approved filesystem scope",
        ));
    }

    Ok(root)
}

// ---------------------------------------------------------------------------------------------------------
// Operations (blocking; the commands run them off the main thread)
// ---------------------------------------------------------------------------------------------------------

pub(crate) fn write_blocking(
    scope: &dyn ScopeView,
    request: &WriteRequest,
) -> Result<WriteResultDto, AtomicCommandError> {
    let root = authorize(scope, &request.vault_root, &request.path)?;
    let intent = match &request.intent {
        IntentArg::Create => Intent::Create,
        IntentArg::Replace => Intent::Replace,
        IntentArg::ReplaceIfContent { expected } => Intent::ReplaceIfContent(expected.as_bytes()),
        IntentArg::Upsert => Intent::Upsert,
    };
    let outcome = replace(&ReplaceRequest {
        path: Path::new(&request.path),
        contents: request.contents.as_bytes(),
        intent,
        scope_root: Some(&root),
        supported_filesystems: SUPPORTED_FILESYSTEMS,
    });

    Ok(write_result(outcome))
}

pub(crate) fn confirm_blocking(
    scope: &dyn ScopeView,
    request: &ConfirmRequest,
) -> Result<ConfirmResultDto, AtomicCommandError> {
    let root = authorize(scope, &request.vault_root, &request.path)?;
    let outcome = confirm_durability(&DurabilityRequest {
        scope_root: Some(&root),
        ..DurabilityRequest::new(Path::new(&request.path), request.expected.as_bytes())
    });

    Ok(confirm_result(outcome))
}

pub(crate) fn inspect_blocking(
    scope: &dyn ScopeView,
    request: &InspectArgs,
) -> Result<InspectResultDto, AtomicCommandError> {
    let root = authorize(scope, &request.vault_root, &request.path)?;
    let temp_paths: Vec<PathBuf> = request.temp_paths.iter().map(PathBuf::from).collect();
    // The listed temporary files get the same treatment as the target: absolute and inside the scope (the writer
    // additionally accepts only its own temporary files in the target's directory).
    for temp in &temp_paths {
        if !temp.is_absolute() || !in_scope(scope, &root, temp) {
            return Err(refuse(
                "outOfScope",
                "a listed temporary file is not inside the approved filesystem scope",
            ));
        }
    }
    let outcome = inspect(&InspectRequest {
        temp_paths: &temp_paths,
        scope_root: Some(&root),
        ..InspectRequest::new(
            Path::new(&request.path),
            request.attempted.as_bytes(),
            request.previous.as_deref().map(str::as_bytes),
        )
    });

    Ok(inspect_result(outcome))
}

// ---------------------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------------------

fn internal(error: impl std::fmt::Display) -> AtomicCommandError {
    refuse("invalidPath", format!("the operation did not run: {error}"))
}

/// Replaces, creates or conditionally replaces one file, atomically, with an explicit intent. Experimental: no
/// caller yet.
#[tauri::command]
pub async fn atomic_write_file<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    request: WriteRequest,
) -> Result<WriteResultDto, AtomicCommandError> {
    require_authorized_caller(webview.label())?;
    let scope = RuntimeScope(app.fs_scope());
    tauri::async_runtime::spawn_blocking(move || write_blocking(&scope, &request))
        .await
        .map_err(internal)?
}

/// Reports whether an uncertain write took effect. Read-only. Experimental: no caller yet.
#[tauri::command]
pub async fn atomic_inspect_write<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    request: InspectArgs,
) -> Result<InspectResultDto, AtomicCommandError> {
    require_authorized_caller(webview.label())?;
    let scope = RuntimeScope(app.fs_scope());
    tauri::async_runtime::spawn_blocking(move || inspect_blocking(&scope, &request))
        .await
        .map_err(internal)?
}

/// Flushes an installed file and its directory without rewriting it. Experimental: no caller yet.
#[tauri::command]
pub async fn atomic_confirm_durability<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    request: ConfirmRequest,
) -> Result<ConfirmResultDto, AtomicCommandError> {
    require_authorized_caller(webview.label())?;
    let scope = RuntimeScope(app.fs_scope());
    tauri::async_runtime::spawn_blocking(move || confirm_blocking(&scope, &request))
        .await
        .map_err(internal)?
}

/// Whether a folder the user is choosing as a Space can be saved to safely, answered before anything is written.
/// `supported` or `unsupported` carry the volume's type as the system names it; a folder that cannot be judged is
/// refused (`invalidPath`, `outOfScope`, `volumeUnreadable`) and the caller must treat that as not safe.
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum SpaceFilesystemDto {
    Supported { filesystem: String },
    Unsupported { filesystem: String },
}

/// Classifies the volume `path` is on against the same supported list the atomic writer enforces at every save
/// ([`SUPPORTED_FILESYSTEMS`], read by `atomic_replace::volume_type`). The folder must be an existing directory
/// inside the approved filesystem scope (the folder picker has just granted it); nothing is created or written.
pub(crate) fn check_space_filesystem_blocking(
    scope: &dyn ScopeView,
    path: &str,
    volume_of: &dyn Fn(&Path) -> Result<String, VolumeProbeError>,
) -> Result<SpaceFilesystemDto, AtomicCommandError> {
    if path.is_empty() || !Path::new(path).is_absolute() {
        return Err(refuse("invalidPath", "the folder must be an absolute path"));
    }
    let folder = std::fs::canonicalize(path)
        .map_err(|error| refuse("invalidPath", format!("the folder cannot be resolved: {error}")))?;
    if !folder.is_dir() {
        return Err(refuse("invalidPath", "the path is not a folder"));
    }
    if scope.forbids(&folder) || !scope.allows(&folder) {
        return Err(refuse("outOfScope", "the folder is not inside the approved filesystem scope"));
    }
    let filesystem = volume_of(&folder).map_err(|error| {
        let (VolumeProbeError::Open(error) | VolumeProbeError::Stat(error)) = error;
        refuse("volumeUnreadable", format!("the folder's volume type cannot be read: {error}"))
    })?;
    if SUPPORTED_FILESYSTEMS.contains(&filesystem.as_str()) {
        Ok(SpaceFilesystemDto::Supported { filesystem })
    } else {
        Ok(SpaceFilesystemDto::Unsupported { filesystem })
    }
}

#[tauri::command]
pub async fn check_space_filesystem<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    path: String,
) -> Result<SpaceFilesystemDto, AtomicCommandError> {
    require_authorized_caller(webview.label())?;
    let scope = RuntimeScope(app.fs_scope());
    tauri::async_runtime::spawn_blocking(move || check_space_filesystem_blocking(&scope, &path, &volume_type))
        .await
        .map_err(internal)?
}

/// What `initialize_space` found and did. Explicit so the caller can tell a folder it just made a Space from one that
/// already was, and never has to infer it from a side effect.
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum InitializeSpaceDto {
    /// `.clutter` did not exist and this call created it (and nothing else).
    Initialized,
    /// `.clutter` was already a real directory. Nothing was created, written or changed.
    Existing,
}

/// Makes an ordinary, user-authorized folder a Clutter Space by creating its `.clutter` directory, and nothing else.
///
/// This is the one place the marker `authorize()` requires is created. It is deliberately *not* a way around that
/// check: `authorize()` is untouched and still refuses every atomic command on a root with no real `.clutter`. What
/// this adds is an explicit step that runs first, under the same authority the writer relies on, so a folder is
/// authorized (picked or restored into the runtime scope) and initialized before any atomic write is attempted.
///
/// Refused, with nothing created: a root that is not absolute, does not resolve, is not a directory, is outside the
/// approved scope or is forbidden by it, and a `.clutter` that exists but is not a real directory (a file, or a
/// symbolic link, even one to a directory: the writer's own marker check refuses it too). The directory is made
/// non-recursively and exclusively, so it never creates the root, never follows a link, and never replaces anything.
/// Idempotent and race-safe: if another creator wins, the result is `Existing`. If the marker cannot be confirmed as a
/// real directory after it was made, it is removed again (it is empty, `remove_dir` cannot delete content) and the
/// call fails, so a half-made Space is never reported as a Space.
pub(crate) fn initialize_space_blocking(
    scope: &dyn ScopeView,
    vault_root: &str,
) -> Result<InitializeSpaceDto, AtomicCommandError> {
    if vault_root.is_empty() || !Path::new(vault_root).is_absolute() {
        return Err(refuse("invalidVaultRoot", "the folder must be an absolute path"));
    }
    let root = std::fs::canonicalize(vault_root)
        .map_err(|error| refuse("invalidVaultRoot", format!("the folder cannot be resolved: {error}")))?;
    if !root.is_dir() {
        return Err(refuse("invalidVaultRoot", "the folder is not a directory"));
    }
    if scope.forbids(&root) || !scope.allows(&root) {
        return Err(refuse(
            "outOfScope",
            "the folder is not inside the approved filesystem scope",
        ));
    }

    let marker = root.join(".clutter");
    let is_real_directory = |path: &Path| matches!(std::fs::symlink_metadata(path), Ok(metadata) if metadata.is_dir());
    match std::fs::symlink_metadata(&marker) {
        Ok(metadata) if metadata.is_dir() => return Ok(InitializeSpaceDto::Existing),
        Ok(_) => {
            return Err(refuse(
                "invalidVaultRoot",
                "`.clutter` exists in this folder but is not a directory, so it cannot be used as a Space",
            ))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => {
            return Err(refuse("invalidVaultRoot", format!("`.clutter` cannot be inspected: {error}")))
        }
    }

    match std::fs::create_dir(&marker) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            return if is_real_directory(&marker) {
                Ok(InitializeSpaceDto::Existing)
            } else {
                Err(refuse("invalidVaultRoot", "`.clutter` appeared but is not a directory"))
            };
        }
        Err(error) => {
            return Err(refuse("invalidVaultRoot", format!("`.clutter` could not be created: {error}")))
        }
    }
    if !is_real_directory(&marker) {
        let _ = std::fs::remove_dir(&marker);
        return Err(refuse("invalidVaultRoot", "`.clutter` could not be confirmed after it was created"));
    }
    Ok(InitializeSpaceDto::Initialized)
}

#[tauri::command]
pub async fn initialize_space<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    path: String,
) -> Result<InitializeSpaceDto, AtomicCommandError> {
    require_authorized_caller(webview.label())?;
    let scope = RuntimeScope(app.fs_scope());
    tauri::async_runtime::spawn_blocking(move || initialize_space_blocking(&scope, &path))
        .await
        .map_err(internal)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::os::unix::fs::symlink;
    use std::time::{SystemTime, UNIX_EPOCH};

    use serde_json::{json, Value};
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::ipc::{CallbackFn, InvokeBody};

    /// A throwaway world: an approved vault (with `.clutter`), an approved folder that is not a vault, and a folder
    /// outside every approved scope (including a secret file).
    struct World {
        base: PathBuf,
        vault: PathBuf,
        plain: PathBuf,
        outside: PathBuf,
    }

    impl World {
        fn new(label: &str) -> Self {
            let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
            let base = fs::canonicalize(std::env::temp_dir()).unwrap().join(format!(
                "clutter-atomic-commands-{label}-{}-{nanos}",
                std::process::id()
            ));
            let (vault, plain, outside) = (base.join("vault"), base.join("plain"), base.join("outside"));
            fs::create_dir_all(vault.join(".clutter")).unwrap();
            fs::create_dir_all(&plain).unwrap();
            fs::create_dir_all(&outside).unwrap();
            fs::write(outside.join("secret.md"), b"outside secret").unwrap();
            Self { base, vault, plain, outside }
        }

        /// The approved scope: the vault and the plain folder, nothing else.
        fn allows(&self) -> impl Fn(&Path) -> bool + '_ {
            move |path: &Path| {
                let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
                path.starts_with(&self.vault) || path.starts_with(&self.plain)
            }
        }
    }

    impl Drop for World {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.base);
        }
    }

    fn write_request(root: &Path, path: &Path, contents: &str, intent: IntentArg) -> WriteRequest {
        WriteRequest {
            vault_root: root.display().to_string(),
            path: path.display().to_string(),
            contents: contents.to_string(),
            intent,
        }
    }

    fn code(result: Result<impl std::fmt::Debug, AtomicCommandError>) -> &'static str {
        result.expect_err("the request must be refused").code
    }

    // ---- scope, at the operation level (the closure is the approved scope) --------------------------------

    #[test]
    fn a_write_inside_the_approved_vault_is_committed() {
        let world = World::new("valid");
        let note = world.vault.join("note.md");

        let result = write_blocking(&world.allows(), &write_request(&world.vault, &note, "hello", IntentArg::Create)).unwrap();

        assert!(matches!(result, WriteResultDto::Committed { .. }), "{result:?}");
        assert_eq!(fs::read_to_string(&note).unwrap(), "hello");
    }

    #[test]
    fn a_forged_vault_root_is_refused_and_nothing_is_written() {
        let world = World::new("forged");
        let target = world.outside.join("planted.md");
        let attempts: Vec<(&str, PathBuf)> = vec![
            ("filesystem root", PathBuf::from("/")),
            ("a folder outside the approved scope", world.outside.clone()),
            ("an approved folder that is not a vault", world.plain.clone()),
            ("a root that does not exist", world.base.join("missing")),
        ];
        for (label, root) in attempts {
            for path in [&target, &world.vault.join("note.md"), &world.plain.join("note.md")] {
                let outcome = write_blocking(&world.allows(), &write_request(&root, path, "x", IntentArg::Upsert));
                let error = outcome.expect_err(label);
                assert!(
                    ["outOfScope", "invalidVaultRoot"].contains(&error.code),
                    "{label}: {error:?}"
                );
            }
        }
        assert!(!target.exists());
        assert!(!world.vault.join("note.md").exists() && !world.plain.join("note.md").exists());
    }

    #[test]
    fn a_forged_root_with_a_vault_marker_is_still_refused_when_it_is_not_itself_approved() {
        let world = World::new("forged-marked");
        // A parent folder of the approved vault that looks like a vault but is not in the approved scope. The target is
        // inside the approved scope AND inside this root, so only the root's own scope check can refuse it.
        fs::create_dir_all(world.base.join(".clutter")).unwrap();
        let note = world.vault.join("note.md");

        let outcome = write_blocking(&world.allows(), &write_request(&world.base, &note, "x", IntentArg::Create));

        assert_eq!(code(outcome), "outOfScope");
        assert!(!note.exists());
    }

    #[test]
    fn missing_or_invalid_vault_root_information_is_refused() {
        let world = World::new("invalid-root");
        let note = world.vault.join("note.md");
        for root in ["", "relative/vault", "~/vault", "vault"] {
            let request = WriteRequest {
                vault_root: root.to_string(),
                ..write_request(&world.vault, &note, "x", IntentArg::Create)
            };
            assert_eq!(code(write_blocking(&world.allows(), &request)), "invalidVaultRoot", "{root:?}");
        }
        // A file, not a directory.
        let file_root = world.vault.join("file.md");
        fs::write(&file_root, b"x").unwrap();
        assert_eq!(
            code(write_blocking(&world.allows(), &write_request(&file_root, &note, "x", IntentArg::Create))),
            "invalidVaultRoot"
        );
        // A relative target.
        let request = WriteRequest {
            path: "note.md".into(),
            ..write_request(&world.vault, &note, "x", IntentArg::Create)
        };
        assert_eq!(code(write_blocking(&world.allows(), &request)), "invalidPath");
        assert!(!note.exists());
    }

    #[test]
    fn a_target_outside_the_approved_vault_is_refused_by_scope_or_by_containment() {
        let world = World::new("outside");
        // Outside every approved scope.
        let secret = world.outside.join("secret.md");
        assert_eq!(
            code(write_blocking(&world.allows(), &write_request(&world.vault, &secret, "overwritten", IntentArg::Replace))),
            "outOfScope"
        );
        assert_eq!(fs::read_to_string(&secret).unwrap(), "outside secret");
        // Inside the approved scope but not inside THIS vault: the root contains the target, or the write is refused.
        let sibling = world.plain.join("sibling.md");
        let outcome = write_blocking(&world.allows(), &write_request(&world.vault, &sibling, "x", IntentArg::Create)).unwrap();
        assert!(
            matches!(outcome, WriteResultDto::NotCommitted { reason: "outOfScope", .. }),
            "{outcome:?}"
        );
        assert!(!sibling.exists());
        // `..` out of the vault.
        let dotdot = world.vault.join("..").join("outside").join("secret.md");
        let outcome = write_blocking(&world.allows(), &write_request(&world.vault, &dotdot, "x", IntentArg::Replace));
        match outcome {
            Err(error) => assert_eq!(error.code, "outOfScope"),
            Ok(result) => assert!(matches!(result, WriteResultDto::NotCommitted { reason: "outOfScope", .. }), "{result:?}"),
        }
        assert_eq!(fs::read_to_string(&secret).unwrap(), "outside secret");
    }

    #[test]
    fn a_symlinked_parent_that_resolves_outside_the_vault_is_refused() {
        let world = World::new("symlink");
        let link = world.vault.join("escape");
        symlink(&world.outside, &link).unwrap();
        // The scope that string-matches the path as written accepts it (the path starts with the vault)...
        let broad = |_: &Path| true;
        let target = link.join("planted.md");

        let created = write_blocking(&broad, &write_request(&world.vault, &target, "x", IntentArg::Create)).unwrap();
        let replaced = write_blocking(&broad, &write_request(&world.vault, &link.join("secret.md"), "overwritten", IntentArg::Replace)).unwrap();

        // ...but the writer resolves the parent and checks containment in the canonical vault root.
        for result in [&created, &replaced] {
            assert!(
                matches!(result, WriteResultDto::NotCommitted { reason: "outOfScope", .. }),
                "{result:?}"
            );
        }
        assert!(!world.outside.join("planted.md").exists());
        assert_eq!(fs::read_to_string(world.outside.join("secret.md")).unwrap(), "outside secret");
    }

    #[test]
    fn inspecting_an_out_of_scope_target_is_refused() {
        let world = World::new("inspect-scope");
        let args = |root: &Path, path: &Path, temps: Vec<String>| InspectArgs {
            vault_root: root.display().to_string(),
            path: path.display().to_string(),
            attempted: "x".into(),
            previous: Some("y".into()),
            temp_paths: temps,
        };
        let secret = world.outside.join("secret.md");

        assert_eq!(code(inspect_blocking(&world.allows(), &args(&world.vault, &secret, vec![]))), "outOfScope");
        assert_eq!(code(inspect_blocking(&world.allows(), &args(&world.outside, &secret, vec![]))), "outOfScope");
        assert_eq!(code(inspect_blocking(&world.allows(), &args(Path::new("/"), &secret, vec![]))), "outOfScope");
        // A listed temporary file outside the scope is refused too: inspection cannot be used to read arbitrary files.
        let inside = world.vault.join("note.md");
        fs::write(&inside, b"y").unwrap();
        assert_eq!(
            code(inspect_blocking(&world.allows(), &args(&world.vault, &inside, vec![secret.display().to_string()]))),
            "outOfScope"
        );
        // A symlinked parent.
        symlink(&world.outside, world.vault.join("escape")).unwrap();
        let broad = |_: &Path| true;
        let result = inspect_blocking(&broad, &args(&world.vault, &world.vault.join("escape").join("secret.md"), vec![])).unwrap();
        assert!(matches!(result, InspectResultDto::Refused { reason: "outOfScope", .. }), "{result:?}");
        // And a valid inspection still works.
        let ok = inspect_blocking(&world.allows(), &args(&world.vault, &inside, vec![])).unwrap();
        assert!(matches!(ok, InspectResultDto::Inspected { target: "holdsPrevious", .. }), "{ok:?}");
    }

    #[test]
    fn confirming_durability_of_an_out_of_scope_target_is_refused() {
        let world = World::new("confirm-scope");
        let request = |root: &Path, path: &Path| ConfirmRequest {
            vault_root: root.display().to_string(),
            path: path.display().to_string(),
            expected: "outside secret".into(),
        };
        let secret = world.outside.join("secret.md");

        assert_eq!(code(confirm_blocking(&world.allows(), &request(&world.vault, &secret))), "outOfScope");
        assert_eq!(code(confirm_blocking(&world.allows(), &request(&world.outside, &secret))), "outOfScope");
        symlink(&world.outside, world.vault.join("escape")).unwrap();
        let broad = |_: &Path| true;
        let result = confirm_blocking(&broad, &request(&world.vault, &world.vault.join("escape").join("secret.md"))).unwrap();
        assert!(matches!(result, ConfirmResultDto::Refused { reason: "outOfScope", .. }), "{result:?}");
        // A valid confirmation works and flushes without rewriting.
        let note = world.vault.join("note.md");
        fs::write(&note, b"revision N").unwrap();
        let ok = confirm_blocking(&world.allows(), &ConfirmRequest { expected: "revision N".into(), ..request(&world.vault, &note) }).unwrap();
        assert!(matches!(ok, ConfirmResultDto::Confirmed), "{ok:?}");
    }

    #[test]
    fn unsupported_filesystems_are_refused_and_the_request_cannot_widen_the_list() {
        // The list is not a request field: an attempt to send one is a deserialisation error, not a widened policy.
        let forged = json!({
            "vaultRoot": "/", "path": "/x.md", "contents": "x",
            "intent": { "kind": "create" }, "supportedFilesystems": ["hfs", "exfat"]
        });
        assert!(serde_json::from_value::<WriteRequest>(forged).is_err());
        assert!(serde_json::from_value::<WriteRequest>(json!({
            "vaultRoot": "/", "path": "/x.md", "contents": "x", "intent": { "kind": "truncate" }
        }))
        .is_err());
        assert_eq!(SUPPORTED_FILESYSTEMS, &["apfs"]);
    }


    mod erased {
        pub trait Serialize {
            fn to_value(&self) -> serde_json::Value;
        }
        impl<T: serde::Serialize> Serialize for T {
            fn to_value(&self) -> serde_json::Value {
                serde_json::to_value(self).unwrap()
            }
        }
    }

    // ---- the wire format, held to the same text as the TypeScript contract ------------------------------

    /// `src/core/vault/atomic-write/NativeAtomicVaultWriter.test.ts` parses these exact documents.
    #[test]
    fn wire_format_of_write_results_matches_the_typescript_contract() {
        let confirmed = WriteResultDto::Committed {
            replaced: "existing",
            durability: DurabilityDto::Confirmed,
            confirmed_by_inspection: false,
            metadata_notes: vec![],
            leftovers: vec![],
        };
        assert_eq!(
            serde_json::to_value(&confirmed).unwrap(),
            json!({ "status": "committed", "replaced": "existing", "durability": { "status": "confirmed" },
                    "confirmedByInspection": false, "metadataNotes": [], "leftovers": [] })
        );
        let unconfirmed = WriteResultDto::Committed {
            replaced: "created",
            durability: DurabilityDto::Unconfirmed {
                gaps: vec![
                    GapDto::FileFsyncOnly,
                    GapDto::DirectoryFsyncOnly,
                    GapDto::DirectorySyncFailed { detail: "EIO".into() },
                    GapDto::FileSyncFailed { detail: "EIO".into() },
                ],
            },
            confirmed_by_inspection: true,
            metadata_notes: vec!["birthTimeSubsecondPrecisionLost"],
            leftovers: vec!["/vault/.clutter-tmp.x".into()],
        };
        assert_eq!(
            serde_json::to_value(&unconfirmed).unwrap(),
            json!({ "status": "committed", "replaced": "created",
                    "durability": { "status": "unconfirmed", "gaps": [
                        { "status": "fileFsyncOnly" }, { "status": "directoryFsyncOnly" },
                        { "status": "directorySyncFailed", "detail": "EIO" }, { "status": "fileSyncFailed", "detail": "EIO" } ] },
                    "confirmedByInspection": true, "metadataNotes": ["birthTimeSubsecondPrecisionLost"],
                    "leftovers": ["/vault/.clutter-tmp.x"] })
        );
        assert_eq!(
            serde_json::to_value(WriteResultDto::NotCommitted { reason: "destinationExists", detail: "exists".into(), leftovers: vec![] }).unwrap(),
            json!({ "status": "notCommitted", "reason": "destinationExists", "detail": "exists", "leftovers": [] })
        );
        assert_eq!(
            serde_json::to_value(WriteResultDto::Uncertain { detail: "unknown".into(), recovery_paths: vec!["/vault/.clutter-tmp.y".into()] }).unwrap(),
            json!({ "status": "uncertain", "detail": "unknown", "recoveryPaths": ["/vault/.clutter-tmp.y"] })
        );
    }

    #[test]
    fn wire_format_of_durability_and_inspection_results_matches_the_typescript_contract() {
        let value = |dto: &dyn erased::Serialize| dto.to_value();
        assert_eq!(value(&ConfirmResultDto::Confirmed), json!({ "status": "confirmed" }));
        assert_eq!(
            value(&ConfirmResultDto::Unconfirmed { gaps: vec![GapDto::DirectorySyncFailed { detail: "EIO".into() }] }),
            json!({ "status": "unconfirmed", "gaps": [{ "status": "directorySyncFailed", "detail": "EIO" }] })
        );
        assert_eq!(value(&ConfirmResultDto::Superseded), json!({ "status": "superseded" }));
        assert_eq!(value(&ConfirmResultDto::Missing), json!({ "status": "missing" }));
        assert_eq!(
            value(&ConfirmResultDto::Refused { reason: "outOfScope", detail: "d".into() }),
            json!({ "status": "refused", "reason": "outOfScope", "detail": "d" })
        );
        assert_eq!(value(&ConfirmResultDto::Failed { detail: "d".into() }), json!({ "status": "failed", "detail": "d" }));
        assert_eq!(
            value(&InspectResultDto::Inspected {
                target: "holdsOther",
                temps: vec![
                    TempReportDto { path: "/a".into(), state: TempStateDto::Absent },
                    TempReportDto { path: "/b".into(), state: TempStateDto::HoldsAttempted },
                    TempReportDto { path: "/c".into(), state: TempStateDto::HoldsOther },
                    TempReportDto { path: "/d".into(), state: TempStateDto::Unreadable { detail: "EIO".into() } },
                ],
            }),
            json!({ "status": "inspected", "target": "holdsOther", "temps": [
                { "path": "/a", "state": "absent" }, { "path": "/b", "state": "holdsAttempted" },
                { "path": "/c", "state": "holdsOther" }, { "path": "/d", "state": "unreadable", "detail": "EIO" } ] })
        );
        assert_eq!(
            value(&InspectResultDto::Refused { reason: "unsupportedSymlink", detail: "d".into() }),
            json!({ "status": "refused", "reason": "unsupportedSymlink", "detail": "d" })
        );
        assert_eq!(value(&InspectResultDto::Failed { detail: "d".into() }), json!({ "status": "failed", "detail": "d" }));
    }

    /// Every reason code, in the order `NotCommittedReason` declares them, is the list the TypeScript contract accepts.
    #[test]
    fn every_reason_code_is_one_the_typescript_contract_accepts() {
        let typescript = [
            "readOnlyTarget", "unsupportedSymlink", "notARegularFile", "invalidTarget", "outOfScope", "insufficientSpace",
            "permissionDenied", "unsupportedOperation", "staleExpected", "targetChanged", "unsupportedFilesystem",
            "metadataPreservationFailed", "destinationExists", "destinationAppeared", "targetMissing", "io",
        ];
        let rust = [
            NotCommittedReason::ReadOnlyTarget, NotCommittedReason::UnsupportedSymlink, NotCommittedReason::NotARegularFile,
            NotCommittedReason::InvalidTarget, NotCommittedReason::OutOfScope, NotCommittedReason::InsufficientSpace,
            NotCommittedReason::PermissionDenied, NotCommittedReason::UnsupportedOperation, NotCommittedReason::StaleExpected,
            NotCommittedReason::TargetChanged, NotCommittedReason::UnsupportedFilesystem,
            NotCommittedReason::MetadataPreservationFailed, NotCommittedReason::DestinationExists,
            NotCommittedReason::DestinationAppeared, NotCommittedReason::TargetMissing, NotCommittedReason::Io,
        ];
        assert_eq!(rust.iter().map(reason_code).collect::<Vec<_>>(), typescript);
        // A new reason must be added to this list on purpose: the match in `reason_code` is exhaustive.
    }

    // ---- the actual Tauri command boundary (mock runtime, real IPC dispatch, real fs-plugin scope) ----------

    type MockApp = tauri::App<tauri::test::MockRuntime>;

    fn app_with_scope(allowed: &[&Path]) -> (MockApp, tauri::WebviewWindow<tauri::test::MockRuntime>) {
        let app = mock_builder()
            .plugin(tauri_plugin_fs::init())
            .invoke_handler(tauri::generate_handler![atomic_write_file, atomic_inspect_write, atomic_confirm_durability, initialize_space])
            .build(mock_context(noop_assets()))
            .expect("the mock app builds");
        for directory in allowed {
            app.fs_scope().allow_directory(directory, true).unwrap();
        }
        let window = tauri::WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
        (app, window)
    }

    fn invoke(window: &tauri::WebviewWindow<tauri::test::MockRuntime>, command: &str, body: Value) -> Result<Value, Value> {
        get_ipc_response(
            window,
            InvokeRequest {
                cmd: command.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: InvokeBody::Json(body),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|body| body.deserialize::<Value>().unwrap())
    }

    /// The whole lifecycle through the real command boundary (registered commands, IPC dispatch, the fs plugin's real
    /// runtime scope, a real disk): ordinary folder, empty folder, reopen, two Spaces, and a restart.
    #[test]
    fn the_space_lifecycle_through_the_real_command_boundary() {
        let world = World::new("ipc-lifecycle");
        let ordinary = world.base.join("Ordinary");
        let empty = world.base.join("Empty");
        fs::create_dir_all(ordinary.join("Notes")).unwrap();
        fs::create_dir_all(&empty).unwrap();
        fs::write(ordinary.join("Notes/a.md"), "---\nstatus: archived\n---\nforeign").unwrap();
        fs::write(ordinary.join("plain.txt"), "plain").unwrap();
        let before = snapshot(&ordinary);

        // Nothing is authorized yet: a folder nobody picked is refused, and nothing is created in it.
        let (app, window) = app_with_scope(&[]);
        let init = |window: &tauri::WebviewWindow<tauri::test::MockRuntime>, folder: &Path| {
            invoke(window, "initialize_space", json!({ "path": folder }))
        };
        assert_eq!(init(&window, &ordinary).unwrap_err()["code"], "outOfScope");
        assert!(!ordinary.join(".clutter").exists());

        // Picking grants exactly that folder (what the dialog does). Then it initializes, once.
        app.fs_scope().allow_directory(&ordinary, true).unwrap();
        assert_eq!(init(&window, &ordinary).unwrap(), json!({ "status": "initialized" }));
        let after = snapshot(&ordinary);
        assert_eq!(after.len(), before.len() + 1);
        assert!(before.iter().all(|entry| after.contains(entry)), "an existing file changed");
        assert_eq!(fs::read_dir(ordinary.join(".clutter")).unwrap().count(), 0);

        // The writer's own check now accepts it; a second open reports `existing` and changes nothing.
        let note = ordinary.join("created.md");
        let written = invoke(&window, "atomic_write_file", json!({ "request": {
            "vaultRoot": ordinary, "path": note, "contents": "x", "intent": { "kind": "create" } } })).unwrap();
        assert_eq!(written["status"], "committed", "{written}");
        let reopened = snapshot(&ordinary);
        assert_eq!(init(&window, &ordinary).unwrap(), json!({ "status": "existing" }));
        assert_eq!(snapshot(&ordinary), reopened);

        // An empty folder, and a second Space: each is initialized on its own, and a folder not picked stays refused.
        app.fs_scope().allow_directory(&empty, true).unwrap();
        assert_eq!(init(&window, &empty).unwrap(), json!({ "status": "initialized" }));
        assert_eq!(fs::read_dir(&empty).unwrap().count(), 1);
        assert_eq!(init(&window, &world.outside).unwrap_err()["code"], "outOfScope");
        assert!(!world.outside.join(".clutter").exists());
        assert_eq!(init(&window, &ordinary).unwrap(), json!({ "status": "existing" }));

        // Another window may not call it.
        let other = tauri::WebviewWindowBuilder::new(&app, "other", Default::default()).build().unwrap();
        assert!(init(&other, &empty).is_err());

        // A restart: a new process has an empty runtime scope until the saved grants are restored; both Spaces are
        // then reused as they were.
        drop(window);
        drop(app);
        let (restarted, window) = app_with_scope(&[]);
        assert_eq!(init(&window, &ordinary).unwrap_err()["code"], "outOfScope");
        restarted.fs_scope().allow_directory(&ordinary, true).unwrap();
        restarted.fs_scope().allow_directory(&empty, true).unwrap();
        assert_eq!(init(&window, &ordinary).unwrap(), json!({ "status": "existing" }));
        assert_eq!(init(&window, &empty).unwrap(), json!({ "status": "existing" }));
        assert_eq!(snapshot(&ordinary), reopened);
    }

    #[test]
    fn the_commands_are_registered_and_return_the_documented_json() {
        let world = World::new("ipc-valid");
        let (_app, window) = app_with_scope(&[&world.vault]);
        let note = world.vault.join("note.md");

        let created = invoke(&window, "atomic_write_file", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "contents": "one", "intent": { "kind": "create" } } })).unwrap();
        assert_eq!(created["status"], "committed", "{created}");
        assert_eq!(created["replaced"], "created");
        assert!(created["durability"]["status"] == "confirmed" || created["durability"]["status"] == "unconfirmed");
        assert!(created["leftovers"].as_array().unwrap().is_empty());

        // A retried create is refused, with the typed reason and the other file untouched.
        let again = invoke(&window, "atomic_write_file", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "contents": "two", "intent": { "kind": "create" } } })).unwrap();
        assert_eq!(again["status"], "notCommitted");
        assert_eq!(again["reason"], "destinationExists");
        assert_eq!(fs::read_to_string(&note).unwrap(), "one");

        let conditional = invoke(&window, "atomic_write_file", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "contents": "three",
            "intent": { "kind": "replaceIfContent", "expected": "stale" } } })).unwrap();
        assert_eq!(conditional["reason"], "staleExpected");
        let missing = invoke(&window, "atomic_write_file", json!({ "request": {
            "vaultRoot": world.vault, "path": world.vault.join("gone.md"), "contents": "x", "intent": { "kind": "replace" } } })).unwrap();
        assert_eq!(missing["reason"], "targetMissing");

        let inspected = invoke(&window, "atomic_inspect_write", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "attempted": "one", "previous": null, "tempPaths": [] } })).unwrap();
        assert_eq!(inspected["status"], "inspected");
        assert_eq!(inspected["target"], "holdsAttempted");

        let confirmed = invoke(&window, "atomic_confirm_durability", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "expected": "one" } })).unwrap();
        assert_eq!(confirmed["status"], "confirmed", "{confirmed}");
        let superseded = invoke(&window, "atomic_confirm_durability", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "expected": "older revision" } })).unwrap();
        assert_eq!(superseded["status"], "superseded");
        assert_eq!(fs::read_to_string(&note).unwrap(), "one");
    }

    #[test]
    fn through_the_real_command_boundary_forged_roots_and_escapes_are_rejected() {
        let world = World::new("ipc-attacks");
        let (_app, window) = app_with_scope(&[&world.vault]); // plain and outside are NOT approved
        let secret = world.outside.join("secret.md");
        symlink(&world.outside, world.vault.join("escape")).unwrap();
        let rejected = |value: Result<Value, Value>| -> String {
            match value {
                Err(error) => error["code"].as_str().unwrap_or("other").to_string(),
                Ok(result) => format!("{}:{}", result["status"], result["reason"]),
            }
        };

        let cases = [
            json!({ "vaultRoot": "/", "path": secret, "contents": "x", "intent": { "kind": "replace" } }),
            json!({ "vaultRoot": world.outside, "path": secret, "contents": "x", "intent": { "kind": "replace" } }),
            json!({ "vaultRoot": world.vault, "path": secret, "contents": "x", "intent": { "kind": "replace" } }),
            json!({ "vaultRoot": world.plain, "path": world.plain.join("n.md"), "contents": "x", "intent": { "kind": "create" } }),
            json!({ "vaultRoot": "", "path": world.vault.join("n.md"), "contents": "x", "intent": { "kind": "create" } }),
            json!({ "vaultRoot": world.vault.join("escape"), "path": world.vault.join("escape").join("secret.md"), "contents": "x", "intent": { "kind": "replace" } }),
            json!({ "vaultRoot": world.vault, "path": world.vault.join("escape").join("secret.md"), "contents": "x", "intent": { "kind": "replace" } }),
        ];
        for (index, request) in cases.into_iter().enumerate() {
            let outcome = rejected(invoke(&window, "atomic_write_file", json!({ "request": request })));
            assert!(
                outcome.contains("outOfScope") || outcome.contains("invalidVaultRoot"),
                "case {index} was not rejected: {outcome}"
            );
        }
        assert_eq!(fs::read_to_string(&secret).unwrap(), "outside secret");
        assert!(!world.plain.join("n.md").exists() && !world.vault.join("n.md").exists());

        // Inspection and durability confirmation apply the same rules.
        let inspected = invoke(&window, "atomic_inspect_write", json!({ "request": {
            "vaultRoot": world.vault, "path": secret, "attempted": "x", "previous": "outside secret", "tempPaths": [] } }));
        assert!(rejected(inspected).contains("outOfScope"));
        let confirmed = invoke(&window, "atomic_confirm_durability", json!({ "request": {
            "vaultRoot": world.vault, "path": secret, "expected": "outside secret" } }));
        assert!(rejected(confirmed).contains("outOfScope"));
        let escaped = invoke(&window, "atomic_confirm_durability", json!({ "request": {
            "vaultRoot": world.vault, "path": world.vault.join("escape").join("secret.md"), "expected": "outside secret" } }));
        assert!(rejected(escaped).contains("outOfScope"));

        // An unknown field (a forged filesystem list) is a request error, not an accepted widening.
        let widened = invoke(&window, "atomic_write_file", json!({ "request": {
            "vaultRoot": world.vault, "path": world.vault.join("n.md"), "contents": "x",
            "intent": { "kind": "create" }, "supportedFilesystems": ["exfat"] } }));
        assert!(widened.is_err());
        assert!(!world.vault.join("n.md").exists());
    }

    #[test]
    fn a_vaults_dotfiles_are_in_scope_when_the_vault_is_granted_but_nothing_outside_it_is() {
        // The real runtime scope hides dotfiles from its `**` patterns; `.folder.md`, `.clutter/*.json` and the
        // writer's `.clutter-tmp.*` files are all dotfiles. Measured in the real app: without this they were all
        // refused although the Space was granted recursively.
        let world = World::new("ipc-dotfiles");
        let (_app, window) = app_with_scope(&[&world.vault]); // `plain` is not granted
        let write = |root: &Path, path: &Path| {
            invoke(&window, "atomic_write_file", json!({ "request": {
                "vaultRoot": root, "path": path, "contents": "x", "intent": { "kind": "upsert" } } }))
        };

        fs::create_dir_all(world.plain.join(".clutter")).unwrap();
        for file in [world.vault.join(".folder.md"), world.vault.join(".clutter/workspace.json")] {
            assert_eq!(write(&world.vault, &file).unwrap()["status"], "committed", "{}", file.display());
        }
        // Still contained: outside the vault, in an ungranted folder, or reached through `..`.
        let refused = |result: Result<Value, Value>| match result {
            Err(error) => error["code"] == "outOfScope" || error["code"] == "invalidVaultRoot",
            Ok(value) => value["status"] == "notCommitted",
        };
        assert!(refused(write(&world.vault, &world.plain.join(".folder.md"))));
        assert!(refused(write(&world.vault, &world.vault.join("../outside/.hidden"))));
        assert!(refused(write(&world.plain, &world.plain.join(".clutter/x.json"))));
        assert!(!world.plain.join(".folder.md").exists());

        // Inspecting accepts the writer's own temporary-file names inside the vault and nothing elsewhere.
        let temp = world.vault.join(".clutter-tmp.00002602.0000000c.18e2be2f3755a5f8");
        let inspected = invoke(&window, "atomic_inspect_write", json!({ "request": {
            "vaultRoot": world.vault, "path": world.vault.join(".folder.md"), "attempted": "x", "previous": null,
            "tempPaths": [temp] } })).unwrap();
        assert_eq!(inspected["status"], "inspected", "{inspected}");
        let elsewhere = invoke(&window, "atomic_inspect_write", json!({ "request": {
            "vaultRoot": world.vault, "path": world.vault.join(".folder.md"), "attempted": "x", "previous": null,
            "tempPaths": [world.outside.join(".clutter-tmp.00002602.0000000c.18e2be2f3755a5f8")] } }));
        assert!(elsewhere.is_err());
    }

    #[test]
    fn the_dotfile_exception_never_overrides_an_explicit_prohibition_or_escapes_the_vault() {
        let world = World::new("ipc-forbidden");
        let (app, window) = app_with_scope(&[&world.vault]);
        fs::create_dir_all(world.vault.join("private/.inner")).unwrap();
        fs::write(world.vault.join(".secret.md"), "keep").unwrap();
        fs::write(world.vault.join("private/.inner/a.md"), "keep").unwrap();
        app.fs_scope().forbid_file(world.vault.join(".secret.md")).unwrap();
        app.fs_scope().forbid_directory(world.vault.join("private"), true).unwrap();
        symlink(&world.outside, world.vault.join("link")).unwrap();
        symlink(world.outside.join("secret.md"), world.vault.join(".dot-link")).unwrap();

        let write = |path: PathBuf| {
            invoke(&window, "atomic_write_file", json!({ "request": {
                "vaultRoot": world.vault, "path": path, "contents": "OVERWRITTEN", "intent": { "kind": "upsert" } } }))
        };
        let refused = |result: Result<Value, Value>| match result {
            Err(error) => error["code"] == "outOfScope",
            Ok(value) => value["status"] == "notCommitted",
        };

        // An explicitly forbidden file inside an approved vault stays forbidden, though it is a dotfile.
        assert!(refused(write(world.vault.join(".secret.md"))));
        // An explicitly forbidden subdirectory stays forbidden, for its dotfiles and its nested dot-directories too.
        assert!(refused(write(world.vault.join("private/.new"))));
        assert!(refused(write(world.vault.join("private/.inner/a.md"))));
        assert!(refused(write(world.vault.join("private/plain.md"))));
        assert_eq!(fs::read_to_string(world.vault.join(".secret.md")).unwrap(), "keep");
        assert_eq!(fs::read_to_string(world.vault.join("private/.inner/a.md")).unwrap(), "keep");
        // A symlinked directory, or a symlinked dotfile, cannot reach outside the canonical vault root.
        assert!(refused(write(world.vault.join("link/.hidden"))));
        assert!(refused(write(world.vault.join("link/secret.md"))));
        assert!(refused(write(world.vault.join(".dot-link"))));
        // Path substitution: `..` and a sibling whose name merely starts like the vault's.
        assert!(refused(write(world.vault.join("sub/../../outside/.hidden"))));
        assert!(refused(write(PathBuf::from(format!("{}-sibling/.hidden", world.vault.display())))));
        assert_eq!(fs::read_to_string(world.outside.join("secret.md")).unwrap(), "outside secret");
        assert!(!world.outside.join(".hidden").exists());

        // And an ordinary dotfile in the same vault is still fine.
        assert_eq!(write(world.vault.join(".folder.md")).unwrap()["status"], "committed");
    }

    #[test]
    fn only_the_main_window_may_call_the_commands_even_for_a_granted_vault() {
        let world = World::new("ipc-caller");
        let (app, main) = app_with_scope(&[&world.vault]);
        let other = tauri::WebviewWindowBuilder::new(&app, "other", Default::default()).build().unwrap();
        let note = world.vault.join("note.md");
        let write = |window: &tauri::WebviewWindow<tauri::test::MockRuntime>, contents: &str| {
            invoke(window, "atomic_write_file", json!({ "request": {
                "vaultRoot": world.vault, "path": note, "contents": contents, "intent": { "kind": "upsert" } } }))
        };

        let denied = write(&other, "from another window").unwrap_err();
        assert_eq!(denied["code"], "unauthorizedWindow", "{denied}");
        assert!(!note.exists());
        let inspected = invoke(&other, "atomic_inspect_write", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "attempted": "x", "previous": null, "tempPaths": [] } })).unwrap_err();
        assert_eq!(inspected["code"], "unauthorizedWindow");
        let confirmed = invoke(&other, "atomic_confirm_durability", json!({ "request": {
            "vaultRoot": world.vault, "path": note, "expected": "x" } })).unwrap_err();
        assert_eq!(confirmed["code"], "unauthorizedWindow");

        assert_eq!(write(&main, "from main").unwrap()["status"], "committed");
        assert_eq!(fs::read_to_string(&note).unwrap(), "from main");
    }

    /// Tauri's own permission layer, with the app's real context (the real capability file and generated ACL) rather
    /// than the empty mock one: a window the capability does not name is refused before the command body runs.
    #[test]
    fn tauris_acl_refuses_a_window_the_capability_does_not_name_before_the_command_runs() {
        let world = World::new("ipc-acl");
        let app = mock_builder()
            .plugin(tauri_plugin_fs::init())
            .invoke_handler(tauri::generate_handler![atomic_write_file, atomic_inspect_write, atomic_confirm_durability])
            .build(crate::app_context())
            .expect("the app builds with its real context");
        app.fs_scope().allow_directory(&world.vault, true).unwrap();
        let main = tauri::WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
        let other = tauri::WebviewWindowBuilder::new(&app, "other", Default::default()).build().unwrap();
        let note = world.vault.join("note.md");
        let write = |window: &tauri::WebviewWindow<tauri::test::MockRuntime>, contents: &str| {
            invoke(window, "atomic_write_file", json!({ "request": {
                "vaultRoot": world.vault, "path": note, "contents": contents, "intent": { "kind": "upsert" } } }))
        };

        let denied = write(&other, "from another window").unwrap_err();
        // The ACL's refusal, not the command's own `unauthorizedWindow` error: the command body never ran.
        assert!(denied.as_str().is_some_and(|message| message.contains("not allowed")), "{denied}");
        assert!(!note.exists());

        assert_eq!(write(&main, "from main").unwrap()["status"], "committed");
    }

    #[test]
    fn a_compressed_originals_note_reaches_the_interface_by_name() {
        let outcome = ReplaceOutcome::Committed {
            replaced: Replaced::Existing,
            durability: Durability::Confirmed,
            confirmed_by_inspection: false,
            metadata_notes: vec![MetadataNote::StorageCompressionNotCarried],
            leftovers: vec![],
        };

        assert_eq!(
            serde_json::to_value(write_result(outcome)).unwrap()["metadataNotes"],
            json!(["storageCompressionNotCarried"])
        );
    }

    #[test]
    fn an_unregistered_command_name_is_rejected_by_the_ipc_layer() {
        let world = World::new("ipc-unknown");
        let (_app, window) = app_with_scope(&[&world.vault]);
        assert!(invoke(&window, "atomic_truncate_file", json!({ "request": {} })).is_err());
    }

    // ---- the Space picker's early filesystem check ---------------------------------------------------------

    fn volume(name: &'static str) -> impl Fn(&Path) -> Result<String, VolumeProbeError> {
        move |_: &Path| Ok(name.to_string())
    }

    #[test]
    fn a_folder_on_apfs_is_supported_and_one_on_any_other_volume_is_not() {
        let world = World::new("fs-classify");
        let path = world.vault.display().to_string();

        for (name, expected) in [("apfs", true), ("exfat", false), ("msdos", false), ("hfs", false), ("smbfs", false), ("nfs", false), ("", false), ("APFS", false)] {
            let result = check_space_filesystem_blocking(&world.allows(), &path, &volume(name)).unwrap();
            let expected = if expected {
                SpaceFilesystemDto::Supported { filesystem: name.into() }
            } else {
                SpaceFilesystemDto::Unsupported { filesystem: name.into() }
            };
            assert_eq!(result, expected, "{name}");
        }
        // Nothing was created or written by classifying.
        assert_eq!(fs::read_dir(&world.vault).unwrap().count(), 1, "only the vault's own .clutter folder");
    }

    #[test]
    fn a_folder_that_cannot_be_judged_is_refused_never_called_supported() {
        let world = World::new("fs-refuse");
        let allows = world.allows();
        let unreadable = |_: &Path| Err(VolumeProbeError::Stat(std::io::Error::from_raw_os_error(5)));
        let unopenable = |_: &Path| Err(VolumeProbeError::Open(std::io::Error::from_raw_os_error(13)));

        assert_eq!(code(check_space_filesystem_blocking(&allows, &world.vault.display().to_string(), &unreadable)), "volumeUnreadable");
        assert_eq!(code(check_space_filesystem_blocking(&allows, &world.vault.display().to_string(), &unopenable)), "volumeUnreadable");
        assert_eq!(code(check_space_filesystem_blocking(&allows, "", &volume("apfs"))), "invalidPath");
        assert_eq!(code(check_space_filesystem_blocking(&allows, "vault", &volume("apfs"))), "invalidPath");
        assert_eq!(code(check_space_filesystem_blocking(&allows, &world.base.join("nope").display().to_string(), &volume("apfs"))), "invalidPath");
        let file = world.vault.join("note.md");
        fs::write(&file, "x").unwrap();
        assert_eq!(code(check_space_filesystem_blocking(&allows, &file.display().to_string(), &volume("apfs"))), "invalidPath");
        // A folder the user never granted is not classified (and its volume is not disclosed).
        assert_eq!(code(check_space_filesystem_blocking(&allows, &world.outside.display().to_string(), &volume("apfs"))), "outOfScope");
    }

    #[test]
    fn the_real_volume_check_agrees_with_what_the_writer_enforces() {
        // Ask the real `fstatfs` about a folder, then confirm the writer accepts exactly what the check calls
        // supported: one rule, one list. (The scratch folder is on this machine's data volume.)
        let world = World::new("fs-real");
        let verdict = check_space_filesystem_blocking(&world.allows(), &world.vault.display().to_string(), &volume_type).unwrap();
        let note = world.vault.join("note.md");
        let _ = write_blocking(&world.allows(), &write_request(&world.vault, &note, "x", IntentArg::Create));

        match verdict {
            SpaceFilesystemDto::Supported { filesystem } => {
                assert_eq!(filesystem, "apfs");
                assert!(note.exists(), "the writer accepted the volume the check called supported");
            }
            SpaceFilesystemDto::Unsupported { .. } => assert!(!note.exists()),
        }
    }

    #[test]
    fn through_the_real_command_boundary_the_check_answers_for_a_granted_folder_and_refuses_anything_else() {
        let world = World::new("ipc-fs");
        let app = mock_builder()
            .plugin(tauri_plugin_fs::init())
            .invoke_handler(tauri::generate_handler![check_space_filesystem])
            .build(mock_context(noop_assets()))
            .expect("the mock app builds");
        app.fs_scope().allow_directory(&world.vault, true).unwrap();
        let main = tauri::WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
        let other = tauri::WebviewWindowBuilder::new(&app, "other", Default::default()).build().unwrap();

        let answer = invoke(&main, "check_space_filesystem", json!({ "path": world.vault })).unwrap();
        assert!(answer["status"] == "supported" || answer["status"] == "unsupported", "{answer}");
        assert!(answer["filesystem"].is_string());
        assert_eq!(invoke(&main, "check_space_filesystem", json!({ "path": world.outside })).unwrap_err()["code"], "outOfScope");
        assert_eq!(invoke(&other, "check_space_filesystem", json!({ "path": world.vault })).unwrap_err()["code"], "unauthorizedWindow");
    }

    // ---- a Space's access across its lifecycle, against the real runtime scope --------------------------------
    //
    // `check_space_filesystem` is the open-time gate. These run it through the real `app.fs_scope()` (the scope the
    // picker, Create, rename and the restored bookmarks / persisted scope all write to) and prove what recovers,
    // what does not, and that nothing is inferred from where a folder happens to be.

    fn fresh_scope() -> (MockApp, RuntimeScope) {
        let app = mock_builder()
            .plugin(tauri_plugin_fs::init())
            .build(mock_context(noop_assets()))
            .expect("the mock app builds");
        let scope = RuntimeScope(app.fs_scope());
        (app, scope)
    }

    fn classify(scope: &RuntimeScope, path: &Path) -> Result<SpaceFilesystemDto, AtomicCommandError> {
        check_space_filesystem_blocking(scope, &path.display().to_string(), &volume("apfs"))
    }

    fn is_supported(result: Result<SpaceFilesystemDto, AtomicCommandError>) -> bool {
        matches!(result, Ok(SpaceFilesystemDto::Supported { .. }))
    }

    #[test]
    fn a_nested_space_inside_a_folder_the_user_authorised_is_inside_the_scope() {
        let world = World::new("lifecycle-nested");
        let nested = world.base.join("Work/Clients/Acme");
        fs::create_dir_all(nested.join(".clutter")).unwrap();
        let (app, scope) = fresh_scope();
        app.fs_scope().allow_directory(world.base.join("Work"), true).unwrap();

        assert!(is_supported(classify(&scope, &nested)));
        assert!(is_supported(classify(&scope, &world.base.join("Work"))));
    }

    #[test]
    fn nothing_is_inferred_from_a_parent_a_sibling_or_the_location_of_an_authorised_folder() {
        let world = World::new("lifecycle-no-inference");
        let (app, scope) = fresh_scope();
        let authorised = world.base.join("Work/Acme");
        let sibling = world.base.join("Work/Other");
        let child_of_parent = world.base.join("Work");
        for folder in [&authorised, &sibling] {
            fs::create_dir_all(folder.join(".clutter")).unwrap();
        }
        app.fs_scope().allow_directory(&authorised, true).unwrap();

        assert!(is_supported(classify(&scope, &authorised)));
        // The same parent, a sibling Space with its own marker, and the parent itself: none was authorised.
        assert_eq!(code(classify(&scope, &sibling)), "outOfScope");
        assert_eq!(code(classify(&scope, &child_of_parent)), "outOfScope");
        assert_eq!(code(classify(&scope, &world.base)), "outOfScope");
        // A folder that merely shares a name prefix with the authorised one is not inside it either.
        let lookalike = world.base.join("Work/Acme-2");
        fs::create_dir_all(&lookalike).unwrap();
        assert_eq!(code(classify(&scope, &lookalike)), "outOfScope");
    }

    #[test]
    fn a_symlink_is_judged_by_where_it_leads_never_by_where_it_is_spelt() {
        let world = World::new("lifecycle-links");
        let (app, scope) = fresh_scope();
        let granted = world.base.join("Granted");
        let ungranted = world.base.join("Ungranted");
        fs::create_dir_all(&granted).unwrap();
        fs::create_dir_all(&ungranted).unwrap();
        app.fs_scope().allow_directory(&granted, true).unwrap();

        // Spelt inside the granted folder, leading outside it: refused.
        symlink(&ungranted, granted.join("Shortcut")).unwrap();
        assert_eq!(code(classify(&scope, &granted.join("Shortcut"))), "outOfScope");
        // Spelt outside every grant, leading into the granted folder: it is the real folder that was authorised.
        symlink(&granted, world.base.join("Alias")).unwrap();
        assert!(is_supported(classify(&scope, &world.base.join("Alias"))));
        // Spelt anywhere, leading to a folder nobody authorised: refused.
        symlink(&ungranted, world.base.join("Elsewhere")).unwrap();
        assert_eq!(code(classify(&scope, &world.base.join("Elsewhere"))), "outOfScope");
        // A traversal spelling cannot step out of the grant either.
        let escape = granted.join("../Ungranted");
        assert_eq!(code(classify(&scope, &escape)), "outOfScope");
    }

    #[test]
    fn a_grant_follows_a_rename_made_by_the_app_and_not_one_made_outside_it() {
        let world = World::new("lifecycle-rename");
        let (app, scope) = fresh_scope();
        let old = world.base.join("Old");
        let renamed = world.base.join("Renamed");
        fs::create_dir_all(old.join(".clutter")).unwrap();
        app.fs_scope().allow_directory(&old, true).unwrap(); // the persisted-scope record names the old path

        // Renamed in Finder: the record is stale. The old path is gone, the new one was never granted.
        fs::rename(&old, &renamed).unwrap();
        assert_eq!(code(classify(&scope, &old)), "invalidPath");
        assert_eq!(code(classify(&scope, &renamed)), "outOfScope");

        // `rename_space_folder` grants exactly the new path (as the picker does when the user selects it again).
        app.fs_scope().allow_directory(&renamed, true).unwrap();
        assert!(is_supported(classify(&scope, &renamed)));
    }

    #[test]
    fn a_restart_restores_access_only_from_what_was_recorded() {
        let world = World::new("lifecycle-restart");
        let recorded = world.base.join("Recorded");
        let forgotten = world.base.join("Forgotten");
        for folder in [&recorded, &forgotten] {
            fs::create_dir_all(folder.join(".clutter")).unwrap();
        }
        let (first, first_scope) = fresh_scope();
        first.fs_scope().allow_directory(&recorded, true).unwrap();
        assert!(is_supported(classify(&first_scope, &recorded)));
        drop(first);

        // A new process starts with an empty runtime scope: nothing is allowed until the saved records are restored.
        let (second, second_scope) = fresh_scope();
        assert_eq!(code(classify(&second_scope, &recorded)), "outOfScope");
        // Restoring the persisted scope / saved bookmark re-grants exactly what was recorded.
        second.fs_scope().allow_directory(&recorded, true).unwrap();
        assert!(is_supported(classify(&second_scope, &recorded)));
        assert_eq!(code(classify(&second_scope, &forgotten)), "outOfScope");
    }

    #[test]
    fn a_folder_with_no_marker_is_classified_but_never_written_to() {
        // Picking a folder classifies it before any `.clutter` exists; the writer still refuses a root with no marker.
        let world = World::new("lifecycle-marker");
        let bare = world.base.join("Bare");
        fs::create_dir_all(&bare).unwrap();
        let (app, scope) = fresh_scope();
        app.fs_scope().allow_directory(&bare, true).unwrap();

        assert!(is_supported(classify(&scope, &bare)));
        let note = bare.join("note.md");
        let outcome = write_blocking(&scope, &write_request(&bare, &note, "x", IntentArg::Create));
        assert_eq!(code(outcome), "invalidVaultRoot");
        assert!(!note.exists());
    }

    // ---- initialize_space ------------------------------------------------------------------------------

    /// Every entry under `root` (relative path, kind, size, modified time, and the bytes of a file), sorted.
    fn snapshot(root: &Path) -> Vec<(String, String)> {
        fn walk(root: &Path, dir: &Path, out: &mut Vec<(String, String)>) {
            let mut entries: Vec<_> = fs::read_dir(dir).unwrap().map(|e| e.unwrap().path()).collect();
            entries.sort();
            for path in entries {
                let meta = fs::symlink_metadata(&path).unwrap();
                let relative = path.strip_prefix(root).unwrap().display().to_string();
                let modified = meta.modified().unwrap().duration_since(UNIX_EPOCH).unwrap().as_nanos();
                if meta.is_dir() {
                    out.push((relative, format!("dir {modified}")));
                    walk(root, &path, out);
                } else if meta.file_type().is_symlink() {
                    out.push((relative, format!("link {:?}", fs::read_link(&path).unwrap())));
                } else {
                    out.push((relative, format!("file {} {modified} {:?}", meta.len(), fs::read(&path).unwrap())));
                }
            }
        }
        let mut out = Vec::new();
        walk(root, root, &mut out);
        out
    }

    fn initialize(scope: &dyn ScopeView, path: &Path) -> Result<InitializeSpaceDto, AtomicCommandError> {
        initialize_space_blocking(scope, &path.display().to_string())
    }

    #[test]
    fn first_time_initialization_changes_nothing_but_creating_dot_clutter() {
        let world = World::new("init-nothing-else");
        let folder = world.base.join("Existing");
        fs::create_dir_all(folder.join("Nested/Deeper")).unwrap();
        fs::create_dir_all(folder.join("Archive")).unwrap();
        fs::write(folder.join("note.md"), "---\nstatus: archived\n---\nforeign note").unwrap();
        fs::write(folder.join("Nested/Deeper/data.bin"), [0u8, 159, 146, 150]).unwrap();
        fs::write(folder.join(".hidden"), "hidden").unwrap();
        fs::write(folder.join("Archive/old.md"), "old").unwrap();
        symlink(folder.join("note.md"), folder.join("link.md")).unwrap();
        let (app, scope) = fresh_scope();
        app.fs_scope().allow_directory(&folder, true).unwrap();

        let before = snapshot(&folder);
        assert_eq!(initialize(&scope, &folder).unwrap(), InitializeSpaceDto::Initialized);

        let after = snapshot(&folder);
        // The only difference is the new, empty `.clutter` directory.
        let added: Vec<_> = after.iter().filter(|entry| !before.contains(entry)).collect();
        assert_eq!(added.len(), 1, "{added:?}");
        assert_eq!(added[0].0, ".clutter");
        assert_eq!(after.len(), before.len() + 1);
        for entry in &before {
            assert!(after.contains(entry), "{entry:?} changed");
        }
        assert_eq!(fs::read_dir(folder.join(".clutter")).unwrap().count(), 0);
    }

    #[test]
    fn initializing_an_empty_folder_creates_only_dot_clutter() {
        let world = World::new("init-empty");
        let folder = world.base.join("Empty");
        fs::create_dir_all(&folder).unwrap();
        let (app, scope) = fresh_scope();
        app.fs_scope().allow_directory(&folder, true).unwrap();

        assert_eq!(initialize(&scope, &folder).unwrap(), InitializeSpaceDto::Initialized);
        let names: Vec<_> = fs::read_dir(&folder).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names, vec![std::ffi::OsString::from(".clutter")]);
    }

    #[test]
    fn initialization_is_idempotent_and_keeps_every_existing_clutter_file() {
        let world = World::new("init-idempotent");
        let folder = world.base.join("Reopened");
        fs::create_dir_all(folder.join(".clutter/nested")).unwrap();
        fs::write(folder.join(".clutter/workspace.json"), "{\"space\":{\"id\":\"abc\"}}").unwrap();
        fs::write(folder.join(".clutter/tags.json"), "{}").unwrap();
        fs::write(folder.join(".clutter/nested/x"), "x").unwrap();
        let (app, scope) = fresh_scope();
        app.fs_scope().allow_directory(&folder, true).unwrap();

        let before = snapshot(&folder);
        assert_eq!(initialize(&scope, &folder).unwrap(), InitializeSpaceDto::Existing);
        assert_eq!(initialize(&scope, &folder).unwrap(), InitializeSpaceDto::Existing);
        assert_eq!(snapshot(&folder), before);

        // A fresh folder initializes once, then reports itself as existing.
        let fresh = world.base.join("Fresh");
        fs::create_dir_all(&fresh).unwrap();
        app.fs_scope().allow_directory(&fresh, true).unwrap();
        assert_eq!(initialize(&scope, &fresh).unwrap(), InitializeSpaceDto::Initialized);
        assert_eq!(initialize(&scope, &fresh).unwrap(), InitializeSpaceDto::Existing);
    }

    #[test]
    fn an_initialized_folder_is_then_accepted_by_the_unchanged_writer_check() {
        let world = World::new("init-then-write");
        let folder = world.base.join("Ordinary");
        fs::create_dir_all(&folder).unwrap();
        let (app, scope) = fresh_scope();
        app.fs_scope().allow_directory(&folder, true).unwrap();
        let note = folder.join("note.md");

        assert_eq!(code(write_blocking(&scope, &write_request(&folder, &note, "x", IntentArg::Create))), "invalidVaultRoot");
        initialize(&scope, &folder).unwrap();
        write_blocking(&scope, &write_request(&folder, &note, "x", IntentArg::Create)).unwrap();
        assert_eq!(fs::read_to_string(&note).unwrap(), "x");
    }

    #[test]
    fn initialization_refuses_unsafe_roots_and_creates_nothing() {
        let world = World::new("init-refusals");
        let (app, scope) = fresh_scope();

        // Outside the approved scope.
        let ungranted = world.base.join("Ungranted");
        fs::create_dir_all(&ungranted).unwrap();
        assert_eq!(code(initialize(&scope, &ungranted)), "outOfScope");
        assert!(!ungranted.join(".clutter").exists());

        // Relative, empty, missing, and a file.
        assert_eq!(code(initialize_space_blocking(&scope, "relative/path")), "invalidVaultRoot");
        assert_eq!(code(initialize_space_blocking(&scope, "")), "invalidVaultRoot");
        let missing = world.base.join("Missing");
        app.fs_scope().allow_directory(&world.base, true).unwrap();
        assert_eq!(code(initialize(&scope, &missing)), "invalidVaultRoot");
        assert!(!missing.exists(), "initialization must never create the folder itself");
        let file = world.base.join("file.txt");
        fs::write(&file, "x").unwrap();
        assert_eq!(code(initialize(&scope, &file)), "invalidVaultRoot");

        // `.clutter` as a file, and as a symlink to a directory elsewhere: both refused and left as they were.
        let marker_file = world.base.join("MarkerFile");
        fs::create_dir_all(&marker_file).unwrap();
        fs::write(marker_file.join(".clutter"), "not a directory").unwrap();
        let marker_link = world.base.join("MarkerLink");
        fs::create_dir_all(&marker_link).unwrap();
        symlink(&world.outside, marker_link.join(".clutter")).unwrap();
        for folder in [&marker_file, &marker_link] {
            let before = snapshot(folder);
            assert_eq!(code(initialize(&scope, folder)), "invalidVaultRoot");
            assert_eq!(snapshot(folder), before);
        }
        assert_eq!(fs::read_dir(&world.outside).unwrap().count(), 1, "nothing was created through the link");
    }

    #[test]
    fn a_root_reached_through_a_symlink_initializes_the_resolved_folder_only_when_it_is_in_scope() {
        let world = World::new("init-root-link");
        let real = world.base.join("Real");
        fs::create_dir_all(&real).unwrap();
        let link = world.base.join("Link");
        symlink(&world.outside, &link).unwrap();
        let (app, scope) = fresh_scope();
        // Only `Real` is granted: a link to `outside` resolves outside it.
        app.fs_scope().allow_directory(&real, true).unwrap();
        assert_eq!(code(initialize(&scope, &link)), "outOfScope");
        assert!(!world.outside.join(".clutter").exists());
    }
}

