import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { RoundIconButton } from '../../../packages/ui/src/components/button/RoundIconButton';
import { ButtonGroup, ButtonGroupDivider } from '../../../packages/ui/src/components/button/ButtonGroup.jsx';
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
        <Case name="trailing"><Button trailing={<AppIcon icon="caretDown" size={12} />}>Sort</Button></Case>
        <Case name="both">
          <Button leading={<AppIcon icon="folder" />} trailing={<AppIcon icon="caretDown" size={12} />}>Folder</Button>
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
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const size of ['xs', 'small', 'medium', 'large']) {
      const button = canvas.getByRole('button', { name: `Dismiss ${size}` });
      expect(button.querySelector('svg')).toHaveAttribute('width', '16');
      expect(button.querySelector('svg')).toHaveAttribute('height', '16');
    }
  },
};

export const WhiteRoundIcon = {
  render: () => (
    <Section title="White circular image control">
      <Case name="Cover actions · 24px">
        <RoundIconButton icon="moreVertical" size="small" appearance="white" aria-label="Cover actions" />
      </Case>
      <Case name="disabled">
        <RoundIconButton icon="moreVertical" size="small" appearance="white" aria-label="Unavailable cover actions" disabled />
      </Case>
    </Section>
  ),
};

export const ForegroundRoundIcon = {
  render: () => (
    <Section title="Primary foreground circular control · 24px">
      <Case name="Arrow"><RoundIconButton icon="arrowRight" size="small" appearance="foreground" aria-label="Open task" /></Case>
      <Case name="Paragraph"><RoundIconButton icon="description" size="small" appearance="foreground" aria-label="Open task with content" /></Case>
      <Case name="Secondary foreground · Xsmall"><RoundIconButton icon="description" size="xs" appearance="foreground-secondary" aria-label="Task content at rest" /></Case>
      <Case name="Disabled"><RoundIconButton icon="arrowRight" size="small" appearance="foreground" aria-label="Unavailable task" disabled /></Case>
    </Section>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Open task' });
    expect(button).toHaveClass('round-icon-button--foreground');
    expect(button.getBoundingClientRect().width).toBeCloseTo(24, 1);
    expect(button.getBoundingClientRect().height).toBeCloseTo(24, 1);
    expect(canvas.getByRole('button', { name: 'Unavailable task' })).toBeDisabled();
  },
};

export const Indicator = {
  render: () => (
    <Section title="hasIndicator (accent dot, visual only; the label names the state)">
      {['ghost', 'outline', 'filled'].map((variant) => (
        <Case key={variant} name={variant}>
          <Button isIconOnly size="medium" variant={variant} hasIndicator aria-label={`View options ${variant}, changed from default`}><AppIcon icon="settings" /></Button>
        </Case>
      ))}
      <Case name="off"><Button isIconOnly size="medium" variant="outline" aria-label="View options"><AppIcon icon="settings" /></Button></Case>
      <Case name="with text"><Button hasIndicator>Filters</Button></Case>
    </Section>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const marked = canvas.getByRole('button', { name: 'View options outline, changed from default' });
    expect(marked.querySelector('.button__indicator')).not.toBeNull();
    expect(marked.querySelector('.button__indicator').getAttribute('aria-hidden')).toBe('true');
    expect(canvas.getByRole('button', { name: 'View options' }).querySelector('.button__indicator')).toBeNull();
  },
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

export const Groups = {
  render: () => (
    <div style={{ display: 'flex', gap: '24px', alignItems: 'center', flexWrap: 'wrap' }}>
      <Case name="One button">
        <ButtonGroup aria-label="Preferences">
          <Button isIconOnly size="medium" aria-label="View options"><AppIcon icon="settings" /></Button>
        </ButtonGroup>
      </Case>
      <Case name="Split button (action, divider, menu)">
        <ButtonGroup aria-label="Create">
          <Button isIconOnly size="medium" aria-label="New"><AppIcon icon="plus" /></Button>
          <ButtonGroupDivider />
          <Button isIconOnly size="medium" aria-label="Add options" aria-haspopup="menu" style={{ width: 'var(--space-16)' }}>
            <AppIcon icon="caretDown" size={12} />
          </Button>
        </ButtonGroup>
      </Case>
      <Case name="Several buttons">
        <ButtonGroup aria-label="Layout">
          <Button isIconOnly size="medium" aria-label="List"><AppIcon icon="multiLine" /></Button>
          <Button isIconOnly size="medium" isActive aria-label="Table"><AppIcon icon="table" /></Button>
          <Button isIconOnly size="medium" aria-label="Card"><AppIcon icon="card" /></Button>
        </ButtonGroup>
      </Case>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const groups = within(canvasElement).getAllByRole('group');
    await expect(groups).toHaveLength(3);
    await expect(within(groups[1]).getAllByRole('button')).toHaveLength(2);
    await expect(groups[1].querySelector('.button-group__divider')).not.toBeNull();
  },
};

export const GroupSizes = {
  render: () => (
    <div style={{ display: 'grid', gap: '16px' }}>
      {['xs', 'small', 'medium', 'large'].map((size) => (
        <div key={size} style={{ display: 'flex', gap: '24px', alignItems: 'center' }}>
          <Case name={`${size}: one button`}>
            <ButtonGroup aria-label={`Preferences ${size}`}>
              <Button isIconOnly size={size} aria-label={`View options ${size}`}><AppIcon icon="settings" /></Button>
            </ButtonGroup>
          </Case>
          <Case name={`${size}: split button`}>
            <ButtonGroup aria-label={`Create ${size}`}>
              <Button isIconOnly size={size} aria-label={`New ${size}`}><AppIcon icon="plus" /></Button>
              <ButtonGroupDivider />
              <Button isIconOnly size={size} aria-label={`Add options ${size}`} aria-haspopup="menu" style={{ width: 'var(--space-16)' }}>
                <AppIcon icon="caretDown" size={12} />
              </Button>
            </ButtonGroup>
          </Case>
          <Case name={`${size}: several buttons`}>
            <ButtonGroup aria-label={`Layout ${size}`}>
              <Button isIconOnly size={size} aria-label={`List ${size}`}><AppIcon icon="multiLine" /></Button>
              <Button isIconOnly size={size} isActive aria-label={`Table ${size}`}><AppIcon icon="table" /></Button>
              <Button isIconOnly size={size} aria-label={`Card ${size}`}><AppIcon icon="card" /></Button>
            </ButtonGroup>
          </Case>
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const heights = ['xs', 'small', 'medium', 'large'].map((size) => within(canvasElement).getByRole('group', { name: `Preferences ${size}` }).getBoundingClientRect().height);
    // The group grows with its buttons: each size is taller than the one before.
    await expect(heights[0]).toBeLessThan(heights[1]);
    await expect(heights[1]).toBeLessThan(heights[2]);
    await expect(heights[2]).toBeLessThan(heights[3]);
  },
};
