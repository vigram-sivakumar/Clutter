import React from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { blockComparisonSample } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Blocks',
  args: { selected: true, opticalPadding: true, width: 760 },
  argTypes: {
    selected: { control: 'boolean', description: 'Compare the same two blocks with or without block selection.' },
    opticalPadding: { name: 'Optical padding', control: 'boolean', description: 'Preview 4px vertical / 8px horizontal padding. Off uses the current 4px padding on every side.' },
    width: { control: { type: 'range', min: 320, max: 1000, step: 20 } },
  },
  render: ({ opticalPadding, ...args }) => <EditorStage {...args}
    className={['editor-block-comparison', opticalPadding && 'editor-block-comparison--optical'].filter(Boolean).join(' ')}
    hasContent sample={blockComparisonSample} />,
};

// Exactly one composition: one Paragraph and one Task in the same editor.
export const Comparison = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
    await waitFor(() => expect(canvas.getByRole('checkbox', { name: 'Task completion' })).toBeEnabled());
    const editor = canvasElement.querySelector('.editor-surface > .ProseMirror');
    const blocks = editor.querySelectorAll(':scope > [data-block-id]:not([data-title])');
    expect(blocks).toHaveLength(2);
    const [paragraph, task] = blocks;
    expect(paragraph.tagName).toBe('P');
    expect(task).toHaveClass('task-block');
    for (const block of blocks) {
      expect(block.classList.contains('selected-body-block')).toBe(args.selected);
      expect(getComputedStyle(block).borderRadius).toBe('4px');
      expect(block.querySelector(':scope > .editor-block__content')).not.toBeNull();
    }
    if (args.selected) {
      expect(getComputedStyle(paragraph).backgroundColor).toBe(getComputedStyle(task).backgroundColor);
      expect(getComputedStyle(paragraph).outlineStyle).toBe('none');
      expect(getComputedStyle(task).outlineStyle).toBe('none');
    }
    const progress = canvas.getByRole('progressbar', { name: 'Tasks completed' });
    expect(progress).toHaveTextContent('1/2');
    expect(task.contains(progress)).toBe(true);
    expect(canvas.getByRole('button', { name: 'Open task page' }).querySelector('[data-icon="description"]')).not.toBeNull();
    expect(editor.nextElementSibling).toHaveClass('block-handle-layer');
    expect(editor.querySelector('[data-block-handle]')).toBeNull();
  },
};
