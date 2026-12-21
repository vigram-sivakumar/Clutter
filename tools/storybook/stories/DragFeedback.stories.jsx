import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DragGhost } from '../../../packages/ui/src/components/drag-ghost/DragGhost';
import { DropFeedback } from '../../../packages/ui/src/components/drag-ghost/DropFeedback';
import { Entry } from '../../../packages/ui/src/components/entry/Entry.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { usePointerDrag } from '../../../packages/ui/src/interaction/usePointerDrag';

export default { title: 'Components/Drag feedback' };

function Draggable() {
  const { drag, press } = usePointerDrag({});
  return (
    <div style={{ width: 280, display: 'grid', gap: 2 }}>
      <Entry leading={<AppIcon icon="note" />} onPointerDown={(event) => press(event, 'row-a')}>Drag this row</Entry>
      <Entry leading={<AppIcon icon="note" />}>Another row</Entry>
      {drag && <DragGhost session={drag.session} />}
    </div>
  );
}

export const GhostFollowsPointer = {
  render: () => <Draggable />,
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByText('Drag this row').closest('.entry');
    const rect = row.getBoundingClientRect();
    const start = { x: rect.left + 20, y: rect.top + 10 };
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: row, coords: { clientX: start.x, clientY: start.y } },
      { coords: { clientX: start.x + 40, clientY: start.y + 40 } },
    ]);
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-pointer-drag'));
    await userEvent.keyboard('{Escape}');
    await userEvent.pointer({ keys: '[/MouseLeft]' });
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-pointer-drag'));
  },
};

export const DropIndicators = {
  render: () => (
    <div style={{ position: 'relative', height: 160, width: 320 }}>
      <DropFeedback shape={{ kind: 'inside', rect: { top: 20, left: 20, width: 240, height: 28 } }} />
      <DropFeedback shape={{ kind: 'insert', line: { y: 80, left: 20, width: 240 } }} />
      <DropFeedback shape={{ kind: 'insert', line: { y: 100, left: 280, width: 0, height: 40 } }} />
    </div>
  ),
};
