import React from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { blockComparisonSample, mixedBlocksSample } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Blocks',
  args: { selected: true, width: 760 },
  argTypes: {
    selected: { control: 'boolean', description: 'Compare the same two blocks with or without block selection.' },
    width: { control: { type: 'range', min: 320, max: 1000, step: 20 } },
  },
  render: (args) => <EditorStage {...args}
    className="editor-block-comparison"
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
    expect(canvas.getByRole('button', { name: 'Open task page' }).querySelector('.note-card')).not.toBeNull();
    expect(editor.nextElementSibling).toHaveClass('block-handle-layer');
    expect(editor.querySelector('[data-block-handle]')).toBeNull();
  },
};

export const Mixed = {
  render: args => <EditorStage {...args} className="editor-block-comparison"
    hasContent sample={mixedBlocksSample} />,
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
    const editor = canvasElement.querySelector('.editor-surface > .ProseMirror');
    const blocks = editor.querySelectorAll(':scope > .editor-block');
    expect(blocks).toHaveLength(7);
    expect(editor.querySelector('h2 > .editor-block__content > .editor-block__text')).toHaveTextContent('Plan the orchard');
    const lists = [...editor.querySelectorAll(':scope > .list-block')];
    expect(lists.map(row => row.dataset.marker)).toEqual(['•', '•', '1.', '2.']);
    for (const block of blocks) {
      expect(block.querySelector(':scope > .editor-block__content')).not.toBeNull();
      const style = getComputedStyle(block);
      expect(style.borderRadius).toBe('4px');
      expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(['3px', '3px', '3px', '3px']);
      const selected = args.selected && ['preview-paragraph', 'preview-task'].includes(block.dataset.blockId);
      expect(block.classList.contains('selected-body-block')).toBe(!!selected);
    }
    for (const row of lists) {
      const leading = row.querySelector(':scope > .editor-block__leading');
      expect(leading).toHaveAttribute('contenteditable', 'false');
      expect(getComputedStyle(leading).width).toBe('24px');
      expect(getComputedStyle(leading).justifyContent).toBe('center');
    }
    expect(editor.nextElementSibling).toHaveClass('block-handle-layer');
    expect(editor.querySelector('[data-block-handle]')).toBeNull();
    await waitFor(() => expect(within(canvasElement).getByRole('progressbar', { name: 'Tasks completed' })).toHaveTextContent('1/2'));
  },
};
