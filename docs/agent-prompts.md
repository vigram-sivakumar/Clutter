# Clutter Structured agent prompts

Copy the prompt that fits your task into a new coding chat. Open the **Clutter
Structured task checkout** in that chat so the agent can read the repository.
To resume uncommitted work, open the same checkout that contains it. A fresh
clone only contains commits available from its remote.

The prompts give the agent an entry point. The repo instructions and approved
product contracts carry the project rules. [AGENTS.md](../AGENTS.md) · [Architecture](architecture.md) · [Current checkpoint](foundation/START-HERE.md)

## Start a new task

Replace the final line with your request.

```text
Work with me on Clutter Structured as a senior engineer and solution architect.
This is the block-based Clutter app. It uses a shared React UI, a
ProseMirror/Yjs editor, a TypeScript Core, a SQLite desktop runtime, and a
Tauri desktop host.

Confirm the checkout, branch, HEAD and working-tree status. Read AGENTS.md,
docs/foundation/AGENTS.md, docs/foundation/START-HERE.md, docs/architecture.md
and docs/development.md. Apply the Mandatory architecture rules in
docs/architecture.md to every change. Read WORK_IN_PROGRESS.md if it
exists, along with any product or interaction contract relevant to my task.
Trace the live entry point, the code that owns the behavior and the affected
tests before making a recommendation or change.

Keep one Core command path for UI, CLI and MCP. React owns the surrounding UI
and ProseMirror owns editable document DOM and editor history. Preserve existing
behavior outside my requested change. For interactions, check the installed
library's public APIs first and follow the repo's rules for any gap or conflict.

Follow my requested scope and mode. Keep a review or planning request at that
stage. For implementation, work on the authorized branch, preserve local work,
and run the relevant checks. Update WORK_IN_PROGRESS.md when the repo's handover
rules apply. Report what was implemented, what was verified, and what still
needs a native check. Only commit, push or merge when I have authorized it.

My task: [Describe the outcome and whether you want review, planning or implementation.]
```

## Continue existing work in a new chat

Use this when switching chats during a task or after a checkpoint.

```text
Continue my existing Clutter Structured work from the same task checkout.
Read AGENTS.md, docs/architecture.md, docs/foundation/AGENTS.md and
docs/foundation/START-HERE.md. Apply the Mandatory architecture rules in
docs/architecture.md, including when reusing code from Markdown main. Read
WORK_IN_PROGRESS.md first for the task state and reconcile it with the actual
Git branch, HEAD, uncommitted files, source,
approved decisions and recorded checks.

Give me a short recap of the objective, current branch and commit, local work,
verified results, blockers and exact next action. If the checkout or ledger is
missing, identify what you can recover from Git and the durable docs. Say what
evidence is still missing before making claims about the handoff.

Resume the last authorized action within its original scope and follow any new
direction I give in this chat. If the work was paused for a design decision or
my next instruction, keep that pause. Carry forward accepted results at their
recorded scope. Keep native observations separate from automated tests and
build results. Update the existing ledger as the work progresses.
```

## Add this for frontend work

Append this block to either prompt when working on the familiar Clutter UI.

```text
For this task, focus on the shared frontend in packages/ui. The visual target
is the familiar Clutter UI on main, around the Structured block editor. Review
main from its separate checkout for the actual layout, components, tokens,
CSS and keyboard behavior. Use it as a read-only reference.

Structured's architecture and approved contracts govern this task. Before
porting UI from main, start with the component files and their styles. Review
and preserve the approved visual and interaction details while adapting
dependencies to Structured's shared components, command path, and editor lifecycle. Main's architecture and
agent instructions govern its own implementation.

Follow the Required repository structure section in root AGENTS.md for
file placement, naming, and the shared UI and feature boundaries.

Bring over the pieces needed for the current UI slice and connect them to the
Structured workspace and its commands. Keep the new Core, ProseMirror/Yjs
editor and persistence path in place. Use the existing editor host and surface
lifecycle when replacing the development shell. Preserve pane identity, focus,
scroll, save and recovery behavior as you change the markup around the editor.
Legacy Vault, CodeMirror and Markdown controllers belong to the old app.

For reviews, tell me what can be reused as-is, what needs wiring and which
behavior differs between the branches. For implementation, verify the live
screen and the emitted CSS and assets. Report which keyboard and visual checks
still need a manual macOS run. Wait for my direction before starting another
UI slice.
```

## Where to recover context

- For the active branch, use `WORK_IN_PROGRESS.md` and check it against Git.
- For approved UX, use the [product contracts](foundation/product-contracts.md),
  [Stage 3 UX](foundation/rebuild/stage3-ux.md) and the
  [table interaction contract](foundation/table-interaction-contract.md).
- For test and launch commands, use [development.md](development.md).
- For checkpoint updates and merge preparation, use the
  [task ledger lifecycle](foundation/AGENTS.md#task-ledger-and-ai-handover).
