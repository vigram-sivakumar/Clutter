import { describe, expect, it, vi } from 'vitest';

import { buildAssetActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';
import type { Asset } from '@core/vault/models/Asset';
import {
  buildImageAssetMenu,
  buildRemoteImageMenuHandlers,
  buildLocalMediaAssetActionMenu,
  buildAssetMenuHandlers,
} from '@features/notes/commands/buildAssetMenuHandlers';

import { buildAssetItemMenu } from './buildCollectionItemMenu';

const remoteAsset = (url: string, kind: 'image' | 'pdf' = 'image') =>
  ({ id: `remote:${url}`, source: 'remote', kind, name: 'x.png', url, references: [] }) as unknown as Asset;

const actions = () => ({
  onSaveToVault: vi.fn(),
  onOpenInBrowser: vi.fn(),
  onCopyLink: vi.fn(),
  onDownload: vi.fn(),
});

describe('buildAssetItemMenu — a remote image', () => {
  const application = {} as never;

  it('is exactly the image overlay\'s remote menu (same items, order, labels, icons, dividers)', () => {
    const menu = buildAssetItemMenu(application, { remoteImage: actions(), onSetRemoteAsCover: vi.fn() }, remoteAsset('https://a/x.png'))!;

    expect(menu.menu).toEqual(buildAssetActionMenu(buildImageAssetMenu({ remote: true, canSetAsCover: true })));
    expect(menu.menu.map((item) => item.id)).toEqual(expect.arrayContaining(['save-to-vault', 'open-in-browser', 'copy-link', 'download']));
  });

  it('runs each action on the right-clicked asset\'s own URL', () => {
    const remoteImage = actions();
    const onSetRemoteAsCover = vi.fn();
    const menu = buildAssetItemMenu(application, { remoteImage, onSetRemoteAsCover }, remoteAsset('https://a/one.png'))!;

    menu.handlers!['save-to-vault']!();
    menu.handlers!['open-in-browser']!();
    menu.handlers!['copy-link']!();
    menu.handlers!['download']!();
    menu.handlers!['set-as-cover-image']!();

    expect(remoteImage.onSaveToVault).toHaveBeenCalledWith('https://a/one.png');
    expect(remoteImage.onOpenInBrowser).toHaveBeenCalledWith('https://a/one.png');
    expect(remoteImage.onCopyLink).toHaveBeenCalledWith('https://a/one.png');
    expect(remoteImage.onDownload).toHaveBeenCalledWith('https://a/one.png');
    expect(onSetRemoteAsCover).toHaveBeenCalledWith('https://a/one.png');
  });

  it('every listed action has a handler', () => {
    const menu = buildAssetItemMenu(application, { remoteImage: actions(), onSetRemoteAsCover: vi.fn() }, remoteAsset('https://a/x.png'))!;
    for (const item of menu.menu) {
      expect(menu.handlers![item.id], item.id).toBeTypeOf('function');
    }
  });

  it('shares its handlers with the overlay (one implementation)', () => {
    const remoteImage = actions();
    buildRemoteImageMenuHandlers({ url: 'https://a/x.png', actions: remoteImage })['copy-link']!();
    expect(remoteImage.onCopyLink).toHaveBeenCalledWith('https://a/x.png');
  });

  it('has no menu without the actions, or for a remote PDF', () => {
    expect(buildAssetItemMenu(application, {}, remoteAsset('https://a/x.png'))).toBeNull();
    expect(buildAssetItemMenu(application, { remoteImage: actions() }, remoteAsset('https://a/x.pdf', 'pdf'))).toBeNull();
  });
});


describe('buildAssetItemMenu — local file parity', () => {
  const root = { id: 'assets', name: 'Assets', path: '/vault/Assets', parentId: null, metadata: {} };
  const fixture = (kind: 'image' | 'pdf') => {
    const name = kind === 'image' ? 'photo.png' : 'document.pdf';
    const resource = { id: 'r1', kind, name, path: '/vault/Assets/' + name, parentId: root.id };
    const application = {
      vault: { root: '/vault', getResource: vi.fn(() => resource), isResourceEffectivelyArchived: vi.fn(() => false) },
      membershipSelector: { getMoveZoneRoot: () => root, getVisibleChildFolders: () => [],
        isSystemFolder: () => false, isAssetsStorageFolder: () => true, assetMovesMayLeaveAssets: false },
      folderOperations: { create: vi.fn() },
    };
    const asset = { id: resource.id, source: 'local', kind, name, resource, references: [] } as Asset;
    return { application, resource, asset };
  };

  it.each(['image', 'pdf'] as const)('matches the expanded %s menu except for Rename and Reveal in Clutter', kind => {
    const { application, asset, resource } = fixture(kind);
    const actions = { onRenameResource: vi.fn(), onMoveResource: vi.fn(), onDownloadResource: vi.fn(),
      onArchiveResource: vi.fn(), onRevealResourceInFinder: vi.fn(), onRevealResourceInClutter: vi.fn(),
      onCopyResourcePath: vi.fn(), onCopyImage: vi.fn(), onSetLocalAsCover: vi.fn() };
    const menu = buildAssetItemMenu(application as never, actions, asset)!;
    const options = { assetKind: kind, canMove: true, canCopyImage: kind === 'image', canSetAsCover: kind === 'image' };
    const viewer = buildAssetActionMenu(buildLocalMediaAssetActionMenu(actions, options));
    const viewerWithoutReveal = buildAssetActionMenu(buildLocalMediaAssetActionMenu({ ...actions, onRevealResourceInClutter: undefined }, options));
    expect(menu.menu[0]?.id).toBe('rename');
    expect(menu.menu.slice(1).map((item, index) => index === 0 ? { ...item, separatorBefore: false } : item)).toEqual(viewerWithoutReveal);
    expect(viewer.map(item => item.id)).toContain('reveal-in-clutter');
    expect(menu.menu.map(item => item.id)).not.toContain('reveal-in-clutter');
    expect(menu.menu.map(item => item.id)).toContain('reveal-in-finder');
    expect(menu.menu.map(item => item.id)).toContain('download');
    menu.handlers!['download']!();
    expect(actions.onDownloadResource).toHaveBeenCalledWith(resource.id);
    expect(actions.onRevealResourceInClutter).not.toHaveBeenCalled();
    buildAssetMenuHandlers(actions, resource.id)['reveal-in-clutter']!();
    expect(actions.onRevealResourceInClutter).toHaveBeenCalledWith(resource.id);
    if (kind === 'image') {
      menu.handlers!['copy-image']!();
      menu.handlers!['set-as-cover-image']!();
      expect(actions.onCopyImage).toHaveBeenCalledWith('Assets/photo.png');
      expect(actions.onSetLocalAsCover).toHaveBeenCalledWith('Assets/photo.png');
    } else {
      expect(menu.menu.map(item => item.id)).not.toContain('copy-image');
      expect(menu.menu.map(item => item.id)).not.toContain('set-as-cover-image');
    }
  });

  it.each(['image', 'pdf'] as const)('omits Reveal in Clutter for a collection %s even without Rename', kind => {
    const { application, asset } = fixture(kind);
    const menu = buildAssetItemMenu(application as never, {
      onRevealResourceInClutter: vi.fn(), onRevealResourceInFinder: vi.fn(),
    }, asset)!;
    expect(menu.menu.map(item => item.id)).toEqual(['reveal-in-finder']);
  });

  it('does not invent actions when the corresponding operation is unavailable', () => {
    const { application, asset } = fixture('pdf');
    const menu = buildAssetItemMenu(application as never, { onDownloadResource: vi.fn() }, asset)!;
    expect(menu.menu.map(item => item.id)).toEqual(['download']);
  });
});
