import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { CreateCards } from '../../../packages/ui/src/features/collection/CreateCards.jsx';

export default { title: 'Features/Collection/CreateCards', component: CreateCards };

const today = new Date(2026, 11, 25);
const Frame = ({ width = 480, children }) => <div style={{ width, padding: 16 }}>{children}</div>;
const ids = ['new-note', 'open-todays-daily-note', 'new-task', 'new-template'];
const handlers = () => Object.fromEntries(ids.map(id => [id, fn()]));

/** The New tab page's cards at its 480px column. Each card is one button: click, Enter or Space. */
export const Default = {
  render: args => <Frame><CreateCards {...args} /></Frame>,
  args: { handlers: handlers(), today },
  play: async ({ canvasElement, args }) => {
    await expect(canvasElement.querySelector('.create-cards__day-badge')).toHaveTextContent('25th');
    const buttons = within(canvasElement).getAllByRole('button');
    await expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['Note', 'Today’s daily note', 'Task', 'Template']);
    for (const [index, id] of ids.entries()) {
      await userEvent.click(buttons[index]);
      await expect(args.handlers[id]).toHaveBeenCalledTimes(1);
    }
    buttons[2].focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.handlers['new-task']).toHaveBeenCalledTimes(2);
    buttons[2].blur();
  },
};

export const Dark = { ...Default, args: { handlers: handlers(), today }, globals: { theme: 'dark' } };

export const TaskUnavailable = {
  render: args => <Frame><CreateCards {...args} /></Frame>,
  args: { handlers: handlers(), unavailable: { 'new-task': 'Coming soon' }, today },
  play: async ({ canvasElement, args }) => {
    const task = canvasElement.querySelector('[data-card="new-task"]');
    await expect(task).toHaveAttribute('data-disabled');
    await expect(task).toHaveTextContent('Coming soon');
    await expect(within(task).queryByRole('button')).toBeNull();
    await userEvent.click(task);
    await expect(args.handlers['new-task']).not.toHaveBeenCalled();
    await expect(within(canvasElement).getAllByRole('button')).toHaveLength(3);
  },
};

/** A narrow split pane: two by two. */
export const Narrow = {
  render: args => <Frame width={300}><CreateCards {...args} /></Frame>,
  args: { handlers: handlers(), today },
};

/** The window cannot write (frozen): dimmed, and not focusable. */
export const Disabled = {
  render: () => <Frame><CreateCards handlers={{}} today={today} /></Frame>,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryAllByRole('button')).toHaveLength(0);
  },
};
