import type { ReactNode } from 'react';
import { TauriDragStrip } from '@components/tauri-drag-strip/TauriDragStrip';
import './StartupFrame.css';

interface StartupFrameProps {
  tone?: 'status' | 'error';
  /**
   * A decorative layer filling the frame, painted under the drag strip and the message (e.g. the animated
   * gradient on the Welcome screen). It must not take clicks.
   */
  backdrop?: ReactNode;
  loading?: boolean;
  fading?: boolean;
  children: ReactNode;
}

/**
 * The themed opening, error and restart surface. During initial opening it
 * covers the workspace until reveal, with the existing window drag strip.
 */
export function StartupFrame({ tone = 'status', backdrop, loading = false, fading = false, children }: StartupFrameProps) {
  return (
    <div
      className="startup-frame"
      data-tone={tone}
      data-fading={fading || undefined}
      role={loading ? undefined : tone === 'error' ? 'alert' : 'status'}
    >
      {backdrop}
      <TauriDragStrip />
      {loading ? children : <p className="startup-frame__message">{children}</p>}
    </div>
  );
}
