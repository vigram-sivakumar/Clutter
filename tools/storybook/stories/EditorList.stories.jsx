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
    variant: { control: 'select', options: ['filled', 'empty', 'wrapped', 'nested', 'long', 'thousands'] },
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
    expect(parseFloat(getComputedStyle(leading).width)).toBeGreaterThanOrEqual(20);
    expect(getComputedStyle(block).minHeight).toBe('28px');
    const rows = [...canvasElement.querySelectorAll('.list-block')];
    expect(rows.map(row => row.dataset.marker)).toEqual(rows.map((_, index) =>
      args.listStyle === 'unordered' ? '•' : (args.variant === 'nested' ? [1, 1, 2][index] : index + 1) + '.'));
    for (const row of rows) {
      const marker = row.querySelector(':scope > .editor-block__marker');
      const band = row.querySelector('.editor-block__text');
      const style = getComputedStyle(marker);
      expect(style.paddingInlineStart).toBe('0px');
      expect(style.paddingInlineEnd).toBe('0px');
      expect(style.boxSizing).toBe('border-box');
      expect(band.getBoundingClientRect().left - marker.getBoundingClientRect().right).toBeCloseTo(8, 1);
      if (args.listStyle === 'unordered') {
        expect(style.width).toBe('20px');
        expect(style.justifyContent).toBe('center');
        const circle = getComputedStyle(marker, '::before');
        expect(circle.content).toBe('""');
        expect(circle.width).toBe('4px');
        expect(circle.height).toBe('4px');
        expect(circle.borderRadius).toBe('50%');
        expect(circle.backgroundColor).toBe(getComputedStyle(marker).color);
      } else {
        expect(parseFloat(style.width)).toBeGreaterThanOrEqual(20);
        expect(style.display).toBe('grid');
        expect(style.fontVariantNumeric).toBe('tabular-nums');
        expect(getComputedStyle(marker, '::before').justifySelf).toBe('center');
        expect(getComputedStyle(marker, '::after').visibility).toBe('hidden');
        const box = marker.getBoundingClientRect();
        const labelWidth = parseFloat(getComputedStyle(marker, '::before').width);
        const numberStart = box.left + (box.width - labelWidth) / 2;
        expect(numberStart).toBeGreaterThanOrEqual(row.getBoundingClientRect().left + 4 - 0.5);
        expect(getComputedStyle(marker, '::before').content).toBe('"' + row.dataset.marker + '"');
      }
    }
    if (args.listStyle === 'ordered' && args.variant !== 'nested') {
      const widths = rows.map(row => row.querySelector('.editor-block__leading').getBoundingClientRect().width);
      for (const width of widths) expect(width).toBeCloseTo(widths[0], 1);
      const textStarts = rows.map(row => row.querySelector('.editor-block__text').getBoundingClientRect().left);
      for (const start of textStarts) expect(start).toBeCloseTo(textStarts[0], 1);
      const reference = rows.length + '.';
      for (const row of rows) expect(getComputedStyle(row.querySelector('.editor-block__marker'), '::after').content).toBe('"' + reference + '"');
      if (args.variant === 'thousands') expect(widths[0]).toBeGreaterThan(20);
    }
  },
};

export const Bulleted = {};
export const Numbered = { args: { listStyle: 'ordered' } };
export const NumberedLong = { args: { listStyle: 'ordered', variant: 'long' } };
export const NumberedThousands = { args: { listStyle: 'ordered', variant: 'thousands' } };
