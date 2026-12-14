import { useFileDropTarget, type FileDropOptions } from '@components/drag-ghost/useFileDropTarget';
import type { PropertiesControl } from './header/propertiesControl';
import type { CoverApplyResult } from './header/PageHeaderMoreActionsMenu';
import { PageDivider, type DividerVariant } from './PageDivider';
import { shouldShowHeaderSeparator, useHeaderSeparatorMode, useHeaderSeparatorStyle } from './headerSeparator';
import type { PageHeaderControlsProps } from './header/PageHeaderControls';
import type { CoverCredit } from '@core/vault/models/PageMetadata';
import { useShortcutHandler } from '@app/shortcuts/ShortcutsProvider';
import { useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { EditableTextHandle } from '@components/editable-text/EditableText.types';
import type { SystemIcon } from '@shared/icon';
import { IdentityImageContext } from '@shared/icon/IdentityImageContext';
import { hasVisibleThumbnail, useThumbnailLoadState } from '@shared/thumbnail';
import { useToast } from '@components/toast/ToastProvider';
import type { CoverLayout } from '@core/vault/models/PageMetadata';
import './Page.css';
import { usePageScrollClearance } from './usePageScrollClearance';
import { PageCover } from './cover/Page.Cover';
import { useCoverSuppressed } from './CoverSuppressedContext';
import { PageBanner, type PageBannerConfig } from './PageBanner';
import { PageTopBar } from './topbar/Page.TopBar';
import { PageTitleSection } from './header/Page.TitleSection';
import { PageTitle } from './header/Page.Title';
import { PageDescription } from './header/Page.Description';

/** What Page lends its body so ArrowUp at the body's top can continue into the description/title. */
export interface PageFocusHandle {
  /** Moves focus to the nearest editable region above the body; false if there is none. */
  focusAboveBody(clientX: number): boolean;
  /** Neutral continuation when a transient property section disappears. */
  focusTitleSection?(): void;
}

type PageProps = {
  /** Optional whole-page OS file drop capability, supplied by Assets collections. */
  fileDrop?: FileDropOptions;
  title: string;
  description?: string;
  titleEditable?: boolean;
  titlePlaceholder?: string;
  /** Whether the description is editable at all — see PageTitle's titleEditable, same convention. Undefined/false for any page type with no "Add description" entry point wired (a reserved folder, a filtered view). */
  descriptionEditable?: boolean;
  descriptionPlaceholder?: string;
  /**
   * Transient "the user asked to see the description editor" flag —
   * PageHost's own per-id UI state (never persisted; see
   * PageOperations/FolderOperations, which own the persisted value).
   * Renders an empty, editable description even while `description` is
   * still empty — without this, an empty description never mounts at all
   * (see the `showDescription` derivation below), so "Add a description"
   * would have nothing to focus.
   */
  showDescriptionEditor?: boolean;
  /** See PageDescription.onCommit — the discrete entry point for a still-unpersisted draft's description (no debounced channel exists before the draft is promoted). */
  onDescriptionCommit?(description: string): void;
  /** See PageDescription.onEdit — the continuous-commit entry point for a channel-backed description (persisted Note/Daily Note, folder). */
  onDescriptionEdit?(description: string): void;
  /** See PageDescription.onFlush — the non-escaped-blur-flush entry point for a channel-backed description. */
  onDescriptionFlush?(): void;
  /** See PageDescription.onCancel — the Escape entry point for a channel-backed description, reverting its pending value. */
  onDescriptionCancel?(): void;
  /**
   * Fired by the title-section "More actions" menu's "Description" item —
   * opens the description editor (PageHost's own transient per-id state,
   * above). Description is deliberately a title-section/page-property
   * control only, alongside Emoji and Cover image, never a topbar action
   * (final UX decision — see buildTopBarActions.tsx, which has no
   * description wiring at all). Same "omit once set" convention as
   * Emoji/Cover image: only offered while `description` is empty (see
   * `hasDescription` forwarded to PageTitleSection below) — once a
   * description exists, it's directly editable in place and the item
   * disappears, becoming available again the moment the description is
   * cleared back to empty.
   */
  onEditDescription?(): void;
  breadcrumbs?: ReactNode;
  menu?: ReactNode;
  actions?: ReactNode;
  /** Visible notice, if any. Page alone owns placement and cover geometry. */
  banner?: PageBannerConfig;
  /**
   * Trailing slot beside the page title itself (PageTitleSection's own
   * `actions` prop) — distinct from `actions` above, which reaches
   * PageTopBar instead. Generic capability; only collection pages
   * currently supply anything here (the List/Table view menu).
   */
  titleActions?: ReactNode;
  /** Forwarded to PageTitleSection's `headerControls` — extra controls in the row above the title (a Daily Note's calendar button). */
  headerControls?: PageHeaderControlsProps['extraControls'];
  /**
   * Forwarded to PageTitleSection's own `tabs` slot — a tab strip below the title and description; while it is
   * set, the title actions (`titleActions`) sit on the tabs row instead of beside the title. Only the Tasks
   * page currently supplies one.
   */
  tabs?: ReactNode;
  /** Forwarded to PageTitleSection's own `emoji`/`icon`/`showMoreActions` — see that component's doc comment for the three page-header-controls configurations (user-owned, system-reserved, Daily Notes). PageHost decides which applies per page type; Page itself just forwards whatever it's given. */
  emoji?: string;
  iconImage?: string;
  icon?: SystemIcon;
  showMoreActions?: boolean;
  /** Forwarded to PageTitleSection's own More-actions menu — see PageHeaderControls' doc comments. Presence gates the Emoji/Cover image menu items (undefined omits the corresponding item entirely, e.g. an archived page gets none). */
  onSelectEmoji?(emoji: string): void;
  onUploadIcon?(path: string): void;
  onRemoveEmoji?(): void;
  onSetCoverImage?(url: string, credit?: CoverCredit | null): CoverApplyResult;
  onSetCoverImageFromUpload?(sourcePath: string): CoverApplyResult;
  /**
   * Slot rendered in the document flow directly below the title/description
   * header and directly above `body` — the page's Properties. Owns no
   * presentation here; whatever the caller supplies renders as-is.
   */
  properties?: ReactNode;
  /**
   * Whether this page applies the Header separator preferences (visibility and style). Only note pages — regular notes and
   * daily notes, saved or draft — pass it: `Page` also lays out folders, collections, tasks, tags, assets and the rest, which
   * never show the separator whatever the preferences say.
   */
  appliesHeaderSeparator?: boolean;
  /**
   * The look of the rule between the header and the body, overriding the `Header separator style` preference (which is what
   * every page uses when this is omitted). Appearance only: whether the rule shows is the `Header separator` preference and
   * the Properties section (`headerSeparator.ts`).
   */
  dividerVariant?: DividerVariant;
  /** Forwarded to the More-actions Properties control — see PropertiesControl. */
  propertiesControl?: PropertiesControl;
  body?: ReactNode;
  /**
   * Rendered inside `.page__document` after the scrolling `.page__content`, so it can be anchored to the
   * document's bottom without scrolling with the content. Owns no presentation here.
   */
  bodyOverlay?: ReactNode;
  coverImage?: string;
  coverPending?: boolean;
  /** The Unsplash credit for `coverImage` (ADR-054), drawn on the cover. */
  coverCredit?: CoverCredit | null;
  /** Forwarded to PageCover's "Remove" menu action AND to the More-actions "Cover image" picker's own removal — both clear the same underlying cover, see Page.Cover.tsx's own doc comment for the collapse-then-remove sequencing. */
  onRemoveCoverImage?(): void;
  /**
   * Forwarded to PageCover's `hidden` prop — the persisted `coverHidden`
   * metadata, not local state (see Page.Cover.tsx's own doc comment) —
   * and to PageTitleSection, which uses it to swap the More-actions
   * "Cover image" item for "Show cover image" once a cover is hidden.
   */
  coverHidden?: boolean;
  /** Forwarded to PageCover's "Hide" menu action. */
  onHideCoverImage?(): void;
  /** Forwarded to PageCover's "Save to vault" menu item — supplied only for a remote cover. */
  onSaveCoverImageToVault?(): void;
  /** Forwarded to PageCover's "Download" menu item. */
  onDownloadCoverImage?(): void;
  /** Forwarded to PageCover's "Copy image" menu item. */
  onCopyCoverImage?(): void;
  /** Forwarded to PageCover's "Copy URL" menu item. */
  onCopyCoverImageAddress?(): void;
  /** The cover is a file in the vault (not a URL): PageCover gives its image no right-click menu. */
  coverImageIsLocal?: boolean;
  /** Forwarded to PageTitleSection's More-actions "Show cover image" item — reveals an existing hidden cover without opening the picker. */
  onShowCoverImage?(): void;
  /**
   * Where the cover renders relative to the title — 'side' (default) or
   * 'above'. Drives PageCover's placement in the DOM: 'side' keeps it a
   * sibling of `.page__document` (the original, unchanged layout — see
   * Page.Cover.css's base `.page__cover` rules); 'above' mounts it
   * *inside* `.page__content`, immediately before `.page__header`, so it
   * scrolls with the title/body instead of participating in `.page`'s
   * outer row layout (see Page.Cover.css's `.page__content > .page__cover`
   * override, keyed off this DOM position rather than a layout class).
   * Layout switching itself is never animated — a structural/positional
   * change, not a visibility change — kept deliberately separate from the
   * Side layout's Hide/Show collapse transition, which 'above' never uses.
   */
  coverLayout?: CoverLayout;
  /** Forwarded to PageCover's "Layout" menu action. */
  onSetCoverLayout?(layout: CoverLayout): void;
  /**
   * The saved (not preview) focal position for each `coverLayout` value —
   * see PageMetadata.coverPositionAbove/coverPositionSide. Forwarded to
   * PageCover so re-entering repositioning mode starts from the currently
   * saved position for whichever layout is active, never a hardcoded 50.
   */
  coverPositionAbove?: number;
  coverPositionSide?: number;
  /**
   * Forwarded to PageCover's "Save Position" action — the one point a drag
   * preview becomes persisted metadata. Presence gates the "Reposition"
   * menu item the same way onSetCoverLayout gates "Position", so it's never
   * a dead control (rule 12) before a real handler exists.
   */
  onSaveCoverPosition?(layout: CoverLayout, position: number): void;
  /**
   * React key for `<PageCover>` (not for `Page` itself — same convention
   * as `titleKey` above), keyed by the active resource's own id (a page's
   * `activePageId`, a folder's `id`). This is what keeps the Hide/Show
   * collapse transition (Page.Cover.css's `[data-hidden]` rule) from
   * playing on navigation: switching to a different resource gives
   * PageCover a different key, so React mounts a fresh instance rather
   * than changing `hidden` on the one that was already showing the
   * previous resource's cover — and a fresh mount always paints its
   * `hidden` state directly, since CSS transitions never animate an
   * element's first paint. Only a `hidden` change on an instance that
   * stays mounted (an actual Hide/Show click on the note that's already
   * open) ever animates. See Page.Cover.tsx's own `hidden` doc comment.
   */
  coverKey?: string;
  /** `false` keeps the cover displayed but removes its menu button (an archived page). Default `true`. */
  coverEditable?: boolean;
  /**
   * A handle onto whatever's rendered in `body`, so title's Enter can
   * advance focus into it — Page doesn't need to know what body actually
   * is (MarkdownEditor today, a future page type's own editing surface
   * later), only that it can be focused.
   */
  bodyFocusRef?: RefObject<{
    focus(): void;
    focusAtNewLineAtStart(): void;
    focusAtPoint?(clientX: number, clientY: number): void;
    focusAtTop?(clientX: number): void;
  } | null>;
  /**
   * Populated by Page with the one thing a body needs from the title/description sequence: leaving
   * the body upward. The body (rendered by the caller) calls it from its own ArrowUp handling.
   */
  pageFocusRef?: RefObject<PageFocusHandle | null>;
  /**
   * Fired when a changed title commits (see PageTitle.onCommit). Supplied
   * by the draft branch and the folder branch (FolderOperations.rename(),
   * ADR-024) — both discrete-commit consumers. A persisted Note supplies
   * onTitleEdit/onTitleFlush instead (below), not this.
   */
  onTitleCommit?(title: string): void | boolean;
  /** See PageTitle.onEdit — the continuous-commit entry point for a channel-backed title (persisted Note, folder). */
  onTitleEdit?(title: string): void;
  /** See PageTitle.onFlush — the non-escaped-blur-flush entry point for a channel-backed title. */
  onTitleFlush?(): void;
  /** See PageTitle.onCancel — the Escape entry point for a channel-backed title, reverting its pending value. */
  onTitleCancel?(): void;
  /**
   * Forwarded to PageTopBar's history buttons — the Workspace-owned
   * navigation-history state and NavigationRouter.back()/forward() handlers
   * of ADR-027, which PageHost resolves and passes down. Optional so
   * Page's own tests and any caller that doesn't care about history state
   * shouldn't be forced to supply them.
   */
  canNavigateBack?: boolean;
  canNavigateForward?: boolean;
  onNavigateBack?(): void;
  onNavigateForward?(): void;
  /**
   * React key for the title's EditableText, not for Page itself — PageHost
   * used to key the whole <Page> by activePageId so a fresh PageTitle
   * remounts per page (EditableText's autoFocus is deliberately mount-once,
   * per the commit that introduced this: "without it, navigating between
   * two persisted pages ... would silently stop the autofocus-on-missing-
   * title behavior from re-firing"). Scoping the key to just PageTitle
   * keeps that autofocus behavior without remounting the rest of Page on
   * every navigation.
   */
  titleKey?: string;
  /**
   * React key for the description's EditableText, not for Page itself —
   * same "remount so mount-once autoFocus re-fires" reasoning as titleKey,
   * scoped separately so switching pages/opening the title editor never
   * interacts with the description's own remount.
   */
  descriptionKey?: string;
  /** Actual navigation destination identity; unrelated to collection preference keys. */
  navigationKey?: string;
};

export function Page({
  fileDrop,
  title,
  description,
  titleEditable,
  titlePlaceholder,
  descriptionEditable,
  descriptionPlaceholder,
  showDescriptionEditor,
  onDescriptionCommit,
  onDescriptionEdit,
  onDescriptionFlush,
  onDescriptionCancel,
  onEditDescription,
  breadcrumbs,
  menu,
  actions,
  banner,
  titleActions,
  headerControls,
  tabs,
  emoji,
  iconImage,
  icon,
  showMoreActions,
  onSelectEmoji,
  onUploadIcon,
  onRemoveEmoji,
  onSetCoverImage,
  onSetCoverImageFromUpload,
  properties,
  appliesHeaderSeparator = false,
  dividerVariant,
  propertiesControl,
  body,
  bodyOverlay,
  coverImage,
  coverPending = false,
  coverCredit,
  onRemoveCoverImage,
  coverHidden,
  onHideCoverImage,
  onSaveCoverImageToVault,
  onDownloadCoverImage,
  onCopyCoverImage,
  onCopyCoverImageAddress,
  coverImageIsLocal,
  onShowCoverImage,
  coverLayout = 'side',
  onSetCoverLayout,
  coverPositionAbove,
  coverPositionSide,
  onSaveCoverPosition,
  coverKey,
  coverEditable = true,
  bodyFocusRef,
  pageFocusRef,
  onTitleCommit,
  onTitleEdit,
  onTitleFlush,
  onTitleCancel,
  // PageTopBar requires these four, so the defaults stand in for a caller
  // that omitted them: "no history in either direction," which renders both
  // buttons disabled and therefore makes the no-op handlers unreachable.
  canNavigateBack = false,
  canNavigateForward = false,
  onNavigateBack = () => {},
  onNavigateForward = () => {},
  titleKey,
  descriptionKey,
  navigationKey,
}: PageProps) {
  const pageRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Reset the one page scrollport only on destination changes, before
  // passive targeted-reveal effects in the newly opened content run.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (content) {
      content.scrollTop = 0;
      content.scrollLeft = 0;
    }
  }, [navigationKey]);
  usePageScrollClearance(contentRef);
  const fileDropTarget = useFileDropTarget(pageRef, fileDrop?.onDrop, fileDrop?.onError ?? console.error, fileDrop?.targetFor);

  // Responsive hide (AppLayout decides). Display-only — OR-ed into PageCover's `hidden` below and never
  // written to `coverHidden`, so the note's saved cover state is untouched.
  const isCoverSuppressed = useCoverSuppressed();
  // The cover's image failed to load, so it is collapsed out of view: the title controls treat the page as having no
  // cover (offering "Cover image" and its picker) until it is replaced, removed, or loads. Nothing is written to the note.
  const [coverLoadFailed, setCoverLoadFailed] = useState(false);
  // The displayed identity, not a pending replacement, owns header geometry
  // and cover overlap. Scope retention to the actual note/folder identity.
  const resolveIdentityImage = useContext(IdentityImageContext);
  const iconImageLoad = useThumbnailLoadState(iconImage ? resolveIdentityImage(iconImage) ?? '' : '', {
    scope: coverKey ?? titleKey ?? '',
    reference: iconImage,
    fallback: emoji,
  });
  const hasVisibleIdentity = iconImage ? hasVisibleThumbnail(iconImageLoad) : Boolean(emoji);
  const toast = useToast();
  const replacementFailed = iconImageLoad.status === 'failed' && hasVisibleThumbnail(iconImageLoad);
  useEffect(() => {
    if (replacementFailed) toast.fail('Couldn’t load the new icon');
  }, [replacementFailed, iconImage, iconImageLoad.imageKey, coverKey, titleKey, toast]);
  // One rule for every note page (notes and daily notes both render through here, and opt in): the preference, and whether the Properties
  // section — its rows, or only its "Add a property" row — is on screen, which is exactly whether `properties` was given.
  const headerSeparatorMode = useHeaderSeparatorMode();
  const showHeaderSeparator =
    appliesHeaderSeparator && shouldShowHeaderSeparator(headerSeparatorMode, Boolean(properties));
  const headerSeparatorStyle = useHeaderSeparatorStyle();
  // The one place "is this entity missing its title" is decided for the
  // editing/identity surface — driven entirely by the title string the
  // caller already resolved (empty means missing, per the same
  // isAutoGeneratedName-based convention toResourcePageModel/
  // getPageDisplayLabel/getFolderDisplayLabel each apply), not by any
  // page-type knowledge Page itself would otherwise need.
  const shouldAutoFocusTitle = Boolean(titleEditable) && title === '';

  // A description mounts either because it already has content, or
  // because the user just clicked "Add description"/"Description" while
  // it was still empty (showDescriptionEditor, PageHost's own transient
  // per-id state) — without the latter, an empty description would never
  // render at all, and "Add a description" would have nothing to focus.
  const showDescription = Boolean(showDescriptionEditor) || Boolean(description);
  // Mirrors shouldAutoFocusTitle's "only autofocus while genuinely
  // missing" rule: autofocus only the moment the editor is freshly opened
  // on a still-empty description, never when clicking back into an
  // already-populated one (which is already focusable via EditableText's
  // always-on contentEditable, no autofocus needed).
  const shouldAutoFocusDescription =
    Boolean(showDescriptionEditor) && (description ?? '') === '';

  // ⌃⌘C: the same hide / show handlers the cover's own "Hide" menu action and the More-actions "Show cover image"
  // item run, on whichever of them the cover's saved state calls for. Only while there is a cover to hide or show,
  // and only where those controls are offered (an archived note's cover is not editable).
  useShortcutHandler('toggle-cover-image', () => {
    if (!coverImage || !coverEditable) return;
    (coverHidden ? onShowCoverImage : onHideCoverImage)?.();
  });

  // All banners use the same layout; a hidden or failed top cover does not overlap.
  const hasAboveCover = Boolean(coverImage && !coverHidden && !coverLoadFailed && coverLayout === 'above');
  const coverVisible = Boolean(coverImage && !coverHidden && !coverLoadFailed &&
    (coverLayout === 'above' || !isCoverSuppressed));
  const cover = coverImage && (
    <PageCover
      key={coverKey}
      editable={coverEditable}
      src={coverImage}
      pending={coverPending && coverVisible}
      coverCredit={coverCredit}
      onRemove={onRemoveCoverImage}
      // The above-title cover is never hidden by the window's width, only by the note's own `coverHidden`.
      hidden={coverHidden || (coverLayout !== 'above' && isCoverSuppressed)}
      onLoadFailureChange={setCoverLoadFailed}
      onHide={onHideCoverImage}
      onSaveToVault={onSaveCoverImageToVault}
      onDownload={onDownloadCoverImage}
      onCopyImage={onCopyCoverImage}
      onCopyImageAddress={onCopyCoverImageAddress}
      isLocalImage={coverImageIsLocal}
      onSetCoverImage={onSetCoverImage}
      onSetCoverImageFromUpload={onSetCoverImageFromUpload}
      layout={coverLayout}
      onSetLayout={onSetCoverLayout}
      coverPositionAbove={coverPositionAbove}
      coverPositionSide={coverPositionSide}
      onSavePosition={onSaveCoverPosition}
      hasEmoji={hasVisibleIdentity}
    />
  );

  // ArrowUp/ArrowDown treat title → description → body as one vertical sequence. Each region only
  // reports that the caret crossed its own top/bottom edge; this is the single place that decides
  // which region is next — the nearest one in that direction that is actually mounted and
  // editable (a read-only title or an absent description is skipped, never a dead end) — and
  // carries the caret's x across so the landing keeps its horizontal position.
  const titleRef = useRef<EditableTextHandle>(null);
  const descriptionRef = useRef<EditableTextHandle>(null);

  const focusNeighbor = (
    from: 'title' | 'description' | 'body',
    direction: 'up' | 'down',
    clientX: number
  ): boolean => {
    const order = ['title', 'description', 'body'] as const;
    const step = direction === 'up' ? -1 : 1;

    for (let index = order.indexOf(from) + step; index >= 0 && index < order.length; index += step) {
      const region = order[index];

      if (region === 'body') {
        const body = bodyFocusRef?.current;

        if (body?.focusAtTop) {
          body.focusAtTop(clientX);
          return true;
        }

        continue;
      }

      const field = (region === 'title' ? titleRef : descriptionRef).current;

      if (field) {
        field.focusAtEdge(direction === 'up' ? 'bottom' : 'top', clientX);
        return true;
      }
    }

    return false;
  };

  useImperativeHandle(pageFocusRef, () => ({
    focusAboveBody: (clientX) => focusNeighbor('body', 'up', clientX),
    focusTitleSection: () => headerRef.current?.focus({ preventScroll: true }),
  }));

  // A mousedown on the body's own inert space — the gutters beside the editor column, the
  // empty area below the text, the editor wrapper's bottom padding — lands on a box outside
  // `.cm-editor`, so CodeMirror never sees it and the browser just blurs to <body>. Route
  // exactly those (the body itself, or its direct wrapper child) to the body's focus handle;
  // anything deeper (text, widgets, buttons, menus portalled out of the editor) is untouched.
  const handleBodyMouseDown = (event: MouseEvent<HTMLElement>) => {
    const focusAtPoint = bodyFocusRef?.current?.focusAtPoint;
    if (event.button !== 0 || !focusAtPoint) {
      return;
    }
    const target = event.target as Node;
    if (target !== event.currentTarget && target.parentNode !== event.currentTarget) {
      return;
    }
    event.preventDefault();
    focusAtPoint(event.clientX, event.clientY);
  };

  return (
    <div className="page" ref={pageRef} {...(fileDrop ? fileDropTarget.props : {})}>
      {fileDropTarget.feedback}
      <div className="page__document">
        <PageTopBar
          breadcrumbs={breadcrumbs}
          menu={menu}
          actions={actions}
          canNavigateBack={canNavigateBack}
          canNavigateForward={canNavigateForward}
          onNavigateBack={onNavigateBack}
          onNavigateForward={onNavigateForward}
        />
        <div className="page__content" ref={contentRef} data-scroll-viewport="">
          {banner && <PageBanner {...banner} layout={hasAboveCover ? 'inset' : 'full-width'} />}
          {coverLayout === 'above' && cover}
          <header
            ref={headerRef}
            className="page__header"
            tabIndex={-1}
            onClick={(event) => {
              const header = event.currentTarget;
              const target = event.target;
              if (event.defaultPrevented || event.button !== 0 ||
                  !(target instanceof Element) || !header.contains(target)) return;
              const control = target.closest('button, input, textarea, select, a[href], [contenteditable="true"], [role="button"], [tabindex]');
              if (control && control !== header) return;
              if (header.ownerDocument.getSelection()?.isCollapsed === false) return;
              header.focus({ preventScroll: true });
            }}
          >
            <PageTitleSection
              className={
                banner && !hasAboveCover
                  ? 'page-title-section--banner-no-above-cover'
                  : undefined
              }
              title={
                <PageTitle
                  key={titleKey}
                  ref={titleRef}
                  onNavigate={(direction, clientX) => focusNeighbor('title', direction, clientX)}
                  editable={titleEditable}
                  placeholder={titlePlaceholder}
                  autoFocus={shouldAutoFocusTitle}
                  onSubmit={() => bodyFocusRef?.current?.focusAtNewLineAtStart()}
                  onCommit={onTitleCommit}
                  onEdit={onTitleEdit}
                  onFlush={onTitleFlush}
                  onCancel={onTitleCancel}
                >
                  {title}
                </PageTitle>
              }
              description={
                showDescription ? (
                  <PageDescription
                    key={descriptionKey}
                    ref={descriptionRef}
                    onNavigate={(direction, clientX) => focusNeighbor('description', direction, clientX)}
                    editable={descriptionEditable}
                    placeholder={descriptionPlaceholder}
                    autoFocus={shouldAutoFocusDescription}
                    onCommit={onDescriptionCommit}
                    onEdit={onDescriptionEdit}
                    onFlush={onDescriptionFlush}
                    onCancel={onDescriptionCancel}
                  >
                    {description ?? ''}
                  </PageDescription>
                ) : undefined
              }
              actions={titleActions}
              headerControls={headerControls}
              tabs={tabs}
              emoji={emoji}
              iconImage={iconImage ? iconImageLoad : undefined}
              icon={icon}
              showMoreActions={showMoreActions}
              onSelectEmoji={onSelectEmoji}
              onUploadIcon={onUploadIcon}
              onRemoveEmoji={onRemoveEmoji}
              hasDescription={Boolean(description)}
              onEditDescription={onEditDescription}
              propertiesControl={propertiesControl}
              coverPending={coverPending && !coverVisible}
              hasCoverImage={Boolean(coverImage) && !coverLoadFailed}
              coverHidden={coverHidden}
              onSetCoverImage={onSetCoverImage}
              onSetCoverImageFromUpload={onSetCoverImageFromUpload}
              onRemoveCoverImage={onRemoveCoverImage}
              onShowCoverImage={onShowCoverImage}
            />
          </header>
          {properties && <div className="page__properties">{properties}</div>}
          {showHeaderSeparator && <PageDivider variant={dividerVariant ?? headerSeparatorStyle} />}
          <main className="page__body" data-region-entry="" onMouseDown={handleBodyMouseDown}>
            {body}
          </main>
        </div>
        {bodyOverlay}
      </div>
      {coverLayout === 'side' && cover}
    </div>
  );
}
