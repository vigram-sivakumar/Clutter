import { describe, expect, it } from 'vitest';
import type { Vault } from '@core/vault/models/Vault';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { resolveOpenImage, resolveOpenPdf, type ResourceOverlayState } from './resourceOverlay';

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
    expect(resolveOpenPdf(intent, vault)?.archived).toBe(false);
    expect(resolveOpenPdf({ ...intent, archived: true, actionsEnabled: false }, vault)?.archived).toBe(true);
    archived = false;
    expect(resolveOpenPdf({ ...intent, actionsEnabled: false }, vault)?.actionsEnabled).toBe(false);
    resource = undefined;
    expect(resolveOpenPdf(intent, vault)).toBeNull();
  });
});


describe('open image projection', () => {
  it('refreshes local identity, path and cover reference without expanding action permissions', () => {
    let resource: VaultResource | undefined = { id: 'r', path: '/vault/a.png', name: 'a.png', parentId: null, kind: 'image' };
    let revision = 0;
    let archived = false;
    const vault = { root: '/vault', getResource: () => resource, getResourceContentRevision: () => revision,
      isResourceEffectivelyArchived: () => archived } as unknown as Vault;
    const resolveUrl = (path: string) => 'app://' + path;
    const intent: ResourceOverlayState = { kind: 'image', image: { url: 'old', alt: 'caption', resourceId: 'r' } };
    const first = resolveOpenImage(intent, vault, resolveUrl)!;
    expect(first.image.alt).toBe('caption');
    resource = { ...resource!, path: '/vault/b.png' };
    revision++;
    const changed = resolveOpenImage(intent, vault, resolveUrl)!;
    expect(changed.image.url).toBe('app:///vault/b.png');
    expect(changed.image.resourceKey).not.toBe(first.image.resourceKey);
    expect(changed.coverReference).toBe('b.png');
    const readOnly = resolveOpenImage({ ...intent, actionsEnabled: false }, vault, resolveUrl)!;
    expect(readOnly.image.resourceKey).toBe(changed.image.resourceKey);
    expect(readOnly.image.resourceId).toBeUndefined();
    expect(readOnly.actionsEnabled).toBe(false);
    archived = true;
    expect(resolveOpenImage(intent, vault, resolveUrl)?.image.resourceId).toBeUndefined();
    const archiveIntent: ResourceOverlayState = { ...intent, image: { ...intent.image, archived: true }, actionsEnabled: false };
    expect(resolveOpenImage(archiveIntent, vault, resolveUrl)?.image.resourceId).toBe('r');
    expect(resolveOpenImage(archiveIntent, vault, resolveUrl)?.actionsEnabled).toBe(false);
    resource = undefined;
    expect(resolveOpenImage(intent, vault, resolveUrl)).toBeNull();
  });

  it('leaves remote images untouched', () => {
    const image = { url: 'https://example.test/image.png', alt: 'remote' };
    const vault = {} as Vault;
    expect(resolveOpenImage({ kind: 'image', image }, vault, () => { throw new Error('unexpected local resolution'); })?.image).toBe(image);
  });
});

describe('PDF view-only intent', () => {
  it('does not treat a read-only source as archive permission', () => {
    const resource: VaultResource = { id: 'r', path: '/vault/a.pdf', name: 'a.pdf', parentId: null, kind: 'pdf' };
    const vault = { getResource: () => resource, getResourceContentRevision: () => 0,
      isResourceEffectivelyArchived: () => true } as unknown as Vault;
    const result = resolveOpenPdf({ kind: 'pdf', resourceId: 'r', actionsEnabled: false, viewOnly: true }, vault);
    expect(result?.archived).toBe(false);
    expect(result?.actionsEnabled).toBe(false);
  });
});

describe('locked-note viewer access', () => {
  it.each(['image', 'pdf'] as const)('keeps %s access separate from mutation and archive grants', kind => {
    const resource: VaultResource = { id: 'r', path: '/vault/a.' + (kind === 'pdf' ? 'pdf' : 'png'), name: 'a', parentId: null, kind };
    let allowed = true;
    let archived = false;
    const vault = { root: '/vault', getResource: () => resource, getResourceContentRevision: () => 0,
      isResourceEffectivelyArchived: () => archived } as unknown as Vault;
    const canAccessLockedMedia = () => allowed;
    const project = () => kind === 'pdf'
      ? resolveOpenPdf({ kind: 'pdf', resourceId: 'r', actionsEnabled: false, viewOnly: true, canAccessLockedMedia }, vault)
      : resolveOpenImage({ kind: 'image', image: { url: 'app:///vault/a.png', alt: 'a', resourceId: 'r' },
          actionsEnabled: false, canAccessLockedMedia }, vault, path => 'app://' + path);
    expect(project()).toMatchObject({ actionsEnabled: false, safeActionsEnabled: true });
    allowed = false;
    expect(project()).toMatchObject({ actionsEnabled: false, safeActionsEnabled: false });
    allowed = true;
    archived = true;
    expect(project()).toMatchObject({ actionsEnabled: false, safeActionsEnabled: false });
  });
  it('does not grant remote access without the locked-note capability', () => {
    const image = { url: 'https://example.test/a.png', alt: 'a' };
    const vault = {} as Vault;
    const resolve = () => '';
    expect(resolveOpenImage({ kind: 'image', image, actionsEnabled: false }, vault, resolve)?.safeActionsEnabled).toBe(false);
    expect(resolveOpenImage({ kind: 'image', image, actionsEnabled: false, canAccessLockedMedia: () => true }, vault, resolve)?.safeActionsEnabled).toBe(true);
  });
});
