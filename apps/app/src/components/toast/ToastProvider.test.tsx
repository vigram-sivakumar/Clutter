// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { toastButtonAction } from './toastButtonAction';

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

  it('shows one toast per position; equal priority replaces within that position', () => {
    mount();
    act(() => void api.show({ title: 'First' }));
    act(() => void api.show({ title: 'Second' }));

    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Second');
  });

  it('keeps the two positions independent, including priority, timers and dismissal', () => {
    mount();
    let right: number | null = null;
    act(() => {
      right = api.show({ title: 'Right', position: 'bottom-right', type: 'danger', isDismissable: false });
      api.show({ title: 'Centre' });
    });
    expect(screen.getByRole('alert')).toHaveClass('toast--bottom-right');
    expect(screen.getByRole('status')).toHaveClass('toast--bottom-center');
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Right');
    act(() => void api.show({ title: 'Another centre' }));
    act(() => api.dismiss(right!));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Another centre');
  });

  it('renders vertical content and an optional divider only when actions exist', () => {
    mount();
    act(() => void api.show({
      title: 'Misplaced assets', children: <span>Three files</span>, layout: 'vertical',
      hasFooterDivider: true, actions: toastButtonAction('Move', () => {}),
    }));
    const root = screen.getByRole('status');
    expect(root).toHaveClass('toast--vertical');
    expect(screen.getByRole('button', { name: 'Move' })).toHaveClass('button--medium');
    expect(screen.getByRole('button', { name: 'Move' })).not.toHaveClass('button--small');
    expect(root.querySelector('.toast__title')).toHaveTextContent('Misplaced assets');
    expect(root.querySelector('.toast__children')).toHaveTextContent('Three files');
    const divider = root.querySelector('.toast__footer-divider');
    expect(divider?.tagName).toBe('SPAN');
    expect(divider?.nextElementSibling).toHaveClass('toast__actions');
    act(() => void api.show({ title: 'No divider', layout: 'vertical', actions: toastButtonAction('Open', () => {}) }));
    expect(root.querySelector('.toast__footer-divider')).toBeNull();
    act(() => void api.show({ title: 'Horizontal', hasFooterDivider: true, actions: toastButtonAction('Open', () => {}) }));
    expect(root.querySelector('.toast__footer-divider')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveClass('button--small');
    expect(screen.getByRole('button', { name: 'Open' })).not.toHaveClass('button--medium');
  });

  it('does not let a routine toast replace an error', () => {
    mount();
    act(() => void api.fail('Couldn’t archive this note'));

    let shown: number | null = 0;
    act(() => {
      shown = api.show({ title: 'Link copied' });
    });

    expect(shown).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t archive this note');
    expect(screen.queryByText('Link copied')).toBeNull();
  });

  it('does not let a routine toast replace an actionable toast', () => {
    mount();
    act(() => void api.show({ title: 'Note archived', actions: toastButtonAction('Undo', () => {}) }));
    act(() => void api.show({ title: 'Link copied' }));

    expect(screen.getByRole('status').textContent).toContain('Note archived');
    expect(screen.queryByText('Link copied')).toBeNull();
  });

  it('lets an error replace an actionable toast, and an actionable toast replace a routine one', () => {
    mount();
    act(() => void api.show({ title: 'Link copied' }));
    act(() => void api.show({ title: 'Note archived', actions: toastButtonAction('Undo', () => {}) }));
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

    act(() => void api.show({ title: 'Link copied' }));
    expect(screen.getByRole('status').textContent).toBe('Link copied');
  });

  it('dismisses by handle, and ignores the handle of a toast that was replaced', () => {
    mount();
    let first: number | null = null;
    act(() => {
      first = api.show({ title: 'First' });
    });
    act(() => void api.show({ title: 'Second' }));

    act(() => api.dismiss(first as unknown as number));
    expect(screen.getByRole('status').textContent).toBe('Second');

    let second: number | null = null;
    act(() => {
      second = api.show({ title: 'Third' });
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
    act(() => void api.show({ title: 'Note archived', actions: toastButtonAction('Undo', onAction) }));

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('does not dismiss a replacement toast produced by an action', () => {
    mount();
    act(() => void api.show({ title: 'First', actions: toastButtonAction('Open', () => {
      api.show({ title: 'Replacement', type: 'danger' });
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

    expect(outside?.show({ title: 'Hello' })).toBeNull();
    expect(() => outside?.dismiss(1)).not.toThrow();
  });

  it('passes multiple action slot children through and keeps a non-dismissable toast until its owner dismisses it', () => {
    mount();
    const retry = vi.fn();
    const remove = vi.fn();
    let id: number | null = null;
    act(() => {
      id = api.show({
        title: 'Unable to load cover image',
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
      api.show({ title: 'No action', actions: null });
    });
    expect(screen.queryByRole('button')).toBeNull();
  });
});
