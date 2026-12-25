import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Input } from '../../../packages/ui/src/components/input/Input.jsx';
import { Search } from '../../../packages/ui/src/components/search/Search';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { Case, Section } from '../storyHelpers.jsx';

export default { title: 'Components/Input', component: Input };

export const Variants = {
  render: () => (
    <div style={{ display: 'grid', gap: 12, maxWidth: 360 }}>
      <Case name="default (background and border)"><Input aria-label="Name" defaultValue="Folder name" /></Case>
      <Case name="size=&quot;large&quot;"><Input aria-label="Large" size="large" defaultValue="Large input" /></Case>
      <Case name="placeholder"><Input aria-label="Title" placeholder="Untitled" /></Case>
      <Case name="hasBackground={false}"><Input aria-label="No background" hasBackground={false} defaultValue="Border only" /></Case>
      <Case name="hasBorder={false}"><Input aria-label="No border" hasBorder={false} defaultValue="Background only" /></Case>
      <Case name="plain (neither)"><Input aria-label="Plain" hasBackground={false} hasBorder={false} defaultValue="Plain" /></Case>
      <Case name="leading"><Input aria-label="Leading" leading={<AppIcon icon="tag" />} defaultValue="Tagged" /></Case>
      <Case name="trailing">
        <Input aria-label="Trailing" defaultValue="Clearable"
          trailing={<Button isIconOnly size="small" aria-label="Clear" interaction="subtle"><AppIcon icon="dismiss" /></Button>} />
      </Case>
      <Case name="multiline"><Input aria-label="Description" multiline defaultValue={'First line\nSecond line'} /></Case>
      <Case name="disabled"><Input aria-label="Disabled" disabled defaultValue="Disabled" /></Case>
      <Case name="readOnly"><Input aria-label="Read only" readOnly defaultValue="Read only" /></Case>
      <Case name="aria-invalid"><Input aria-label="Invalid" aria-invalid="true" defaultValue="Invalid" /></Case>
    </div>
  ),
};

export const Typing = {
  render: () => <Input aria-label="Name" defaultValue="Folder" />,
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Name' });
    await userEvent.click(field);
    await userEvent.type(field, ' two');
    expect(field).toHaveValue('Folder two');
  },
};

function ControlledMultiline() {
  // Production (NewFolderContent) always passes value; Input grows on the render that follows each change.
  const [value, setValue] = useState('');
  return <Input aria-label="Description" multiline value={value} onChange={(event) => setValue(event.target.value)} />;
}

export const MultilineGrows = {
  render: () => <ControlledMultiline />,
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Description' });
    const before = field.getBoundingClientRect().height;
    await userEvent.click(field);
    await userEvent.type(field, '1{Enter}2{Enter}3{Enter}4{Enter}5{Enter}6');
    expect(field.getBoundingClientRect().height).toBeGreaterThan(before);
  },
};

function SearchExample({ clearButton }) {
  const [value, setValue] = useState('');
  return (
    <Search aria-label="Search" placeholder="Search" value={value} clearButton={clearButton}
      onChange={(event) => setValue(event.target.value)} onClear={() => setValue('')} />
  );
}

export const SearchField = {
  render: () => (
    <Section title="Search" direction="column">
      <Case name="default clear button"><SearchExample /></Case>
      <Case name="clearButton=&quot;round&quot;"><SearchExample clearButton="round" /></Case>
    </Section>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [field] = canvas.getAllByRole('searchbox', { name: 'Search' });
    expect(canvas.queryByRole('button', { name: 'Clear search' })).toBeNull();
    await userEvent.type(field, 'notes');
    const [clear] = canvas.getAllByRole('button', { name: 'Clear search' });
    await userEvent.click(clear);
    expect(field).toHaveValue('');
  },
};
