import type { SystemIcon } from '@shared/icon';

/**
 * The injected WikiLink resolution contract — concrete and WikiLink-
 * specific, not a generic semantic-token descriptor. That generalization
 * is deferred to the §11 stop-gate review, once a real second kind exists
 * to prove or correct the shape against.
 *
 * `resolve`, `displayLabel`, and `activate` are bundled into one injected
 * call rather than three the editor composes itself. This is a pragmatic
 * simplification for this one concrete kind: the display-label precedence
 * chain (explicit reference label > filename, per
 * docs/decisions/editor-decision-log.md) is computed entirely on the
 * app-layer side of this boundary, where `Vault`/`EffectivePageState`
 * access actually lives — the editor never sees a path resolve to
 * anything beyond this one result object, and never computes a display
 * label or a click behavior itself.
 *
 * `icon`/`emoji` (2026-09, "WikiLink identity icon") exist only on
 * `'resolved'` — a resolved WikiLink names a real page, whose own
 * identity icon/emoji this mirrors exactly (`icon`/`emoji` are the same
 * pair `PageEmbedResolution`'s own `'resolved'` variant carries, computed
 * by the exact same shared `resolvePageIdentityIcon()` — see that
 * module's own doc comment); `unresolved`/`ambiguous` reference no real
 * page to have one, so this stays purely a rendering concern: never
 * written into the Markdown (still just `[[Note]]`, `WikiLinkWidget.ts`'s
 * own `toDOM` doc comment), and never shown once the raw syntax is
 * revealed (the widget's own DOM disappears entirely on engage — see
 * `wikiLinkLivePreview.ts`'s own doc comment).
 */
export type WikiLinkResolution =
  | {
      readonly status: 'resolved';
      /**
       * The target page's id. Opaque to the editor — it only carries it to
       * the host (the hover preview loads the page by it, not by searching
       * for the path again). A link names its target by path or alias, never
       * by id, so this is whatever that path/alias resolved to *now*.
       */
      readonly pageId: string;
      readonly displayLabel: string;
      readonly activate: () => void;
      readonly icon: 'note' | 'calendarNote' | 'calendarDot' | 'template';
      readonly emoji: string | null;
      /** Indexed custom image identity, already resolved by the host. */
      readonly iconUrl?: string;
      readonly previewUrl?: undefined;
    }
  /**
   * A link that names a folder (`[[Projects/]]`) or an asset file (`[[Assets/hero.png]]`) rather than a
   * note. Resolved like a note — same status, so it is styled and activated the same way — but it has no
   * page: `targetId` is the folder's or the asset's own id, and `activate` opens it through the host's
   * existing folder navigation / image-and-PDF preview.
   */
  | {
      readonly status: 'resolved';
      /** Absent: this link names no note (so code reading a note's `pageId` off any resolution stays valid). */
      readonly pageId?: undefined;
      readonly targetKind: 'folder' | 'image' | 'pdf';
      readonly targetId: string;
      readonly displayLabel: string;
      readonly activate: () => void;
      /**
       * The target's icon, by registry name: a folder's own (a reserved folder's system-location icon, else
       * the generic folder), an image's or a PDF's — drawn by the host through the one shared icon registry.
       */
      readonly icon: SystemIcon;
      /** A folder's own emoji, shown in place of `icon` (never for a reserved folder or an asset). */
      readonly emoji: string | null;
      /** Indexed custom image identity, already resolved by the host. */
      readonly iconUrl?: string;
      /** An image link's loadable picture URL, drawn in place of `icon` (never for a folder or a PDF). */
      readonly previewUrl?: string;
    }
  | { readonly status: 'unresolved'; readonly displayLabel: string; readonly activate: () => void }
  | { readonly status: 'ambiguous'; readonly displayLabel: string; readonly activate: () => void };

/**
 * Injected by the feature/app layer — the editor never imports `Vault`,
 * `VaultQuery`, `EffectivePageState`, or `PageOperations` itself
 * (docs/decisions/editor-decision-log.md, "Editor/persistence boundary").
 * `localAlias` is `null` when the reference has no `|alias` segment; the
 * resolver, not the editor, decides what to display in that case.
 */
export type ResolveWikiLink = (path: string, localAlias: string | null) => WikiLinkResolution;

/**
 * Used when no resolver is injected, or defensively if one is but the
 * caller still needs a value — the raw path is the only sensible fallback
 * label, and there is nothing meaningful to activate. Shared by every
 * WikiLink-specific consumer of the generic semantic-token mechanisms
 * (decorations, mouse handlers, keymap) so this fallback exists in exactly
 * one place.
 */
export function fallbackWikiLinkResolution(path: string, alias: string | null = null): WikiLinkResolution {
  return { status: 'unresolved', displayLabel: alias?.trim() || path, activate: () => {} };
}
