import type { ReactNode } from 'react';
import { Overlay } from '../overlay/Overlay';
import type { CenteredOverlayProps } from '@components/overlay/Overlay.types';
import './Dialog.css';

export interface DialogProps extends Pick<
  CenteredOverlayProps,
  | 'open'
  | 'onClose'
  | 'returnFocusRef'
  | 'backdrop'
  | 'scrim'
  | 'animate'
  | 'top'
  | 'dismissible'
  | 'dragRegion'
  | 'aria-label'
> {
  size?: 'small' | 'medium' | 'large';

  className?: string;
  children: ReactNode;
}

export function Dialog({
  className,
  size = 'medium',
  backdrop = 'tinted',
  animate = true,
  children,
  ...overlayProps
}: DialogProps) {
  const dialogClassName = ['dialog', `dialog--${size}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <Overlay
      {...overlayProps}
      position="centered"
      modal={backdrop !== false}
      backdrop={backdrop}
      animate={animate}
      className={dialogClassName}
    >
      {children}
    </Overlay>
  );
}
