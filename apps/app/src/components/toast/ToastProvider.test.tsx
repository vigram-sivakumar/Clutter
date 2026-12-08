import { toastButtonAction } from './toastButtonAction';
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast, type ToastApi } from './ToastProvider';

let api: ToastApi;

function Capture() {
  api = useToast();
  return null;
}

function mount() {
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>
  );
}

describe('ToastProvider', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows one toast at a time; an equal-priority toast replaces the current one', () => {
    mount();
    act(() => void api.show({ text: 'First' }));
    act(() => void api.show({ text: 'Second' }));

    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Second');
  });

  it('passes placement through show and defaults subsequent messages to bottom-center', () => {
    mount();
    act(() => void api.show({ text: 'Right', position: 'bottom-right' }));
    expect(screen.getByRole('status').classList.contains('toast--bottom-right')).toBe(true);
    act(() => void api.show({ text: 'Centre' }));
    expect(screen.getByRole('status').classList.contains('toast--bottom-center')).toBe(true);
    expect(screen.getByRole('status').classList.contains('toast--bottom-right')).toBe(false);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('does not let a routine toast replace an error', () => {
    mount();
    act(() => void api.fail('Couldn’t archive this note'));

    let shown: number | null = 0;
    act(() => {
      shown = api.show({ text: 'Link copied' });
    });

    expect(shown).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t archive this note');
    expect(screen.queryByText('Link copied')).toBeNull();
  });

  it('does not let a routine toast replace an actionable toast', () => {
    mount();
    act(() => void api.show({ text: 'Note archived', actions: toastButtonAction('Undo', () => {}) }));
    act(() => void api.show({ text: 'Link copied' }));

    expect(screen.getByRole('status').textContent).toContain('Note archived');
    expect(screen.queryByText('Link copied')).toBeNull();
  });

  it('lets an error replace an actionable toast, and an actionable toast replace a routine one', () => {
    mount();
    act(() => void api.show({ text: 'Link copied' }));
    act(() => void api.show({ text: 'Note archived', actions: toastButtonAction('Undo', () => {}) }));
    expect(screen.getByRole('status').textContent).toContain('Note archived');

    act(() => void api.fail('Couldn’t restore this note'));
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t restore this note');
  });

  it('accepts a routine toast again once the protecting toast has gone', () => {
    mount();
    act(() => void api.fail('Couldn’t save the image'));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByRole('alert')).toBeNull();

    act(() => void api.show({ text: 'Link copied' }));
    expect(screen.getByRole('status').textContent).toBe('Link copied');
  });

  it('dismisses by handle, and ignores the handle of a toast that was replaced', () => {
    mount();
    let first: number | null = null;
    act(() => {
      first = api.show({ text: 'First' });
    });
    act(() => void api.show({ text: 'Second' }));

    act(() => api.dismiss(first as unknown as number));
    expect(screen.getByRole('status').textContent).toBe('Second');

    let second: number | null = null;
    act(() => {
      second = api.show({ text: 'Third' });
    });
    act(() => api.dismiss(second as unknown as number));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('fail logs the diagnostics and shows an error toast', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mount();
    const error = new Error('disk full');

    act(() => void api.fail('Couldn’t delete this note', error));

    expect(log).toHaveBeenCalledWith('Couldn’t delete this note', error);
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t delete this note');
  });

  it('runs an action and dismisses the toast', () => {
    mount();
    const onAction = vi.fn();
    act(() => void api.show({ text: 'Note archived', actions: toastButtonAction('Undo', onAction) }));

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('does not dismiss a replacement toast produced by an action', () => {
    mount();
    act(() => void api.show({ text: 'First', actions: toastButtonAction('Open', () => {
      api.show({ text: 'Replacement', type: 'danger' });
    }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('alert').textContent).toBe('Replacement');
  });

  it('shows nothing and does not throw outside a provider', () => {
    let outside: ToastApi | undefined;
    function Outside() {
      outside = useToast();
      return null;
    }
    render(<Outside />);

    expect(outside?.show({ text: 'Hello' })).toBeNull();
    expect(() => outside?.dismiss(1)).not.toThrow();
  });

  it('passes multiple action slot children through and keeps a non-dismissable toast until its owner dismisses it', () => {
    mount();
    const retry = vi.fn();
    const remove = vi.fn();
    let id: number | null = null;
    act(() => {
      id = api.show({
        text: 'Unable to load cover image',
        isDismissable: false,
        actions: (dismiss) => (
          <>
            {toastButtonAction('Retry', retry)(dismiss)}
            {toastButtonAction('Remove', remove)(dismiss)}
          </>
        ),
      });
    });

    act(() => void vi.advanceTimersByTime(120_000));
    expect(screen.getByRole('status').textContent).toContain('Unable to load cover image');
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Retry', 'Remove']);

    act(() => api.dismiss(id!));
    expect(screen.queryByRole('status')).toBeNull();

    act(() => {
      api.show({ text: 'No action', actions: null });
    });
    expect(screen.queryByRole('button')).toBeNull();
  });
});
