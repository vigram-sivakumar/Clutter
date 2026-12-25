import React, { useRef, useState } from 'react';
import { expect, fireEvent, screen, userEvent, waitFor, within } from 'storybook/test';
import { useContextMenu } from '../../../packages/ui/src/components/context-menu/ContextMenu.jsx';
import { buildCollectionItemMenu } from '../../../packages/ui/src/features/resource-actions/buildResourceMenu.ts';
import { MoveDestinationPicker } from '../../../packages/ui/src/components/move-destination-picker/MoveDestinationPicker';
import { Card } from '../../../packages/ui/src/components/card/Card.jsx';

// A right-click menu is the "More actions" menu opened at the pointer. The items here are the collection item menu a note gets
// on a folder page (Edit, not Rename).
function Example() {
  const [choice, setChoice] = useState('');
  const { show, element } = useContextMenu();
  const menu = () => buildCollectionItemMenu({ kind: 'note', id: 'apple', favorite: false }, {
    edit: () => setChoice('edit'), 'toggle-favorite': () => setChoice('favorite'), duplicate: () => setChoice('duplicate'),
    'move-to': () => setChoice('move'), trash: () => setChoice('trash'),
  });
  return (
    <div style={{ width: 240, minHeight: 320, padding: 16 }}>
      <Card title="Apple" emoji="🍎" description="Right-click this card" aria-label="Apple" onContextMenu={event => show(event, menu())} />
      <output aria-live="polite">{choice}</output>
      {element}
    </div>
  );
}

export default { title: 'Components/ContextMenu' };

export const Default = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    fireEvent.contextMenu(canvas.getByLabelText('Apple'), { clientX: 40, clientY: 40 });
    const menu = await screen.findByRole('menu');
    const labels = within(menu).getAllByRole('menuitem').map(item => item.textContent);
    expect(labels.slice(0, 3)).toEqual(['Edit', 'Favorite', 'Duplicate']);
    expect(labels).not.toContain('Rename');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Duplicate' }));
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('duplicate'));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  },
};

const folders = ['Recipes', 'Groceries', 'Meal plans'].map(title => ({ id: title, title, level: 0, parentId: null }));
function HandoffExample() {
  const [move, setMove] = useState(null);
  const anchorRef = useRef(null), returnFocusRef = useRef(null);
  const { show, element, openChild } = useContextMenu();
  const menu = () => buildCollectionItemMenu({ kind: 'note', id: 'apple', favorite: false }, {
    edit: () => {}, duplicate: () => {}, 'move-to': () => openChild(context => {
      anchorRef.current = context.trigger;
      returnFocusRef.current = context.returnFocus;
      setMove(context);
    }), trash: () => {},
  });
  return (
    <div style={{ width: 240, minHeight: 520, padding: 16 }}>
      <Card title="Apple" emoji="🍎" description="Right-click, then Move to" aria-label="Apple" onContextMenu={event => show(event, menu())} />
      {element}
      <MoveDestinationPicker open={Boolean(move)} anchorRef={anchorRef} returnFocusRef={returnFocusRef}
        side="bottom" alignment="start" offset={0} items={folders} onSelect={() => {}}
        onClose={() => { move?.onClose(); setMove(null); }} onEscape={() => { move?.onEscape(); setMove(null); }} />
    </div>
  );
}

/** Move to opens where the menu was, the item stays marked, and Escape returns to the menu. */
export const HandsOffToPicker = {
  render: () => <HandoffExample />,
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByLabelText('Apple');
    fireEvent.contextMenu(card, { clientX: 120, clientY: 60 });
    await userEvent.click(await screen.findByRole('menuitem', { name: /Move to…/ }));
    await screen.findByRole('dialog', { name: 'Move to' });
    expect(card).toHaveAttribute('data-context-open');
    await userEvent.keyboard('{Escape}');
    await screen.findByRole('menu');
    expect(card).toHaveAttribute('data-context-open');
  },
};

export const Dark = { ...Default, globals: { theme: 'dark' }, play: undefined };
