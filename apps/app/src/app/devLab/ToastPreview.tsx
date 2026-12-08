import { useRef, useState } from 'react';
import { Button } from '@components/button/Button';
import { ToastProvider, useToast, type ToastInput } from '@components/toast/ToastProvider';
import { toastButtonAction } from '@components/toast/toastButtonAction';
import type { ToastPosition } from '@components/toast/Toast';

const noop = () => {};
const samples: readonly { label: string; input: ToastInput }[] = [
  { label: 'Neutral', input: { title: 'Link copied' } },
  { label: 'Neutral restriction', input: { title: 'Unsupported file type. Only images and PDFs are supported' } },
  { label: 'Danger', input: { title: 'Couldn’t save changes', type: 'danger' } },
  { label: 'Undo', input: { title: 'Meeting notes archived', actions: toastButtonAction('Undo', noop, 'ghost') } },
  { label: 'Open', input: { title: 'Restored to Inbox', actions: toastButtonAction('Open', noop) } },
  { label: 'Danger + Undo', input: { title: 'Couldn’t archive 1 of 2 items', type: 'danger', actions: toastButtonAction('Undo', noop, 'ghost') } },
  { label: 'Persistent danger + Open', input: {
    title: <>Couldn’t save changes in “<span className="toast__name">Launch plan</span>”</>,
    type: 'danger', isDismissable: false, actions: toastButtonAction('Open', noop),
  } },
  { label: 'Persistent + Review', input: {
    title: <>Unsaved changes found in “<span className="toast__name">Launch plan</span>”</>,
    isDismissable: false, actions: toastButtonAction('Review', noop),
  } },
  { label: 'Long note name', input: {
    title: <>Couldn’t save changes in “<span className="toast__name">Quarterly planning notes for the whole product and design organisation, second draft</span>”</>,
    type: 'danger', isDismissable: false, actions: toastButtonAction('Open', noop),
  } },
  { label: 'Retry + Remove', input: {
    title: 'Unable to load cover image', isDismissable: false,
    actions: (_dismiss, size) => <><Button size={size} variant="ghost" onClick={noop}>Remove</Button><Button size={size} variant="outline" onClick={noop}>Retry</Button></>,
  } },
  { label: 'Change + Remove', input: {
    title: 'Unable to load cover image', isDismissable: false,
    actions: (_dismiss, size) => <><Button size={size} variant="ghost" onClick={noop}>Remove</Button><Button size={size} variant="outline" onClick={noop}>Change</Button></>,
  } },
  { label: 'Persistent without actions', input: { title: 'Unable to load cover image', isDismissable: false } },
  { label: 'Outline + Primary (example)', input: {
    title: 'Unsaved changes found', isDismissable: false,
    actions: (dismiss, size) => <><Button size={size} variant="outline" onClick={dismiss}>Later</Button><Button size={size} variant="primary" onClick={noop}>Review</Button></>,
  } },
  { label: 'Title + children', input: { title: 'Misplaced assets', children: '3 assets were found outside the Assets folder.', isDismissable: false, actions: toastButtonAction('Move to Assets', noop) } },
  { label: 'Children without actions', input: { title: 'Unsaved changes found', children: 'Review the recovered note before continuing.' } },
  { label: 'Outline action (new slot)', input: {
    title: '3 assets found in this folder', isDismissable: false,
    actions: (_dismiss, size) => <Button size={size} variant="outline" onClick={noop}>Move to Assets</Button>,
  } },
];

function PreviewControls() {
  const toast = useToast();
  const active = useRef<Partial<Record<ToastPosition, number>>>({});
  const [open, setOpen] = useState(true);
  const [position, setPosition] = useState<ToastPosition>('bottom-center');
  const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal');
  const [divider, setDivider] = useState(false);

  const clearPosition = (placement: ToastPosition) => {
    const id = active.current[placement];
    if (id !== undefined) toast.dismiss(id);
    delete active.current[placement];
  };
  const clear = () => {
    clearPosition('bottom-center');
    clearPosition('bottom-right');
  };
  const show = (index: number, placement = position) => {
    clearPosition(placement);
    const sample = samples[index];
    if (!sample) return;
    const id = toast.show({ ...sample.input, position: placement, layout, hasFooterDivider: divider });
    if (id !== null) active.current[placement] = id;
  };
  const changePosition = (placement: ToastPosition) => setPosition(placement);
  const showBoth = () => {
    clear();
    const right = toast.show({
      title: 'Misplaced assets', children: '3 assets were found outside the Assets folder.',
      position: 'bottom-right', layout: 'vertical', isDismissable: false, hasFooterDivider: divider,
      actions: toastButtonAction('Move to Assets', noop),
    });
    const center = toast.show({ title: 'Link copied' });
    if (right !== null) active.current['bottom-right'] = right;
    if (center !== null) active.current['bottom-center'] = center;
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
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <Button size="small" variant={layout === 'horizontal' ? 'primary' : 'outline'} onClick={() => setLayout('horizontal')}>Horizontal</Button>
            <Button size="small" variant={layout === 'vertical' ? 'primary' : 'outline'} onClick={() => setLayout('vertical')}>Vertical</Button>
            <Button size="small" variant={divider ? 'primary' : 'outline'} onClick={() => setDivider(!divider)}>Footer divider</Button>
          </div>
          <Button size="small" variant="outline" onClick={showBoth}>Show both positions</Button>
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
