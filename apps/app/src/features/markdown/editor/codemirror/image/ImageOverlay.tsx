import { useCallback, useState } from 'react';
import { useProgressiveImage } from '@shared/image/useProgressiveImage';
import { unsplashDisplayMaxWidth, unsplashInitialDisplayUrl, unsplashDisplayUpgradeUrl } from '@core/integrations/unsplash/unsplashAttribution';
import { mediaResourceRequestUrl } from '@shared/helpers/mediaResourceRequestUrl';

import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { Overlay } from '@components/overlay/Overlay';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';

import { ImageOverlayMoreActions } from './ImageOverlayMoreActions';
import type { RemoteImageActions } from '@features/notes/commands/buildAssetMenuHandlers';

import './ImageOverlay.css';

export interface ImageOverlayImage {
  readonly url: string;
  readonly alt: string;
  /** Accepted local resource observation identity; not a transport URL. */
  readonly resourceKey?: string;
  /**
   * Present only when this image resolved to a local `VaultResource` (see
   * `MarkdownEditor.tsx`'s own `onImageClickRef`/`resolveImageResource`) —
   * `undefined` for anything else (an external URL, most commonly), which
   * is exactly what gates the More Actions control below: no resource, no
   * button, never an empty/disabled one.
   */
  readonly resourceId?: string;
  /** The file is archived (opened from the Archive): its menu is Download, Restore and Delete. */
  readonly archived?: boolean;
  /**
   * The vault-relative path, for a Resource embed only (mirrors
   * `ImageWidget.ts`'s own `copyUrl` field exactly) — carried through so
   * "Set as cover image" can use the same `copyUrl ?? url` rule the inline
   * `ImageOptionsMenu`'s identical action already uses
   * (`MarkdownEditor.tsx`'s `handleSetCoverImage`), rather than a second
   * rule for the same decision.
   */
  readonly copyUrl?: string;
}

export interface ImageOverlayProps {
  readonly image: ImageOverlayImage | null;
  readonly safeOnly?: boolean;
  readonly onClose: () => void;
  /**
   * Forwarded straight through to `ImageOverlayMoreActions` — see
   * `MarkdownEditorProps`'s own matching props for the full doc comment on
   * why these are plain callbacks rather than a `ResourceOperations`/
   * `Vault` import here.
   */
  readonly onArchiveResource?: (resourceId: string) => void;
  readonly onRevealResourceInFinder?: (resourceId: string) => void;
  readonly onRevealResourceInClutter?: (resourceId: string) => void;
  readonly onCopyResourcePath?: (
    resourceId: string,
    format: LocationPathFormat
  ) => void;
  /** Same shape/reasoning as onRevealResourceInFinder above — see downloadResource.ts. */
  readonly onDownloadResource?: (resourceId: string) => void;
  readonly onCopyImage?: () => void;
  readonly onRestoreResource?: (resourceId: string) => void;
  readonly onDeleteResource?: (resourceId: string) => void;
  readonly resourceMoveDestinations?: PickerListItem[];
  readonly onMoveResource?: (
    resourceId: string,
    destinationFolderId: string | null
  ) => void;
  readonly onCreateFolder?: (name: string) => Promise<string>;
  /**
   * "Set as cover image" — capability-gated exactly like `MarkdownEditor`'s
   * own `onSetCoverImage` (absent omits the item entirely). Zero-arg: the
   * caller (`MarkdownEditor.tsx`'s `handleSetCoverImageFromOverlay`)
   * already has `image.copyUrl ?? image.url` in hand by the time this is
   * wired up, the same way `handleSetCoverImage` does for the inline
   * `ImageOptionsMenu`'s identical item — this stays a plain trigger, not a
   * second place that decides which URL to use.
   */
  readonly onSetCoverImage?: () => void;
  /**
   * What the More actions menu does for an image that has no vault file behind
   * it (a remote asset, an external URL): Save to vault, Open in browser, Copy
   * link, Download. Its presence is what gives such an image a menu at all;
   * absent, a resource-less image shows none, as before.
   */
  readonly remoteImageActions?: RemoteImageActions;
}

/**
 * The lightbox opened by clicking a rendered Markdown image (`ImageWidget`,
 * via `imageLivePreview.ts`'s injected click callback — see
 * `MarkdownEditor.tsx`'s own wiring). Deliberately built directly on the
 * project's existing `Overlay` primitive (`components/overlay/Overlay.tsx`)
 * rather than a new overlay system: close-on-Escape, close-on-backdrop-
 * click, centered positioning, and focus restore are all already provided
 * by `Overlay` itself (`useEscape`/`useOverlayFocus`/
 * `useOverlayCenteredPosition`) and reused completely unmodified here —
 * this file adds nothing beyond an image-sized `className` for `Overlay`'s
 * already-unopinionated `.overlay__content` box.
 *
 * `Dialog` (the project's other existing `Overlay` wrapper) was
 * deliberately **not** reused: its fixed `dialog--small/medium/large`
 * widths (240/320/420px, `Dialog.css`) are sized for form/menu-shaped
 * content, not a full-size image lightbox — using `Overlay` directly, with
 * this component's own sizing class, is the smaller and more correct
 * extension than forcing an image into a width class built for something
 * else.
 *
 * Always mounted (even while closed): `Overlay` itself returns `null`
 * when `open` is false, so there's nothing to gate here — matches how
 * `Dialog`/`Confirmation` consumers already use `Overlay` elsewhere.
 *
 * More Actions uses Overlay's viewportControls slot: a fixed viewport-sized
 * container inside the untransformed surface, outside the animated image
 * content. It stays top-right regardless of image geometry, participates
 * in modal focus containment, and stacks beneath subsequent overlays.
 * A local resource or a supplied remote capability exposes the same actions.
 */
export function ImageOverlay({
  image,
  safeOnly,
  onClose,
  onArchiveResource,
  onRevealResourceInFinder,
  onRevealResourceInClutter,
  onCopyResourcePath,
  onDownloadResource,
  onCopyImage,
  onRestoreResource,
  onDeleteResource,
  resourceMoveDestinations,
  onMoveResource,
  onCreateFolder,
  onSetCoverImage,
  remoteImageActions,
}: ImageOverlayProps) {
  return (
    <Overlay
      position="centered"
      scrim="strong"
      open={image !== null}
      onClose={onClose}
      backdrop="tinted"
      className="image-overlay"
      modal
      aria-label={image?.alt || 'Image viewer'}
      viewportControls={image && (image.resourceId || remoteImageActions) ? (
        <div className="image-overlay__controls-viewport">
          {image.resourceId ? (
            <ImageOverlayMoreActions
              key={image.resourceId}
              resourceId={image.resourceId}
              safeOnly={safeOnly}
              onArchiveResource={onArchiveResource}
              onRevealResourceInFinder={onRevealResourceInFinder}
              onRevealResourceInClutter={onRevealResourceInClutter}
              onCopyResourcePath={onCopyResourcePath}
              onDownloadResource={onDownloadResource}
              onCopyImage={onCopyImage}
              archived={image.archived}
              onRestoreResource={onRestoreResource}
              onDeleteResource={onDeleteResource}
              resourceMoveDestinations={resourceMoveDestinations}
              onMoveResource={onMoveResource}
              onCreateFolder={onCreateFolder}
              onSetCoverImage={onSetCoverImage}
            />
          ) : remoteImageActions ? (
            <ImageOverlayMoreActions
              remote={{ url: image.url, actions: remoteImageActions }}
              safeOnly={safeOnly}
              onCopyImage={onCopyImage}
              onSetCoverImage={onSetCoverImage}
            />
          ) : null}
        </div>
      ) : null}
    >
      {image && <ImageOverlayPicture key={JSON.stringify([image.url, image.resourceKey])} image={image} />}
    </Overlay>
  );
}

/** The viewer alone owns fitted geometry; the shared presentation hook
 * owns candidate selection, retention, decode and settlement. */
function ImageOverlayPicture({ image }: { readonly image: ImageOverlayImage }) {
  const source = mediaResourceRequestUrl(image.url, image.resourceKey);
  const initialSrc = image.resourceId ? source : unsplashInitialDisplayUrl(source);
  const progressive = initialSrc !== source;
  const [geometry, setGeometry] = useState<{ ratio: number; maxWidth: number } | null>(null);
  const selectUpgrade = useCallback((visible: HTMLImageElement, current: string) =>
    unsplashDisplayUpgradeUrl(source, current, {
      naturalWidth: visible.naturalWidth,
      naturalHeight: visible.naturalHeight,
      width: visible.clientWidth,
      height: visible.clientHeight,
      pixelRatio: window.devicePixelRatio || 1,
    }), [source]);
  const { presentation, visibleRef } = useProgressiveImage({
    scope: source, initialSrc, enabled: progressive,
    qualitySource: progressive ? source : undefined, variantWidth: unsplashDisplayMaxWidth, selectUpgrade,
  });
  const images = [
    ...(presentation.retainedImage ? [presentation.retainedImage] : []),
    ...(!presentation.retainedImage || presentation.status !== 'failed'
      ? [{ src: presentation.src, key: presentation.imageKey! }] : []),
  ];
  const style = geometry ? {
    width: `min(90vw, ${geometry.maxWidth}px, max(0px, calc((100vh - 104px) * ${geometry.ratio})))`,
    aspectRatio: String(geometry.ratio),
  } : undefined;
  return (
    <div className="image-overlay__frame" data-progressive-frame={geometry ? true : undefined} style={style}>
      {images.map(candidate => {
        const current = candidate.key === presentation.imageKey;
        const pending = current && !!presentation.retainedImage;
        return (
          <img
            key={candidate.key}
            ref={pending ? undefined : visibleRef}
            src={candidate.src}
            alt={pending ? '' : image.alt}
            aria-hidden={pending || undefined}
            className="image-overlay__img"
            data-quality-pending={pending || undefined}
            onLoad={current ? event => {
              const element = event.currentTarget;
              // Fit the viewer once from the first image's aspect ratio and
              // canonical limit. Do not size it again on quality promotion.
              if (progressive && !geometry && !pending && element.naturalWidth > 0 && element.naturalHeight > 0) {
                const canonicalWidth = unsplashDisplayMaxWidth(source) ?? element.naturalWidth;
                setGeometry({
                  ratio: element.naturalWidth / element.naturalHeight,
                  maxWidth: element.naturalWidth < (unsplashDisplayMaxWidth(element.src) ?? canonicalWidth)
                    ? element.naturalWidth : canonicalWidth,
                });
              }
              presentation.onLoad(element);
            } : undefined}
            onError={current ? presentation.onError : undefined}
          />
        );
      })}
    </div>
  );
}
