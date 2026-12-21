import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { InlineMessage } from '../../../packages/ui/src/components/inline-message/InlineMessage.jsx';
import { Input } from '../../../packages/ui/src/components/input/Input.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { Case } from '../storyHelpers.jsx';

export default { title: 'Components/Inline message', component: InlineMessage };

const Frame = ({ children }) => <div style={{ width: 320, display: 'grid', gap: 16 }}>{children}</div>;

export const Variants = {
  render: () => (
    <Frame>
      <Case name="default"><InlineMessage>That name is already in use</InlineMessage></Case>
      <Case name="wraps without clipping">
        <InlineMessage>The image could not be saved because the file is larger than the 10 MB limit. Choose a smaller picture.</InlineMessage>
      </Case>
      <Case name="consumer placement (className): light weight, centred, as in the pickers">
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column' }}><InlineMessage className="icon-picker__image-error">That image could not be used</InlineMessage></div>
      </Case>
    </Frame>
  ),
};

function FieldWithError() {
  const [name, setName] = useState('Inbox');
  const taken = name.trim().toLowerCase() === 'inbox';
  return (
    <Frame>
      <Input aria-label="Folder name" value={name} aria-invalid={taken || undefined} onChange={(event) => setName(event.target.value)} />
      {taken && <InlineMessage>A folder named Inbox already exists</InlineMessage>}
      <Button onClick={() => setName('Archive')}>Use another name</Button>
    </Frame>
  );
}

// An error is announced when it APPEARS, so it must be mounted only while the error exists and be absent otherwise.
export const AnnouncedWhenItAppearsAndRemovedWhenResolved = {
  render: () => <FieldWithError />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const alert = canvas.getByRole('alert');
    expect(alert).toHaveTextContent('A folder named Inbox already exists');
    expect(canvas.getByRole('textbox', { name: 'Folder name' })).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Use another name' }));
    expect(canvas.queryByRole('alert')).toBeNull();
    expect(canvas.getByRole('textbox', { name: 'Folder name' })).not.toHaveAttribute('aria-invalid');
  },
};

export const ForwardsAttributesAndKeepsItsRole = {
  render: () => <InlineMessage id="field-error" className="custom" data-testid="message" role="status">Still an alert</InlineMessage>,
  play: async ({ canvasElement }) => {
    const message = within(canvasElement).getByTestId('message');
    // The role is the component's contract and cannot be downgraded by a consumer.
    expect(message).toHaveAttribute('role', 'alert');
    expect(message).toHaveAttribute('id', 'field-error');
    expect(message).toHaveClass('inline-message', 'custom');
  },
};
