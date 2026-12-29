import React, { useState } from 'react';
import { expect, within } from 'storybook/test';
import { SchedulePill } from '../../../packages/ui/src/components/schedule-picker/SchedulePill.jsx';

export default { title: 'Components/Schedule pill', component: SchedulePill };

function Example({ initialValue = {}, disabled = false }) {
  const [value, setValue] = useState(initialValue);
  return <SchedulePill value={value} onChange={setValue} disabled={disabled} />;
}

export const Empty = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Schedule task' });
    expect(button.getBoundingClientRect().width).toBeCloseTo(20, 1);
    expect(button.getBoundingClientRect().height).toBeCloseTo(20, 1);
    expect(button.querySelector('svg')).toHaveAttribute('width', '12');
    expect(button.querySelector('.app-icon').getBoundingClientRect().width).toBeCloseTo(12, 1);
    expect(getComputedStyle(button).fontSize).toBe('12px');
    expect(getComputedStyle(button).paddingInlineStart).toBe('4px');
    expect(getComputedStyle(button).paddingInlineEnd).toBe('4px');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveClass('button--ghost', 'button--xs');
  },
};
export const DateOnly = { render: () => <Example initialValue={{ date: '2026-12-29' }} /> };
export const WithTime = { render: () => <Example initialValue={{ date: '2026-12-29', time: '09:10' }} /> };
export const Repeating = {
  render: () => <Example initialValue={{ date: '2026-12-29', time: '09:10', repeat: { frequency: 'daily', interval: 1 } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: /^Reschedule:/ });
    expect(button).toHaveClass('button--ghost', 'button--xs');
    expect(button.querySelector('[data-icon="repeat"]')).not.toBeNull();
    expect(getComputedStyle(button).fontSize).toBe('12px');
    expect(button.querySelector('svg')).toHaveAttribute('width', '12');
    expect(getComputedStyle(button).paddingInlineStart).toBe(getComputedStyle(button).paddingInlineEnd);
  },
};
export const Disabled = {
  render: () => <Example initialValue={{ date: '2026-12-29' }} disabled />,
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByRole('button', { name: /^Reschedule:/ })).toBeDisabled();
  },
};
