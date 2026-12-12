// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Input } from './Input';

afterEach(() => {
  fireEvent.keyUp(window, { key: 'Tab' });
  cleanup();
});

describe('Input sequential caret placement', () => {
  it.each([false, true])('moves to the end of a text field or textarea on both Tab directions (multiline=%s)', (multiline) => {
    render(<><button>Other</button><Input defaultValue="Project name" multiline={multiline} aria-label="Field" /></>);
    const other = screen.getByRole('button');
    const field = screen.getByLabelText('Field') as HTMLInputElement | HTMLTextAreaElement;
    for (const shiftKey of [false, true]) {
      other.focus();
      field.setSelectionRange(0, 0);
      fireEvent.keyDown(other, { key: 'Tab', shiftKey });
      act(() => field.focus());
      expect(field.selectionStart).toBe(field.value.length);
      expect(field.selectionEnd).toBe(field.value.length);
      fireEvent.keyUp(field, { key: 'Tab' });
    }
  });

  it('preserves explicit caller selection, and still calls the original focus handler', () => {
    const onFocus = vi.fn((event: React.FocusEvent<HTMLInputElement>) => event.currentTarget.select());
    render(<><button>Other</button><Input defaultValue="Project" aria-label="Field" onFocus={onFocus} /></>);
    const other = screen.getByRole('button');
    const field = screen.getByLabelText('Field') as HTMLInputElement;
    other.focus();
    fireEvent.keyDown(other, { key: 'Tab' });
    act(() => field.focus());
    expect(onFocus).toHaveBeenCalledOnce();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(field.value.length);
  });

  it('does not treat pointer focus, programmatic focus, claimed Tab or an expired Tab as sequential entry', () => {
    render(<><button onKeyDown={event => { if (event.shiftKey) event.preventDefault(); }}>Other</button><Input defaultValue="Project" aria-label="Field" /></>);
    const other = screen.getByRole('button');
    const field = screen.getByLabelText('Field') as HTMLInputElement;
    const setRange = vi.spyOn(field, 'setSelectionRange');
    for (const prepare of [
      () => fireEvent.mouseDown(field),
      () => fireEvent.keyDown(other, { key: 'ArrowDown' }),
      () => fireEvent.keyDown(other, { key: 'Tab', shiftKey: true }),
      () => { fireEvent.keyDown(other, { key: 'Tab' }); fireEvent.keyUp(other, { key: 'Tab' }); },
      () => { fireEvent.keyDown(other, { key: 'Tab' }); fireEvent.mouseDown(field); },
    ]) {
      other.focus();
      prepare();
      act(() => field.focus());
    }
    expect(setRange).not.toHaveBeenCalled();
  });

  it('does not try to use unsupported selection APIs or change read-only fields', () => {
    render(<><button>Other</button><Input type="number" defaultValue="42" aria-label="Number" /><Input readOnly defaultValue="Read only" aria-label="Readonly" /></>);
    const other = screen.getByRole('button');
    for (const name of ['Number', 'Readonly']) {
      const field = screen.getByLabelText(name) as HTMLInputElement;
      const setRange = vi.spyOn(field, 'setSelectionRange');
      other.focus();
      fireEvent.keyDown(other, { key: 'Tab' });
      act(() => field.focus());
      expect(setRange).not.toHaveBeenCalled();
      fireEvent.keyUp(field, { key: 'Tab' });
    }
  });
});
