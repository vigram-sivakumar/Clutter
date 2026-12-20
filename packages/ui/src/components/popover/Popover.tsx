import React from 'react';
import type { ReactNode } from 'react';
import { Overlay } from '../overlay/Overlay';
import type { AnchoredOverlayProps } from '../overlay/Overlay.types';

export interface PopoverProps extends Pick<
  AnchoredOverlayProps,
  'anchorRef' | 'open' | 'onClose' | 'side' | 'alignment' | 'offset' | 'backdrop' | 'returnFocusRef' | 'suppressReturnFocusRef' | 'modal' | 'aria-label' | 'onEscape'
> {
  size?: 'small' | 'medium' | 'large' | 'fit-content';

  className?: string;
  children: ReactNode;
}

export function Popover({
  className,
  size = 'medium',
  children,
  ...overlayProps
}: PopoverProps) {
  const popoverClassName = ['popover', `popover--${size}`, className]
    .filter(Boolean)
    .join(' ');
  return (
    <Overlay {...overlayProps} className={popoverClassName}>
      {children}
    </Overlay>
  );
}
