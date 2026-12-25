import React, { useRef, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Dialog } from '../../../packages/ui/src/components/dialog/Dialog';
import { OverlayPresence } from '../../../packages/ui/src/components/overlay/OverlayPresence';
import { Confirmation } from '../../../packages/ui/src/components/confirmation/Confirmation';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { Input } from '../../../packages/ui/src/components/input/Input.jsx';
import { NoteDeleteDialog } from '../../../packages/ui/src/features/page/NoteLifecycle.jsx';

export default { title: 'Components/Dialog', component: Dialog };

function DialogExample({ size, backdrop, dismissible, initialOpen = true, children }) {
  const [open, setOpen] = useState(initialOpen);
  const returnFocusRef = useRef(null);
  return (
    <>
      <Button ref={returnFocusRef} onClick={() => setOpen(true)}>Open dialog</Button>
      <Dialog open={open} onClose={() => setOpen(false)} size={size} backdrop={backdrop} dismissible={dismissible}
        aria-label="Example dialog" returnFocusRef={returnFocusRef}>
        <div style={{ padding: 16, display: 'grid', gap: 12 }}>
          {children ?? <span>Dialog content</span>}
          <Button onClick={() => setOpen(false)}>Done</Button>
        </div>
      </Dialog>
    </>
  );
}

export const Small = { render: () => <DialogExample size="small" /> };
export const Medium = { render: () => <DialogExample size="medium" /> };
export const Large = { render: () => <DialogExample size="large" /> };
export const TransparentBackdrop = { render: () => <DialogExample backdrop="transparent" /> };
export const NoBackdropNotModal = { render: () => <DialogExample backdrop={false} /> };

function MountedWhileOpenExample() {
  const [note, setNote] = useState(null);
  return (
    <>
      {['Apple', 'Pear'].map(name => <Button key={name} onClick={() => setNote(name)}>{`Delete ${name}`}</Button>)}
      <OverlayPresence>
        {note && <Dialog open aria-label={`Delete ${note}?`} onClose={() => setNote(null)}>
          <Confirmation title={`Delete ${note}?`} confirmLabel="Delete" onConfirm={() => setNote(null)} onCancel={() => setNote(null)} />
        </Dialog>}
      </OverlayPresence>
    </>
  );
}

/** A dialog its caller renders only while it has a target. `OverlayPresence` keeps the last target on screen for the exit. */
export const MountedWhileOpen = { render: () => <MountedWhileOpenExample /> };

export const EscapeClosesAndReturnsFocus = {
  render: () => <DialogExample initialOpen={false}><Input aria-label="Name" /></DialogExample>,
  play: async ({ canvasElement }) => {
    const opener = within(canvasElement).getByRole('button', { name: 'Open dialog' });
    opener.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Example dialog' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(opener).toHaveFocus();
  },
};

export const NotDismissibleKeepsOpen = {
  render: () => <DialogExample dismissible={false} />,
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Example dialog' });
    await userEvent.keyboard('{Escape}');
    expect(dialog).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  },
};

function ConfirmationExample(props) {
  return (
    <Dialog open onClose={() => {}} aria-label="Confirmation" animate={false}>
      <Confirmation {...props} />
    </Dialog>
  );
}

export const ConfirmDanger = {
  args: { onConfirm: fn(), onClose: fn() },
  render: (args) => <NoteDeleteDialog {...args} />,
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Delete permanently?' });
    await waitFor(() => expect(within(dialog).getByText('This note will be permanently deleted. You can’t undo this action.')).toBeVisible());
    await waitFor(() => expect(dialog).toHaveFocus());
    expect(within(dialog).getByRole('button', { name: 'Delete permanently' })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    expect(args.onClose).toHaveBeenCalledTimes(1);
    expect(args.onConfirm).not.toHaveBeenCalled();
  },
};
export const ConfirmPrimary = {
  render: () => <ConfirmationExample title="Move note?" description="It will leave its folder." confirmLabel="Move" confirmVariant="primary" onConfirm={() => {}} onCancel={() => {}} />,
};
export const ConfirmDisabled = {
  render: () => <ConfirmationExample title="Delete space?" confirmLabel="Delete" confirmDisabled onConfirm={() => {}} onCancel={() => {}}>
    <Input aria-label="Type the space name" placeholder="Type the space name" />
  </ConfirmationExample>,
};
export const ConfirmAlternate = {
  render: () => <ConfirmationExample title="Unsaved changes" description="Choose what to do." confirmLabel="Save" confirmVariant="primary"
    alternateLabel="Discard" onAlternate={() => {}} onConfirm={() => {}} onCancel={() => {}} />,
};

export const ConfirmActions = {
  args: { onConfirm: fn(), onCancel: fn() },
  render: ({ onConfirm, onCancel }) => (
    <ConfirmationExample title="Delete note permanently?" confirmLabel="Delete" onConfirm={onConfirm} onCancel={onCancel} />
  ),
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(args.onCancel).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(args.onConfirm).toHaveBeenCalledTimes(1);
  },
};
