import React from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { dividerSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Divider',
  args: { variant: 'between', readOnly: false, selected: false, width: 640 },
  argTypes: {
    variant: { control: 'select', options: Object.keys(dividerSamples) },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ variant, ...args }) => <EditorStage {...args} sample={dividerSamples[variant]} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
  },
};

export const Playground = {};
export const Geometry = {
  play: async ({ canvasElement, args }) => {
    const root = () => canvasElement.querySelector('hr[data-block-id="preview-divider"]');
    await waitFor(() => expect(root()).not.toBeNull());
    const frame = root().getBoundingClientRect(), style = getComputedStyle(root());
    const line = getComputedStyle(root(), '::before');
    expect(frame.height).toBeCloseTo(30, 1);
    expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(['3px', '3px', '3px', '3px']);
    expect(style.borderRadius).toBe('4px');
    expect(style.borderTopWidth).toBe('0px');
    expect(style.marginBlockEnd).toBe('0px');
    expect(root().childElementCount).toBe(0);
    expect(root()).not.toHaveAttribute('data-placeholder');
    expect(line.height).toBe('1px');
    expect(line.insetInlineStart).toBe('7px');
    expect(line.insetInlineEnd).toBe('7px');
    expect(parseFloat(line.insetBlockStart)).toBeCloseTo(frame.height / 2, 1);
    expect(parseFloat(line.width)).toBeCloseTo(frame.width - 14, 1);
    const theme = root().closest('[data-theme]').dataset.theme;
    expect(line.backgroundColor).toBe(theme === 'light' ? 'rgb(180, 180, 180)' : 'rgb(81, 81, 81)');
    expect(root().classList.contains('selected-body-block')).toBe(args.selected);
    const handle = canvasElement.querySelector('[data-block-handle="preview-divider"]');
    await waitFor(() => {
      const box = handle.getBoundingClientRect();
      expect(box.top + box.height / 2).toBeCloseTo(frame.top + frame.height / 2, 0);
    });
  },
};
export const Keyboard = {
  args: { variant: 'standalone' },
  argTypes: { variant: { control: false } },
  play: async ({ canvasElement, args }) => {
    const root = () => canvasElement.querySelector('hr[data-block-id="preview-divider"]');
    await waitFor(() => expect(root()).not.toBeNull());
    if (args.readOnly) return;
    const editor = root().parentElement;
    await userEvent.click(root());
    await waitFor(() => expect(root()).toHaveClass('ProseMirror-selectednode'));
    expect(getComputedStyle(root()).outlineStyle).toBe('none');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(editor.lastElementChild.tagName).toBe('P'));
    expect(editor.lastElementChild.textContent).toBe('');
    await userEvent.click(root());
    await userEvent.keyboard('{Delete}');
    await waitFor(() => expect(root()).toBeNull());
    expect(editor.querySelector(':scope > p')).not.toBeNull();
    const mod = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await waitFor(() => expect(root()).not.toBeNull());
  },
};
