import React from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { headingSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Heading',
  args: { level: 2, variant: 'filled', readOnly: false, selected: false, width: 640 },
  argTypes: {
    level: { control: 'select', options: [1, 2, 3, 4, 5, 6] },
    variant: { control: 'select', options: ['filled', 'empty', 'wrapped'] },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ level, variant, ...args }) => <EditorStage {...args} sample={headingSamples[level][variant]} />,
};

export const Playground = {
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
    const block = canvasElement.querySelector('[data-block-id="preview-heading"]');
    expect(block.tagName).toBe('H' + args.level);
    const band = block.querySelector(':scope > .editor-block__content > .editor-block__text');
    expect(band).not.toBeNull();
    const style = getComputedStyle(block);
    const sizes = [26, 22, 20, 18, 16, 14];
    const heights = [32, 28, 28, 24, 24, 24];
    expect(style.fontSize).toBe(sizes[args.level - 1] + 'px');
    expect(getComputedStyle(band).lineHeight).toBe(heights[args.level - 1] + 'px');
    expect(style.minHeight).toBe('30px');
    expect(style.borderRadius).toBe('4px');
    const handle = canvasElement.querySelector('[data-block-handle="preview-heading"]');
    await waitFor(() => {
      const box = handle.getBoundingClientRect();
      expect(box.top + box.height / 2).toBeCloseTo(band.getBoundingClientRect().top + heights[args.level - 1] / 2, 0);
    });
  },
};

export const Editable = {
  play: async ({ canvasElement }) => {
    const block = () => canvasElement.querySelector('[data-block-id="preview-heading"]');
    await waitFor(() => expect(block()).not.toBeNull());
    await userEvent.click(block().querySelector('.editor-block__text'));
    await userEvent.keyboard('{End} today');
    await waitFor(() => expect(block()).toHaveTextContent('Plan the orchard today'));
    const modifier = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`);
    await waitFor(() => expect(block()).toHaveTextContent(/^Plan the orchard$/));
  },
};
