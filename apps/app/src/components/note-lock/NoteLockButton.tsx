import { useEffect, useId, useState } from 'react';
import { Button, type ButtonProps } from '@components/button/Button';
import { DEFAULT_ICON_SIZE, DEFAULT_ICON_STROKE_WIDTH } from '@shared/icon/iconDefaults';
import './NoteLockButton.css';

type Phase = 'hidden' | 'locking' | 'locked' | 'unlocking';
const LOCK_MS = 300;
const UNLOCK_MS = 950; // 300ms spring, 500ms hold, 150ms fade

/** Driven by the persisted state, not a speculative click. Every surface uses the same motion. */
export function NoteLockButton({ locked, onUnlock, size = 'xs' }: {
  locked: boolean;
  onUnlock(): void;
  size?: ButtonProps['size'];
}) {
  const clip = useId();
  const [previous, setPrevious] = useState(locked);
  const [phase, setPhase] = useState<Phase>(locked ? 'locked' : 'hidden');
  if (previous !== locked) {
    setPrevious(locked);
    setPhase(locked ? 'locking' : 'unlocking');
  }
  useEffect(() => {
    if (phase !== 'locking' && phase !== 'unlocking') return;
    const id = setTimeout(() => setPhase(phase === 'locking' ? 'locked' : 'hidden'),
      phase === 'locking' ? LOCK_MS : UNLOCK_MS);
    return () => clearTimeout(id);
  }, [phase]);

  if (phase === 'hidden') return null;
  return (
    <Button
      className={`note-lock-button note-lock-button--${phase}`}
      size={size}
      variant="ghost"
      isIconOnly
      aria-label="Unlock note"
      title={locked ? 'Unlock note' : undefined}
      aria-hidden={!locked || undefined}
      disabled={!locked}
      tabIndex={locked ? 0 : -1}
      onPointerDown={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => { event.stopPropagation(); if (locked) onUnlock(); }}
    >
      <svg width={DEFAULT_ICON_SIZE} height={DEFAULT_ICON_SIZE} viewBox="0 0 16 16"
        fill="none" stroke="currentColor" strokeWidth={DEFAULT_ICON_STROKE_WIDTH}
        strokeLinecap="round" aria-hidden="true">
        <defs><clipPath id={clip}><rect x="0" y="0" width="16" height="6" /></clipPath></defs>
        <g clipPath={`url(#${clip})`}>
          <path className="note-lock-button__shackle" d="M5.5 6V5C5.5 3.61929 6.61929 2.5 8 2.5C9.38071 2.5 10.5 3.61929 10.5 5V9" />
        </g>
        <g className="note-lock-button__body">
          <path d="M5.5 6H10.5C11.8807 6 13 7.11929 13 8.5V10.5C13 12.1569 11.6569 13.5 10 13.5H6C4.34315 13.5 3 12.1569 3 10.5V8.5C3 7.11929 4.11929 6 5.5 6Z" />
          <rect x="7.5" y="9" width="1.2" height="2" rx=".6" fill="currentColor" stroke="none" />
        </g>
      </svg>
    </Button>
  );
}
