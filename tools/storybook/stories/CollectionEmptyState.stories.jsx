import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { CollectionEmptyState } from '../../../packages/ui/src/features/collection/CollectionEmptyState.jsx';

export default { title: 'Features/Collection/CollectionEmptyState', component: CollectionEmptyState };

const Frame = ({ children }) => <div style={{ width: 640, display: 'flex' }}>{children}</div>;

/** A collection with nothing in it: one quiet line, and one call to action where the page can add something. */
export const WithAction = {
  render: args => <Frame><CollectionEmptyState {...args} /></Frame>,
  args: { message: 'Create notes or folders to organize your notes', action: { label: 'New note', onClick: fn() } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Create notes or folders to organize your notes');
    await userEvent.click(canvas.getByRole('button', { name: 'New note' }));
    await expect(args.action.onClick).toHaveBeenCalledTimes(1);
  },
};

/** A collection that cannot add anything (a trashed folder, a read-only view): the line alone. */
export const MessageOnly = {
  render: () => <Frame><CollectionEmptyState message="Notes that aren’t in any folder will appear here" /></Frame>,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  },
};

/** No message: the generic line. */
export const Generic = {
  render: () => <Frame><CollectionEmptyState /></Frame>,
};
