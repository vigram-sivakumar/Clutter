import React, { useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { AppThumbnail, useThumbnailLoadState, hasVisibleThumbnail } from '../../components/icon/AppThumbnail.jsx';
import { IconPicker } from '../../components/icon-picker/IconPicker.jsx';
import { PageHeaderActions } from './PageHeaderActions.jsx';

/** Shared main-style title-section controls for a preview or a saved page.
 * The caller supplies the persistence and captures the resource revision. */
export function PageHeaderControls({ page, onIconChange, prepareIcon, actionsButton, coverActions, hasCover, saved = false }) {
  const [picker, setPicker] = useState(null);
  const [error, setError] = useState();
  const busy = useRef(false);
  const iconButton = useRef(null);
  const loadState = useThumbnailLoadState(page.image?.src ?? '');
  const hasIcon = Boolean(page.emoji || page.image || page.configuredIcon);
  const visible = saved && page.configuredIcon && !page.emoji ? hasVisibleThumbnail(loadState) : hasIcon;
  const mountIdentity = visible || (saved && page.image && loadState.status === 'loading');
  const anchorRef = picker?.origin === 'menu' ? actionsButton : iconButton;

  function openPicker(origin, handoff) {
    if (!onIconChange || busy.current) return;
    setError(undefined);
    const target = Promise.resolve(prepareIcon?.());
    target.catch(() => {});
    setPicker({ origin, target, handoff });
  }
  async function changeIcon(choice) {
    if (!picker || busy.current) {
      if (choice?.file) URL.revokeObjectURL(choice.src);
      return;
    }
    busy.current = true;
    setError(undefined);
    const current = picker;
    try {
      await onIconChange(choice, current.target);
      setPicker(old => old === current ? null : old);
      current.handoff?.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the note icon.');
    } finally {
      busy.current = false;
      if (saved && choice?.file) URL.revokeObjectURL(choice.src);
    }
  }
  return (
    <>
      {mountIdentity && (
        <Button
          ref={iconButton}
          className="page-header-controls__identity icon-picker-trigger"
          isIconOnly
          variant="ghost"
          interaction="subtle"
          aria-label="Change icon"
          aria-haspopup={onIconChange ? 'dialog' : undefined}
          aria-expanded={onIconChange ? picker?.origin === 'icon' : undefined}
          hidden={!visible}
          aria-disabled={!onIconChange || undefined}
          tabIndex={!onIconChange ? -1 : undefined}
          onClick={() => openPicker('icon')}
        >
          <span aria-hidden="true">
            {page.image ? (
              <AppThumbnail
                {...(saved ? { loadState } : { src: page.image.src })}
                size={72} radius={12} className="icon-picker-trigger__visual"
                referrerPolicy="no-referrer"
                fallback={<AppIcon icon={page.icon} size={64} />}
                showFallbackWhileLoading={!saved}
              />
            ) : <AppIcon emoji={page.emoji} className="icon-picker-trigger__visual" />}
          </span>
        </Button>
      )}
      {page.status!=='trashed'&&<PageHeaderActions resource={page} triggerRef={actionsButton}
        handlers={{ ...coverActions, 'change-icon': onIconChange && !visible ? (handoff) => openPicker('menu', handoff) : undefined }}
        hasCover={hasCover} hasDescription={page.hasDescription} />}
      <IconPicker
        anchorRef={anchorRef}
        returnFocusRef={visible ? anchorRef : actionsButton}
        open={Boolean(picker)}
        onClose={() => { picker?.handoff?.onClose(); setPicker(null); }}
        onEscape={() => { picker?.handoff?.onEscape(); setPicker(null); }}
        hasIcon={hasIcon}
        error={error}
        onSelect={emoji => void changeIcon({ type: 'emoji', emoji })}
        onSelectImage={(image, file) => void changeIcon({ ...image, file, type: 'image' })}
        onRemove={() => void changeIcon(null)}
      />
    </>
  );
}
