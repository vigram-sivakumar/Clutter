import React, { useState } from 'react';
import { expect, userEvent, waitFor, within, screen } from 'storybook/test';
import { SidebarNoteEntry } from '../../../packages/ui/src/features/sidebar/SidebarNoteEntry.jsx';
import { NoteEditDialog } from '../../../packages/ui/src/features/page/NoteEditDialog.jsx';
import { buildResourceMenu } from '../../../packages/ui/src/features/resource-actions/buildResourceMenu.ts';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { Folder } from '../../../packages/ui/src/features/sidebar/notes/Folder.jsx';

export default { title: 'Features/Note actions' };

function RenameExample() {
  const [item, setItem] = useState({ id: 'note', title: 'Project plan', rawTitle: 'Project plan', revision: 1 });
  const [open, setOpen] = useState(false);
  return <div className="sidebar" style={{ width: 280 }}>
    <SidebarNoteEntry item={item}
      menu={handlers => ({ ...buildResourceMenu({ kind: 'note', ...item }, handlers), open, onOpenChange: setOpen })}
      prepareRename={async () => ({})} onRename={async (_id, _captured, title) => setItem(value => ({ ...value, title, rawTitle: title }))} />
  </div>;
}
export const InlineRename = {
  render: () => <RenameExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'More actions' }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const field = canvas.getByRole('textbox', { name: 'Note title' });
    expect(field).toHaveFocus();
    await userEvent.keyboard('{End} v2{Enter}');
    await waitFor(() => expect(canvas.queryByRole('textbox')).toBeNull());
    expect(canvas.getByText('Project plan v2')).toBeVisible();
    canvas.getByRole('button', { name: 'More actions' }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    await userEvent.keyboard(' discarded{Escape}');
    expect(canvas.getByText('Project plan v2')).toBeVisible();
  },
};
function EditExample() {
  const [open, setOpen] = useState(true);
  const [target, setTarget] = useState({ page: { pageId: 'note', title: 'Project plan' }, metadata: { description: 'Team planning', icon: { type: 'emoji', emoji: '🍋' } } });
  return <><Button onClick={() => setOpen(true)}>Edit note</Button>{open && <NoteEditDialog target={target} onClose={() => setOpen(false)}
    onSubmit={async (title, icon, description) => setTarget(value => ({ ...value, page: { ...value.page, title }, metadata: { ...value.metadata, description, ...(icon !== undefined ? { icon } : {}) } }))} />}</>;
}
export const EditDetails = {
  render: () => <EditExample />,
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Edit note' });
    const title = within(dialog).getByRole('textbox', { name: 'Note title' });
    await userEvent.clear(title);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }));
    expect(await screen.findByRole('textbox', { name: 'Note title' })).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  },
};

function DuplicateMenuExample() {
  const [open, setOpen] = useState(null);
  const [called, setCalled] = useState('');
  const menu = (kind, id) => handlers => ({ ...buildResourceMenu({ kind, id },
    { ...handlers, duplicate: target => setCalled(target) }), open: open === id,
    onOpenChange: value => setOpen(value ? id : null) });
  return <div className="sidebar" style={{ width: 280 }}>
    <SidebarNoteEntry item={{ id: 'note', title: 'Project plan' }} menu={menu('note', 'note')} />
    <Folder title="Projects" folderId="folder" menu={menu('folder', 'folder')} hasCaret={false} />
    <output aria-label="Duplicated resource">{called}</output>
  </div>;
}
export const DuplicateMenus = {
  render: () => <DuplicateMenuExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const buttons = canvas.getAllByRole('button', { name: 'More actions' });
    for (const [index, id] of ['note', 'folder'].entries()) {
      buttons[index].focus();
      await userEvent.keyboard('{Enter}');
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Duplicate' }));
      await waitFor(() => expect(canvas.getByLabelText('Duplicated resource')).toHaveTextContent(id));
      expect(canvas.queryByRole('textbox')).toBeNull();
    }
  },
};
