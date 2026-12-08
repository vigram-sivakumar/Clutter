# Settings, preference ownership and startup

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Scope and state

[Settings.tsx](../../apps/app/src/features/settings/Settings.tsx) defines the current sections: Preferences, Notes, Daily notes, Tasks, Tags, Assets, Templates, Layout, Markdown, Support Clutter, Contact Us and per-Space pages. Do not confuse settings-dialog selected page, current sidebar tab and startup content behavior.

| Owner | Examples |
| --- | --- |
| App-wide device preferences | Theme, startup content, week start/date format, default task location, sidebar item limits, assets-in-folders visibility, task grouping, tag/daily-note emoji, template application, header separator, automatic References/suggestions, Markdown italic/bullet/emoji/quote settings, table header row/column appearance |
| Active Space profile / stores | Default cover position, tag display style, automatic archive/unused-tag cleanup, allow-moving-assets, default note folder, preferred templates/default Daily Note template |
| Presentation/session state (not reset settings) | Collection layout/properties/sort, sidebar geometry/expansion, open view, remembered emoji/cover/gradient choices |
| Native OS registration | Launch at login; query actual system status, not an invented boolean preference |

[SpaceSettingsSource.ts](../../apps/app/src/features/settings/space-settings/SpaceSettingsSource.ts) defaults: cover side, archive auto-delete off (30-day retention if enabled), unused-tag auto-delete off, tag display style Original, allow-moving-assets off. [useSettingsSources.ts](../../apps/app/src/app/layouts/sidebar/useSettingsSources.ts) adapts the open Application's owners; invalid saved default note folder reads as Inbox, Application performs repair separately, never from rendering. The setting allowing assets outside Assets is feature-flagged in UI; a stored enabled value still controls policy. Default task destination is Inbox per ADR-074 follow-up, distinct from note Inbox. [startupPreference.ts](../../apps/app/src/features/settings/startup-setting/startupPreference.ts) defaults to today's-note, accepts last-opened-note; this is not the retired fixed sidebar startup-tab preference.

## Native entry and lifecycle

[useNativeSettingsMenu.ts](../../apps/app/src/app/useNativeSettingsMenu.ts) listens once per mounted Tauri hook to menu:open-settings, uses current availability/handler via ref and cleans a late-arriving subscription. It forwards to the existing shell dialog, never creates a second Settings owner; Welcome/error screens ignore unavailable entry. Native failure leaves sidebar entry reachable.

[LaunchAtLoginSetting.tsx](../../apps/app/src/features/settings/launch-at-login-setting/LaunchAtLoginSetting.tsx) reads actual native registration on mount/focus/status event, supports enabled/requires-approval/not-registered/not-found/unsupported and loading, disables toggling while busy or awaiting system approval, opens Login Items on explicit action and reports failures. Do not infer initial registration from the presence of the control; verify native initialization policy separately. App updates are separate release/channel concerns; see [distribution](../distribution/release.md).

Per-Space name/avatar/location/removal actions are routed to active or inactive Space owner; do not delete a Space's notes by removing its registration. The accepted Space lifecycle and pending multiple-window proposal remain separate; see [Spaces and Workspace](../architecture/spaces-and-workspace.md) and [ADR-064](../adr/064-inactive-space-profile-writer.md).

## Reset contract

[resetSettingsToDefaults.ts](../../apps/app/src/features/settings/reset-settings/resetSettingsToDefaults.ts) resets open Space through Application, inactive registered Spaces through their own profile/preferred-template helpers and app preferences last; one failure does not prevent other Spaces resetting. Returns failedSpaces, supports retry. It does not remove notes/templates/assets/tags/folders, Space identity/avatar or collection/session/layout customisation. [resetAppPreferences.ts](../../apps/app/src/features/settings/reset-settings/resetAppPreferences.ts) delegates to existing preference modules, not raw storage keys, and removes retired legacy settings. Sidebar width, collection settings and remembered picks remain. Do not assume native Login Item registration resets via this localStorage reset; it is absent from the actual resetAppPreferences implementation. Full exact setting defaults, storage key/owner map and native reset policy still need reconciliation. No new runtime tests or OS changes.


## Phase 7 preference consolidation

The [accepted Phase 7 record](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L229-L243) retains separate named preference modules and their key/default/parser ownership while sharing scalar read/write/reset/subscribe mechanics. Unknown-value fallback, default removal, independent notifications, existing CSS synchronization and raw storage representations are retained. Startup follows the observable persisted value, including failed storage writes, not a shadow local choice. Explicit default can still be stored on selection; reset removes key. Simple setting choices share SettingsChoice and existing Button/Menu/Overlay structure; specialized note-folder/template pickers remain separate. No new cross-window event or multi-window coordination contract. These are accepted ledger decisions; exact helper and consumer verification remains pending.


## Table appearance — owner-approved 2026-12-03

Settings → Editor → Markdown → Table has independent Header row and Header column switches, both default Off (including existing installs and Reset Settings). App-wide stored scalar preferences use the existing localStorage helper and root CSS attribute sync before first paint and on change. They affect live/editable and read-only projections, reorder ghosts and note-card previews. Enabled axes use existing primary foreground and subtle surface tokens (owner refinement `ce6df18f`); the intersection is painted once. Preserve structural Markdown header row, rendered HTML semantics, table geometry, source, interaction/selection/history and content-responsive sizing. Enabled selected headers retain the previous selection-specific surface; disabled headers behave as ordinary cells. No per-table metadata, no new persistence/interaction owner. Existing window preference scope unchanged.

Candidate verification: independent defaults, persistence and reset classification; settings UI and root sync; real projection identity/source/history; stylesheet scope and ghost coordinate markers. Native four-state, light/dark, selection/reorder, embedded/read-only and full app regression pending. Base `19ec67a7`; isolated branch only, no release or promotion until acceptance.

Verification update (2026-12-03): the owner-provided full regression run on `91b5f974fdf4b5a1c78a98c66fbf433b028ece0d` passed all 18,703 tests across 985 files; build succeeded in the supplied command sequence. The four-state table appearance assertion now evaluates the actual document-root selectors in document scope, retaining the fixture-specific exact expected cells. This supersedes the pending automated status above. No separately captured exhaustive native table interaction matrix is claimed here. The owner approved proceeding with integration after manual and automated verification; no release authorised.
