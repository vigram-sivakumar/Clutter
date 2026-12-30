import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Checkbox } from '../../../packages/ui/src/components/checkbox/Checkbox.jsx';
import { Caret } from '../../../packages/ui/src/components/caret/Caret.jsx';
import { Case, Section } from '../storyHelpers.jsx';

export default { title: 'Components/Checkbox', component: Checkbox };

export const States = {
  render: () => (
    <Section title="Checkbox">
      <Case name="unchecked"><Checkbox ariaLabel="Unchecked" /></Case>
      <Case name="checked"><Checkbox isChecked ariaLabel="Checked" /></Case>
      <Case name="half selected"><Checkbox isIndeterminate ariaLabel="Half selected" /></Case>
      <Case name="filled"><Checkbox filled ariaLabel="Filled" /></Case>
      <Case name="filled checked"><Checkbox filled isChecked ariaLabel="Filled checked" /></Case>
      <Case name="disabled"><Checkbox disabled ariaLabel="Disabled" /></Case>
      <Case name="disabled checked"><Checkbox disabled isChecked ariaLabel="Disabled checked" /></Case>
    </Section>
  ),
};

export const Large = {
  render: () => <Section title="20px glyph, 20px target">
    <Case name="unchecked"><Checkbox size="large" ariaLabel="Large unchecked" /></Case>
    <Case name="checked"><Checkbox size="large" isChecked ariaLabel="Large checked" /></Case>
    <Case name="mixed"><Checkbox size="large" isIndeterminate ariaLabel="Large mixed" /></Case>
  </Section>,
  play: async ({ canvasElement }) => {
    for (const box of within(canvasElement).getAllByRole('checkbox')) {
      expect(box.getBoundingClientRect().width).toBeCloseTo(20, 1);
      expect(box.querySelector('svg').getBoundingClientRect().width).toBeCloseTo(20, 1);
    }
  },
};

function Toggle() {
  const [checked, setChecked] = useState(false);
  return <Checkbox ariaLabel="Done" isChecked={checked} onCheckedChange={setChecked} />;
}

export const Toggling = {
  render: () => <Toggle />,
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole('checkbox', { name: 'Done' });
    expect(box).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(box);
    expect(box).toHaveAttribute('aria-checked', 'true');
    box.focus();
    await userEvent.keyboard(' ');
    expect(box).toHaveAttribute('aria-checked', 'false');
  },
};

function CaretToggle({ variant }) {
  const [open, setOpen] = useState(false);
  return <Caret variant={variant} isExpanded={open} aria-label={`Toggle ${variant}`} aria-expanded={open} onClick={() => setOpen(!open)} />;
}

export const Carets = {
  render: () => (
    <Section title="Caret">
      <Case name="tree collapsed"><Caret aria-label="Collapsed tree" aria-expanded={false} /></Case>
      <Case name="tree expanded"><Caret isExpanded aria-label="Expanded tree" aria-expanded /></Case>
      <Case name="dropdown collapsed"><Caret variant="dropdown" aria-label="Collapsed dropdown" aria-expanded={false} /></Case>
      <Case name="dropdown expanded"><Caret variant="dropdown" isExpanded aria-label="Expanded dropdown" aria-expanded /></Case>
      <Case name="disabled"><Caret disabled aria-label="Disabled caret" aria-expanded={false} /></Case>
      <Case name="decorative (hidden from AT)"><Caret decorative isExpanded /></Case>
      <Case name="placeholder slot"><Caret isPlaceholder /></Case>
    </Section>
  ),
};

export const CaretActivation = {
  render: () => <CaretToggle variant="tree" />,
  play: async ({ canvasElement }) => {
    const caret = within(canvasElement).getByRole('button', { name: 'Toggle tree' });
    expect(caret).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(caret);
    expect(caret).toHaveAttribute('aria-expanded', 'true');
  },
};
