import React from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { paragraphSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Paragraph',
  args: { variant: 'filled', readOnly: false, selected: false, width: 640 },
  argTypes: {
    variant: { control: 'select', options: Object.keys(paragraphSamples) },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ variant, ...args }) => <EditorStage {...args} sample={paragraphSamples[variant]} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
  },
};

export const Editable = {
  play: async ({ canvasElement }) => {
    const block = () => canvasElement.querySelector('[data-block-id="preview-paragraph"]');
    await waitFor(() => expect(block()).not.toBeNull());
    const editor = canvasElement.querySelector('.editor-surface > .ProseMirror');
    await userEvent.click(block());
    await userEvent.keyboard('{End} More fruit.');
    await waitFor(() => expect(block()).toHaveTextContent('Plan the orchard. More fruit.'));
    const mod = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await waitFor(() => expect(block()).toHaveTextContent(/^Plan the orchard\.$/));
    const layer = editor.nextElementSibling;
    expect(layer).toHaveClass('block-handle-layer');
    expect(layer.querySelector('[data-block-handle="preview-paragraph"]')).not.toBeNull();
    expect(editor.querySelector('[data-block-handle]')).toBeNull();
  },
};
export const Empty = { args: { variant: 'empty' } };
export const Geometry = {
  play: async ({ canvasElement }) => {
    const block = () => canvasElement.querySelector('[data-block-id="preview-paragraph"]');
    await waitFor(() => expect(block()).not.toBeNull());
    const style = getComputedStyle(block());
    expect(block().getBoundingClientRect().height).toBeCloseTo(30, 1);
    expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(['3px', '3px', '3px', '3px']);
    expect(style.borderRadius).toBe('4px');
    const content = block().querySelector(':scope > .editor-block__content');
    expect(content).not.toBeNull();
    expect([getComputedStyle(content).paddingInlineStart, getComputedStyle(content).paddingInlineEnd]).toEqual(['4px', '4px']);
    const text = content.querySelector(':scope > .editor-block__text');
    expect(text.getBoundingClientRect().height).toBeCloseTo(24, 1);
    const textStyle = getComputedStyle(text);
    expect(textStyle.lineHeight).toBe('24px');
    expect([textStyle.paddingBlockStart, textStyle.paddingBlockEnd]).toEqual(['0px', '0px']);
    expect(content.querySelector('.editor-block__details')).toBeNull();
  },
};
export const Wrapped = { args: { variant: 'wrapped' } };
export const Multiline = { args: { variant: 'multiline' } };
export const Formatted = { args: { variant: 'formatted' } };
export const Indented = { args: { variant: 'indented' } };
export const Selected = {
  args: { selected: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.selected-body-block')).not.toBeNull());
    expect(canvasElement.querySelector('[data-block-handle="preview-paragraph"]')).toHaveAttribute('aria-pressed', 'true');
  },
};
export const ReadOnly = {
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[role="textbox"]')).toHaveAttribute('contenteditable', 'false'));
  },
};
export const Narrow = { args: { variant: 'wrapped', width: 320 } };
export const Reorderable = { args: { variant: 'siblings' } };
