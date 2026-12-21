import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Calendar } from '../../../packages/ui/src/components/calendar/Calendar.jsx';
import { Case } from '../storyHelpers.jsx';

export default { title: 'Components/Calendar', component: Calendar };

const noted = new Set(['2026-03-03', '2026-03-14', '2026-03-20']);

function Example({ initialMode = 'month', weekStart, selected = '2026-03-10' }) {
  const [mode, setMode] = useState(initialMode);
  const [date, setDate] = useState(selected);
  return (
    <div style={{ width: 280 }}>
      <Calendar mode={mode} selectedDate={date} notedDates={noted} weekStart={weekStart}
        onModeChange={setMode} onSelectedDateChange={setDate} />
      <output aria-live="polite" style={{ display: 'block', marginTop: 8, color: 'var(--foreground-tertiary)' }}>Selected {date}</output>
    </div>
  );
}

export const Month = { render: () => <Example /> };
export const Week = { render: () => <Example initialMode="week" /> };
export const MondayStart = { render: () => <Example weekStart="monday" /> };
export const NoSelection = {
  render: () => (
    <div style={{ width: 280 }}><Calendar mode="month" selectedDate={undefined} onModeChange={() => {}} onSelectedDateChange={() => {}} /></div>
  ),
};

export const SelectAndNavigate = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /March 12, 2026/ }));
    expect(canvas.getByText('Selected 2026-03-12')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: /next/i }));
    expect(canvas.getByRole('grid', { name: 'April 2026' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: /previous/i }));
    expect(canvas.getByRole('grid', { name: 'March 2026' })).toBeVisible();
  },
};

export const ModeToggle = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Show week' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const monthCells = canvas.getAllByRole('gridcell').length;
    await userEvent.click(toggle);
    expect(canvas.getAllByRole('gridcell').length).toBeLessThan(monthCells);
    expect(canvas.getByRole('button', { name: 'Show month' })).toHaveAttribute('aria-expanded', 'false');
  },
};

export const GridKeyboardNavigation = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const start = canvas.getByRole('button', { name: /March 10, 2026/ });
    start.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(canvas.getByRole('button', { name: /March 11, 2026/ })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(canvas.getByRole('button', { name: /March 18, 2026/ })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{ArrowUp}');
    expect(canvas.getByRole('button', { name: /March 10, 2026/ })).toHaveFocus();
  },
};
