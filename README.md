# Clutter Structured

Clean structured-document rebuild of Clutter. One shared React UI, ProseMirror/Yjs
editor, portable TypeScript Core, SQLite and immutable media, with a Tauri desktop
host. The CM6/Markdown product, compact Markdown renderer, old vault/persistence
pipeline and their compatibility controllers are removed from this branch.

Start with [development](docs/development.md), [architecture](docs/architecture.md)
and the [current checkpoint](docs/foundation/START-HERE.md).

```bash
npm ci --ignore-scripts
npm run desktop
```

The native runner currently targets macOS ARM64 with the existing Rust1.90.0/Xcode
pins. It prepares its own pinned Node runtime. No historical experiment cache is
required. `npm run desktop` watches frontend changes and reuses its development
Space on later runs. Ctrl+C or Ctrl+X requests guarded shutdown.
`npm run desktop:reopen` reopens the last fixed bundle for packaged checks. This is a
synthetic-content development entry, not a data-bearing release. Tests need
Node24.24.0; the native bootstrap itself supports developer Node24.11.

The current app shows the themed workspace, sample sidebars, shared resource
menus, and any restored block editor. Sample actions are local to the window.
Creation, navigation and recovery controls remain available to integration
tests while their replacement UI is built. Core and editor capabilities
include context history, shared peer updates, saved navigation and protected
close. See the [checkpoint](docs/foundation/START-HERE.md) for scoped completion
and pending native and release checks.
