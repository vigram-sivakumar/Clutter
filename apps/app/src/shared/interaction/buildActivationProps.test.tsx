// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildActivationProps, type ActivationOptions } from './buildActivationProps';

afterEach(cleanup);

function Target(options: ActivationOptions<HTMLDivElement>) {
  return (
    <div data-testid="target" {...buildActivationProps<HTMLDivElement>(options)}>
      <span data-testid="plain">text</span>
      <button type="button" data-testid="nested-button">
        inner
      </button>
      <span role="button" tabIndex={0} data-testid="nested-role">
        role
      </span>
      <span role="menuitem" tabIndex={-1} data-testid="nested-menu">menu</span>
      <div contentEditable suppressContentEditableWarning data-testid="nested-editor">text</div>
      <label data-testid="nested-label">Label<input /></label>
      {createPortal(<span data-testid="portal-content">Outside row DOM</span>, document.body)}
    </div>
  );
}

describe('buildActivationProps', () => {
  it('returns nothing when there is no callback — the element is inert', () => {
    expect(buildActivationProps({})).toEqual({});
    expect(buildActivationProps({ disabled: true, role: 'link', tabIndex: 3 })).toEqual({});

    render(<Target />);
    const target = screen.getByTestId('target');
    expect(target).not.toHaveAttribute('role');
    expect(target).not.toHaveAttribute('tabindex');
  });

  it('is a focusable button by default', () => {
    render(<Target onActivate={() => {}} />);
    const target = screen.getByTestId('target');

    expect(target).toHaveAttribute('role', 'button');
    expect(target).toHaveAttribute('tabindex', '0');
    expect(target).not.toHaveAttribute('aria-disabled');
  });

  it('lets the caller override role and tabIndex', () => {
    render(<Target onActivate={() => {}} role="link" tabIndex={-1} />);
    const target = screen.getByTestId('target');

    expect(target).toHaveAttribute('role', 'link');
    expect(target).toHaveAttribute('tabindex', '-1');
  });

  it('activates on a click, passing the event', () => {
    let currentTarget: EventTarget | null = null;
    const onActivate = vi.fn((event: { currentTarget: EventTarget }) => {
      currentTarget = event.currentTarget;
    });
    render(<Target onActivate={onActivate} />);

    fireEvent.click(screen.getByTestId('target'));
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(currentTarget).toBe(screen.getByTestId('target'));
  });

  it('activates on a click that lands on plain (non-interactive) content inside it', () => {
    const onActivate = vi.fn();
    render(<Target onActivate={onActivate} />);

    fireEvent.click(screen.getByTestId('plain'));
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('activates on Enter and on Space — each as exactly one real click', () => {
    const onActivate = vi.fn();
    render(<Target onActivate={onActivate} />);
    const target = screen.getByTestId('target');

    fireEvent.keyDown(target, { key: 'Enter' });
    expect(onActivate).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(target, { key: ' ' });
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('prevents the default of an activating key (Space must not scroll the page)', () => {
    render(<Target onActivate={() => {}} />);

    const notPrevented = fireEvent.keyDown(screen.getByTestId('target'), { key: ' ' });
    expect(notPrevented).toBe(false);
  });

  it('does not activate for composing, already claimed, modified or repeated keys', () => {
    const onActivate = vi.fn();
    render(<Target onActivate={onActivate} />);
    const target = screen.getByTestId('target');
    for (const key of ['Enter', ' ']) {
      for (const extra of [{ isComposing: true }, { altKey: true },
        { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
        expect(fireEvent.keyDown(target, { key, ...extra })).toBe(true);
      }
      const legacyComposition = createEvent.keyDown(target, { key });
      Object.defineProperty(legacyComposition, 'keyCode', { value: 229 });
      expect(fireEvent(target, legacyComposition)).toBe(true);
      expect(fireEvent.keyDown(target, { key, repeat: true })).toBe(false);
    }
    const claim = (event: Event) => event.preventDefault();
    target.addEventListener('keydown', claim);
    fireEvent.keyDown(target, { key: 'Enter' });
    target.removeEventListener('keydown', claim);
    expect(onActivate).not.toHaveBeenCalled();
    fireEvent.keyDown(target, { key: 'Enter' });
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('keeps nested semantic controls, editable content and portaled DOM outside row activation', () => {
    const onActivate = vi.fn((event: { shiftKey: boolean }) => event.shiftKey);
    render(<Target onActivate={onActivate} />);
    for (const id of ['nested-menu', 'nested-editor', 'nested-label', 'portal-content']) {
      fireEvent.click(screen.getByTestId(id));
    }
    expect(onActivate).not.toHaveBeenCalled();
    const target = screen.getByTestId('target');
    target.addEventListener('click', event => event.preventDefault(), { once: true });
    fireEvent.click(target);
    expect(onActivate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('plain'), { shiftKey: true });
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate.mock.calls[0]?.[0].shiftKey).toBe(true);
  });

  it('does not let an outer interactive ancestor veto an inner owner with a different semantic role', () => {
    const onActivate = vi.fn();
    render(<div role="button"><Target role="tab" onActivate={onActivate} /></div>);
    fireEvent.click(screen.getByTestId('plain'));
    fireEvent.keyDown(screen.getByTestId('target'), { key: 'Enter' });
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('ignores every other key', () => {
    const onActivate = vi.fn();
    render(<Target onActivate={onActivate} />);

    fireEvent.keyDown(screen.getByTestId('target'), { key: 'Tab' });
    fireEvent.keyDown(screen.getByTestId('target'), { key: 'a' });
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('ignores clicks that land on a nested interactive element', () => {
    const onActivate = vi.fn();
    render(<Target onActivate={onActivate} />);

    fireEvent.click(screen.getByTestId('nested-button'));
    fireEvent.click(screen.getByTestId('nested-role'));
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('leaves Enter / Space pressed on a nested control to that control', () => {
    const onActivate = vi.fn();
    render(<Target onActivate={onActivate} />);

    fireEvent.keyDown(screen.getByTestId('nested-button'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByTestId('nested-button'), { key: ' ' });
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('does nothing when disabled, and marks it aria-disabled and unfocusable', () => {
    const onActivate = vi.fn();
    render(<Target onActivate={onActivate} disabled />);
    const target = screen.getByTestId('target');

    expect(target).toHaveAttribute('aria-disabled', 'true');
    expect(target).not.toHaveAttribute('tabindex');

    fireEvent.click(target);
    fireEvent.keyDown(target, { key: 'Enter' });
    fireEvent.keyDown(target, { key: ' ' });
    expect(onActivate).not.toHaveBeenCalled();
  });
});
