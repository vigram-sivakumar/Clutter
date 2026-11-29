# Clutter — mandatory instructions for all AI agents

These instructions apply across this repository, including ChatGPT, Codex, Claude, Cursor, Copilot and any other coding agent. They are standing project rules, not optional guidance. More specific instructions may add constraints but must not weaken the regression gate.

## Before any implementation

Read [docs/implementation-rules.md](docs/implementation-rules.md) in full, especially [§7: mandatory architecture and regression gate](docs/implementation-rules.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents). Also read [ARCHITECTURE_RULES.md](ARCHITECTURE_RULES.md), the relevant sections of [docs/architecture-specification.md](docs/architecture-specification.md), [docs/architecture-compliance-checklist.md](docs/architecture-compliance-checklist.md), and [CLAUDE.md](CLAUDE.md) for existing permanent project constraints (they apply regardless of agent name).

For Markdown editor work, read [docs/editor-architecture-decisions.md](docs/editor-architecture-decisions.md); for tables, also read [docs/table-rewrite-progress.md](docs/table-rewrite-progress.md) and verify its historical baseline against the current branch.

## Non-negotiable workflow

1. Identify the root cause and record the baseline.
2. Check the owning subsystem, architecture contracts, interaction dependencies and existing behaviour. State what will not change.
3. Resolve the shared root cause in the existing owner, inventory all affected consumers and migrate them together; add regression coverage. Do not spot-fix individual consumers while leaving the same defective architecture in place.
4. Review the diff, run type checking and all affected subsystem/dependent integration tests for each internal step. Group related steps into bounded verification batches under §7. Run the full app suite (`npm run test:run`) at the required batch, high-risk and promotion/release gates; editor/table runtime work still requires the complete editor/native contract.
5. Verify actual native WebKit/Tauri behaviour when layout, focus, pointer, keyboard, clipboard, IME or selection rendering is affected.
6. Only after all required checks pass, commit/push the verified milestone and report actual evidence and commit hash. Internal testing-branch checkpoints are not accepted milestones; retain the complete test suite and never defer a known failing check.

A failed or unavailable check is a blocker. Do not commit or push an unverified runtime candidate to shared development or main, falsely report a pass, skip tests, weaken tests, or bypass verification. If local execution is unavailable, the owner-approved isolated `testing/<task>` branch exception in §7 allows publishing an explicitly unverified candidate for local/CI validation. Report its SHA and missing checks; do not promote it until all required checks pass and the owner approves. The same rule applies to CSS and small fixes. Documentation-only changes require a reviewed, consistent diff but not unrelated runtime tests.

Do not start new table enhancements until the stability checkpoint required by §7 is verified. Preserve the existing architecture rather than adding a new engine or selection owner. Follow the owner's branch and release instructions; merging to main requires the owner's approval.
