import React, { useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { AppThumbnail } from '../../components/icon/AppThumbnail.jsx';
import { IconPicker } from '../../components/icon-picker/IconPicker.jsx';
import { PageHeader } from '../../components/page/PageHeader.jsx';
import { PageHeaderActions } from './PageHeaderActions.jsx';

export function PageHeaderPreview({ page, onIconChange, actionsButton, coverActions, hasCover }) {
  const [pickerOrigin, setPickerOrigin] = useState(null);
  const iconButton = useRef(null);
  const anchorRef = pickerOrigin === 'menu' ? actionsButton : iconButton;
  const hasIcon = Boolean(page.emoji || page.image);

  function changeIcon(identity) {
    onIconChange(identity);
    setPickerOrigin(null);
  }

  return (
    <>
      <PageHeader
        title={page.title}
        identity={hasIcon && (
          <Button
            ref={iconButton}
            className="page-header__identity icon-picker-trigger"
            isIconOnly
            variant="ghost"
            interaction="subtle"
            aria-label="Change icon"
            aria-haspopup="dialog"
            aria-expanded={pickerOrigin === 'icon'}
            onClick={() => setPickerOrigin('icon')}
          >
            <span aria-hidden="true">
              {page.image ? (
                <AppThumbnail
                  src={page.image.src}
                  size={72}
                  radius={12}
                  className="icon-picker-trigger__visual"
                  referrerPolicy="no-referrer"
                  fallback={<AppIcon icon={page.icon} size={64} />}
                  showFallbackWhileLoading
                />
              ) : (
                <AppIcon emoji={page.emoji} className="icon-picker-trigger__visual" />
              )}
            </span>
          </Button>
        )}
        controls={
          <PageHeaderActions
            resource={page}
            triggerRef={actionsButton}
            handlers={{
              ...coverActions,
              'change-icon': hasIcon ? undefined : () => setPickerOrigin('menu'),
            }}
            hasCover={hasCover}
          />
        }
      />
      <IconPicker
        anchorRef={anchorRef}
        returnFocusRef={hasIcon ? anchorRef : actionsButton}
        open={pickerOrigin !== null}
        onClose={() => setPickerOrigin(null)}
        hasIcon={hasIcon}
        onSelect={(emoji) => changeIcon({ emoji })}
        onSelectImage={(image) => changeIcon({ image })}
        onRemove={() => changeIcon({})}
      />
    </>
  );
}
