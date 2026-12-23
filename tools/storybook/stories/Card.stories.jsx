import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Card } from '../../../packages/ui/src/components/card/Card.jsx';
import { TableThumbnail } from '../../../packages/ui/src/components/table/Table.jsx';
import { Case } from '../storyHelpers.jsx';
import { sampleWide } from '../sampleMedia.mjs';

export default { title: 'Components/Card', component: Card };

const Frame = ({ width = 240, children }) => <div style={{ width, display: 'grid', gap: 24 }}>{children}</div>;

// The body area a feature draws (a cover banner, then a preview); here a plain block stands in for it.
const Body = ({ cover = false }) => (
  <>
    {cover && <img src={sampleWide} alt="" style={{ width: '100%', height: 96, objectFit: 'cover', borderRadius: 'var(--radius-sm)', flex: 'none' }} />}
    <div style={{ flex: 1, minHeight: 0, background: 'var(--surface-sunken, var(--surface-hover))', borderRadius: 'var(--radius-sm)' }} />
  </>
);

export const Default = {
  render: () => (
    <Frame>
      <Card title="Fruit" icon="note" description="Apples, pears and plums" metadata={['Last edited Dec 22']} aspectRatio="4 / 5" divider>
        <Body cover />
      </Card>
    </Frame>
  ),
};

export const Dark = { ...Default, globals: { theme: 'dark' } };

export const Shapes = {
  render: () => (
    <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <Frame width={240}>
        <Case name="header only: the title is centered in the card"><Card title="Garden plan" emoji="🥕" /></Case>
        <Case name="header with description and two metadata lines"><Card title="Reading list" icon="note" description="Books for the winter" metadata={['Created Oct 3', 'Last edited Dec 14']} /></Case>
        <Case name="no icon: the caption lines sit flush with the title"><Card title="Untitled" metadata={['Last edited Dec 1']} /></Case>
      </Frame>
      <Frame width={240}>
        <Case name="fixed shape (4 / 5) with content to the bottom edge, no divider"><Card title="Fruit" emoji="🍎" description="Apples, pears and plums" aspectRatio="4 / 5"><Body /></Card></Case>
        <Case name="media above the details"><Card title="Cherry" emoji="🍒" media={<TableThumbnail src={sampleWide} label="Cherry" />} metadata={['Last edited Dec 22']} /></Case>
      </Frame>
      <Frame width={240}>
        <Case name="truncation: a long title, description and lines are cut, never wrapped">
          <Card title="A note whose title is long enough that it has to be cut with an ellipsis" icon="note" description="And a description that is cut too, because a card never wraps" metadata={['Last edited on a very long date line that is cut as well']} />
        </Case>
      </Frame>
    </div>
  ),
};

export const Activation = {
  args: { onOpen: fn() },
  render: (args) => (
    <Frame>
      <Case name="openable (click, Enter or Space), the second is the current one">
        <Card title="Fruit" icon="note" onOpen={args.onOpen} aria-label="Fruit" />
      </Case>
      <Case name="selected"><Card title="Garden plan" emoji="🥕" selected onOpen={args.onOpen} aria-label="Garden plan" /></Case>
      <Case name="inert (no onOpen: no role, not focusable)"><Card title="Inert card" icon="note" data-testid="inert" /></Case>
    </Frame>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const cards = canvas.getAllByRole('button');
    expect(cards).toHaveLength(2);
    expect(canvas.getByTestId('inert').hasAttribute('tabindex')).toBe(false);
    await userEvent.click(cards[0]);
    expect(args.onOpen).toHaveBeenCalledTimes(1);
    cards[1].focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(args.onOpen).toHaveBeenCalledTimes(3);
    expect(cards[1].getAttribute('aria-current')).toBe('true');
    expect(cards[0].getAttribute('aria-current')).toBeNull();
  },
};
