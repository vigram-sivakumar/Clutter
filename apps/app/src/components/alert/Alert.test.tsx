import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@components/button/Button';
import { Alert } from './Alert';

describe('Alert', () => {
  it('starts expanded, minimises explicitly and expands from the entire card', () => {
    const onRestart = vi.fn();
    render(<Alert title="New update available" description="Version 0.0.19" actions={<Button variant="primary" size="medium" onClick={onRestart}>Restart now</Button>} />);
    const minimise = screen.getByRole('button', { name: 'Minimise' });
    expect(minimise).toHaveAttribute('aria-expanded', 'true');
    expect(minimise).toHaveClass('button--xs');
    expect(screen.getByText('Version 0.0.19')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Restart now' })).toHaveClass('button--primary', 'button--medium');
    minimise.focus();
    fireEvent.click(minimise);
    const expand = screen.getByRole('button', { name: 'Expand: New update available' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    expect(expand).toHaveFocus();
    expect(expand.querySelector('[data-icon]')).toBeNull();
    expect(expand).toHaveTextContent('New update available');
    expect(screen.queryByRole('button', { name: 'Restart now' })).toBeNull();
    fireEvent.mouseEnter(expand);
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(expand);
    expect(screen.getByRole('button', { name: 'Minimise' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Restart now' }));
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it('keeps dismissal separate and omits a divider without actions', () => {
    const onDismiss = vi.fn();
    const { container } = render(<Alert title="Notice" description="Details" isDismissible onDismiss={onDismiss} />);
    expect(container.querySelector('.alert__divider')).toBeNull();
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    expect(dismiss).toHaveClass('button--xs');
    fireEvent.click(dismiss);
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
