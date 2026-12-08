// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@components/button/Button';
import { Alert } from './Alert';

afterEach(cleanup);

describe('Alert', () => {
  it('uses the automatic hover/focus presentation without manual toggles', () => {
    const onRestart = vi.fn();
    render(<Alert title="New update available" description="Version 0.0.19" isCollapsed actions={<Button variant="primary" size="medium" onClick={onRestart}>Restart now</Button>} />);
    const alert = screen.getByRole('status');
    expect(alert).toHaveClass('alert--collapsed');
    expect(alert).toHaveAttribute('tabindex', '0');
    expect(screen.queryByRole('button', { name: 'Minimise' })).toBeNull();
    expect(alert.querySelector('.alert__expand')).toBeNull();
    // Browser CSS controls the hover/focus transition; the action remains mounted.
    const restart = alert.querySelector('button');
    expect(restart).toHaveClass('button--primary', 'button--medium');
    alert.focus();
    expect(alert).toHaveFocus();
    if (restart) fireEvent.click(restart);
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it('keeps dismissal separate and omits a divider without actions', () => {
    const onDismiss = vi.fn();
    const { container } = render(<Alert title="Notice" description="Details" isDismissible onDismiss={onDismiss} />);
    expect(screen.getByRole('status')).not.toHaveClass('alert--collapsed');
    expect(container.querySelector('.alert__divider')).toBeNull();
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    expect(dismiss).toHaveClass('button--xs');
    fireEvent.click(dismiss);
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
