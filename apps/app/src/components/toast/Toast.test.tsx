import { toastButtonAction } from './toastButtonAction';
import { Button } from '@components/button/Button';
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toast } from './Toast';

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders nothing without a toast', () => {
    const { container } = render(<Toast toast={null} onDismiss={() => {}} />);
    expect(container.innerHTML).toBe('');
  });

  it('defaults to bottom-center and supports bottom-right without changing the message', () => {
    const onDismiss = vi.fn();
    const { rerender } = render(<Toast toast={{ id: 1, title: 'Saved', type: 'neutral' }} onDismiss={onDismiss} />);
    expect(screen.getByRole('status').classList.contains('toast--bottom-center')).toBe(true);
    rerender(<Toast toast={{ id: 2, title: 'Saved', type: 'neutral', position: 'bottom-right' }} onDismiss={onDismiss} />);
    expect(screen.getByRole('status').classList.contains('toast--bottom-right')).toBe(true);
    expect(screen.getByRole('status').classList.contains('toast--bottom-center')).toBe(false);
  });

  it('retains its position during exit', () => {
    const style = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ animationName: 'toast-exit' } as CSSStyleDeclaration);
    try {
      const onDismiss = vi.fn();
      const { rerender } = render(<Toast toast={{ id: 1, title: 'Saved', type: 'neutral', position: 'bottom-right' }} onDismiss={onDismiss} />);
      rerender(<Toast toast={null} onDismiss={onDismiss} />);
      const leaving = screen.getByText('Saved').closest('.toast') as HTMLElement;
      expect(leaving.classList.contains('toast--bottom-right')).toBe(true);
      expect(leaving.classList.contains('toast--leaving')).toBe(true);
      fireEvent.animationEnd(leaving);
      expect(screen.queryByText('Saved')).toBeNull();
    } finally {
      style.mockRestore();
    }
  });

  it('shows the message and dismisses after the duration', () => {
    const onDismiss = vi.fn();
    render(<Toast toast={{ id: 1, title: 'Saved to vault', type: 'neutral' }} onDismiss={onDismiss} durationMs={1000} />);
    expect(screen.getByRole('status').textContent).toBe('Saved to vault');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('offers an optional action; pressing it runs it and dismisses the toast', () => {
    const onDismiss = vi.fn();
    const onAction = vi.fn();
    render(
      <Toast
        toast={{ id: 1, title: 'Restored to Inbox', type: 'neutral', actions: toastButtonAction('Open', onAction) }}
        onDismiss={onDismiss}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders no button without an action', () => {
    render(<Toast toast={{ id: 1, title: 'Saved to vault', type: 'neutral' }} onDismiss={() => {}} />);

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('announces an error as an alert and anything else as a status', () => {
    const { rerender } = render(<Toast toast={{ id: 1, title: 'Couldn’t save', type: 'danger' }} onDismiss={() => {}} />);
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t save');
    expect(screen.queryByRole('status')).toBeNull();

    rerender(<Toast toast={{ id: 2, title: 'Link copied', type: 'neutral' }} onDismiss={() => {}} />);
    expect(screen.getByRole('status').textContent).toBe('Link copied');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays longer only for an offered action; an error dismisses with a plain confirmation', () => {
    const plain = vi.fn();
    const error = vi.fn();
    const actionable = vi.fn();
    render(<Toast toast={{ id: 1, title: 'Plain', type: 'neutral' }} onDismiss={plain} />);
    render(<Toast toast={{ id: 2, title: 'Error', type: 'danger' }} onDismiss={error} />);
    render(
      <Toast
        toast={{ id: 3, title: 'Action', type: 'neutral', actions: toastButtonAction('Undo', () => {}) }}
        onDismiss={actionable}
      />
    );

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(plain).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(actionable).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(actionable).toHaveBeenCalledTimes(1);
  });

  it('waits while the pointer is over it, then runs its full duration again', () => {
    const onDismiss = vi.fn();
    render(<Toast toast={{ id: 1, title: 'Saved', type: 'neutral' }} onDismiss={onDismiss} durationMs={1000} />);
    const toast = screen.getByRole('status');

    fireEvent.mouseEnter(toast);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseLeave(toast);
    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('waits while its action has keyboard focus', () => {
    const onDismiss = vi.fn();
    render(
      <Toast
        toast={{ id: 1, title: 'Note archived', type: 'neutral', actions: toastButtonAction('Undo', () => {}) }}
        onDismiss={onDismiss}
        durationMs={1000}
      />
    );

    fireEvent.focus(screen.getByRole('button', { name: 'Undo' }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.blur(screen.getByRole('button', { name: 'Undo' }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  describe('animation', () => {
    afterEach(() => vi.restoreAllMocks());

    it('keeps the toast in the DOM through its exit animation, then removes it', () => {
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ animationName: 'toast-exit' } as CSSStyleDeclaration);
      const first = { id: 1, title: 'Saved', type: 'neutral' as const };
      const { rerender } = render(<Toast toast={first} onDismiss={() => {}} />);

      rerender(<Toast toast={null} onDismiss={() => {}} />);

      const leaving = screen.getByText('Saved').closest('.toast') as HTMLElement;
      expect(leaving.classList.contains('toast--leaving')).toBe(true);
      expect(leaving.getAttribute('aria-hidden')).toBe('true');

      fireEvent.animationEnd(leaving);
      expect(screen.queryByText('Saved')).toBeNull();
    });

    it('still removes the toast if the animation end never fires', () => {
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ animationName: 'toast-exit' } as CSSStyleDeclaration);
      const { rerender } = render(<Toast toast={{ id: 1, title: 'Saved', type: 'neutral' }} onDismiss={() => {}} />);

      rerender(<Toast toast={null} onDismiss={() => {}} />);
      expect(screen.getByText('Saved')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(screen.queryByText('Saved')).toBeNull();
    });

    it('removes the toast at once when nothing animates (reduced motion)', () => {
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ animationName: 'none' } as CSSStyleDeclaration);
      const { rerender } = render(<Toast toast={{ id: 1, title: 'Saved', type: 'neutral' }} onDismiss={() => {}} />);

      rerender(<Toast toast={null} onDismiss={() => {}} />);

      expect(screen.queryByText('Saved')).toBeNull();
    });

    it('swaps a replacing toast in place: no exit, no second element', () => {
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ animationName: 'toast-exit' } as CSSStyleDeclaration);
      const { rerender } = render(<Toast toast={{ id: 1, title: 'First', type: 'neutral' }} onDismiss={() => {}} />);
      const element = screen.getByText('First').closest('.toast');

      rerender(<Toast toast={{ id: 2, title: 'Second', type: 'neutral' }} onDismiss={() => {}} />);

      expect(screen.getAllByRole('status')).toHaveLength(1);
      expect(screen.getByText('Second').closest('.toast')).toBe(element);
      expect(element?.classList.contains('toast--leaving')).toBe(false);
    });

    it('keeps its action usable on the way in, and leaves a dismissed one unclickable via CSS only', () => {
      const onAction = vi.fn();
      render(
        <Toast
          toast={{ id: 1, title: 'Note archived', type: 'neutral', actions: toastButtonAction('Undo', onAction) }}
          onDismiss={() => {}}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

      expect(onAction).toHaveBeenCalledTimes(1);
    });
  });

  describe('a second action', () => {
    const two = (persistent: boolean, onDismiss = vi.fn()) => {
      const first = vi.fn();
      const second = vi.fn();
      render(
        <Toast
          toast={{
            id: 1,
            title: 'Unable to load cover image',
            type: 'neutral',
            actions: (dismiss) => (
              <>
                {toastButtonAction('Retry', first)(dismiss)}
                {toastButtonAction('Remove', second)(dismiss)}
              </>
            ),
            isDismissable: !persistent,
          }}
          onDismiss={onDismiss}
        />
      );

      return { first, second, onDismiss };
    };

    it('shows both buttons, in order, and each runs its own action', () => {
      const { first, second } = two(false);

      expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Retry', 'Remove']);
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

      expect(second).toHaveBeenCalledTimes(1);
      expect(first).toHaveBeenCalledTimes(1);
    });

    it('a persistent toast is dismissed by neither button and never times out', () => {
      const { first, second, onDismiss } = two(true);

      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
      act(() => void vi.advanceTimersByTime(120_000));

      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
      expect(onDismiss).not.toHaveBeenCalled();
    });

    it('a non-persistent toast is dismissed by either button', () => {
      const { onDismiss } = two(false);

      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('does not render controls for an empty action slot', () => {
      render(
        <Toast
          toast={{ id: 1, title: 'x', type: 'neutral', actions: null }}
          onDismiss={vi.fn()}
        />
      );

      expect(screen.queryByRole('button')).toBeNull();
    });
  });
});

// Slot content owns its styling and event handling.
it('renders an arbitrary outline action without auto-dismiss on its click', () => {
  const onDismiss = vi.fn();
  const onClick = vi.fn();
  const { unmount } = render(<Toast toast={{ id: 1, title: 'Move files', type: 'neutral', actions: <Button variant="outline" size="small" onClick={onClick}>Move</Button> }} onDismiss={onDismiss} />);
  try {
    const action = screen.getByRole('button', { name: 'Move' });
    expect(action.classList.contains('button--outline')).toBe(true);
    fireEvent.click(action);
    expect(onClick).toHaveBeenCalledOnce();
    expect(onDismiss).not.toHaveBeenCalled();
  } finally { unmount(); }
});
