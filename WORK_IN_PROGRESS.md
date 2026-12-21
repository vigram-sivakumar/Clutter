# Markdown UI branch integration

Base main: 4d79d98f6. Owner requests integration/push/deletion of four Markdown
branches, with no regression execution. Self-review only; native acceptance
and the full gate are waived for this requested integration, not reported passed.

Source review found collection-sort-summary 7a0389a2a, spinner changes
688992e11/aa6c336a7 and menu-submenu-escape fe8caf7f2 already represented
in main. Their replay has no source delta. Cover batch publication e8a5dce8a
is superseded by main 06007769a (individual thumbnail decode publication);
retain that newer behaviour, thumbnail URL selection and updated tests.
Preserve current sort summary, submenu identities and relocated documentation.

Remaining delta: picker-focus-handoff 282dd85ab. Existing OverlayBackContext
owns back registration; picker content opts in, standalone icon pickers become
modal, menu-launched icon/cover pickers return on Escape. Failed-cover Change
starts directly at the picker and still closes rather than returning to a menu.
Retained cover placement remains intact. Regression changes retained, not run.

Next: preserve decisions in keyboard interaction contract, remove this temporary
file, review final diff, fast-forward/push main, delete the four remote branches
and this temporary local integration branch. Do not delete unrelated branches.
