import React, { useRef, useState } from 'react';

const CLICK_DISTANCE = 3;
const MIN_WIDTH = 280;
const MAX_WIDTH = 500;

function movedBeyondClick(event, press) {
  return Math.abs(event.clientX - press.x) > CLICK_DISTANCE ||
    Math.abs(event.clientY - press.y) > CLICK_DISTANCE;
}

export function SidebarResizeHandle({ collapsed, sidebarSlot, onResize, onToggle }) {
  const pressRef = useRef(null);
  const [resizing, setResizing] = useState(false);

  function start(event) {
    if (event.button !== 0 || pressRef.current) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    // The slot is zero-width while collapsed; measure the panel inside it, which is the width being resized.
    const width = sidebarSlot.current.firstElementChild?.getBoundingClientRect().width ?? 0;
    pressRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      collapsed,
      startWidth: width,
      lastWidth: width,
      moved: false,
    };
  }

  function move(event) {
    const press = pressRef.current;
    if (!press || press.pointerId !== event.pointerId) return;

    if (!press.moved) {
      if (!movedBeyondClick(event, press)) return;
      press.moved = true;
      if (!press.collapsed) setResizing(true);
    }
    if (collapsed || press.collapsed) return;

    const viewport = event.currentTarget.ownerDocument.defaultView;
    const maximum = Math.min(MAX_WIDTH, viewport.innerWidth / 2);
    const minimum = Math.min(MIN_WIDTH, maximum);
    const width = Math.min(maximum, Math.max(minimum, press.startWidth + event.clientX - press.x));
    if (width === press.lastWidth) return;
    press.lastWidth = width;
    onResize(width);
  }

  function finish(event) {
    const press = pressRef.current;
    if (!press || press.pointerId !== event.pointerId) return;

    pressRef.current = null;
    setResizing(false);
    if (event.type === 'pointerup' && press.collapsed === collapsed &&
      !press.moved && !movedBeyondClick(event, press)) {
      onToggle();
    }
  }

  return (
    <div
      className="sidebar-resize-handle"
      aria-hidden="true"
      data-resizing={resizing && !collapsed ? '' : undefined}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    >
      <div className="sidebar-resize-handle__bar" />
    </div>
  );
}
