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
    expect(getComputedStyle(leading).justifyContent).toBe(args.listStyle === 'ordered' ? 'flex-end' : 'center');
    expect(getComputedStyle(block).minHeight).toBe('30px');
    const rows = [...canvasElement.querySelectorAll('.list-block')];
    expect(rows.map(row => row.dataset.marker)).toEqual(rows.map((_, index) =>
      args.listStyle === 'unordered' ? '•' : (args.variant === 'nested' ? [1, 1, 2][index] : index + 1) + '.'));
    for (const row of rows) {
      const marker = row.querySelector(':scope > .editor-block__marker');
      const band = row.querySelector('.editor-block__text');
      expect(getComputedStyle(marker).width).toBe('24px');
      expect(band.getBoundingClientRect().left - marker.getBoundingClientRect().right).toBeCloseTo(4, 1);
      if (args.listStyle === 'unordered') {
        const circle = getComputedStyle(marker, '::before');
        expect(circle.content).toBe('""');
        expect(circle.width).toBe('4px');
        expect(circle.height).toBe('4px');
        expect(circle.borderRadius).toBe('50%');
        expect(circle.backgroundColor).toBe(getComputedStyle(marker).color);
      } else {
        expect(getComputedStyle(marker).justifyContent).toBe('flex-end');
        expect(getComputedStyle(marker).boxSizing).toBe('border-box');
        expect(getComputedStyle(marker).paddingInlineEnd).toBe('6px');
        const numberEnd = marker.getBoundingClientRect().right - parseFloat(getComputedStyle(marker).paddingInlineEnd);
        expect(band.getBoundingClientRect().left - numberEnd).toBeCloseTo(10, 1);
        expect(getComputedStyle(marker, '::before').content).toBe('"' + row.dataset.marker + '"');
      }
    }
  },
};

export const Bulleted = {};
export const Numbered = { args: { listStyle: 'ordered' } };
export const NumberedLong = { args: { listStyle: 'ordered', variant: 'long' } };
