// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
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
  it('exposes every tab to native sequential traversal without changing manual selection or wrapping arrows', () => {
    const change = vi.fn();
    const { getByRole } = render(<Tabs value="a" onValueChange={change}>
      <Tab value="a">A</Tab><Tab value="b">B</Tab>
    </Tabs>);
    const a = getByRole('tab', { name: 'A' });
    const b = getByRole('tab', { name: 'B' });
    expect([a.tabIndex, b.tabIndex]).toEqual([0, 0]);
    act(() => a.focus());
    expect(fireEvent.keyDown(a, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(b, { key: 'Tab', shiftKey: true })).toBe(true);
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(b).toHaveFocus();
    expect([a.tabIndex, b.tabIndex]).toEqual([0, 0]);
    expect(a).toHaveAttribute('aria-selected', 'true');
    expect(b).toHaveAttribute('aria-selected', 'false');
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(b, { key: 'ArrowRight' });
    expect(a).toHaveFocus();
    fireEvent.click(b);
    expect(change).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('enters in DOM order regardless of selection, wraps horizontally and activates only through the native button', () => {
    const onChange = vi.fn();
    const { getByRole, rerender } = render(<Tabs value="b" onValueChange={onChange} aria-label="Views">
      <Tab value="a">A</Tab><Tab value="b">B</Tab><Tab value="c">C</Tab>
    </Tabs>);
    const a = getByRole('tab', { name: 'A' });
    const b = getByRole('tab', { name: 'B' });
    const c = getByRole('tab', { name: 'C' });
    expect(getByRole('tablist', { name: 'Views' })).toHaveAttribute('aria-orientation', 'horizontal');
    expect([a.tabIndex, b.tabIndex, c.tabIndex]).toEqual([0, 0, 0]);
    expect(Array.from(getByRole('tablist', { name: 'Views' }).querySelectorAll('[role="tab"]'))).toEqual([a, b, c]);
    expect(fireEvent.keyDown(a, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(c, { key: 'Tab', shiftKey: true })).toBe(true);
    b.focus();
    fireEvent.keyDown(b, { key: 'ArrowRight' });
    expect(c).toHaveFocus();
    expect([a.tabIndex, b.tabIndex, c.tabIndex]).toEqual([0, 0, 0]);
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
    expect([a.tabIndex, b.tabIndex, c.tabIndex]).toEqual([0, 0, 0]);
  });
});

describe('Tabs local focus recovery', () => {
  it('retains identity on reorder and recovers next, previous and empty scope without activation', async () => {
    const change = vi.fn();
    const view = (ids: string[]) => <><Tabs value="a" onValueChange={change} aria-label="Views">
      {ids.map(id => <Tab key={id} value={id}>{id}</Tab>)}
    </Tabs><button>Outside</button></>;
    const { getByRole, rerender } = render(view(['a', 'b', 'c', 'd']));
    const tab = (id: string) => getByRole('tab', { name: id });
    const b = tab('b');
    act(() => b.focus());
    rerender(view(['c', 'b', 'd', 'a']));
    await waitFor(() => expect(b).toHaveFocus());
    expect(tab('b')).toBe(b);
    rerender(view(['c', 'd', 'a']));
    await waitFor(() => expect(tab('d')).toHaveFocus());
    rerender(view(['c', 'a']));
    await waitFor(() => expect(tab('a')).toHaveFocus());
    rerender(view(['c']));
    await waitFor(() => expect(tab('c')).toHaveFocus());
    rerender(view([]));
    const group = getByRole('tablist');
    await waitFor(() => expect(group).toHaveFocus());
    expect(group).toHaveAttribute('tabindex', '-1');
    rerender(view(['x']));
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(tab('x')).toHaveFocus();
    expect(change).not.toHaveBeenCalled();
    act(() => getByRole('button', { name: 'Outside' }).focus());
    rerender(view(['y']));
    await act(async () => { await Promise.resolve(); });
    expect(getByRole('button', { name: 'Outside' })).toHaveFocus();
  });

  it('recovers the same row identity when its DOM control is replaced, without selecting it', async () => {
    const change = vi.fn();
    const view = (generation: number) => <Tabs value="a" onValueChange={change}>
      <Tab key="a" value="a">A</Tab><Tab key={generation} value="b">B</Tab>
      <Tab key="c" value="c">C</Tab>
    </Tabs>;
    const { getByRole, rerender } = render(view(1));
    const before = getByRole('tab', { name: 'B' });
    act(() => before.focus());
    rerender(view(2));
    const after = getByRole('tab', { name: 'B' });
    expect(after).not.toBe(before);
    await waitFor(() => expect(after).toHaveFocus());
    expect(after).toHaveAttribute('aria-selected', 'false');
    expect(change).not.toHaveBeenCalled();
  });

  it('recovers a disabled focused native control but never reverses a deliberate blur', async () => {
    const change = vi.fn();
    const { getByRole } = render(<Tabs value="a" onValueChange={change}>
      <Tab value="a">A</Tab><Tab value="b">B</Tab><Tab value="c">C</Tab>
    </Tabs>);
    const a = getByRole('tab', { name: 'A' }) as HTMLButtonElement;
    const b = getByRole('tab', { name: 'B' }) as HTMLButtonElement;
    act(() => a.focus());
    act(() => { a.disabled = true; });
    await waitFor(() => expect(b).toHaveFocus());
    await act(async () => { b.blur(); await Promise.resolve(); });
    expect(document.body).toHaveFocus();
    await act(async () => { b.disabled = true; await Promise.resolve(); });
    expect(document.body).toHaveFocus();
    expect(change).not.toHaveBeenCalled();
  });
});
