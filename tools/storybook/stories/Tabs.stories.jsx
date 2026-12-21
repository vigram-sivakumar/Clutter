import React, { useState } from 'react';
import { expect, screen, userEvent, within } from 'storybook/test';
import { Tab, Tabs, tabPanelProps } from '../../../packages/ui/src/components/tabs/Tabs.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { Case } from '../storyHelpers.jsx';

export default { title: 'Components/Tabs', component: Tabs };

function Example({ variant, size, disabledTab }) {
  const [value, setValue] = useState('notes');
  return (
    <div style={{ display: 'grid', gap: 8, width: 320 }}>
      <Tabs id={`tabs-${variant}-${size}`} value={value} onValueChange={setValue} variant={variant} size={size} aria-label={`${variant} ${size} tabs`} panelId={`panel-${variant}-${size}`}>
        <Tab value="notes"><AppIcon icon="note" />Notes</Tab>
        <Tab value="tasks" hasIndicator>Tasks</Tab>
        <Tab value="tags" disabled={disabledTab}>Tags</Tab>
      </Tabs>
      <div {...tabPanelProps(`tabs-${variant}-${size}`, value, `panel-${variant}-${size}`)} style={{ color: 'var(--foreground-secondary)' }}>
        Panel: {value}
      </div>
    </div>
  );
}

export const Variants = {
  render: () => (
    <div style={{ display: 'grid', gap: 20 }}>
      {['filled', 'ghost', 'flat'].map((variant) => (
        <Case key={variant} name={`variant="${variant}"`}><Example variant={variant} size="large" /></Case>
      ))}
      <Case name="size small"><Example variant="filled" size="small" /></Case>
      <Case name="disabled tab"><Example variant="ghost" size="large" disabledTab /></Case>
    </div>
  ),
};

export const SelectionAndKeyboard = {
  render: () => <Example variant="filled" size="large" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [notes, tasks] = canvas.getAllByRole('tab');
    expect(notes).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(tasks);
    expect(tasks).toHaveAttribute('aria-selected', 'true');
    expect(notes).toHaveAttribute('aria-selected', 'false');
    // Every tab is a sequential stop; native activation selects.
    tasks.focus();
    await userEvent.tab();
    expect(canvas.getAllByRole('tab')[2]).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(canvas.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true');
    expect(canvas.getByRole('tabpanel')).toHaveTextContent('Panel: tags');
  },
};
