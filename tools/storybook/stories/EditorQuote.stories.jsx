import React from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { quoteSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Quote',
  args: { variant: 'filled', readOnly: false, selected: false, width: 640 },
  argTypes: {
    variant: { control: 'select', options: Object.keys(quoteSamples) },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ variant, ...args }) => <EditorStage {...args} sample={quoteSamples[variant]} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
  },
};

export const Playground = {};
export const Empty = {
  args: { variant: 'empty' },
  play: async ({ canvasElement }) => {
    const root = () => canvasElement.querySelector('blockquote[data-block-id="preview-quote"]');
    await waitFor(() => expect(root()).toHaveAttribute('data-placeholder', 'Quote'));
    const band = root().querySelector('.editor-block__text');
    const hint = getComputedStyle(root(), '::before');
    expect(band.textContent).toBe('');
    expect(hint.content).toBe('"Quote"');
    expect(hint.fontSize).toBe('15px');
    expect(hint.lineHeight).toBe('24px');
    expect(hint.pointerEvents).toBe('none');
    expect(parseFloat(hint.insetInlineStart)).toBeCloseTo(band.getBoundingClientRect().left - root().getBoundingClientRect().left, 1);
  },
};
export const Wrapped = { args: { variant: 'wrapped', width: 400 } };
export const Multiline = {
  args: { variant: 'multiline' },
  play: async ({ canvasElement }) => {
    const root = () => canvasElement.querySelector('blockquote[data-block-id="preview-quote"]');
    await waitFor(() => expect(root()).not.toBeNull());
    const band = root().querySelector('.editor-block__text');
    const leading = root().querySelector(':scope > .editor-block__leading');
    const rail = getComputedStyle(leading, '::before');
    const style = getComputedStyle(root());
    expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(['2px', '6px', '2px', '6px']);
    expect(style.fontSize).toBe('15px');
    expect(style.borderRadius).toBe('4px');
    expect(style.marginInlineEnd).toBe('0px');
    expect(getComputedStyle(band).lineHeight).toBe('24px');
    expect(getComputedStyle(leading).width).toBe('24px');
    expect(getComputedStyle(leading).justifyContent).toBe('flex-start');
    expect(leading).toHaveAttribute('contenteditable', 'false');
    expect(leading).toHaveAttribute('aria-hidden', 'true');
    expect(rail.width).toBe('3px');
    const frame = root().getBoundingClientRect(), marker = leading.getBoundingClientRect();
    expect(rail.marginInlineStart).toBe('0px');
    expect(getComputedStyle(leading).paddingInlineStart).toBe('0px');
    expect(getComputedStyle(leading).paddingInlineEnd).toBe('0px');
    expect(marker.left + parseFloat(getComputedStyle(leading).paddingInlineStart) - frame.left).toBeCloseTo(6, 1);
    expect(marker.top - frame.top).toBeCloseTo(2, 1);
    expect(frame.bottom - marker.bottom).toBeCloseTo(2, 1);
    expect(leading.getBoundingClientRect().height).toBeCloseTo(band.getBoundingClientRect().height, 1);
    expect(band.getBoundingClientRect().height).toBeCloseTo(48, 1);
    expect(band.querySelectorAll('br:not(.ProseMirror-trailingBreak)')).toHaveLength(1);
    expect(root().querySelector('blockquote, p')).toBeNull();
  },
};
export const Keyboard = {
  args: { variant: 'siblings' },
  play: async ({ canvasElement, args }) => {
    const root = () => canvasElement.querySelector('[data-block-id="preview-quote"]');
    await waitFor(() => expect(root()).not.toBeNull());
    if (args.readOnly) return;
    const editor = root().parentElement;
    const original = root().textContent;
    await userEvent.click(root().querySelector('.editor-block__text'));
    await userEvent.keyboard('{Home}{Backspace}');
    await waitFor(() => expect(root().tagName).toBe('P'));
    expect(root().textContent).toBe(original);
    expect(editor.querySelector('[data-block-id="preview-quote-before"]').tagName).toBe('BLOCKQUOTE');
    const mod = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await waitFor(() => expect(root().tagName).toBe('BLOCKQUOTE'));
    await userEvent.click(root().querySelector('.editor-block__text'));
    await userEvent.keyboard('{End}{Shift>}{Enter}{/Shift}Keep the path clear.');
    await waitFor(() => expect(root()).toHaveTextContent('Keep the path clear.'));
    expect(root().querySelectorAll('br:not(.ProseMirror-trailingBreak)')).toHaveLength(1);
    expect(editor.querySelectorAll(':scope > blockquote')).toHaveLength(2);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(editor.lastElementChild.tagName).toBe('P'));
    expect(editor.lastElementChild.textContent).toBe('');
  },
};
