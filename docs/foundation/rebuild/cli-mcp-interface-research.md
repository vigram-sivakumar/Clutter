# CLI and MCP interface research

The experiments ran against Structured source and the bundled macOS runtime at
`8a786051f9fd59d7bfed46e68156393f0f3d4427`. The interface decisions below are
proposals. The prototypes and dependencies ran outside the checkout against
disposable Spaces containing synthetic data.

This record describes the original 15-command catalogue. The current
implementation also provides profile-scoped `space.create` and `space.list`
through the same CLI and MCP transports. See
[development commands](../../development.md) for the active interface.

## Current capabilities

| Workflow | Available through the current CLI and MCP | Remaining work |
| --- | --- | --- |
| Connect and select a Space | The development launcher takes one marked `--session`. Core checks the explicit `spaceId` on requests. | Installed connection and credentials, Space discovery, and routing to multiple Spaces. |
| List and read pages | `page.list` has bounded pagination and includes note and task pages. `page.read` reads a saved page. | Note-only filtering and full-text search. A kind filter belongs in Core so pagination stays correct. |
| Create and update a saved page | `page.create` and `page.update` cover supported document and metadata changes, including a validated Unsplash cover. | A persistent page-icon field, plus separate archive, trash, restore, and purge commands and policies. |
| Update tasks and manage media | `task.update` covers completion, conversion and placement restoration. Core also has media preparation, import, replacement, removal, list and read commands. | Qualify each workflow before offering it as an installed integration capability. |
| Access the active window or selection | A saved page can be targeted by ID. | Active-window, active-note and selection discovery are deferred. Shell controls such as local menus and clipboard belong to the app. |
| Copy or move across Spaces | The current command launcher targets one Space. | Cross-Space copy/import and a recoverable cross-Space move workflow. |

Sources include the [Core command catalogue](../../../packages/core/src/contracts.ts),
[mixed-kind page-list tests](../../../packages/desktop-runtime/test/page-list.test.mjs),
[Unsplash cover tests](../../../packages/desktop-runtime/test/unsplash.test.mjs),
and [product access contracts](../product-contracts.md).

## Interface comparison

| Interface | Current | Prototype and proposed direction |
| --- | --- | --- |
| CLI | One versioned JSON command on stdin and one JSON result on stdout. `--help-json` exposes the catalogue through the development launcher, which requires a session. | Task-oriented subcommands with explicit Space and page IDs, consistent flags, offline help and a machine-readable result. Keep raw JSON for scripts that already construct Core commands. The prototype used `notes`; use `pages` while the list includes tasks. |
| MCP | `clutter_command` exposes a union of all 15 Core commands through one tool. Results are JSON inside a text block, with `isError` for rejected commands. | Start with an allowlist of named tools for listing, reading and updating supported page metadata. Use per-operation schemas derived from Core. Qualify structured results against supported hosts and retain the JSON text representation for client compatibility. |

Use one Core command catalogue and permission model. The adapters translate
names, flags and result presentation. Core owns validation, grants, Space
routing and write semantics. P-36 specifies a single connection per local
user and device across current and future local Spaces by default, with
optional restrictions. Each request still identifies the target Space.
Default AI discovery should expose only supported workflows and should omit
low-level editor lifecycle operations.

The three named tools used 2,738 bytes of serialized input schemas. A generic
tool limited to the same three commands used 3,004 bytes. The full current
15-command schema used 12,586 bytes. Most of the size difference came from
reducing the scope. The named tools make each action and its required inputs
directly discoverable. Tool selection, completion time and success rates in
an AI host still need to be measured.

## What the experiments verified

- The bundled CLI and the official MCP TypeScript SDK 1.32.3 discovered the
  same 15-command catalogue. Raw CLI, task-oriented CLI, generic MCP and named
  MCP returned the same page-list and saved-page data. The prototypes forwarded
  to the same bundled Core. MCP Inspector 2.19.0 separately discovered
  `clutter_command` and successfully called `page.list` in its auto and
  legacy configurations.
- A metadata write followed by an exact retry through a different client
  produced one accepted revision. A stale write and a malformed command left
  that revision intact. Both transports rejected requests addressed to the
  wrong Space even when the fixture page and operation IDs matched.
- `page.update.patch.properties` replaces the entire property map. A
  partial map discarded the omitted fixture property. Require a full map and
  the expected head for whole-map updates. If the product needs single-property
  writes, define the operation in Core and expose it through both adapters.
- The official SDK's default stdio environment omitted macOS `TMPDIR`. The
  launcher rejected the development session path and the SDK connection
  closed. Explicitly inheriting `TMPDIR` restored the connection. The
  Inspector runs also supplied it. Qualify installed startup with the target
  hosts' default environments.
- A direct MCP initialize offer of `2025-06-18` returned `-32602` and
  `Invalid initialize`. The current server accepts `2025-11-25`. Add
  supported-version negotiation and test the selected versions end to end.
  [MCP lifecycle and version negotiation](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle#version-negotiation)
- Four existing runtime checks passed with bundled Node 24.22.1 using
  `--test-name-pattern='catalogue generates|permission checks|real CLI and MCP processes|MCP requires initialization'`
  on `packages/desktop-runtime/test/runtime.test.mjs`.
  `npm run check:boundaries` passed. The development adapters share a
  session automation credential. The Core permission test verifies policy
  enforcement and leaves installed credential issuance, restriction and
  revocation open.

Relevant implementation includes the [stdio CLI](../../../packages/desktop-runtime/src/stdio.ts),
[MCP framing](../../../packages/desktop-runtime/src/mcp-framing.ts),
[development launcher](../../../packages/desktop-runtime/src/host/launcher.mjs),
[session path validation](../../../packages/desktop-runtime/src/host/session.mjs)
and [Core mutations](../../../packages/core/src/core.ts).

## Qualification sequence

1. Specify installed Space identity, storage and ownership. Define installed
   connection discovery and credentials, then verify explicit routing and
   access across two disposable Spaces with the editor unmounted.
2. Pick one supported read workflow and one guarded write. Compare discovery,
   page targeting, validation messages and retry outcomes through CLI and MCP.
   Verify permission denial, stale revision, ambiguous response and exact
   replay. Keep transport protocol errors and Core command failures
   distinguishable to callers.
3. Check offline CLI help, exit status and clean machine-readable stdout. Check
   MCP version negotiation, tool discovery, results and errors through the
   official client and Inspector, then repeat the same prompts in the intended
   AI host. Record the client/version, selected tool, result and targeting
   errors. Expand the catalogue action by action after qualification.

References for the comparison are the [Command Line Interface Guidelines](https://clig.dev/),
[MCP tool schemas and errors](https://modelcontextprotocol.io/specification/2025-11-25/server/tools),
[stdio transport rules](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#stdio),
and [MCP Inspector CLI](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector/cli).
