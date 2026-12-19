import React from 'react';
import { useLayoutEffect, useRef } from 'react';
import type { PointerDragSession } from '../../interaction/usePointerDrag';
import { createDragVisuals } from './dragVisuals';

export { DRAG_GHOST_SIZE_ATTRIBUTE, DRAG_GHOST_WIDTH_PX } from './dragVisuals';

interface DragGhostProps {
  readonly session: PointerDragSession;
  readonly others?: readonly HTMLElement[];
  readonly count?: number;
}

/**
 * The drag visuals of a drag whose host ends them by unmounting this (the sidebar tree, the property list): it
 * starts the one shared system (`dragVisuals.ts`) for `session` and disposes it with the component. It renders
 * nothing: the ghost lives in the system's own overlay.
 */
export function DragGhost({ session, others, count }: DragGhostProps) {
  const group = useRef({ others, count });
  group.current = { others, count };
  useLayoutEffect(() => {
    const visuals = createDragVisuals();
    visuals.start(session, group.current.others, group.current.count);
    return () => visuals.dispose();
  }, [session]);

  return null;
}
