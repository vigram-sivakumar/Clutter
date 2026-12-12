// @vitest-environment jsdom

import { cleanup, render, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Section } from './Section';

afterEach(() => {
  cleanup();
});

describe('Section — header disclosure ownership', () => {
  it('exposes one disclosure stop when the row owns expansion, with a decorative caret and independent actions', () => {
    const change = vi.fn();
    const action = vi.fn();
    const { getByRole, container, rerender, queryByText } = render(
      <Section hasHeader title="Unplanned" isCollapsible isTitleToggle isExpanded
        onExpandedChange={change} actions={<button onClick={action}>More actions</button>}>
        <div>SECTION CONTENT</div>
      </Section>
    );
    const header = getByRole('button', { name: 'Unplanned' });
    const caret = container.querySelector<HTMLElement>('.section-header__caret')!;
    expect(header.tabIndex).toBe(0);
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(caret.tagName).toBe('SPAN');
    expect(caret.getAttribute('aria-hidden')).toBe('true');
    expect(caret.hasAttribute('tabindex')).toBe(false);
    expect(caret.querySelector('.caret-icon--expanded')).not.toBeNull();
    expect(Array.from(header.querySelectorAll('button'))).toEqual([getByRole('button', { name: 'More actions' })]);
    fireEvent.click(caret);
    fireEvent.keyDown(header, { key: 'Enter' });
    fireEvent.keyDown(header, { key: ' ' });
    expect(change.mock.calls).toEqual([[false], [false], [false]]);
    fireEvent.click(getByRole('button', { name: 'More actions' }));
    expect(action).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(3);
    rerender(
      <Section hasHeader title="Unplanned" isCollapsible isTitleToggle isExpanded={false}
        onExpandedChange={change} actions={<button onClick={action}>More actions</button>}>
        <div>SECTION CONTENT</div>
      </Section>
    );
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(caret.querySelector('.caret-icon--collapsed')).not.toBeNull();
    expect(queryByText('SECTION CONTENT')).toBeNull();
    fireEvent.keyDown(header, { key: ' ' });
    expect(change).toHaveBeenLastCalledWith(true);
  });

  it('retains a separate real caret button when the header has an independent navigation action', () => {
    const navigate = vi.fn();
    const change = vi.fn();
    const { getByRole } = render(<Section hasHeader title="Projects" isCollapsible
      onClick={navigate} onExpandedChange={change}><div>SECTION CONTENT</div></Section>);
    const caret = getByRole('button', { name: 'Collapse Projects' });
    expect(caret.tagName).toBe('BUTTON');
    expect(caret.tabIndex).toBe(0);
    fireEvent.click(caret);
    expect(change).toHaveBeenCalledExactlyOnceWith(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('Section — isEmpty default expansion', () => {
  it('a non-empty section defaults expanded', () => {
    const { queryByText } = render(
      <Section hasHeader title="Today" isCollapsible isEmpty={false} isExpanded={true}>
        <div>SECTION CONTENT</div>
      </Section>
    );

    expect(queryByText('SECTION CONTENT')).not.toBeNull();
  });

  it('an empty section defaults collapsed even though Workspace has no stored preference (reads expanded=true)', () => {
    const { queryByText } = render(
      <Section hasHeader title="Today" isCollapsible isEmpty={true} isExpanded={true}>
        <div>SECTION CONTENT</div>
      </Section>
    );

    expect(queryByText('SECTION CONTENT')).toBeNull();
  });

  it('an empty section remains fully interactive — first click expands it, immediately, no wasted click', () => {
    let expanded = true; // Workspace default: never-toggled reads as expanded
    const setExpanded = (next: boolean) => {
      expanded = next;
    };

    function Wrapper() {
      return (
        <Section
          hasHeader
          title="Today"
          isCollapsible
          isEmpty={true}
          isExpanded={expanded}
          onExpandedChange={setExpanded}
        >
          <div>SECTION CONTENT</div>
        </Section>
      );
    }

    const { rerender, container, queryByText } = render(<Wrapper />);
    expect(queryByText('SECTION CONTENT')).toBeNull();

    const caret = container.querySelector('.section-header__caret') as HTMLElement;
    fireEvent.click(caret);
    rerender(<Wrapper />);

    expect(queryByText('SECTION CONTENT')).not.toBeNull();
  });

  it('an empty section can be collapsed again after being explicitly expanded — not stuck open either', () => {
    let expanded = true;
    const setExpanded = (next: boolean) => {
      expanded = next;
    };

    function Wrapper() {
      return (
        <Section
          hasHeader
          title="Today"
          isCollapsible
          isEmpty={true}
          isExpanded={expanded}
          onExpandedChange={setExpanded}
        >
          <div>SECTION CONTENT</div>
        </Section>
      );
    }

    const { rerender, container, queryByText } = render(<Wrapper />);
    const caret = container.querySelector('.section-header__caret') as HTMLElement;

    fireEvent.click(caret); // expand
    rerender(<Wrapper />);
    expect(queryByText('SECTION CONTENT')).not.toBeNull();

    fireEvent.click(caret); // collapse
    rerender(<Wrapper />);
    expect(queryByText('SECTION CONTENT')).toBeNull();
  });

  it('header click (navigation) still fires while a section is empty and force-collapsed', () => {
    const onClick = vi.fn();

    const { getByText } = render(
      <Section
        hasHeader
        title="Today"
        isCollapsible
        isEmpty={true}
        isExpanded={true}
        onClick={onClick}
      >
        <div>SECTION CONTENT</div>
      </Section>
    );

    fireEvent.click(getByText('Today'));
    expect(onClick).toHaveBeenCalled();
  });
});
