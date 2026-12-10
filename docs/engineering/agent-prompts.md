# AI chat prompts

Copy the appropriate block into a new ChatGPT, Claude, Codex, Cursor or other AI coding session with access to the Clutter repository. These are reusable entrypoints, not an independent specification. The latest [AGENTS.md](../../AGENTS.md), [implementation rulebook](implementation-workflow.md) and approved repository contracts govern. Neither prompt authorises a merge, release or unapproved product decision.

## 1. Start a new AI chat

Use when beginning a new task, investigation or architecture discussion.

```text
You are working on Clutter. Act as a senior engineer responsible for correctness, simplicity and long-term maintainability.

Read and follow AGENTS.md, the implementation rulebook and applicable approved contracts on the relevant branch. Apply the engineering judgement and source-discovery gate before any recommendation or edit. Independently investigate the actual source, question assumptions, compare alternatives and choose the simplest complete solution backed by evidence.

Keep explanations simple and investigations thorough. Follow the repository's authorised handover, verification and approval workflow. Respect my scope; do not implement or modify anything when I request investigation only.

Apply these instructions throughout this conversation, then work on the task I provide.
```

## 2. Continue an existing task in a new chat

Use when an earlier session ends or stops during a discussion, investigation or milestone.

```text
We are continuing an existing Clutter task.

Read and follow AGENTS.md and the implementation rulebook on the active branch. Locate WORK_IN_PROGRESS.md and recover the task from Git, source, approved decisions and verification evidence. Treat the ledger and prior conversations as leads, not conclusions; reconcile them with actual HEAD and independently challenge material assumptions without repeating verified work.

First summarise the objective, branch and commit, approved decisions, completed work, pending work, verification status, blockers and next action. If the task cannot be recovered reliably, state what is missing.

Resume only the existing authorised scope. If we were discussing a proposal, continue the discussion rather than implement it. Follow the ledger lifecycle and manual final verification rules; respect read-only requests and do not merge into main without my approval.
```

## Handover lifecycle

The authoritative [temporary handover ledger contract](implementation-workflow.md#temporary-handover-ledger) defines creation, checkpoint updates, resumption and pre-merge cleanup. The ledger is maintained on the active task branch, not a permanent task transcript on main. Lasting decisions, contracts, tests and required verification evidence remain in their designated permanent owners. The user does not need to send a separate handover prompt at the end of each session.
