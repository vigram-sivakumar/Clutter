import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { RoundIconButton } from '../../../packages/ui/src/components/button/RoundIconButton';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { Case, Section } from '../storyHelpers.jsx';

export default {
  title: 'Components/Button',
  component: Button,
};

export const States = {
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
      <Button>Default</Button>
      <Button variant="primary">Primary</Button>
      <Button variant="outline">Outline</Button>
      <Button isActive>Selected</Button>
      <Button disabled>Disabled</Button>
      <Button aria-haspopup="menu" aria-expanded="true">Expanded</Button>
    </div>
  ),
};

export const Dark = { ...States, globals: { theme: 'dark' } };

const VARIANTS = ['ghost', 'filled', 'outline', 'outline-fill', 'primary', 'danger', 'outline-danger', 'ghost-danger'];
const NEUTRAL = ['ghost', 'filled', 'outline', 'outline-fill'];
const SIZES = ['large', 'medium', 'small', 'xs'];

export const VariantsAndSizes = {
  render: () => (
    <>
      {VARIANTS.map((variant) => (
        <Section key={variant} title={`variant="${variant}"`}>
          {SIZES.map((size) => (
            <Case key={size} name={size}>
              <Button variant={variant} size={size}>Label</Button>
            </Case>
          ))}
          <Case name="disabled"><Button variant={variant} disabled>Label</Button></Case>
          {NEUTRAL.includes(variant) && (
            // Production only marks neutral buttons active (menu triggers, emoji categories). On primary and
            // danger the active state fails colour contrast; that unused combination is a Phase 3 contract item.
            <Case name="isActive"><Button variant={variant} isActive>Label</Button></Case>
          )}
        </Section>
      ))}
    </>
  ),
};

export const IconsAndLinks = {
  render: () => (
    <>
      <Section title="Leading and trailing content">
        <Case name="leading"><Button leading={<AppIcon icon="plus" />}>New note</Button></Case>
        <Case name="trailing"><Button trailing={<AppIcon icon="caretDown" />}>Sort</Button></Case>
        <Case name="both">
          <Button leading={<AppIcon icon="folder" />} trailing={<AppIcon icon="caretDown" />}>Folder</Button>
        </Case>
      </Section>
      <Section title="isIconOnly (sizes)">
        {SIZES.map((size) => (
          <Case key={size} name={size}>
            <Button isIconOnly size={size} aria-label={`More ${size}`}><AppIcon icon="moreHorizontal" /></Button>
          </Case>
        ))}
      </Section>
      <Section title="interaction=&quot;subtle&quot;">
        <Case name="filled"><Button variant="filled" interaction="subtle">Subtle</Button></Case>
        <Case name="ghost icon">
          <Button isIconOnly interaction="subtle" aria-label="Dismiss"><AppIcon icon="dismiss" /></Button>
        </Case>
      </Section>
      <Section title="isLink">
        <Case name="link"><Button isLink>Learn more</Button></Case>
        <Case name="danger link"><Button isLink variant="danger">Delete</Button></Case>
      </Section>
    </>
  ),
};

export const RoundIcon = {
  render: () => (
    <Section title="RoundIconButton (always icon-only and named)">
      {['xs', 'small', 'medium', 'large'].map((size) => (
        <Case key={size} name={size}>
          <RoundIconButton icon="dismiss" size={size} aria-label={`Dismiss ${size}`} />
        </Case>
      ))}
      <Case name="disabled"><RoundIconButton icon="dismiss" aria-label="Dismiss disabled" disabled /></Case>
    </Section>
  ),
};

export const Activation = {
  args: { onClick: fn() },
  render: ({ onClick }) => (
    <div style={{ display: 'flex', gap: 12 }}>
      <Button onClick={onClick}>Activate</Button>
      <Button disabled onClick={onClick}>Disabled</Button>
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const active = canvas.getByRole('button', { name: 'Activate' });
    await userEvent.click(active);
    expect(args.onClick).toHaveBeenCalledTimes(1);
    active.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(args.onClick).toHaveBeenCalledTimes(3);
    await userEvent.click(canvas.getByRole('button', { name: 'Disabled' }));
    expect(args.onClick).toHaveBeenCalledTimes(3);
  },
};

export const KeyboardFocus = {
  render: () => (
    <div style={{ display: 'flex', gap: 12, padding: 8 }}>
      <Button>First</Button>
      <Button variant="primary">Second</Button>
      <Button variant="outline-fill">Third</Button>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.tab();
    expect(canvas.getByRole('button', { name: 'First' })).toHaveFocus();
    await userEvent.tab();
    expect(canvas.getByRole('button', { name: 'Second' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(canvas.getByRole('button', { name: 'First' })).toHaveFocus();
  },
};
