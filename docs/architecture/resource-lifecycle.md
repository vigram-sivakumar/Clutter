# Resource, folder and note lifecycle

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Ownership boundaries

- PageOperations and FolderOperations own their aggregates' business policy; ResourceOperations translates supported image/PDF actions and reports abandoned/refused outcomes. The Gate and MoveService own durable structural mutation and path computation.
- Archive is a Space-local move and its state follows physical location; permanent deletion uses the operating-system Trash, never a hard-delete fallback. Retain actual provenance and restore conflict behaviour. A resource uses its own archive provenance rather than note frontmatter.
- Binary ingress is not a second text writer. Existing media import and provider-owned duplicate naming paths must use actual admitted footprints, no-clobber writes and known-path reconciliation. Folder Duplicate is not a supported capability.
- References are maintained only through existing guarded application policy on confirmed identity relocation; do not invent redirects, change storage identity or expand ADR-084's resource scope.

## Current source evidence

[ResourceOperations](../../apps/app/src/core/application/resource/ResourceOperations.ts) exposes rename/archive/restore/delete/move for supported resources and asset-move feedback. Its comments distinguish automatic resource collision suffixing from explicit Note/Folder rename collision rejection. [MediaImports](../../apps/app/src/core/application/asset/MediaImports.ts) owns four import workflows (local, pasted, cover, remote) under Application's admitted lifecycle. This is evidence of the current owner, not new authorization. Confirm the exact asset move policy, library membership, resource identity, reserved destination, binary failure and reference semantics against ADR-028/029/038/039/040/049/072/079/083/084.

## Existing authoritative material and cutover

Full existing domain/resource and facade sections are preserved in [domain model](domain-model.md) and [application](application.md); the durable ordering and external observation contracts remain in [persistence](persistence.md) and [sync](sync.md). Review [media ownership plan](../media-ownership-and-reference-plan.md), [ADR-079](../adr/079-assets-library-catalog-contract.md), [ADR-083](../adr/083-overlapping-path-operation-admission.md) and [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md). Complete exact relocation, archive/restore, delete, move-zone and import consumer/test reconciliation before treating this summary as authoritative. Do not alter runtime, storage schema, supported resource types or accepted UX during migration.
