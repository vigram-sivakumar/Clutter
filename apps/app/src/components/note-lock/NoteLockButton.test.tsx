// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoteLockButton } from './NoteLockButton';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('NoteLockButton', () => {
  it('enters open, springs closed, then opens, holds, fades and disappears', () => {
    vi.useFakeTimers();
    const onUnlock = vi.fn();
    const { rerender, container } = render(<NoteLockButton locked={false} onUnlock={onUnlock} />);
    expect(container.querySelector('button')).toBeNull();
    rerender(<NoteLockButton locked onUnlock={onUnlock} />);
    expect(screen.getByRole('button', { name: 'Unlock note' })).toHaveClass('note-lock-button--locking');
    act(() => { vi.advanceTimersByTime(300); });
    expect(screen.getByRole('button', { name: 'Unlock note' })).toHaveClass('note-lock-button--locked');
    fireEvent.click(screen.getByRole('button', { name: 'Unlock note' }));
    expect(onUnlock).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Unlock note' })).toHaveClass('note-lock-button--locked');
    rerender(<NoteLockButton locked={false} onUnlock={onUnlock} />);
    expect(container.querySelector('button')).toHaveClass('note-lock-button--unlocking');
    expect(container.querySelector('button')).toBeDisabled();
    act(() => { vi.advanceTimersByTime(800); });
    expect(container.querySelector('button')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(150); });
    expect(container.querySelector('button')).toBeNull();
  });

  it('renders an already locked note without replaying its entrance and does not navigate the parent', () => {
    const onUnlock = vi.fn();
    const onNavigate = vi.fn();
    render(<div onClick={onNavigate}><NoteLockButton locked onUnlock={onUnlock} /></div>);
    const button = screen.getByRole('button', { name: 'Unlock note' });
    expect(button).toHaveClass('note-lock-button--locked');
    fireEvent.click(button);
    expect(onUnlock).toHaveBeenCalledOnce();
    expect(onNavigate).not.toHaveBeenCalled();
  });
});
