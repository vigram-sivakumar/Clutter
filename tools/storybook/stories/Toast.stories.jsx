import React from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { ToastProvider, useToast } from '../../../packages/ui/src/components/toast/ToastProvider';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';

export default { title: 'Components/Toast' };

const LONG = 600_000; // keep the toast on screen for review; the provider owns real timing

function Launcher({ show, autoShow, label = 'Show toast' }) {
  const toast = useToast();
  const shown = React.useRef(false);
  React.useEffect(() => {
    if (autoShow && !shown.current) {
      shown.current = true;
      show(toast);
    }
  }, [autoShow, show, toast]);
  return <Button onClick={() => show(toast)}>{label}</Button>;
}

const story = (show, extra = {}) => ({
  render: () => (
    <ToastProvider>
      <Launcher show={show} autoShow {...extra} />
    </ToastProvider>
  ),
});

export const Neutral = story((toast) => toast.show({ title: 'Note moved to “Inbox”', durationMs: LONG }));
export const Danger = story((toast) => toast.show({ type: 'danger', title: 'The note could not be saved', durationMs: LONG }));
export const WithLeadingIcon = story((toast) => toast.show({ leading: <AppIcon icon="circleTick" />, title: 'Copied link', durationMs: LONG }));
export const HorizontalActions = story((toast) => toast.show({
  title: 'Note moved to Trash',
  actions: (dismiss, size) => <Button size={size} onClick={dismiss}>Undo</Button>,
  durationMs: LONG,
}));
export const VerticalWithDescription = story((toast) => toast.show({
  layout: 'vertical',
  title: 'Update available',
  children: 'Restart to finish installing the latest version.',
  hasFooterDivider: true,
  actions: (dismiss, size) => (
    <>
      <Button size={size} onClick={dismiss}>Later</Button>
      <Button size={size} variant="primary" onClick={dismiss}>Restart</Button>
    </>
  ),
  durationMs: LONG,
}));
export const BottomRight = story((toast) => toast.show({ position: 'bottom-right', title: 'Synced just now', durationMs: LONG }));
export const NotDismissable = story((toast) => toast.show({ title: 'Working…', isDismissable: false, durationMs: LONG }));

export const PriorityReplacement = {
  render: () => (
    <ToastProvider>
      <Launcher label="Show confirmation" show={(toast) => toast.show({ title: 'Saved', durationMs: LONG })} />
      <Launcher label="Show error" show={(toast) => toast.fail('Could not save')} />
    </ToastProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show confirmation' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    await userEvent.click(canvas.getByRole('button', { name: 'Show error' }));
    // An error outranks a routine confirmation and uses an assertive live region.
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
    await userEvent.click(canvas.getByRole('button', { name: 'Show confirmation' }));
    // A routine confirmation never replaces an error on screen.
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not save'));
  },
};
