import React, { useRef, useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { Overlay } from '../../../packages/ui/src/components/overlay/Overlay';
import { Popover } from '../../../packages/ui/src/components/popover/Popover';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { OverlayStage } from '../storyHelpers.jsx';

export default { title: 'Components/Overlay', component: Overlay };

// What a real pointer would hit away from the surface: the overlay's own backdrop, found by hit-testing.
const outsideTarget = () => document.elementFromPoint(4, 4);

function Anchored({ initialOpen = false, side = 'bottom', alignment = 'start', size, dismissible, modal, label = 'Details', children }) {
  const [open, setOpen] = useState(initialOpen);
  const anchorRef = useRef(null);
  const Surface = size ? Popover : Overlay;
  return (
    <OverlayStage height={260}>
      <div style={{ display: 'grid', placeItems: 'center', minHeight: 200 }}>
        <Button ref={anchorRef} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{label}</Button>
      </div>
      <Surface anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} side={side} alignment={alignment}
        size={size} dismissible={dismissible} modal={modal} aria-label="Details panel" animate={false}>
        <div style={{ padding: 12, display: 'grid', gap: 8, minWidth: 160 }}>
          <span>{children ?? 'Overlay content'}</span>
          <Button size="small" onClick={() => setOpen(false)}>Close</Button>
        </div>
      </Surface>
    </OverlayStage>
  );
}

const placement = (side, alignment) => ({ render: () => <Anchored initialOpen side={side} alignment={alignment} /> });
export const Bottom = placement('bottom', 'start');
export const BottomEnd = placement('bottom', 'end');
export const BottomCenter = placement('bottom', 'center');
export const Top = placement('top', 'start');
export const Right = placement('right', 'start');
export const Left = placement('left', 'start');

export const EscapeReturnsFocusToKeyboardOpener = {
  render: () => <Anchored />,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', { name: 'Details' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByText('Overlay content')).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('Overlay content')).toBeNull());
    expect(trigger).toHaveFocus();
  },
};

export const OutsideClickDismisses = {
  render: () => <Anchored />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Details' }));
    await waitFor(() => expect(screen.getByText('Overlay content')).toBeVisible());
    await userEvent.click(outsideTarget());
    await waitFor(() => expect(screen.queryByText('Overlay content')).toBeNull());
  },
};

export const NotDismissible = {
  render: () => <Anchored dismissible={false}>Only its own button closes this</Anchored>,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Details' }));
    const content = await screen.findByText('Only its own button closes this');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(outsideTarget());
    expect(content).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText('Only its own button closes this')).toBeNull());
  },
};

export const ModalContainsFocus = {
  render: () => <Anchored modal>Modal anchored surface</Anchored>,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', { name: 'Details' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Details panel' });
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  },
};

function Centered({ backdrop, scrim }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Reopen</Button>
      <Overlay position="centered" open={open} onClose={() => setOpen(false)} backdrop={backdrop} scrim={scrim}
        modal aria-label="Centered surface" animate={false}>
        <div style={{ padding: 24, background: 'var(--surface-raised)', borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-lg)' }}>
          Centered overlay content
        </div>
      </Overlay>
    </>
  );
}
export const CenteredTinted = { render: () => <Centered backdrop="tinted" /> };
export const CenteredStrongScrim = { render: () => <Centered backdrop="tinted" scrim="strong" /> };
export const CenteredTransparent = { render: () => <Centered backdrop="transparent" /> };

function Viewport() {
  const [open, setOpen] = useState(true);
  return (
    <Overlay position="viewport" open={open} onClose={() => setOpen(false)} modal aria-label="Viewport surface" animate={false}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'var(--surface-primary)' }}>
        <Button onClick={() => setOpen(false)}>Close viewport surface</Button>
      </div>
    </Overlay>
  );
}
export const ViewportSurface = { render: () => <Viewport /> };

export const PopoverSizes = {
  name: 'Popover sizes',
  render: () => <Anchored initialOpen size="large">Popover, size large</Anchored>,
};
export const PopoverSmall = { render: () => <Anchored initialOpen size="small">Popover, size small</Anchored> };
export const PopoverFitContent = { render: () => <Anchored initialOpen size="fit-content">Fit content</Anchored> };
