import type { Vault } from '@core/vault/models/Vault';
import { resourceContentKey } from './page/resolvers/resolveResourceEmbed';
import type { ImageOverlayImage } from '@features/markdown/editor/codemirror/image/ImageOverlay';

/**
 * The single "which resource overlay is open" state shape, owned by
 * `AppLayout` — the one shared owner for every overlay entry point
 * (Sidebar, Assets, Archive, Markdown image/PDF embeds) instead of the
 * three independent owners this replaced (Sidebar, PageHost,
 * MarkdownEditor). A single discriminated union instead of two independent
 * `useState`s means a click can never leave both overlays' backing state
 * simultaneously non-null.
 *
 * `image` is pre-resolved to an `ImageOverlayImage` at the point the state
 * is set (exactly as every existing ImageOverlay call site already does);
 * `onSetCoverImage`, when present, is supplied only by the Markdown
 * editor's own image-click entry point (`openImageOverlay` in
 * `AppLayout.tsx`) — "set as cover" only makes sense for an image clicked
 * inside the currently-open page's own content, never for a Sidebar/Assets/
 * Archive resource click, which may not even relate to the active page.
 *
 * `pdf` retains only the resource identity; the current Vault projection
 * supplies the resource and observation key to PdfOverlay. A PDF has no `alt`/`copyUrl`-shaped payload the
 * way an image does. `actionsEnabled` is `false` only for an
 * already-archived resource's overlay (`openVaultResourceOverlay(resource,
 * { archived: true })`): unlike `ImageOverlay`, whose More Actions control
 * is self-gated on `image.resourceId` being present, `PdfOverlay`/
 * `PdfViewerMoreActions` always renders its "More actions" button off
 * `resource.id` (never optional) — so this flag is what the archived case
 * needs to omit those actions instead.
 */
export type ResourceOverlayState =
  | {
      readonly kind: 'image';
      readonly fromEmbed?: boolean;
      /** Opened from the asset's own collection; revealing it there is redundant. */
      readonly fromAssetCollection?: boolean;
      readonly image: ImageOverlayImage;
      readonly onSetCoverImage?: (reference: string) => void;
      /**
       * `false` for an image shown without any action on it (opened from an archived note, or from the
       * Archive): the overlay then offers neither the vault-file menu nor the URL menu a resource-less
       * image would otherwise get. Absent means actions are offered, as before.
       */
      readonly actionsEnabled?: boolean;
      /** Narrow, live host grant for non-mutating media access from a locked note. */
      readonly canAccessLockedMedia?: () => boolean;
    }
  | {
      readonly kind: 'pdf';
      readonly fromEmbed?: boolean;
      /** Opened from the asset's own collection; revealing it there is redundant. */
      readonly fromAssetCollection?: boolean;
      readonly resourceId: string;
      readonly actionsEnabled: boolean;
      /** The file is archived (opened from the Archive): its viewer offers Restore and Delete only. */
      readonly archived?: boolean;
      /** A read-only source grants no file actions, including archive actions. */
      readonly viewOnly?: boolean;
      readonly canAccessLockedMedia?: () => boolean;
    }
  | null;

/** Resolve the current PDF from the existing Vault authority, not the
 * opening-time resource object. Never expand an opening-time action grant. */
export function resolveOpenPdf(overlay: ResourceOverlayState, vault: Vault) {
  if (overlay?.kind !== 'pdf') return null;
  const resource = vault.getResource(overlay.resourceId);
  if (!resource || resource.kind !== 'pdf') return null;
  const isArchived = vault.isResourceEffectivelyArchived(resource);
  // Archive actions require an explicit opening-time grant as well as
  // current archive membership. An active viewer becoming archived must
  // not gain Restore/Delete, just as the image projection does not.
  const archived = Boolean(overlay.archived && !overlay.viewOnly && isArchived);
  return { resource, resourceKey: resourceContentKey(vault, resource), archived,
    actionsEnabled: overlay.actionsEnabled && !isArchived && !overlay.viewOnly,
    safeActionsEnabled: !isArchived && !!overlay.viewOnly && (overlay.canAccessLockedMedia?.() ?? false) };
}

/** Keep viewing identity separate from action authority. A read-only image
 * may retain its local identity without exposing a file or remote menu. */
export function resolveOpenImage(overlay: ResourceOverlayState, vault: Vault, resolveUrl: (path: string) => string) {
  if (overlay?.kind !== 'image') return null;
  const { image } = overlay;
  const permitted = overlay.actionsEnabled !== false;
  const safeGrant = !permitted && (overlay.canAccessLockedMedia?.() ?? false);
  if (!image.resourceId) return { image, actionsEnabled: permitted, safeActionsEnabled: safeGrant, coverReference: image.copyUrl ?? image.url };
  const resource = vault.getResource(image.resourceId);
  if (!resource || resource.kind !== 'image') return null;
  const isArchived = vault.isResourceEffectivelyArchived(resource);
  const archiveMenu = Boolean(image.archived && isArchived);
  const actionsEnabled = permitted && !isArchived;
  const safeActionsEnabled = safeGrant && !isArchived;
  const reference = resource.path.slice(vault.root.length + 1);
  return {
    image: { ...image, url: resolveUrl(resource.path), resourceKey: resourceContentKey(vault, resource),
      resourceId: actionsEnabled || safeActionsEnabled || archiveMenu ? resource.id : undefined,
      archived: archiveMenu, copyUrl: reference },
    actionsEnabled,
    safeActionsEnabled,
    coverReference: reference,
  };
}
