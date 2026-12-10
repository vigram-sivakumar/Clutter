import { describe, expect, it } from 'vitest';
import type { Vault } from '@core/vault/models/Vault';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { resolveOpenPdf, type ResourceOverlayState } from './resourceOverlay';

describe('open PDF projection', () => {
  it('reads current resource and observation without expanding actions', () => {
    let resource: VaultResource | undefined = { id: 'r', path: '/vault/a.pdf', name: 'a.pdf', parentId: null, kind: 'pdf' };
    let revision = 0;
    let archived = false;
    const vault = {
      getResource: () => resource,
      getResourceContentRevision: () => revision,
      isResourceEffectivelyArchived: () => archived,
    } as unknown as Vault;
    const intent: ResourceOverlayState = { kind: 'pdf', resourceId: 'r', actionsEnabled: true };
    const initial = resolveOpenPdf(intent, vault)!;
    expect(initial.actionsEnabled).toBe(true);
    resource = { ...resource!, path: '/vault/b.pdf' };
    revision++;
    const changed = resolveOpenPdf(intent, vault)!;
    expect(changed.resource.path).toBe('/vault/b.pdf');
    expect(changed.resourceKey).not.toBe(initial.resourceKey);
    archived = true;
    expect(resolveOpenPdf(intent, vault)?.actionsEnabled).toBe(false);
    archived = false;
    expect(resolveOpenPdf({ ...intent, actionsEnabled: false }, vault)?.actionsEnabled).toBe(false);
    resource = undefined;
    expect(resolveOpenPdf(intent, vault)).toBeNull();
  });
});
