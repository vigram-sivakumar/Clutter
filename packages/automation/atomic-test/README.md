# Atomic-save real-app tests (ADR-063)

Test-only. These drive a **separate build of Clutter** that cannot see the developer's real Spaces:

- its own executable name (`clutter-atomictest`): WebKit keys its storage (localStorage, so the Space registry) by the
  executable name of an unbundled binary, and a throw-away `HOME` alone does **not** isolate it (a first attempt showed
  the developer's real registry);
- its own identifier (`com.clutter.atomictest`): app data and the persisted filesystem scope live under it, inside the
  throw-away `HOME`;
- its own build output, frontend build and dev-server port, so a running `tauri dev` is never touched;
- disposable Spaces only, under `$CLUTTER_FAKE_HOME/Documents`.

`assertIsolatedProfile` (`isolation.ts`) is the enforced precondition: every spec calls it first and it **throws before
anything is written** if the profile is not provably the isolated one.

```
./atomic-test/build-isolated-app.sh <scratch-dir> [native-writer: true|false]   # frontend + binary, into <scratch-dir> (atomic saves are the only writer; `false` builds without the native writer to prove the app then refuses to open a Space)
./atomic-test/run.sh <scratch-dir> [spec-glob]        # serves it on :15421, throw-away HOME, cleans up
```

## Acceptance evidence

Run with Node supporting `path.matchesGlob` (the programme's Node 24 environment).
The default run expects all 12 non-matrix specs (18 tests). The isolated matrix
cell is separate. The crash chain must run together, in its existing order.
A subset is only evidence for that subset.

Each run retains a new `atomic-evidence.*` directory under the supplied
scratch directory with raw WDIO output and structured test/worker events.
Every expected test must report a unique passing result and every worker
must complete. A non-zero runner status is accepted only for the intentional
kill worker, with its explicit kill marker and all three crash/recovery
specs passing. If WDIO cannot report even the kill test's passing result,
the run fails closed: review the retained log, do not infer success.
Inspect raw crash teardown output before accepting this exception; the
structured events do not classify the precise teardown error. No console
checkmark count is an acceptance gate.
