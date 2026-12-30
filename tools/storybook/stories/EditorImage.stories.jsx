import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { EditorStage } from '../storyHelpers.jsx';
import { imageSamples } from '../editorSamples.mjs';
import '../../../packages/ui/src/App.css';

export default {
  title: 'Editor/Image',
  args: { variant: 'between', readOnly: false, selected: false, width: 640 },
  argTypes: {
    variant: { control: 'select', options: Object.keys(imageSamples) },
    readOnly: { control: 'boolean' },
    selected: { control: 'boolean' },
    width: { control: { type: 'range', min: 280, max: 900, step: 20 } },
  },
  render: ({ variant, ...args }) => <EditorStage {...args} sample={imageSamples[variant]} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-editor-preview="ready"]')).not.toBeNull());
  },
};

export const Playground = {};
export const Selected = { args: { selected: true } };
export const ReadOnly = { args: { readOnly: true } };
export const Unavailable = { args: { variant: 'unavailable' } };
export const Geometry = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const root = () => canvasElement.querySelector('figure[data-block-id="preview-image"]');
    await waitFor(() => expect(root()).not.toBeNull());
    if (args.variant === 'unavailable') return;
    await waitFor(() => expect(root().querySelector('img')).not.toHaveAttribute('hidden'));
    const block = root(), style = getComputedStyle(block);
    expect(block).toHaveClass('editor-block');
    expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(['6px', '6px', '6px', '6px']);
    expect(style.borderRadius).toBe('4px');
    expect(style.outlineStyle).toBe('none');
    expect(block.querySelector('.editor-block__leading, .editor-block__trailing')).toBeNull();
    const image = block.querySelector('img'), box = image.getBoundingClientRect();
    expect(getComputedStyle(image).borderRadius).toBe('2px');
    if (args.selected) expect(getComputedStyle(block, '::after').borderRadius).toBe('2px');
    expect(block.getBoundingClientRect().width).toBeCloseTo(box.width + 12, 1);
    const editor = block.parentElement;
    const indent = parseFloat(style.marginInlineStart);
    expect(block.getBoundingClientRect().width).toBeCloseTo(editor.getBoundingClientRect().width - indent, 1);
    expect(box.width).toBeCloseTo(editor.getBoundingClientRect().width - indent - 12, 1);
    expect(block.getBoundingClientRect().height).toBeCloseTo(box.height + 12, 1);
    expect(box.width / box.height).toBeCloseTo(image.naturalWidth / image.naturalHeight, 2);
    if (args.readOnly) {
      expect(canvas.queryByRole('group', { name: 'Image actions' })).toBeNull();
      return;
    }
    const actions = canvas.getByRole('group', { name: 'Image actions' });
    const controls = actions.parentElement, controlStyle = getComputedStyle(controls);
    expect(controlStyle.insetBlockStart).toBe('12px');
    expect(controlStyle.insetInlineEnd).toBe('12px');
    expect(block.getBoundingClientRect().right - actions.getBoundingClientRect().right).toBeCloseTo(12, 1);
    expect(box.right - actions.getBoundingClientRect().right).toBeCloseTo(6, 1);
    expect(actions.getBoundingClientRect().top - block.getBoundingClientRect().top).toBeCloseTo(12, 1);
    expect(actions.getBoundingClientRect().top - box.top).toBeCloseTo(6, 1);
    expect(getComputedStyle(actions).borderRadius).toBe('6px');
    expect(actions.getBoundingClientRect().height).toBeCloseTo(28, 1);
    const buttons = within(actions).getAllByRole('button');
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['Replace image', 'Download image', 'Delete image']);
    for (const button of buttons) {
      expect(getComputedStyle(button).borderRadius).toBe('4px');
      expect(button.getBoundingClientRect().width).toBeCloseTo(24, 1);
      expect(button.getBoundingClientRect().height).toBeCloseTo(24, 1);
      expect(button.querySelector('svg')).toHaveAttribute('width', '14');
      expect(button.querySelector('svg')).toHaveAttribute('height', '14');
    }
    expect(buttons[0].querySelector('[data-icon="refresh"]')).not.toBeNull();
    expect(buttons[2]).toHaveClass('button--ghost-danger');
  },
};

// Keyboard-revealed chrome; real-pointer hover remains a separate, unrun check.
export const KeyboardActions = {
  args: { variant: 'filled' },
  play: async ({ canvasElement, args }) => {
    if (args.readOnly) return;
    const canvas = within(canvasElement);
    const replace = await canvas.findByRole('button', { name: 'Replace image' });
    await waitFor(() => expect(replace.closest('.image-block__controls')).not.toHaveAttribute('hidden'));
    replace.focus();
    await waitFor(() => expect(getComputedStyle(replace.closest('.image-block__controls')).opacity).toBe('1'));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Replace image requested (preview only)'));
    await userEvent.tab();
    expect(canvas.getByRole('button', { name: 'Download image' })).toHaveFocus();
    await userEvent.tab();
    expect(canvas.getByRole('button', { name: 'Delete image' })).toHaveFocus();
  },
};
