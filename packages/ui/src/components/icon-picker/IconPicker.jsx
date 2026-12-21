import React, { useId, useState } from 'react';
import { Button } from '../button/Button.jsx';
import { EmojiTray } from '../emoji-tray/EmojiTray.jsx';
import { Overlay } from '../overlay/Overlay';
import { Tab, Tabs, tabPanelProps } from '../tabs/Tabs.jsx';
import { IconPickerImage } from './IconPickerImage.jsx';
import { InlineMessage } from '../inline-message/InlineMessage.jsx';

const tabLabels = { emoji: 'Emoji', image: 'Image' };
const defaultTabs = ['emoji', 'image'];

function IconPickerContent({
  tabs, hasIcon, onSelect, onSelectImage, onRemove, removeLabel = 'Remove icon', onClose, tone, setTone, error,
}) {
  const [tab, setTab] = useState(tabs[0]);
  const showTabs = tabs.length > 1;
  const emojiOnly = !showTabs && tab === 'emoji';
  const id = useId();
  const emojiTray = (
    <EmojiTray
      onSelect={onSelect}
      tone={tone}
      onToneChange={setTone}
      onRemove={emojiOnly ? onRemove : undefined}
      hasIcon={hasIcon}
    />
  );

  if (emojiOnly) {
    return <div role="dialog" aria-label="Choose icon">{emojiTray}</div>;
  }

  return (
    <div className="icon-picker__card" data-standalone={!showTabs ? '' : undefined} role="dialog" aria-label="Choose icon">
      {showTabs && (
        <div className="icon-picker__tabs">
          <Tabs id={id} value={tab} variant="flat" size="small" aria-label="Icon source" onValueChange={setTab}>
            {tabs.map((source) => (
              <Tab key={source} value={source} panelId={id + '-' + source + '-panel'}>
                {tabLabels[source]}
              </Tab>
            ))}
          </Tabs>
          {onRemove && (
            <Button size="small" aria-label={removeLabel} disabled={!hasIcon} onClick={onRemove}>Remove</Button>
          )}
        </div>
      )}
      {error && <InlineMessage className="icon-picker__image-error">{error}</InlineMessage>}
      <div className="icon-picker__panels">
        {tabs.map((source) => (
          <div
            key={source}
            className="icon-picker__panel"
            hidden={tab !== source}
            {...(showTabs ? tabPanelProps(id, source, id + '-' + source + '-panel') : {})}
          >
            {source === 'emoji' ? emojiTray : (
              <IconPickerImage
                active={tab === source}
                autoFocus={!showTabs}
                hasIcon={hasIcon}
                onRemove={showTabs ? undefined : onRemove}
                onSelect={onSelectImage}
                onCancel={onClose}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The tabs option accepts 'emoji' and 'image' in display order. Omit it for both sources. */
export function IconPicker({ anchorRef, returnFocusRef, open, onClose, onEscape, side = 'bottom', alignment = 'start', tabs = defaultTabs, ...content }) {
  const [tone, setTone] = useState(null);
  const sources = [...new Set(tabs)].filter((source) => Object.hasOwn(tabLabels, source));
  if (sources.length === 0) return null;

  return (
    <Overlay
      anchorRef={anchorRef}
      returnFocusRef={returnFocusRef}
      open={open}
      onClose={onClose}
      onEscape={onEscape}
      side={side}
      alignment={alignment}
      className={sources.length === 1 ? 'icon-picker icon-picker--standalone' : 'icon-picker'}
    >
      <IconPickerContent key={sources.join(',')} {...content} tabs={sources}
        onClose={onClose} tone={tone} setTone={setTone} />
    </Overlay>
  );
}
