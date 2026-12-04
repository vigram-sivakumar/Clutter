# Clutter support

Support guidance for Clutter for macOS. The published contact page is [Contact Clutter](https://clutter-privacy.pages.dev/contact/); see [privacy-release.md](./privacy-release.md).

## Get help

Write to [support.clutter@gmail.com](mailto:support.clutter@gmail.com). Include:

- what you were doing and what you expected;
- what happened instead, and any message Clutter showed;
- your Mac model, macOS version and Clutter version (Clutter menu, About Clutter);
- whether the Space is on your Mac's internal disk or an external drive, or inside a cloud-synced folder.

Please don't send your notes unless asked. If a problem involves a note, describe it, or send a small example that doesn't contain anything private.

## Common questions

**Where are my notes?** In the folder of each Space, as plain Markdown files, plus a hidden `.clutter` folder for Clutter's own data. Choose a Space in Settings to see its folder.

**Clutter says it can't open a Space.** The folder may have moved, been deleted or been disconnected (for example an external drive), or macOS may no longer allow Clutter to open it. Open Settings, choose the Space, and choose its new location, or add the folder again.

**Clutter says it can't save safely to a location.** Clutter saves notes safely only on volumes formatted as APFS (the default for a Mac's internal disk). Clutter refuses to open a Space on an unsupported volume, including some external drives and network shares. Move the Space to an APFS volume.

**I lost unsaved text after a crash.** Clutter keeps recovery copies of unsaved text and offers them the next time it opens. If recovery is offered, review it before discarding it. Keep independent backups of your Space.

**I deleted a note by mistake.** Open Archive: archived notes can be restored. Choosing Delete Permanently moves the item to the macOS Trash. Check the Trash in Finder before emptying it; if it is no longer there, check Time Machine or another backup.

**Cover photos don't load.** The Unsplash picker needs an internet connection and can pause when many photos have been requested in a short time; try again in a moment. A cover that points to a web address needs that website to be reachable.

**What does Clutter send over the internet?** See the [privacy policy](./privacy-policy.md).
