// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tab, Tabs } from './Tabs';

afterEach(cleanup);

describe('Tab indicator', () => {
  it('is absent by default and keeps the existing content', () => {
    const { container, getByRole } = render(<Tabs value="notes" onValueChange={vi.fn()}>
      <Tab value="notes">Notes</Tab>
    </Tabs>);
    expect(container.querySelector('.tab__indicator')).toBeNull();
    expect(getByRole('tab', { name: 'Notes' })).toHaveClass('tab--active');
  });

  it('toggles one decorative dot without replacing the icon or changing tab activation', () => {
    const onValueChange = vi.fn();
    const view = (hasIndicator: boolean) => <Tabs value="notes" onValueChange={onValueChange}>
      <Tab value="tasks" aria-label="Tasks" hasIndicator={hasIndicator}>
        <span data-testid="icon" aria-hidden="true">Icon</span>
      </Tab>
    </Tabs>;
    const { container, getByRole, getByTestId, rerender } = render(view(true));
    const icon = getByTestId('icon');
    expect(container.querySelectorAll('.tab__indicator')).toHaveLength(1);
    expect(container.querySelector('.tab__indicator')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(getByRole('tab', { name: 'Tasks' }));
    expect(onValueChange).toHaveBeenCalledWith('tasks');
    rerender(view(false));
    expect(container.querySelector('.tab__indicator')).toBeNull();
    expect(getByTestId('icon')).toBe(icon);
    expect(getByRole('tab', { name: 'Tasks' })).toBeInTheDocument();
  });
});

describe('Tabs manual keyboard navigation', () => {
  it('uses one Tab stop, wraps horizontally and activates only through the native button', () => {
    const onChange = vi.fn();
    const { getByRole, rerender } = render(<Tabs value="b" onValueChange={onChange} aria-label="Views">
      <Tab value="a">A</Tab><Tab value="b">B</Tab><Tab value="c">C</Tab>
    </Tabs>);
    const a = getByRole('tab', { name: 'A' });
    const b = getByRole('tab', { name: 'B' });
    const c = getByRole('tab', { name: 'C' });
    expect(getByRole('tablist', { name: 'Views' })).toHaveAttribute('aria-orientation', 'horizontal');
    expect([a.tabIndex, b.tabIndex, c.tabIndex]).toEqual([-1, 0, -1]);
    b.focus();
    fireEvent.keyDown(b, { key: 'ArrowRight' });
    expect(c).toHaveFocus();
    expect(c).toHaveAttribute('tabindex', '0');
    expect(b).toHaveAttribute('aria-selected', 'true');
    expect(c).toHaveAttribute('aria-selected', 'false');
    fireEvent.keyDown(c, { key: 'ArrowRight' });
    expect(a).toHaveFocus();
    fireEvent.keyDown(a, { key: 'ArrowLeft' });
    expect(c).toHaveFocus();
    fireEvent.keyDown(c, { key: 'Home' });
    expect(a).toHaveFocus();
    fireEvent.keyDown(a, { key: 'End' });
    expect(c).toHaveFocus();
    expect(fireEvent.keyDown(c, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(c, { key: 'ArrowLeft', metaKey: true })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    // jsdom does not implement the browser's keyboard-to-click default.
    fireEvent.click(c);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('c');
    rerender(<Tabs value="c" onValueChange={onChange} aria-label="Views">
      <Tab value="a">A</Tab><Tab value="b">B</Tab><Tab value="c">C</Tab>
    </Tabs>);
    expect(c).toHaveAttribute('aria-selected', 'true');
    expect(c).toHaveFocus();
  });
});
