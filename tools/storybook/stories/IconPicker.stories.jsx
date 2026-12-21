import React, { useRef, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { EmojiTray } from '../../../packages/ui/src/components/emoji-tray/EmojiTray.jsx';
import { IconPicker } from '../../../packages/ui/src/components/icon-picker/IconPicker.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { OverlayStage } from '../storyHelpers.jsx';

export default { title: 'Components/Icon picker' };

function Tray({ onSelect, onRemove, hasIcon }) {
  const [tone, setTone] = useState(null);
  return (
    <div style={{ width: 320, height: 360, background: 'var(--surface-raised)', borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-md)', display: 'grid' }}>
      <EmojiTray tone={tone} onToneChange={setTone} onSelect={onSelect} onRemove={onRemove} hasIcon={hasIcon} />
    </div>
  );
}

export const EmojiTrayDefault = { render: () => <Tray onSelect={() => {}} /> };
export const EmojiTrayWithRemove = { render: () => <Tray onSelect={() => {}} onRemove={() => {}} hasIcon /> };

export const EmojiSearchAndSelect = {
  args: { onSelect: fn() },
  render: ({ onSelect }) => <Tray onSelect={onSelect} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByRole('searchbox');
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, 'cherry');
    const cherry = await canvas.findByRole('button', { name: /cherries/i });
    await userEvent.click(cherry);
    expect(args.onSelect).toHaveBeenCalled();
  },
};

export const EmojiNoMatches = {
  render: () => <Tray onSelect={() => {}} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox'), 'zzzzzzzz');
    expect(await canvas.findByText('No matching emoji')).toBeVisible();
  },
};

function Picker({ tabs, hasIcon, initialOpen = true, error }) {
  const [open, setOpen] = useState(initialOpen);
  const anchorRef = useRef(null);
  return (
    <OverlayStage height={460}>
      <Button ref={anchorRef} onClick={() => setOpen(true)} leading={<AppIcon icon="smile" />}>Choose icon</Button>
      <IconPicker anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} tabs={tabs} hasIcon={hasIcon}
        error={error} onSelect={() => {}} onSelectImage={() => {}} onRemove={() => {}} />
    </OverlayStage>
  );
}

export const PickerEmojiAndImage = { render: () => <Picker hasIcon /> };
export const PickerEmojiOnly = { render: () => <Picker tabs={['emoji']} /> };
export const PickerImageOnly = { render: () => <Picker tabs={['image']} hasIcon /> };
export const PickerWithError = { render: () => <Picker error="That image could not be used" /> };

export const SwitchToImageTab = {
  render: () => <Picker hasIcon />,
  play: async () => {
    await userEvent.click(await screen.findByRole('tab', { name: 'Image' }));
    const url = await screen.findByRole('textbox', { name: 'Image URL' });
    await waitFor(() => expect(url).toBeVisible());
    expect(screen.getByRole('tab', { name: 'Image' })).toHaveAttribute('aria-selected', 'true');
  },
};

export const EscapeReturnsFocus = {
  render: () => <Picker initialOpen={false} />,
  play: async ({ canvasElement }) => {
    const opener = within(canvasElement).getByRole('button', { name: 'Choose icon' });
    opener.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Choose icon' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(opener).toHaveFocus();
  },
};
