import type { Application } from '@core/application/Application';
import type { SnapshotResolvers } from '@features/collection/snapshots/SnapshotRenderSurface';
import type { SnapshotSource } from '@features/collection/snapshots/SnapshotSource';
import { prepareSnapshot } from '@features/collection/snapshots/prepareSnapshot';
import { readLocalSnapshotMedia } from '@features/collection/snapshots/snapshotMedia';
import { stageNativeSnapshotMedia } from '@features/collection/snapshots/nativeSnapshotMedia';
import { readSnapshotBuildIdentity, readSnapshotEnvironment, subscribeSnapshotEnvironment } from '@features/collection/snapshots/snapshotEnvironment';
import { createEffectiveSnapshotSource } from './snapshotEffectiveSource';
import { createWikiLinkResolver } from './resolveWikiLink';
import { createPageEmbedResolver } from './resolvePageEmbed';
import { createEmbedImageResolver } from './resolveEmbedImage';
import { createEmbedPdfResolver } from './resolveEmbedPdf';
import { createImageSrcResolver } from './resolveImageSrc';
import { createTagResolver } from './resolveTag';

/** Composition only: use the same resolution factories as PageHost. No
 * duplicate source store, parser, watch or navigation activation. The
 * Space owner must attach/detach this source with the snapshot service.
 */
export function createSpaceSnapshotSource(application: Application): SnapshotSource {
  const { vault, effectivePageState: effective } = application;
  const tagDisplayStyle = () => application.spaceProfile?.tagDisplayStyle ?? 'original';
  const resourceUrl = (path: string) => application.resolveResourceImageUrl(path);
  const shared = {
    resolveEmbedImage: () => createEmbedImageResolver(vault, resourceUrl),
    resolveEmbedPdf: () => createEmbedPdfResolver(vault, resourceUrl),
    resolveImageSrc: () => createImageSrcResolver(vault, resourceUrl),
    resolveDate: () => () => ({ activate: () => {} }),
  };
  function resolvers(live: boolean): SnapshotResolvers {
    return {
      ...shared,
      resolveWikiLink: () => createWikiLinkResolver(vault, application.pageOperations,
        application.folderOperations, live ? effective : undefined, {
          activation: 'none',
          createMissing: false,
          membershipSelector: application.membershipSelector,
          resolveResourceUrl: resourceUrl,
          resolveIconImage: reference => application.resolveIconImageForDisplay(reference),
        }),
      resolvePageEmbed: () => createPageEmbedResolver(vault, live ? effective : undefined, reference => application.resolveIconImageForDisplay(reference)),
      resolveTag: () => createTagResolver(application.navigation, live ? effective : vault, { tagDisplayStyle: tagDisplayStyle() }),
    };
  }
  const live = resolvers(true);
  const durable = resolvers(false);
  let resourceVersion = 0;
  const source = createEffectiveSnapshotSource(effective, vault, (root, signal) => prepareSnapshot(root, signal, {
    effective: live, durable,
    readEnvironment: () => ({ ...readSnapshotEnvironment(), tagDisplayStyle: tagDisplayStyle() }),
    readBuild: readSnapshotBuildIdentity,
    isPageDurable: id => {
      const installed = vault.getPage(id);
      const body = effective.getBodySnapshot(id);
      return !!installed && !!body && installed.source.markdown === body.markdown;
    },
    resourceVersion: () => resourceVersion,
    readMedia: readLocalSnapshotMedia,
    stageMedia: stageNativeSnapshotMedia,
  }));
  return {
    ...source,
    subscribe(listener) {
      const stopEffective = source.subscribe(listener);
      const stopAppearance = subscribeSnapshotEnvironment(listener);
      let style = tagDisplayStyle();
      const stopTagStyle = application.spaceProfileStore.subscribe(() => {
        const next = tagDisplayStyle();
        if (next === style) return;
        style = next;
        listener();
      });
      // Only existing accepted resource transitions, not filesystem events.
      // The extra notification follows the resource epoch update even if
      // EffectivePageState already notified for the same Vault event.
      const stopResources = vault.subscribe(event => {
        if (event.type.startsWith('resource-')) {
          resourceVersion++;
          listener();
        }
      });
      return () => { stopResources(); stopTagStyle(); stopAppearance(); stopEffective(); };
    },
  };
}
