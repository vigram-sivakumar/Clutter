import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SettingsEntry } from '../../../packages/ui/src/components/settings-entry/SettingsEntry';
import { Input } from '../../../packages/ui/src/components/input/Input.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { Pill } from '../../../packages/ui/src/components/pill/Pill';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';

export default { title: 'Components/Settings entry', component: SettingsEntry };

const Frame = ({ children }) => <div style={{ width: 440, display: 'grid', gap: 12 }}>{children}</div>;

export const Variants = {
  render: () => (
    <Frame>
      <SettingsEntry title="Title only" />
      <SettingsEntry title="With description" description="Explains what this setting changes." />
      <SettingsEntry variant="ghost" title="Ghost variant" description="No card background or border." />
      <SettingsEntry leading={<AppIcon icon="folder" />} title="Leading visual" description="Location" descriptionAdornment={<Pill size="small">Current</Pill>} trailing={<Button size="small">Change</Button>} />
      <SettingsEntry title="Labelled field" labelFor="settings-name" footer={<Input id="settings-name" defaultValue="Personal" />} />
      <SettingsEntry title="Truncating title" titleClassName="truncate" description="A long description that should be cut to a single line when asked to" descriptionClassName="truncate" />
      <SettingsEntry title="Interactive card" description="Click anywhere" onClick={() => {}} />
    </Frame>
  ),
};

export const WithError = {
  render: () => (
    <Frame>
      <SettingsEntry title="Space name" labelFor="space-name" error="That name is already in use"
        footer={<Input id="space-name" aria-invalid="true" defaultValue="Personal" />} />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByRole('alert')).toHaveTextContent('That name is already in use');
  },
};

export const Activation = {
  args: { onClick: fn(), onTrailing: fn() },
  render: ({ onClick, onTrailing }) => (
    <Frame><SettingsEntry title="Card" onClick={onClick} trailing={<Button size="small" onClick={onTrailing}>Change</Button>} /></Frame>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText('Card'));
    expect(args.onClick).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole('button', { name: 'Change' }));
    expect(args.onTrailing).toHaveBeenCalledTimes(1);
    expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

export const LabelFocusesField = {
  render: () => <Frame><SettingsEntry title="Name" labelFor="field" footer={<Input id="field" defaultValue="" />} /></Frame>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText('Name'));
    expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  },
};
