// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Entry } from './Entry';
import { Button } from '@components/button/Button';
import { Caret } from '@components/caret/Caret';
import { Checkbox } from '@components/checkbox/Checkbox';
import { NavigationRows } from '@shared/interaction/rowNavigation';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';

afterEach(() => {
  cleanup();
});

describe('Entry: keyboard activation', () => {
  it('Enter on the row itself invokes onClick', () => {
    const onClick = vi.fn();
    render(<Entry onClick={onClick}>Row</Entry>);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' });

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('Space on the row itself invokes onClick', () => {
    const onClick = vi.fn();
    render(<Entry onClick={onClick}>Row</Entry>);

    fireEvent.keyDown(screen.getByRole('button'), { key: ' ' });

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('a key other than Enter/Space does nothing', () => {
    const onClick = vi.fn();
    render(<Entry onClick={onClick}>Row</Entry>);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'Tab' });

    expect(onClick).not.toHaveBeenCalled();
  });

  it('a disabled entry ignores Enter/Space', () => {
    const onClick = vi.fn();
    render(
      <Entry onClick={onClick} disabled>
        Row
      </Entry>
    );

    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' });

    expect(onClick).not.toHaveBeenCalled();
  });

  it('an entry with no onClick gets no keyboard handler at all', () => {
    const { container } = render(<Entry>Row</Entry>);
    const row = container.querySelector('.entry');

    expect(row).not.toHaveAttribute('role');
    expect(row).not.toHaveAttribute('tabindex');
  });

  it('Enter focused on a nested interactive element (e.g. a trailing action button) does not double-fire the row onClick', () => {
    const onClick = vi.fn();
    render(
      <Entry
        onClick={onClick}
        actions={<button type="button">More</button>}
      >
        Row
      </Entry>
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'More' }), { key: 'Enter' });

    // The nested button's own native activation is what should handle
    // this key press (not exercised here, jsdom doesn't simulate it) —
    // what matters is the row's onClick was never invoked a second time
    // via Entry's own handler.
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Entry: shared activation ownership', () => {
  it('keeps repeat and composing keys from replaying a row action and ignores portaled content', () => {
    const activate = vi.fn();
    render(<Entry onClick={activate}>Row{createPortal(<span>Portaled content</span>, document.body)}</Entry>);
    const row = screen.getByRole('button', { name: 'Row' });
    fireEvent.keyDown(row, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(row, { key: ' ', repeat: true });
    fireEvent.click(screen.getByText('Portaled content'));
    expect(activate).not.toHaveBeenCalled();
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(activate).toHaveBeenCalledOnce();
  });
});

describe('Entry: mouse click behavior is unchanged', () => {
  it('a plain click on the row still invokes onClick', () => {
    const onClick = vi.fn();
    render(<Entry onClick={onClick}>Row</Entry>);

    fireEvent.click(screen.getByRole('button'));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('clicking a nested interactive element still does not invoke the row onClick', () => {
    const onClick = vi.fn();
    render(
      <Entry onClick={onClick} actions={<button type="button">More</button>}>
        Row
      </Entry>
    );

    fireEvent.click(screen.getByRole('button', { name: 'More' }));

    expect(onClick).not.toHaveBeenCalled();
  });
});

// Entry's content slot clips its children but does not truncate them. Single-line truncation is
// opted into per text element with the global `.truncate` utility (utilities.css), so a consumer that
// needs multiline text (a wrapping or line-clamped body) is not fighting an implicit descendant rule.
// jsdom computes no real layout, so this is CSS-source-only, matching the convention
// wikiLinkStrikethroughComposition.test.ts already uses; the consumers' own tests (Tag, Note, Folder, ...)
// assert that their titles carry `.truncate`.
describe('Entry.css — truncation is explicit, not implicit', () => {
  const css = readFileSync(join(__dirname, 'Entry.css'), 'utf8');
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('declares no descendant-span truncation rule', () => {
    expect(cssWithoutComments).not.toMatch(/\.entry__content\s+span/);
  });

  it('keeps .entry__content itself shrinkable and clipping', () => {
    const rule = cssWithoutComments.match(/\.entry__content\s*\{([^}]*)\}/)?.[1] ?? '';

    expect(rule).toMatch(/min-width\s*:\s*0\s*;/);
    expect(rule).toMatch(/overflow\s*:\s*hidden\s*;/);
  });

  it('does not clip leading or trailing control rings, and clips actions only while collapsed', () => {
    const slots = cssWithoutComments.match(/\.entry__leading,\s*\.entry__trailing\s*\{([^}]*)\}/)?.[1] ?? '';
    const restingActions = cssWithoutComments.match(/\.entry__actions\s*\{([^}]*)\}/)?.[1] ?? '';
    const revealedActions = cssWithoutComments.match(/\.entry-force-hover:has\(\.entry__actions\) \.entry__actions\s*\{([^}]*)\}/)?.[1] ?? '';
    const focusedActions = cssWithoutComments.match(/:where\(html\[data-overlay-input='keyboard'\]\) \.entry:focus-within \.entry__actions\s*\{([^}]*)\}/)?.[1] ?? '';

    expect(slots).toMatch(/overflow:\s*visible;/);
    expect(restingActions).toMatch(/overflow:\s*hidden;/);
    expect(revealedActions).toMatch(/overflow:\s*visible;/);
    expect(focusedActions).toMatch(/overflow:\s*visible;/);
  });

  it('keeps ordinary header and row actions reachable at rest and reveals nested keyboard focus', () => {
    expect(cssWithoutComments).toMatch(/\.entry:where\(:not\(\.entry-disabled, \[tabindex='-1'\]\)\) \.entry__actions\s*\{[^}]*visibility:\s*visible;/);
    expect(cssWithoutComments).toMatch(/:where\(html\[data-overlay-input='keyboard'\]\) \.entry:focus-within \.entry__actions\s*\{[^}]*width:\s*auto;[^}]*opacity:\s*1;[^}]*visibility:\s*visible;[^}]*pointer-events:\s*auto;/);
    expect(cssWithoutComments).not.toMatch(/(?:^|[},])\s*\.entry:focus-within\s+\.entry__actions/);
    expect(cssWithoutComments).toMatch(/\.entry__actions\s*\{[^}]*width:\s*0;[^}]*opacity:\s*0;[^}]*pointer-events:\s*none;/);
  });
});

describe('Entry: row controls inherit the shared navigation policy', () => {
  it('all eligible rows and native controls are sequential stops; explicit exclusions remain', () => {
    const open = vi.fn();
    const toggle = vi.fn();
    function Host() {
      const navigation = useRovingNavigation(['a', 'b'], 'a', 'vertical', { rowControls: true });
      return <>
        <Button>Before</Button>
        <div {...navigation.groupProps}>
          <NavigationRows value={navigation.rowProps}>
            {['a', 'b'].map(id => <Entry key={id} navigationId={id} onClick={() => open(id)}
              leading={<Caret aria-label={'Expand ' + id} onClick={toggle} />}
              actions={<><Checkbox ariaLabel={'Complete ' + id} onCheckedChange={toggle} />
                <Button aria-label={'More ' + id} onClick={toggle}>More</Button>
                <Button tabIndex={-1} aria-label={'Explicitly excluded ' + id}>Excluded</Button>
              </>}>{id}</Entry>)}
          </NavigationRows>
        </div>
        <Button>After</Button>
      </>;
    }
    render(<Host />);
    const a = screen.getByRole('button', { name: 'a' });
    const b = screen.getByRole('button', { name: 'b' });
    const controls = (row: HTMLElement) => [...row.querySelectorAll('button')].map(control => control.tabIndex);
    expect(a.tabIndex).toBe(0);
    expect(b.tabIndex).toBe(0);
    expect(controls(a)).toEqual([0, 0, 0, -1]);
    expect(controls(b)).toEqual([0, 0, 0, -1]);
    act(() => a.focus());
    fireEvent.keyDown(a, { key: 'ArrowDown' });
    expect(b).toHaveFocus();
    expect(controls(a)).toEqual([0, 0, 0, -1]);
    expect(controls(b)).toEqual([0, 0, 0, -1]);
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete b' }));
    expect(toggle).toHaveBeenCalledExactlyOnceWith(true);
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Before' })).not.toHaveAttribute('tabindex');
    expect(screen.getByRole('button', { name: 'After' })).not.toHaveAttribute('tabindex');
  });
});
