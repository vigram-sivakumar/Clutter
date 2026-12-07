import { supportedResourceFileExtensions } from '@core/vault/ingest/SupportedResourceKind';
import { useState, type RefObject } from 'react';
import { Button } from '@components/button/Button';
import { EmojiTray } from '@components/emoji-tray/EmojiTray';
import { Popover } from '@components/popover/Popover';
import type { OverlayAlignment, OverlaySide } from '@components/overlay/Overlay.types';
import { Tab, Tabs } from '@components/tabs/Tabs';
import { ImagePickerUpload } from '@components/image-picker-upload/ImagePicker.Upload';
import './IconPicker.css';

type IconTab = 'emoji' | 'image';

export interface IconPickerContentProps {
  hasIcon: boolean;
  onSelect: (emoji: string) => void;
  onUploadImage?: (filePath: string) => void;
  onRemove?: () => void;
  removeLabel?: string;
  /** Space creation has no index; preserve its pre-existing upload formats. */
  allowUnindexedImages?: boolean;
}

/** One content owner, including hosts that already own an Overlay. Image
 * capability is opt-in by handler; emoji-only surfaces keep their UI. */
export function IconPickerContent({
  hasIcon, onSelect, onUploadImage, onRemove, removeLabel = 'Remove icon', allowUnindexedImages = false,
}: IconPickerContentProps) {
  const [tab, setTab] = useState<IconTab>('emoji');
  if (!onUploadImage) {
    return <EmojiTray hasIcon={hasIcon} onSelect={onSelect} onRemove={onRemove} />;
  }
  return (
    <div className="icon-picker">
      <div className="icon-picker__tabs">
        <Tabs value={tab} variant="flat" onValueChange={(next) => setTab(next as IconTab)}>
          <Tab value="emoji">Emoji</Tab>
          <Tab value="image">Image</Tab>
        </Tabs>
        <Button aria-label={removeLabel} disabled={!hasIcon || !onRemove} onClick={onRemove}>
          Remove
        </Button>
      </div>
      <div className="icon-picker__panels">
        <div className="icon-picker__panel" hidden={tab !== 'emoji'}>
          <EmojiTray showRemove={false} onSelect={onSelect} />
        </div>
        <div className="icon-picker__panel" hidden={tab !== 'image'}>
          <ImagePickerUpload buttonVariant="filled" onSubmit={onUploadImage} extensions={allowUnindexedImages ? undefined : supportedResourceFileExtensions().filter(ext => ext !== 'pdf')} />
        </div>
      </div>
    </div>
  );
}

export interface IconPickerProps extends IconPickerContentProps {
  anchorRef: RefObject<HTMLElement>;
  open: boolean;
  onClose: () => void;
  side?: OverlaySide;
  alignment?: OverlayAlignment;
}

export function IconPicker({ anchorRef, open, onClose, side, alignment, ...content }: IconPickerProps) {
  return (
    <Popover anchorRef={anchorRef} open={open} onClose={onClose}
      side={side ?? (content.onUploadImage ? 'bottom' : undefined)}
      alignment={alignment ?? (content.onUploadImage ? 'center' : undefined)}
      size={content.onUploadImage ? 'fit-content' : undefined}>
      <IconPickerContent {...content} />
    </Popover>
  );
}
