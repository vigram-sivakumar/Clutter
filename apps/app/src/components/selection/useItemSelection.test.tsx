// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useItemSelection } from './useItemSelection';
import { useEscape } from '@components/overlay/hooks/useEscape';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function Surface({ name, ids, clearOnOutsideClick = false }: { name: string; ids: string[]; clearOnOutsideClick?: boolean }) {
  const selection = useItemSelection(ids, { clearOnOutsideClick });
  return <div {...selection.scopeProps} aria-label={name}>
    {ids.map(id => <button key={id} data-tree-selection-id={id} aria-pressed={selection.isChecked(id)}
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


describe('opt-in outside-click dismissal', () => {
  const ids = ['a', 'b'];
  const selectTree = () => {
    fireEvent.click(item('tree', 'a'));
    fireEvent.click(item('tree', 'b'));
  };

  it('clears on a primary press in another surface without preventing its own activation', () => {
    const onClick = vi.fn();
    render(<><Surface name="tree" ids={ids} clearOnOutsideClick /><button onClick={onClick}>Outside</button></>);
    selectTree();
    const outside = screen.getByRole('button', { name: 'Outside' });
    expect(fireEvent.mouseDown(outside, { button: 0 })).toBe(true);
    expect(pressed('tree', ids)).toEqual(['false', 'false']);
    fireEvent.click(outside);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('clears in blank tree space and on editor fields, but not on eligible rows', () => {
    render(<><Surface name="tree" ids={ids} clearOnOutsideClick /><textarea aria-label="Editor" /></>);
    selectTree();
    fireEvent.mouseDown(item('tree', 'a'), { button: 0 });
    expect(pressed('tree', ids)).toEqual(['true', 'true']);
    fireEvent.mouseDown(item('tree', 'a').closest('[data-item-selection-scope]')!, { button: 0 });
    expect(pressed('tree', ids)).toEqual(['false', 'false']);
    selectTree();
    fireEvent.mouseDown(screen.getByLabelText('Editor'), { button: 0 });
    expect(pressed('tree', ids)).toEqual(['false', 'false']);
  });

  it('does not clear on secondary presses, while dragging, or while an overlay owns the interaction', () => {
    function OverlayFixture() {
      const surfaceRef = useRef<HTMLDivElement>(null);
      useEscape({ open: true, onClose: () => {}, blocksBackgroundEscape: false,
        dismissible: true, modal: false, portalRef: surfaceRef, surfaceRef });
      return <div ref={surfaceRef}><button>Overlay action</button></div>;
    }
    const { rerender } = render(<Surface name="tree" ids={ids} clearOnOutsideClick />);
    selectTree();
    fireEvent.mouseDown(document.body, { button: 2 });
    expect(pressed('tree', ids)).toEqual(['true', 'true']);
    document.documentElement.setAttribute('data-pointer-drag', '');
    try {
      fireEvent.mouseDown(document.body, { button: 0 });
      expect(pressed('tree', ids)).toEqual(['true', 'true']);
    } finally {
      document.documentElement.removeAttribute('data-pointer-drag');
    }
    rerender(<><Surface name="tree" ids={ids} clearOnOutsideClick /><OverlayFixture /></>);
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Overlay action' }), { button: 0 });
    expect(pressed('tree', ids)).toEqual(['true', 'true']);
  });

  it('preserves the existing behaviour for collections that have not opted in', () => {
    render(<Surface name="page" ids={ids} />);
    fireEvent.click(item('page', 'a'));
    fireEvent.mouseDown(document.body, { button: 0 });
    expect(pressed('page', ids)).toEqual(['true', 'false']);
  });
});
