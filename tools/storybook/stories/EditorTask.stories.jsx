import React from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { taskSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Task',
  args: { variant: 'filled', readOnly: false, selected: false, hasContent: false, width: 640 },
  argTypes: {
    variant: { control: 'select', options: Object.keys(taskSamples) },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    hasContent: { control: 'boolean', description: 'Presentation only: show the task NoteCard at rest for a task page with content.' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ variant, ...args }) => <EditorStage {...args} sample={taskSamples[variant]} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
  },
};

export const Filled = {};
export const Geometry = {
  args: { variant: 'withoutDetails' },
  play: async ({ canvasElement }) => {
    const checkbox = await within(canvasElement).findByRole('checkbox', { name: 'Task completion' });
    await waitFor(() => expect(checkbox).toBeEnabled());
    const block = canvasElement.querySelector('.task-block');
    const style = getComputedStyle(block);
    expect(block.getBoundingClientRect().height).toBeCloseTo(28, 1);
    expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(['2px', '6px', '2px', '6px']);
    expect(style.borderRadius).toBe('4px');
    expect(style.columnGap).toBe('0px');
    expect(checkbox).toHaveClass('checkbox');
    expect(checkbox.tagName).toBe('BUTTON');
    expect(checkbox.parentElement).toHaveClass('task-block__leading');
    expect(checkbox.getBoundingClientRect().width).toBeCloseTo(20, 1);
    const glyph = checkbox.querySelector('svg').getBoundingClientRect();
    expect(glyph.width).toBeCloseTo(16, 1);
    expect(glyph.left - block.getBoundingClientRect().left).toBeCloseTo(10, 1);
    expect(glyph.top - block.getBoundingClientRect().top).toBeCloseTo(6, 1);
    expect(checkbox.parentElement.getBoundingClientRect().width).toBeCloseTo(24, 1);
    expect(checkbox.parentElement.getBoundingClientRect().height).toBeCloseTo(24, 1);
    expect(getComputedStyle(checkbox.parentElement).alignItems).toBe('center');
    expect(getComputedStyle(checkbox.parentElement).justifyContent).toBe('center');
    const trailing = block.querySelector('.task-block__trailing');
    expect(getComputedStyle(trailing).columnGap).toBe('4px');
    expect(trailing.getBoundingClientRect().height).toBeCloseTo(24, 1);
    expect(trailing.getBoundingClientRect().width).toBeCloseTo(24, 1);
    expect(getComputedStyle(trailing).minWidth).toBe('24px');
    expect(getComputedStyle(trailing).minHeight).toBe('24px');
    expect(getComputedStyle(trailing).marginInlineStart).toBe('72px');
    expect(getComputedStyle(trailing).alignItems).toBe('center');
    expect(getComputedStyle(trailing).justifyContent).toBe('center');
    const titleSlot = block.querySelector('.inline-task-title');
    const content = block.querySelector(':scope > .editor-block__content');
    expect([getComputedStyle(content).paddingInlineStart, getComputedStyle(content).paddingInlineEnd]).toEqual(['0px', '0px']);
    expect(trailing.getBoundingClientRect().left - titleSlot.getBoundingClientRect().right).toBeCloseTo(72, 1);
    expect(titleSlot.parentElement).toBe(content);
    expect(content.querySelector(':scope > .editor-block__details')).not.toBeNull();
    expect(getComputedStyle(content.querySelector('.editor-block__details')).display).toBe('none');
    expect(titleSlot).toHaveClass('ProseMirror', 'inline-task-editor');
    expect(titleSlot.querySelector('.ProseMirror')).toBeNull();
    expect(getComputedStyle(titleSlot).paddingBlockStart).toBe('0px');
    expect(getComputedStyle(titleSlot).paddingBlockEnd).toBe('0px');
    const title = titleSlot.querySelector(':scope > h1[data-title]');
    expect(title).toHaveClass('editor-block__text');
    expect(title.getBoundingClientRect().height).toBeCloseTo(24, 1);
    const textStyle = getComputedStyle(title);
    expect(textStyle.lineHeight).toBe('24px');
    expect([textStyle.paddingBlockStart, textStyle.paddingBlockEnd]).toEqual(['0px', '0px']);
    expect(getComputedStyle(titleSlot.querySelector(':scope > p')).display).toBe('none');
  },
};
export const Editable = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = await canvas.findByRole('checkbox', { name: 'Task completion' });
    await waitFor(() => expect(checkbox).toBeEnabled());
    const title = canvas.getByRole('textbox', { name: 'Task title' });
    await userEvent.click(title);
    await userEvent.keyboard('{End} More fruit.');
    await waitFor(() => expect(title).toHaveTextContent('Pick the apples. More fruit.'));
    const mod = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await waitFor(() => expect(title).toHaveTextContent(/^Pick the apples\.$/));
    await userEvent.click(checkbox);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(canvasElement.querySelector('.task-block')).toHaveClass('task-completed');
    await userEvent.click(checkbox);
    await waitFor(() => expect(checkbox).not.toBeChecked());
    await userEvent.click(canvas.getByRole('button', { name: 'Open task page' }));
    await waitFor(() => expect(title).toHaveAttribute('contenteditable', 'true'));
    expect(title).toBeVisible();
    expect(canvas.queryByRole('button', { name: 'Pick the apples.' })).toBeNull();
    expect(canvasElement.querySelector('.task-block')).toHaveAttribute('data-task-id', 'preview-task-page');
    expect(canvas.getByText('Requested preview task: preview-task-page')).toBeVisible();
  },
};
export const Empty = {
  args: { variant: 'empty' },
  play: async ({ canvasElement }) => {
    const title = () => canvasElement.querySelector('.inline-task-editor [data-placeholder="Task title"]');
    await waitFor(() => expect(title()).not.toBeNull());
    expect(title()).toHaveClass('editor-block__text');
    expect(title().getBoundingClientRect().height).toBeCloseTo(24, 1);
  },
};
export const Completed = {
  args: { variant: 'completed' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByRole('checkbox', { name: 'Task completion' })).toBeChecked());
  },
};
export const TaskPage = {
  args: { variant: 'page', hasContent: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByRole('textbox', { name: 'Task title' });
    await waitFor(() => expect(title).toHaveAttribute('contenteditable', 'true'));
    const heading = title.querySelector(':scope > h1[data-title]');
    expect(heading).toHaveClass('editor-block__text');
    expect(heading.getBoundingClientRect().height).toBeCloseTo(24, 1);
    expect(getComputedStyle(heading).lineHeight).toBe('24px');
    const body = title.querySelector(':scope > p');
    expect(body).toHaveTextContent('Keep the fruit in the cool pantry.');
    expect(getComputedStyle(body).display).toBe('none');
    await userEvent.click(heading);
    expect(canvas.queryByText('Requested preview task: preview-task-page')).toBeNull();
    await userEvent.keyboard('{End} More fruit.');
    await waitFor(() => expect(heading).toHaveTextContent('Pick the apples. More fruit.'));
    const mod = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await waitFor(() => expect(heading).toHaveTextContent(/^Pick the apples\.$/));
    expect(body).toHaveTextContent('Keep the fruit in the cool pantry.');
    await userEvent.click(canvas.getByRole('button', { name: 'Open task page' }));
    expect(canvas.getByText('Requested preview task: preview-task-page')).toBeVisible();
  },
};
export const CompletionProgress = {
  play: async ({ canvasElement }) => {
    const progress = await within(canvasElement).findByRole('progressbar', { name: 'Tasks completed' });
    await waitFor(() => expect(within(canvasElement).getByRole('checkbox', { name: 'Task completion' })).toBeEnabled());
    expect(progress).toHaveAttribute('aria-valuenow', '1');
    expect(progress).toHaveAttribute('aria-valuemax', '2');
    expect(progress).toHaveTextContent('1/2');
    expect(getComputedStyle(progress).fontSize).toBe('12px');
    const details = progress.parentElement;
    const content = details.parentElement;
    const title = content.querySelector('.inline-task-title');
    expect(content).toHaveClass('editor-block__content');
    expect(details).toHaveClass('editor-block__details');
    expect(details.getBoundingClientRect().left).toBeCloseTo(title.getBoundingClientRect().left, 1);
    expect(details.getBoundingClientRect().top - title.getBoundingClientRect().bottom).toBeCloseTo(4, 1);
    // The body is still hidden. This below-title row is presentation only.
    expect(getComputedStyle(title.querySelector(':scope > p')).display).toBe('none');
  },
};
export const CompletionNotStarted = { args: { variant: 'progressEmpty' } };
export const CompletionFinished = { args: { variant: 'progressComplete' } };
export const ScheduleDate = { args: { variant: 'scheduledDate' } };
export const ScheduleWithTime = { args: { variant: 'scheduledTime' } };
export const RepeatingSchedule = { args: { variant: 'repeating' } };
export const ScheduleInteraction = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Schedule task' });
    await waitFor(() => expect(button).toBeEnabled());
    const details = button.closest('.editor-block__details');
    expect(within(details).getByRole('progressbar', { name: 'Tasks completed' })).toBeVisible();
    expect(getComputedStyle(details).minHeight).toBe('20px');
    expect(getComputedStyle(details).paddingBottom).toBe('4px');
    expect(getComputedStyle(details).alignItems).toBe('center');
    expect(getComputedStyle(details).justifyContent).toBe('flex-start');
    await userEvent.tab();
    button.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Schedule task' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Today' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule task' })).toBeNull());
    expect(canvas.getByRole('button', { name: 'Reschedule: Today' })).toBe(button);
    expect(button).toHaveTextContent('Today');
    expect(getComputedStyle(button).fontSize).toBe('12px');
    button.focus();
    await userEvent.keyboard('{Enter}');
    const reopened = await screen.findByRole('dialog', { name: 'Schedule task' });
    await userEvent.click(within(reopened).getByRole('button', { name: 'Clear' }));
    await userEvent.click(within(reopened).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule task' })).toBeNull());
    expect(canvas.getByRole('button', { name: 'Schedule task' })).toBe(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  },
};
export const WithoutDetails = { args: { variant: 'withoutDetails' } };
export const OpenWithoutContent = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Open task page' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveClass('round-icon-button', 'button--ghost', 'task-open--concealed');
    expect(button).not.toHaveClass('round-icon-button--foreground');
    expect(button.querySelector('[data-icon="arrowRight"]')).not.toBeNull();
    expect(button.getBoundingClientRect().width).toBeCloseTo(20, 1);
    expect(button.querySelector('svg')).toHaveAttribute('width', '16');
    expect(getComputedStyle(button).borderRadius).toBe('50%');
    await userEvent.tab();
    button.focus();
    await waitFor(() => expect(button).not.toHaveClass('task-open--concealed'));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByText('Requested preview task: preview-task-page')).toBeVisible());
  },
};
export const OpenWithContent = {
  args: { hasContent: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Open task page' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveClass('round-icon-button', 'button--ghost');
    expect(button).not.toHaveClass('round-icon-button--foreground');
    expect(button.getBoundingClientRect().width).toBeCloseTo(20, 1);
    expect(button.querySelector('.note-card')).not.toBeNull();
    expect(button.querySelector('.note-card')).toHaveAttribute('viewBox', '0 0 17 20');
    expect(button.querySelector('.note-card').getBoundingClientRect().height).toBeCloseTo(20, 1);
    expect(button.querySelector('[data-icon="arrowRight"]')).toBeNull();
    await userEvent.click(button);
    await waitFor(() => expect(canvas.getByText('Requested preview task: preview-task-page')).toBeVisible());
  },
};
export const Wrapped = { args: { variant: 'wrapped', width: 320 } };
export const Indented = { args: { variant: 'indented' } };
export const Selected = { args: { selected: true } };
export const Busy = { args: { variant: 'busy' } };
export const Loading = {
  args: { variant: 'loading' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('checkbox', { name: 'Task completion' })).toBeDisabled());
    expect(canvas.queryByRole('button', { name: 'Retry task' })).toBeNull();
  },
};
export const Retry = {
  args: { variant: 'retry' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Retry task' }));
    await waitFor(() => expect(canvas.getByRole('checkbox', { name: 'Task completion' })).toBeEnabled());
    expect(canvas.queryByRole('button', { name: 'Retry task' })).toBeNull();
  },
};
export const Inactive = { args: { variant: 'inactive' } };
export const ReadOnly = {
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('checkbox', { name: 'Task completion' })).toBeDisabled());
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'Task title' })).toHaveAttribute('contenteditable', 'false'));
  },
};
export const ReadOnlyTaskPage = { ...ReadOnly, args: { readOnly: true, variant: 'page', hasContent: true } };
