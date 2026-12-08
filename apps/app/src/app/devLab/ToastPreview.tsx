import { useRef, useState } from 'react';
import { Button } from '@components/button/Button';
import { ToastProvider, useToast, type ToastInput } from '@components/toast/ToastProvider';
import { toastButtonAction } from '@components/toast/toastButtonAction';
import type { ToastPosition } from '@components/toast/Toast';

const noop = () => {};
const samples: readonly { label: string; input: ToastInput }[] = [
  { label: 'Neutral', input: { text: 'Link copied' } },
  { label: 'Neutral restriction', input: { text: 'Unsupported file type. Only images and PDFs are supported' } },
  { label: 'Danger', input: { text: 'Couldn’t save changes', type: 'danger' } },
  { label: 'Undo', input: { text: 'Meeting notes archived', actions: toastButtonAction('Undo', noop, 'ghost') } },
  { label: 'Open', input: { text: 'Restored to Inbox', actions: toastButtonAction('Open', noop) } },
  { label: 'Danger + Undo', input: { text: 'Couldn’t archive 1 of 2 items', type: 'danger', actions: toastButtonAction('Undo', noop, 'ghost') } },
  { label: 'Persistent danger + Open', input: {
    text: <>Couldn’t save changes in “<span className="toast__name">Launch plan</span>”</>,
    type: 'danger', isDismissable: false, actions: toastButtonAction('Open', noop),
  } },
  { label: 'Persistent + Review', input: {
    text: <>Unsaved changes found in “<span className="toast__name">Launch plan</span>”</>,
    isDismissable: false, actions: toastButtonAction('Review', noop),
  } },
  { label: 'Long note name', input: {
    text: <>Couldn’t save changes in “<span className="toast__name">Quarterly planning notes for the whole product and design organisation, second draft</span>”</>,
    type: 'danger', isDismissable: false, actions: toastButtonAction('Open', noop),
  } },
  { label: 'Retry + Remove', input: {
    text: 'Unable to load cover image', isDismissable: false,
    actions: <><Button size="small" variant="ghost" onClick={noop}>Remove</Button><Button size="small" variant="outline" onClick={noop}>Retry</Button></>,
  } },
  { label: 'Change + Remove', input: {
    text: 'Unable to load cover image', isDismissable: false,
    actions: <><Button size="small" variant="ghost" onClick={noop}>Remove</Button><Button size="small" variant="outline" onClick={noop}>Change</Button></>,
  } },
  { label: 'Persistent without actions', input: { text: 'Unable to load cover image', isDismissable: false } },
  { label: 'Outline + Primary (example)', input: {
    text: 'Unsaved changes found', isDismissable: false,
    actions: (dismiss) => <><Button size="small" variant="outline" onClick={dismiss}>Later</Button><Button size="small" variant="primary" onClick={noop}>Review</Button></>,
  } },
  { label: 'Outline action (new slot)', input: {
    text: '3 assets found in this folder', isDismissable: false,
    actions: <Button size="small" variant="outline" onClick={noop}>Move to Assets</Button>,
  } },
];

function PreviewControls() {
  const toast = useToast();
  const active = useRef<number | null>(null);
  const [open, setOpen] = useState(true);
  const [position, setPosition] = useState<ToastPosition>('bottom-center');
  const [selected, setSelected] = useState<number | null>(null);

  const clear = () => {
    if (active.current !== null) toast.dismiss(active.current);
    active.current = null;
    setSelected(null);
  };
  const show = (index: number, placement = position) => {
    clear();
    const sample = samples[index];
    if (!sample) return;
    active.current = toast.show({ ...sample.input, position: placement });
    setSelected(index);
  };
  const changePosition = (placement: ToastPosition) => {
    setPosition(placement);
    if (selected !== null) show(selected, placement);
  };

  return (
    <aside aria-label="Development Toast preview" style={{
      position: 'fixed', top: 56, right: 16, zIndex: 'calc(var(--z-overlay) + 1)',
      maxWidth: 'min(336px, calc(100vw - 32px))', maxHeight: 'calc(100vh - 144px)',
      overflowY: 'auto', background: 'var(--surface-primary)', color: 'var(--foreground-primary)',
      borderRadius: 'var(--radius-md)', boxShadow: 'var(--ring-inner), var(--ring-outer), var(--shadow-md)',
      padding: 'var(--space-8)', fontSize: 'var(--text-ui-caption)',
    }}>
      <Button size="small" variant="outline" aria-expanded={open} onClick={() => {
        if (open) clear();
        setOpen(!open);
      }}>{open ? 'Hide Toast preview' : 'Toast preview'}</Button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <Button size="small" variant={position === 'bottom-center' ? 'primary' : 'outline'} onClick={() => changePosition('bottom-center')}>Bottom centre</Button>
            <Button size="small" variant={position === 'bottom-right' ? 'primary' : 'outline'} onClick={() => changePosition('bottom-right')}>Bottom right</Button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }}>
            {samples.map((sample, index) => (
              <Button key={sample.label} size="small" variant="outline" onClick={() => show(index)}>{sample.label}</Button>
            ))}
          </div>
          <Button size="small" variant="outline" onClick={clear}>Dismiss preview</Button>
          <span style={{ color: 'var(--foreground-secondary)' }}>Development only. Actions do not change files.</span>
        </div>
      )}
    </aside>
  );
}

/** Temporary, isolated preview. It uses the production Toast and provider without replacing real app messages. */
export function ToastPreview() {
  return <ToastProvider><PreviewControls /></ToastProvider>;
}
