# CLI and MCP interface research

The experiments ran against Structured source and the bundled macOS runtime at
`8a786051f9fd59d7bfed46e68156393f0f3d4427`. The interface decisions below are
proposals. The prototypes and dependencies ran outside the checkout against
disposable Spaces containing synthetic data.

This record describes the original 15-command catalogue. The current
implementation also provides `space.create`, `space.list`, `space.update`
(avatar changes), `space.avatar.read`, `space.rename`, and `space.delete`
through the same CLI and MCP transports. Permanent Space deletion requires
the current display name as `confirmationName` and purges scoped content and
unshared files. It replaces the earlier retained-removal prototype. Profile commands use the shared ProfileSpaces Core service.
Content commands route by explicit Space ID within the shared profile.
The installed connection and command follow-up is implemented in the local
worktree as described below. Visible-window Space switching still needs a command interface. See
[development commands](../../development.md) for the active interface.

## Runtime requalification — 26 December 2026

Exact source `508c869c9ab51c82fdc18540e739cc2c9c079b53` passed the
[branch runtime job](https://github.com/vigram-sivakumar/Clutter/actions/runs/51957195633/job/160642091742)
on a clean Linux runner with pinned Node24.24.0. Fresh locked installation,
typecheck and package boundaries passed, followed by one uninterrupted
`npm test -- --test-concurrency=3`: **551 passed, zero failed/cancelled/skipped**.
All 60 cases previously blocked by local Mac sandbox listener permissions
were matched by exact name to passing hosted entries. These include installed
CLI/named MCP shared ownership, permission/revocation, exact replay, media,
sorting, placement, lifecycle and emitted-app peer/close integration.
This establishes those automated client/runtime cases. Storybook, real-browser
accessibility/geometry and native presentation were excluded by user direction;
actual target AI-host usability and broader shipping qualification are separate.
The earlier experiments and capability matrix below remain their historical
research snapshot; current command details are in development.md and Core.

## Capabilities at the original checkpoint

| Workflow | Available through the current CLI and MCP | Remaining work |
| --- | --- | --- |
| Connect and select a Space | Installed launcher discovers the shared profile connection and starts or attaches to its owner. Direct Space commands and the terminal session use the same Core operations. Local access can be enabled, revoked or restricted to reads. Explicit `--session` remains for development. | Graphical command installation, individual integration restrictions and switching an explicitly targeted visible window. |
| List and read pages | `page.list` has bounded pagination and includes note and task pages. `page.read` reads a saved page. | Note-only filtering and full-text search. A kind filter belongs in Core so pagination stays correct. |
| Create and update a saved page | `page.create` and `page.update` cover supported document and metadata changes, including a validated Unsplash cover. | A persistent page-icon field, plus separate archive, trash, restore, and purge commands and policies. |
| Update tasks and manage media | `task.update` covers completion, conversion and placement restoration. Core also has media preparation, import, replacement, removal, list and read commands. | Qualify each workflow before offering it as an installed integration capability. |
| Access the active window or selection | A saved page can be targeted by ID. | Active-window, active-note and selection discovery are deferred. Shell controls such as local menus and clipboard belong to the app. |
| Copy or move across Spaces | Each content command targets one explicit Space in the shared profile. | Cross-Space copy/import and a recoverable cross-Space move workflow. |

Sources include the [Core command catalogue](../../../packages/core/src/contracts.ts),
[mixed-kind page-list tests](../../../packages/desktop-runtime/test/page-list.test.mjs),
[Unsplash cover tests](../../../packages/desktop-runtime/test/unsplash.test.mjs),
and [product access contracts](../product-contracts.md).

## Interface comparison

| Interface | Current | Prototype and proposed direction |
| --- | --- | --- |
| CLI | Direct `spaces` commands, page list/read, offline help, readable/JSON output and a persistent terminal session. Raw Core JSON remains available on stdin and through `command`. Installed connection uses the same profile as the app. | Extend the friendly interface as each additional Core workflow is implemented. Use `pages` while the list includes task pages. |
| MCP | Six named Space tools derive input schemas from Core. `clutter_command` preserves raw catalogue access. Official SDK handles negotiation and bounded stdio. Results include JSON text, structured content and `isError`. | Expand named tools alongside qualified content capabilities and test actual supported AI hosts. |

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
  `Invalid initialize`. That was the original server's strict-version behavior.
  The follow-up below replaces it with the official SDK's negotiation and
  verifies `2025-06-18` and `2025-11-25` end to end.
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

## User-facing CLI comparison — 2026-12-18

This follow-up reviews official documentation and the CLI Guidelines. It does
not establish a usability ranking or report hands-on trials of these CLIs.
The Clutter experience and syntax below were proposed here and subsequently
approved for the implemented follow-up. Graphical command installation,
visible-window commands and conversational AI remain future scope.

| Reference | Documented experience | Application to Clutter |
| --- | --- | --- |
| [Claude Code CLI](https://code.claude.com/docs/en/cli-reference) and [interactive mode](https://code.claude.com/docs/en/interactive-mode) | Bare `claude` starts a persistent interactive session. A separate print mode runs once and exits. Interactive input supports completion and history. | Bare `clutter` in a terminal could start a persistent command session, with the selected Space visible in the prompt. Direct commands remain available outside it. |
| [GitHub issue creation](https://cli.github.com/manual/gh_issue_create) | `gh issue create` guides users through missing information. Flags supply the same inputs directly. | One operation should support guided input and complete arguments, through the same command definition. |
| [GitHub output](https://cli.github.com/manual/gh_help_formatting) and [repository deletion](https://cli.github.com/manual/gh_repo_delete) | Human-readable output is the default, with JSON available on supported commands. Explicit repository deletion supports a confirmation-bypass flag. | Offer readable output and stable JSON. Preserve Clutter's stronger existing Core requirement for the current Space name when deleting. |
| [uv help](https://docs.astral.sh/uv/getting-started/help/) | `--help` gives concise command help. `uv help <command>` provides expanded help. | Make help available at every command level, without starting the database owner or requiring a connection. |
| [VS Code macOS setup](https://code.visualstudio.com/docs/setup/mac) | An action inside the desktop app makes `code` available in the terminal. | Offer an explicit command-line installation action, then let installed users run `clutter` from any folder. Its UI placement remains undecided. |

### Accepted interaction contract

Use the same resource/action grammar in direct commands and a persistent
session. The session resolves its selected Space into an explicit ID before
calling Core. It must not implicitly change any desktop window's selection.
A visible-window switch needs an explicit window target and its existing
navigation guard. Duplicate Space names need a choice or an ID, rather than
silently picking the first match. Scripts should use stable IDs.

Implemented persistent session

```text
$ clutter
clutter> spaces list
clutter> spaces use "Work"
clutter[Work]> pages list
clutter[Work]> help
clutter[Work]> exit
```

Implemented direct equivalents and guarded scripted deletion

```sh
clutter spaces list
clutter pages list --space SPACE_ID --json
clutter spaces delete SPACE_ID --confirm-name "Work" --no-input
```

Start a session only in an interactive terminal. With no command in a pipe,
retain the existing raw Core JSON transport. Empty or malformed input fails.
`--no-input` must never prompt, and
missing required inputs should produce an actionable error. Human output can
use tables and concise progress. JSON stdout must contain only the documented
result, with diagnostics on stderr and meaningful exit statuses. Interactive
deletion asks for the exact current name and sends it as `confirmationName`.
The noninteractive equivalent supplies that name explicitly and retains Core
validation. These choices follow the [CLI Guidelines](https://clig.dev/).

### Challenges and delivery order

- A persistent terminal interface adds completion, history, cancellation and
  terminal compatibility work. Ship direct commands and installed connection
  discovery first, then build the session over those same command definitions.
  Inspect maintained parser and prompt libraries before choosing an implementation.
- Borrowing Claude's session interaction does not supply conversational AI.
  Natural-language interpretation would require a separate product/provider
  decision. Existing AI clients should use MCP's structured tool interface.
- The original bundle emitted `bin/clutter` but required a marked `--session`.
  The follow-up adds persistent installed profile discovery and private local
  access controls. `cli install` explicitly creates a wrapper without changing
  shell profiles. Its graphical installation action remains pending.
- Keep one Core catalogue and writer. Parser, session and MCP adapters translate
  inputs and presentation. They must preserve Core validation, permissions,
  operation identity and retry semantics. A terminal session is not another
  database owner, and MCP must not depend on driving its prompts.
- First qualify Space list/create/rename/delete in direct form, including
  invalid or ambiguous targets, exact-name confirmation, noninteractive failure,
  retry outcomes and updates in multiple windows. Then qualify the same actions
  inside a persistent session, including external deletion of its selected Space.
  Show that loss of context explicitly and require a new choice before further
  Space-scoped work. Continue MCP protocol qualification independently.

Source review for this follow-up traced
[packaging](../../../apps/desktop/pack.mjs), the
[launcher](../../../packages/desktop-runtime/src/host/launcher.mjs), and the
[CLI/MCP adapter](../../../packages/desktop-runtime/src/stdio.ts). The comparison
itself was documentation-only; the later user-authorized implementation changes
these owners and adds the [human adapter](../../../packages/desktop-runtime/src/cli.mjs).

### Implementation and qualification follow-up

Commander 15.1.0 owns parsing/help, shell-quote 1.12.0 owns terminal tokenization,
Node readline owns editing/history/completion, and official MCP SDK 1.32.3 owns
stdio and protocol negotiation. Schemas and data rules retain their Core owner.
No database migration was needed for these adapters. Local credentials live
beside the profile, and runtime validates their current token on every request.
Revocation does not cancel commands already admitted by Core.

Disposable-profile integration covers offline discovery, concurrent app-closed
startup, named MCP and CLI Space operations, avatar upload/read, exact replay,
ambiguous names, missing confirmation, wrong names, revocation, read-only
permissions, command installation, canonical private paths, foreign endpoint
refusal and idle bundle handover. The native startup composition restores its
primary window identity and selects a Space created through CLI. Physical
multi-window deletion acceptance and actual AI-host interaction remain distinct
from the automated SDK/native startup evidence. Windows distribution, a GUI
installation action, per-integration identities and release security/durability
qualification remain open. See [active usage](../../development.md#cli-and-mcp-space-commands).

The final worktree qualification passed all 303 tests under pinned Node 24.22.1,
plus typecheck, package boundaries and whitespace checks. The signed macOS build
compiled and passed signature verification. A final-bundle smoke check matched
all compiled input hashes to source, negotiated protocol `2025-06-18`, listed
six named Space tools plus the generic tool, created a synthetic Space through
MCP and read it through CLI, then exited the MCP server cleanly. PTY interaction
and native frontend startup were exercised separately with disposable profiles.
These are local worktree and macOS checks, without a release-distribution claim.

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
