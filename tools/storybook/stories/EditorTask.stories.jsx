import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { taskSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Task',
  args: { variant: 'filled', readOnly: false, selected: false, width: 640 },
  argTypes: {
    variant: { control: 'select', options: Object.keys(taskSamples) },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ variant, ...args }) => <EditorStage {...args} sample={taskSamples[variant]} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
  },
};

export const Filled = {};
export const Geometry = {
  play: async ({ canvasElement }) => {
    const checkbox = await within(canvasElement).findByRole('checkbox', { name: 'Task completion' });
    await waitFor(() => expect(checkbox).toBeEnabled());
    const block = canvasElement.querySelector('.task-block');
    const style = getComputedStyle(block);
    expect(block.getBoundingClientRect().height).toBeCloseTo(32, 1);
    expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(['4px', '4px', '4px', '4px']);
    expect(style.borderRadius).toBe('10px');
    expect(style.columnGap).toBe('8px');
    expect(checkbox).toHaveClass('checkbox');
    expect(checkbox.tagName).toBe('BUTTON');
    expect(checkbox.parentElement).toHaveClass('task-block__leading');
    expect(checkbox.getBoundingClientRect().width).toBeCloseTo(20, 1);
    expect(checkbox.parentElement.getBoundingClientRect().height).toBeCloseTo(24, 1);
    const trailing = block.querySelector('.task-block__trailing');
    expect(getComputedStyle(trailing).columnGap).toBe('4px');
    expect(trailing.getBoundingClientRect().height).toBeCloseTo(24, 1);
    const titleSlot = block.querySelector('.inline-task-title');
    expect(titleSlot).toHaveClass('ProseMirror', 'inline-task-editor');
    expect(titleSlot.querySelector('.ProseMirror')).toBeNull();
    expect(getComputedStyle(titleSlot).paddingBlockStart).toBe('0px');
    expect(getComputedStyle(titleSlot).paddingBlockEnd).toBe('0px');
    const title = titleSlot.querySelector(':scope > h1[data-title]');
    expect(title).toHaveClass('editor-block__text');
    expect(title.getBoundingClientRect().height).toBeCloseTo(24, 1);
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
    await userEvent.click(canvas.getByRole('button', { name: 'Convert to task page' }));
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Pick the apples.' })).toBeVisible());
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
export const PageLink = {
  args: { variant: 'page' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('button', { name: 'Pick the apples.' });
    expect(link).toHaveClass('editor-block__text');
    expect(link.getBoundingClientRect().height).toBeCloseTo(24, 1);
    await userEvent.click(link);
    expect(canvas.getByText('Requested preview task: preview-task-page')).toBeVisible();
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
