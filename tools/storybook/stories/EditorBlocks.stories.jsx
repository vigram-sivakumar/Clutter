import React from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { blockComparisonSample } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Blocks',
  args: { selected: true, width: 760 },
  argTypes: {
    selected: { control: 'boolean', description: 'Toggle the initial Paragraph/Task selection in this mixed document.' },
    width: { control: { type: 'range', min: 320, max: 1000, step: 20 } },
  },
  render: (args) => <EditorStage {...args} hasContent sample={blockComparisonSample} />,
};

// One composition of all refined blocks; spacing comes entirely from Editor.css.
export const Comparison = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
    await waitFor(() => expect(canvas.getByRole('checkbox', { name: 'Task completion' })).toBeEnabled());
    const editor = canvasElement.querySelector('.editor-surface > .ProseMirror');
    const blocks = editor.querySelectorAll(':scope > [data-block-id]:not([data-title])');
    expect(blocks).toHaveLength(15);
    const paragraph = editor.querySelector('[data-block-id="preview-paragraph"]');
    const task = editor.querySelector('.task-block');
    const gaps = [0, 24, 4, 4, 20, 4, 4, 4, 4, 16, 4, 4, 4, 4, 4];
    for (const [index, block] of [...blocks].entries()) {
      const selected = args.selected && ['preview-paragraph', 'preview-task'].includes(block.dataset.blockId);
      expect(block.classList.contains('selected-body-block')).toBe(!!selected);
      expect(getComputedStyle(block).borderRadius).toBe('4px');
      if (block.matches('hr.divider-block')) expect(block.childElementCount).toBe(0);
      else if (block.matches('.image-block')) expect(block.querySelector(':scope > img')).not.toBeNull();
      else expect(block.querySelector(':scope > .editor-block__content')).not.toBeNull();
      const style = getComputedStyle(block);
      expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(block.matches('.image-block') ? ['6px', '6px', '6px', '6px'] : ['2px', '6px', '2px', '6px']);
      expect(style.marginBlockStart).toBe(gaps[index] + 'px');
      expect(style.marginBlockEnd).toBe('0px');
      if (index) {
        const actualGap = block.getBoundingClientRect().top - blocks[index - 1].getBoundingClientRect().bottom;
        expect(actualGap).toBeCloseTo(gaps[index], 0);
      }
    }
    for (const [index, heading] of [...editor.querySelectorAll(':scope > :is(h1, h2, h3).editor-block')].entries()) {
      expect(heading.tagName).toBe('H' + (index + 1));
      expect(getComputedStyle(heading).fontSize).toBe([24, 20, 16][index] + 'px');
      expect(getComputedStyle(heading.querySelector('.editor-block__text')).lineHeight).toBe([32, 28, 24][index] + 'px');
    }
    const lists = [...editor.querySelectorAll(':scope > .list-block')];
    expect(lists.map(row => row.dataset.marker)).toEqual(['•', '•', '1.', '2.']);
    for (const row of lists) {
      const leading = row.querySelector(':scope > .editor-block__leading');
      expect(leading).toHaveAttribute('contenteditable', 'false');
      expect(parseFloat(getComputedStyle(leading).width)).toBeGreaterThanOrEqual(24);
      expect(getComputedStyle(leading).paddingInlineStart).toBe('0px');
      expect(getComputedStyle(leading).paddingInlineEnd).toBe('0px');
    }
    const inlineTitle = task.querySelector('.inline-task-editor > [data-title]');
    const quoteMarker = editor.querySelector('.quote-block > .editor-block__leading');
    const railLeft = quoteMarker.getBoundingClientRect().left + parseFloat(getComputedStyle(quoteMarker).paddingInlineStart);
    expect(railLeft).toBeCloseTo(paragraph.querySelector('.editor-block__text').getBoundingClientRect().left, 1);
    expect(canvas.getByRole('checkbox', { name: 'Task completion' }).querySelector('svg').getBoundingClientRect().left - railLeft).toBeCloseTo(4, 1);
    expect(getComputedStyle(inlineTitle).lineHeight).toBe('24px');
    expect(getComputedStyle(inlineTitle).marginBlockStart).toBe('0px');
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
