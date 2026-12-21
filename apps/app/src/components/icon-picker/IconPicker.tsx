import { supportedResourceFileExtensions } from '@core/vault/ingest/SupportedResourceKind';
import { useId, useState, type RefObject } from 'react';
import { Button } from '@components/button/Button';
import { EmojiTray } from '@components/emoji-tray/EmojiTray';
import { Popover } from '@components/popover/Popover';
import { useOverlayBackAction } from '@components/overlay/OverlayBackContext';
import type {
  OverlayAlignment,
  OverlaySide,
} from '@components/overlay/Overlay.types';
import { Tab, Tabs, tabPanelProps } from '@components/tabs/Tabs';
import {
  ImageUrlField,
  ImageUrlFeedback,
  useImageUrlDraft,
} from '@components/image-picker-link/ImageUrlField';
import { ImagePickerUpload } from '@components/image-picker-upload/ImagePicker.Upload';
import './IconPicker.css';

type IconTab = 'emoji' | 'image';

export interface IconPickerContentProps {
  hasIcon: boolean;
  onSelect: (emoji: string) => void;
  /** Image source: a native file path on Upload, or a validated web URL on Save. */
  onUploadImage?: (source: string) => void;
  onCancel?: () => void;
  /** Escape steps back to the menu this picker was opened from, like a submenu's `onBack`. Without it Escape closes. */
  onBack?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
  /** Space creation has no index; preserve its pre-existing upload formats. */
  allowUnindexedImages?: boolean;
}

/** One content owner, including hosts that already own an Overlay. Image
 * capability is opt-in by handler; emoji-only surfaces keep their UI. */
export function IconPickerContent({
  hasIcon,
  onSelect,
  onUploadImage,
  onCancel,
  onBack,
  onRemove,
  removeLabel = 'Remove icon',
  allowUnindexedImages = false,
}: IconPickerContentProps) {
  useOverlayBackAction(onBack);
  const [tab, setTab] = useState<IconTab>('emoji');
  const tabsId = useId();
  const emojiPanel = `${tabsId}-emoji-panel`;
  const imagePanel = `${tabsId}-image-panel`;
  const url = useImageUrlDraft((source) => {
    onUploadImage?.(source);
  });
  const cancel = () => {
    url.reset();
    onCancel?.();
  };
  if (!onUploadImage) {
    return (
      <EmojiTray hasIcon={hasIcon} onSelect={onSelect} onRemove={onRemove} />
    );
  }
  return (
    <div className="icon-picker" data-tab={tab}>
      <div className="icon-picker__tabs">
        <Tabs
          value={tab}
          variant="flat"
          id={tabsId}
          aria-label="Icon source"
          onValueChange={(next) => {
            url.reset();
            setTab(next as IconTab);
          }}
        >
          <Tab value="emoji" panelId={emojiPanel}>Emoji</Tab>
          <Tab value="image" panelId={imagePanel}>Image</Tab>
        </Tabs>
        <Button
          aria-label={removeLabel}
          disabled={!hasIcon || !onRemove}
          onClick={() => {
            url.reset();
            onRemove?.();
          }}
        >
          Remove
        </Button>
      </div>
      <div className="icon-picker__panels">
        <div className="icon-picker__panel" hidden={tab !== 'emoji'} {...tabPanelProps(tabsId, 'emoji', emojiPanel)}>
          <EmojiTray
            showRemove={false}
            onSelect={(emoji) => {
              url.reset();
              onSelect(emoji);
            }}
          />
        </div>
        <div className="icon-picker__panel" hidden={tab !== 'image'} {...tabPanelProps(tabsId, 'image', imagePanel)}>
          <div className="icon-picker__image">
            <div className="icon-picker__url">
              <ImageUrlField draft={url} />
              {url.error && <ImageUrlFeedback error={url.error} />}
            </div>
            <span className="input__hint">or</span>
            <ImagePickerUpload
              buttonVariant="filled"
              onSubmit={(source) => {
                url.reset();
                onUploadImage(source);
              }}
              extensions={
                allowUnindexedImages
                  ? undefined
                  : supportedResourceFileExtensions().filter(
                      (ext) => ext !== 'pdf'
                    )
              }
            />
            <span className="icon-picker__footer-divider" />
            <div className="icon-picker__footer">
              <Button variant="ghost" size="small" onClick={cancel}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="small"
                onClick={url.submit}
                disabled={!url.link.trim() || url.checking}
              >
                {url.checking ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface IconPickerProps extends IconPickerContentProps {
  anchorRef: RefObject<HTMLElement>;
  returnFocusRef?: RefObject<HTMLElement>;
  open: boolean;
  onClose: () => void;
  side?: OverlaySide;
  alignment?: OverlayAlignment;
}

export function IconPicker({
  anchorRef,
  returnFocusRef,
  open,
  onClose,
  side,
  alignment,
  ...content
}: IconPickerProps) {
  return (
    <Popover
      anchorRef={anchorRef}
      returnFocusRef={returnFocusRef}
      modal
      aria-label="Choose icon"
      open={open}
      onClose={onClose}
      side={side ?? (content.onUploadImage ? 'bottom' : undefined)}
      alignment={alignment ?? (content.onUploadImage ? 'center' : undefined)}
      size={content.onUploadImage ? 'fit-content' : undefined}
    >
      <IconPickerContent {...content} onCancel={onClose} />
    </Popover>
  );
}
