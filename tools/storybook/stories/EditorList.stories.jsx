import React from 'react';
import { expect, waitFor } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { listSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/List',
  args: { listStyle: 'unordered', variant: 'filled', readOnly: false, selected: false, width: 640 },
  argTypes: {
    listStyle: { control: 'select', options: ['unordered', 'ordered'] },
    variant: { control: 'select', options: ['filled', 'empty', 'wrapped', 'nested', 'long'] },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ listStyle, variant, ...args }) => <EditorStage {...args} sample={listSamples[listStyle][variant]} />,
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
    const block = canvasElement.querySelector('[data-block-id="preview-list"]');
    const leading = block.querySelector(':scope > .editor-block__leading');
    expect(block).toHaveAttribute('data-list-style', args.listStyle);
    expect(block.querySelector(':scope > .editor-block__content > .editor-block__text')).not.toBeNull();
    expect(leading).toHaveAttribute('contenteditable', 'false');
    expect(leading).toHaveAttribute('aria-hidden', 'true');
    expect(getComputedStyle(leading).width).toBe('24px');
    expect(getComputedStyle(leading).justifyContent).toBe('center');
    expect(getComputedStyle(block).minHeight).toBe('30px');
    const rows = [...canvasElement.querySelectorAll('.list-block')];
    expect(rows.map(row => row.dataset.marker)).toEqual(rows.map((_, index) =>
      args.listStyle === 'unordered' ? '•' : (args.variant === 'nested' ? [1, 1, 2][index] : index + 1) + '.'));
  },
};

export const Bulleted = {};
export const Numbered = { args: { listStyle: 'ordered' } };
