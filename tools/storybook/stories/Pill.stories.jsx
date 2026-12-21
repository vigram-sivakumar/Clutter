import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Pill } from '../../../packages/ui/src/components/pill/Pill';
import { CountBadge } from '../../../packages/ui/src/components/count-badge/CountBadge.jsx';
import { DateLabel } from '../../../packages/ui/src/components/date-label/DateLabel.jsx';
import { Case, Section } from '../storyHelpers.jsx';

export default { title: 'Components/Pill', component: Pill };

export const Variants = {
  render: () => (
    <>
      {['default', 'small'].map((size) => (
        <Section key={size} title={`size="${size}"`}>
          {['neutral', 'accent-subtle', 'accent-solid'].map((variant) => (
            <Case key={variant} name={variant}><Pill size={size} variant={variant}>Project</Pill></Case>
          ))}
          <Case name="clickable (navigate)"><Pill size={size} label="Project" onNavigate={() => {}}>Project</Pill></Case>
          <Case name="removable"><Pill size={size} onRemove={() => {}} removeLabel="Remove project">Project</Pill></Case>
        </Section>
      ))}
      <Section title="Truncation">
        <div style={{ width: 120 }}><Pill>A very long tag name that must truncate</Pill></div>
      </Section>
    </>
  ),
};

export const Activation = {
  args: { onNavigate: fn(), onRemove: fn() },
  render: ({ onNavigate, onRemove }) => (
    <Pill label="Project" onNavigate={onNavigate} onRemove={onRemove} removeLabel="Remove tag">Project</Pill>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByRole('button', { name: 'Project' });
    await userEvent.click(pill);
    expect(args.onNavigate).toHaveBeenCalledTimes(1);
    pill.focus();
    await userEvent.keyboard('{Enter}');
    expect(args.onNavigate).toHaveBeenCalledTimes(2);
    await userEvent.click(canvas.getByLabelText('Remove tag'));
    expect(args.onRemove).toHaveBeenCalledTimes(1);
    expect(args.onNavigate).toHaveBeenCalledTimes(2);
  },
};

export const Badges = {
  render: () => (
    <>
      <Section title="CountBadge">
        <Case name="medium"><CountBadge count={3} /></Case>
        <Case name="small"><CountBadge count={3} size="small" /></Case>
        <Case name="capped at 99+"><CountBadge count={250} /></Case>
        <Case name="custom max"><CountBadge count={12} max={9} /></Case>
        <Case name="zero renders nothing"><CountBadge count={0} /></Case>
      </Section>
      <Section title="DateLabel">
        <Case name="date"><DateLabel date={14} /></Case>
        <Case name="today"><DateLabel isToday /></Case>
      </Section>
    </>
  ),
};
