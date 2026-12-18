import React from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';

export interface MenuPoint {
  readonly x: number;
  readonly y: number;
}

/** A zero-size viewport positioning witness, never an action or focus target. */
export function MenuPointAnchor({
  point,
  anchorRef,
}: {
  point: MenuPoint;
  anchorRef: RefObject<HTMLSpanElement>;
}) {
  return createPortal(
    <span
      ref={anchorRef}
      aria-hidden="true"
      data-menu-point=""
      style={{
        position: 'fixed',
        left: point.x,
        top: point.y,
        width: 0,
        height: 0,
        pointerEvents: 'none',
      }}
    />,
    document.body
  );
}
