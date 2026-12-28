import React from 'react';
import { expect, within } from 'storybook/test';
import { Progress } from '../../../packages/ui/src/components/progress/Progress.jsx';
import '../../../packages/ui/src/App.css';
import { Case, Section } from '../storyHelpers.jsx';

export default { title: 'Components/Progress', component: Progress };

export const States = {
  render: () => <Section title="Filled progress">
    <Case name="Not started"><Progress value={0} max={5} label="Not started" /></Case>
    <Case name="Partial"><Progress value={2} max={5} label="Partial" /></Case>
    <Case name="Half"><Progress value={1} max={2} label="Half" /></Case>
    <Case name="Complete"><Progress value={5} max={5} label="Complete" /></Case>
    <Case name="Empty"><Progress value={0} max={0} label="Empty" /></Case>
    <Case name="Clamped above maximum"><Progress value={7} max={5} label="Above maximum" /></Case>
    <Case name="Clamped below zero"><Progress value={-1} max={5} label="Below zero" /></Case>
    <Case name="Non-finite values"><Progress value={NaN} max={Infinity} label="Invalid" /></Case>
  </Section>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole('progressbar', { name: 'Not started' })).toHaveAttribute('aria-valuenow', '0');
    const partial = canvas.getByRole('progressbar', { name: 'Partial' });
    expect(partial).toHaveAttribute('aria-valuenow', '2');
    expect(partial).toHaveAttribute('aria-valuemax', '5');
    expect(partial).toHaveTextContent('2/5');
    expect(partial.querySelector('path.progress__value')).not.toBeNull();
    expect(canvas.getByRole('progressbar', { name: 'Half' })).toHaveAttribute('aria-valuetext', '1 of 2');
    const complete = canvas.getByRole('progressbar', { name: 'Complete' });
    expect(complete.querySelector('circle.progress__value')).not.toBeNull();
    expect(complete).toHaveTextContent('5/5');
    expect(canvas.getByRole('img', { name: 'Empty: 0 of 0' })).toHaveTextContent('0/0');
    expect(canvas.getByRole('progressbar', { name: 'Above maximum' })).toHaveAttribute('aria-valuenow', '5');
    expect(canvas.getByRole('progressbar', { name: 'Below zero' })).toHaveAttribute('aria-valuenow', '0');
    expect(canvas.getByRole('img', { name: 'Invalid: 0 of 0' }).innerHTML).not.toMatch(/NaN|Infinity/);
  },
};
