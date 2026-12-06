// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useItemSelection } from './useItemSelection';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function Surface({ name, ids }: { name: string; ids: string[] }) {
  const selection = useItemSelection(ids);
  return <div {...selection.scopeProps} aria-label={name}>
    {ids.map(id => <button key={id} aria-pressed={selection.isChecked(id)}
      onClick={event => { if (!selection.handleItemClick(id, event)) selection.toggle(id); }}>{name}:{id}</button>)}
    <input aria-label={`${name} field`} />
  </div>;
}
const pressed = (name: string, ids: string[]) => ids.map(id => screen.getByRole('button', { name: `${name}:${id}` }).getAttribute('aria-pressed'));
const item = (name: string, id: string) => screen.getByRole('button', { name: `${name}:${id}` });

describe('shared item-selection ownership', () => {
  it('switches owner in both directions, leaving no selection on the old surface', () => {
    const ids = ['a', 'b', 'c'];
    render(<><Surface name="page" ids={ids} /><Surface name="tree" ids={ids} /></>);
    fireEvent.click(item('page', 'a'));
    fireEvent.click(item('page', 'b'));
    fireEvent.click(item('tree', 'c'));
    expect(pressed('page', ids)).toEqual(['false','false','false']);
    expect(pressed('tree', ids)).toEqual(['false','false','true']);
    fireEvent.click(item('page','a'));
    expect(pressed('tree', ids)).toEqual(['false','false','false']);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(pressed('page', ids)).toEqual(['false','false','false']);
  });

  it('uses the current displayed order for ranges in either direction', () => {
    const ids = ['c','a','d','b'];
    render(<Surface name="page" ids={ids} />);
    fireEvent.click(item('page','b'));
    fireEvent.click(item('page','a'), { shiftKey: true });
    expect(pressed('page', ids)).toEqual(['false','true','true','true']);
    fireEvent.click(item('page','d'), { shiftKey: true });
    expect(pressed('page', ids)).toEqual(['false','false','true','true']);
  });

  it('moves focus to the newly selected surface when the browser left focus on the other one', () => {
    const ids = ['a','b'];
    render(<><Surface name="page" ids={ids} /><Surface name="tree" ids={ids} /></>);
    item('page','a').focus();
    fireEvent.click(item('tree','b'));
    const scope = item('tree','b').closest('[data-item-selection-scope]');
    expect(document.activeElement).toBe(scope);
    fireEvent.keyDown(scope!, { key: 'Escape' });
    expect(pressed('tree', ids)).toEqual(['false','false']);
  });

  it('Select all is scoped and never takes a text field shortcut', () => {
    const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    const ids = ['a','b','c'];
    render(<><Surface name="page" ids={ids} /><Surface name="tree" ids={ids} /></>);
    fireEvent.keyDown(item('page','a'), { key: 'a', metaKey: true });
    expect(pressed('page', ids)).toEqual(['true','true','true']);
    expect(pressed('tree', ids)).toEqual(['false','false','false']);
    expect(fireEvent.keyDown(screen.getByLabelText('tree field'), { key:'a', metaKey:true })).toBe(true);
    expect(pressed('page', ids)).toEqual(['true','true','true']);
    fireEvent.keyDown(item('tree','b'), { key:'a', metaKey:true });
    expect(pressed('tree', ids)).toEqual(['true','true','true']);
    expect(pressed('page', ids)).toEqual(['false','false','false']);
    platform.mockRestore();
  });
});
