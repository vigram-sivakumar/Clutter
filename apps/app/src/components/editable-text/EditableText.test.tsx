// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditableText } from './EditableText';
import { DeferMountFocusContext } from '@shared/interaction/useDeferredMountFocus';
import type { EditableTextHandle } from './EditableText.types';

afterEach(() => {
  cleanup();
});

function getEditable(): HTMLElement {
  return screen.getByRole('textbox');
}

function typeText(element: HTMLElement, text: string) {
  element.textContent = text;
  fireEvent.input(element);
}

describe('EditableText commit/cancel lifecycle', () => {
  it('commits on blur when the text changed', () => {
    const onCommit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} />);

    const editable = getEditable();
    typeText(editable, 'Projects');
    fireEvent.blur(editable);

    expect(onCommit).toHaveBeenCalledWith('Projects');
  });

  it('commits on Enter', () => {
    const onCommit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Projects');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(onCommit).toHaveBeenCalledWith('Projects');
  });

  it('does not commit on blur when the text is unchanged', () => {
    const onCommit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} />);

    fireEvent.blur(getEditable());

    expect(onCommit).not.toHaveBeenCalled();
  });

  it('never commits on Escape, even with valid changed text', () => {
    const onCommit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Projects');
    fireEvent.keyDown(editable, { key: 'Escape' });

    expect(onCommit).not.toHaveBeenCalled();
  });

  it('reverts the visible text to value on Escape', () => {
    const onCommit = vi.fn();
    render(<EditableText value="Original" onCommit={onCommit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Something else');
    fireEvent.keyDown(editable, { key: 'Escape' });

    expect(editable.textContent).toBe('Original');
  });

  it('calls onEditingEnd on every session end, committed or not', () => {
    const onCommit = vi.fn();
    const onEditingEnd = vi.fn();
    render(
      <EditableText value="" onCommit={onCommit} onEditingEnd={onEditingEnd} />
    );

    const editable = getEditable();
    editable.focus();
    fireEvent.blur(editable);
    expect(onEditingEnd).toHaveBeenCalledTimes(1);

    editable.focus();
    typeText(editable, 'Projects');
    fireEvent.keyDown(editable, { key: 'Escape' });
    expect(onEditingEnd).toHaveBeenCalledTimes(2);
  });

  it('lets a consumer distinguish a committed session from a cancelled one via onEditingEnd', () => {
    let committed = false;
    const onCommit = vi.fn(() => {
      committed = true;
    });
    const onEditingEnd = vi.fn(() => {
      expect(committed).toBe(true);
    });
    render(
      <EditableText value="" onCommit={onCommit} onEditingEnd={onEditingEnd} />
    );

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Projects');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(onEditingEnd).toHaveBeenCalledTimes(1);
  });

  it('focuses on mount when autoFocus is set', () => {
    render(<EditableText value="" onCommit={vi.fn()} autoFocus />);

    expect(document.activeElement).toBe(getEditable());
  });

  it('defers only the requested mount focus while the startup cover owns interaction', () => {
    const ui = (deferred: boolean) => (
      <DeferMountFocusContext.Provider value={deferred}>
        <EditableText value="Title" onCommit={vi.fn()} autoFocus />
      </DeferMountFocusContext.Provider>
    );
    const { rerender } = render(ui(true));
    const title = getEditable();
    expect(document.activeElement).not.toBe(title);
    rerender(ui(false));
    expect(getEditable()).toBe(title);
    expect(document.activeElement).toBe(title);
    expect(window.getSelection()?.anchorOffset).toBe(5);
    title.blur();
    rerender(ui(false));
    expect(document.activeElement).not.toBe(title);
  });

  it('does not focus on mount when autoFocus is not set', () => {
    render(<EditableText value="" onCommit={vi.fn()} />);

    expect(document.activeElement).not.toBe(getEditable());
  });

  it('autoFocus with an existing (non-empty) value places the caret at the END, not the start — every rename flow reuses this', () => {
    const value = 'Project name';
    render(<EditableText value={value} onCommit={vi.fn()} autoFocus />);

    const selection = window.getSelection();
    expect(selection?.isCollapsed).toBe(true);
    expect(selection?.anchorOffset).toBe(value.length);
    expect(selection?.focusOffset).toBe(value.length);
    expect(selection?.anchorNode?.textContent).toBe(value);
  });

  it('autoFocus with an empty value is unaffected (start and end coincide) — the new-item-naming case stays exactly as before', () => {
    render(<EditableText value="" onCommit={vi.fn()} autoFocus />);

    const selection = window.getSelection();
    expect(document.activeElement).toBe(getEditable());
    expect(selection?.anchorOffset).toBe(0);
  });
});

describe('EditableText sequential focus entry', () => {
  it.each([false, true])('places the caret at the end after Tab (reverse=%s)', async (shiftKey) => {
    render(<><button>Other</button><EditableText value="Project name" onCommit={vi.fn()} /></>);
    const other = screen.getByRole('button');
    other.focus();
    fireEvent.keyDown(other, { key: 'Tab', shiftKey });
    await act(async () => { getEditable().focus(); });
    const selection = window.getSelection();
    expect(selection?.anchorNode).toBe(getEditable().firstChild);
    expect(selection?.anchorOffset).toBe('Project name'.length);
    expect(selection?.isCollapsed).toBe(true);
    fireEvent.keyUp(getEditable(), { key: 'Tab' });
  });

  it('does not apply an obsolete Tab caret request after focus leaves and returns by pointer', async () => {
    render(<><button>Other</button><EditableText value="Project name" onCommit={vi.fn()} /></>);
    const other = screen.getByRole('button');
    const field = getEditable();
    const selection = window.getSelection()!;
    const addRange = vi.spyOn(selection, 'addRange');
    await act(async () => {
      other.focus();
      fireEvent.keyDown(other, { key: 'Tab' });
      field.focus();
      other.focus();
      fireEvent.mouseDown(field);
      field.focus();
    });
    expect(document.activeElement).toBe(field);
    expect(addRange).not.toHaveBeenCalled();
    addRange.mockRestore();
  });

  it('does not run the Tab caret policy for claimed keys or pointer focus', async () => {
    render(<><button onKeyDown={event => event.preventDefault()}>Other</button><EditableText value="Project" onCommit={vi.fn()} /></>);
    const other = screen.getByRole('button');
    const field = getEditable();
    const selection = window.getSelection()!;
    const addRange = vi.spyOn(selection, 'addRange');
    other.focus();
    fireEvent.keyDown(other, { key: 'Tab' });
    await act(async () => { field.focus(); });
    expect(addRange).not.toHaveBeenCalled();
    other.focus();
    fireEvent.keyDown(other, { key: 'Tab' });
    fireEvent.mouseDown(field);
    await act(async () => { field.focus(); });
    expect(addRange).not.toHaveBeenCalled();
    addRange.mockRestore();
  });
});

describe('EditableText onEdit/onFlush (continuous-commit channel)', () => {
  it('onEdit fires on every input event with the live, uncommitted text', () => {
    const onEdit = vi.fn();
    render(<EditableText value="" onCommit={vi.fn()} onEdit={onEdit} />);

    const editable = getEditable();
    typeText(editable, 'M');
    typeText(editable, 'Me');
    typeText(editable, 'Meeting');

    expect(onEdit).toHaveBeenNthCalledWith(1, 'M');
    expect(onEdit).toHaveBeenNthCalledWith(2, 'Me');
    expect(onEdit).toHaveBeenNthCalledWith(3, 'Meeting');
    expect(onEdit).toHaveBeenCalledTimes(3);
  });

  it('onFlush fires on every blur, unconditionally, even when the text is unchanged', () => {
    const onFlush = vi.fn();
    render(<EditableText value="Same" onCommit={vi.fn()} onFlush={onFlush} />);

    fireEvent.blur(getEditable());

    expect(onFlush).toHaveBeenCalledTimes(1);
  });

  it('onFlush does NOT fire on a blur that follows Escape — an escaped session must not force-persist', () => {
    const onCommit = vi.fn();
    const onFlush = vi.fn();
    render(<EditableText value="Original" onCommit={onCommit} onFlush={onFlush} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Something else');
    fireEvent.keyDown(editable, { key: 'Escape' });

    expect(onCommit).not.toHaveBeenCalled();
    expect(onFlush).not.toHaveBeenCalled();
  });

  it('onCancel fires specifically on Escape, in place of onFlush', () => {
    const onFlush = vi.fn();
    const onCancel = vi.fn();
    render(<EditableText value="Original" onCommit={vi.fn()} onFlush={onFlush} onCancel={onCancel} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Something else');
    fireEvent.keyDown(editable, { key: 'Escape' });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onFlush).not.toHaveBeenCalled();
  });

  it('onCancel does not fire on an ordinary (non-escaped) blur', () => {
    const onCancel = vi.fn();
    render(<EditableText value="" onCommit={vi.fn()} onCancel={onCancel} />);

    const editable = getEditable();
    typeText(editable, 'Projects');
    fireEvent.blur(editable);

    expect(onCancel).not.toHaveBeenCalled();
  });

  it('onCancel does not fire on Enter', () => {
    const onCancel = vi.fn();
    render(<EditableText value="" onCommit={vi.fn()} onCancel={onCancel} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Projects');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(onCancel).not.toHaveBeenCalled();
  });

  it('a consumer using only onCommit (folder rename, draft title) is unaffected — onEdit/onFlush are additive, not a replacement', () => {
    const onCommit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} />);

    const editable = getEditable();
    typeText(editable, 'Projects');
    fireEvent.blur(editable);

    expect(onCommit).toHaveBeenCalledWith('Projects');
  });
});

describe('EditableText onSubmit', () => {
  it('fires on Enter, after onCommit/onEditingEnd', () => {
    const calls: string[] = [];
    const onCommit = vi.fn(() => {
      calls.push('commit');
    });
    const onEditingEnd = vi.fn(() => calls.push('editingEnd'));
    const onSubmit = vi.fn(() => calls.push('submit'));
    render(
      <EditableText
        value=""
        onCommit={onCommit}
        onEditingEnd={onEditingEnd}
        onSubmit={onSubmit}
      />
    );

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Projects');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(calls).toEqual(['commit', 'editingEnd', 'submit']);
  });

  it('fires on Enter even when the text is unchanged', () => {
    const onSubmit = vi.fn();
    render(<EditableText value="Same" onCommit={vi.fn()} onSubmit={onSubmit} />);

    const editable = getEditable();
    editable.focus();
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('never fires on Escape', () => {
    const onSubmit = vi.fn();
    render(<EditableText value="" onCommit={vi.fn()} onSubmit={onSubmit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'Projects');
    fireEvent.keyDown(editable, { key: 'Escape' });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('never fires on a plain blur (no key pressed)', () => {
    const onSubmit = vi.fn();
    render(<EditableText value="" onCommit={vi.fn()} onSubmit={onSubmit} />);

    fireEvent.blur(getEditable());

    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('EditableText opt-in forward Tab submit', () => {
  it('commits through the existing submit lifecycle when opted in', () => {
    const onCommit = vi.fn();
    const onSubmit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} onSubmit={onSubmit} submitOnTab autoFocus />);
    const field = getEditable();
    typeText(field, 'Project');
    expect(fireEvent.keyDown(field, { key: 'Tab' })).toBe(false);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('Project');
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('rejects an invalid Tab submit without advancing or ending the edit', () => {
    const onCommit = vi.fn(() => false);
    const onSubmit = vi.fn();
    const onEditingEnd = vi.fn();
    render(<EditableText value="" onCommit={onCommit} onSubmit={onSubmit} onEditingEnd={onEditingEnd} submitOnTab autoFocus />);
    const field = getEditable();
    typeText(field, 'Invalid');
    fireEvent.keyDown(field, { key: 'Tab' });
    expect(document.activeElement).toBe(field);
    expect(field.dataset.shake).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onEditingEnd).not.toHaveBeenCalled();
  });

  it.each([
    ['ordinary Tab without opt-in', false, {}],
    ['Shift+Tab', true, { shiftKey: true }],
    ['modified Tab', true, { ctrlKey: true }],
  ] as const)('leaves %s to the browser', (_label, submitOnTab, modifiers) => {
    const onCommit = vi.fn();
    const onSubmit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} onSubmit={onSubmit} submitOnTab={submitOnTab} autoFocus />);
    const field = getEditable();
    typeText(field, 'Project');
    expect(fireEvent.keyDown(field, { key: 'Tab', ...modifiers })).toBe(true);
    expect(document.activeElement).toBe(field);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does not submit during IME composition', () => {
    const onCommit = vi.fn();
    const onSubmit = vi.fn();
    render(<EditableText value="" onCommit={onCommit} onSubmit={onSubmit} submitOnTab autoFocus />);
    const field = getEditable();
    typeText(field, 'Project');
    fireEvent.compositionStart(field);
    fireEvent.keyDown(field, { key: 'Tab' });
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.compositionEnd(field);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });
});

describe('EditableText invalid commit (onCommit returning false)', () => {
  it('an invalid Enter submit does not commit — the field keeps the typed value, not the original', () => {
    const onCommit = vi.fn(() => false);
    render(<EditableText value="Original" onCommit={onCommit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'bad value');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(onCommit).toHaveBeenCalledWith('bad value');
    expect(editable.textContent).toBe('bad value');
  });

  it('an invalid Enter submit keeps editing active — refocuses, does not fire onEditingEnd/onFlush/onSubmit', () => {
    const onCommit = vi.fn(() => false);
    const onEditingEnd = vi.fn();
    const onFlush = vi.fn();
    const onSubmit = vi.fn();
    render(
      <EditableText
        value="Original"
        onCommit={onCommit}
        onEditingEnd={onEditingEnd}
        onFlush={onFlush}
        onSubmit={onSubmit}
      />
    );

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'bad value');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(document.activeElement).toBe(editable);
    expect(onEditingEnd).not.toHaveBeenCalled();
    expect(onFlush).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('an invalid Enter submit places the caret at the end, with no text selected', () => {
    const onCommit = vi.fn(() => false);
    render(<EditableText value="Original" onCommit={onCommit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'bad value');
    fireEvent.keyDown(editable, { key: 'Enter' });

    const selection = window.getSelection();
    expect(selection?.isCollapsed).toBe(true);
    expect(selection?.anchorOffset).toBe('bad value'.length);
  });

  it('an invalid Enter submit triggers the shake state (data-shake / editable-text--shake)', () => {
    const onCommit = vi.fn(() => false);
    render(<EditableText value="Original" onCommit={onCommit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'bad value');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(editable.dataset.shake).toBe('true');
    expect(editable.className).toContain('editable-text--shake');
  });

  it('the shake clears itself after its own duration', () => {
    // @testing-library/react's own render()/fireEvent() calls set this
    // automatically; a manually-invoked act() (needed here to flush the
    // fake-timer-driven state update) doesn't otherwise pick it up in
    // this environment, producing a spurious (harmless) act() warning.
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    const onCommit = vi.fn(() => false);
    render(<EditableText value="Original" onCommit={onCommit} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'bad value');
    fireEvent.keyDown(editable, { key: 'Enter' });
    expect(editable.dataset.shake).toBe('true');

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(editable.dataset.shake).toBeUndefined();

    vi.useRealTimers();
  });

  it('a valid submit still commits normally once the value is fixed', () => {
    const onCommit = vi.fn((value: string) => value !== 'bad value');
    const onEditingEnd = vi.fn();
    render(<EditableText value="Original" onCommit={onCommit} onEditingEnd={onEditingEnd} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'bad value');
    fireEvent.keyDown(editable, { key: 'Enter' });
    expect(onEditingEnd).not.toHaveBeenCalled();

    typeText(editable, 'good value');
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(onCommit).toHaveBeenLastCalledWith('good value');
    expect(onEditingEnd).toHaveBeenCalledTimes(1);
  });

  it('an invalid value still present at blur (focus genuinely moved away) reverts to the original value and ends the session', () => {
    const onCommit = vi.fn(() => false);
    const onCancel = vi.fn();
    const onEditingEnd = vi.fn();
    const onFlush = vi.fn();
    render(
      <EditableText
        value="Original"
        onCommit={onCommit}
        onCancel={onCancel}
        onEditingEnd={onEditingEnd}
        onFlush={onFlush}
      />
    );

    const editable = getEditable();
    typeText(editable, 'bad value');
    fireEvent.blur(editable);

    expect(editable.textContent).toBe('Original');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onEditingEnd).toHaveBeenCalledTimes(1);
    expect(onFlush).not.toHaveBeenCalled();
  });

  it('Escape still reverts to the original value regardless of validity — unaffected by the invalid-commit path', () => {
    const onCommit = vi.fn(() => false);
    const onCancel = vi.fn();
    render(<EditableText value="Original" onCommit={onCommit} onCancel={onCancel} />);

    const editable = getEditable();
    editable.focus();
    typeText(editable, 'bad value');
    fireEvent.keyDown(editable, { key: 'Escape' });

    expect(editable.textContent).toBe('Original');
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('EditableText imperative focus handle', () => {
  it('lets a caller focus an already-mounted instance via ref', () => {
    const ref = createRef<EditableTextHandle>();
    render(<EditableText ref={ref} value="Hello" onCommit={vi.fn()} />);

    expect(document.activeElement).not.toBe(getEditable());

    ref.current?.focus();

    expect(document.activeElement).toBe(getEditable());
  });
});

// Wrap-capable by default, single-line only when opted in — jsdom does not
// compute real layout/paint, so `.editable-text`'s own overflow/white-space
// declarations are verified against the stylesheet source itself, the same
// convention `wikiLinkStrikethroughComposition.test.ts` uses for CSS-only
// assertions elsewhere in this codebase. Behavioral proof that a caret
// placed at the end is actually scrolled into view lives in the "scroll to
// caret" block below, which exercises the real placeCaretAtEnd code path.
describe('EditableText.css — wrap-capable by default, opt-in single-line/no-wrap variant', () => {
  const css = readFileSync(join(__dirname, 'EditableText.css'), 'utf8');
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

  function rule(selector: string): string {
    const escaped = selector.replace(/[.]/g, '\\$&');
    const match = cssWithoutComments.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    expect(match, `${selector} rule not found`).not.toBeNull();
    return match![1] ?? '';
  }

  it('the base class wraps — a page title using it unadorned can grow multiple lines', () => {
    expect(rule('.editable-text')).toMatch(/white-space\s*:\s*pre-wrap\s*;/);
    expect(rule('.editable-text')).not.toMatch(/white-space\s*:\s*nowrap\s*;/);
  });

  it('the --nowrap variant never wraps — white-space is nowrap, not pre-wrap/normal', () => {
    expect(rule('.editable-text--nowrap')).toMatch(/white-space\s*:\s*nowrap\s*;/);
  });

  it('the --nowrap variant is horizontally scrollable, not hard-clipped, so both native and scripted scroll-to-caret work', () => {
    expect(rule('.editable-text--nowrap')).toMatch(/overflow-x\s*:\s*auto\s*;/);
  });

  it('the --nowrap variant never grows a second line — vertical overflow is clipped', () => {
    expect(rule('.editable-text--nowrap')).toMatch(/overflow-y\s*:\s*hidden\s*;/);
  });

  it('the --nowrap variant hides the horizontal scrollbar so scrolling reads as plain text, not a visible scroll widget', () => {
    expect(rule('.editable-text--nowrap')).toMatch(/scrollbar-width\s*:\s*none\s*;/);
    expect(cssWithoutComments).toMatch(/\.editable-text--nowrap::-webkit-scrollbar\s*\{\s*display\s*:\s*none\s*;\s*\}/);
  });
});

// Scroll-to-caret on rename — the bug this section is a regression test
// for: `placeCaretAtEnd` correctly placed the Range/Selection at the end
// of the content, but placing a Range via script (unlike typing a
// character) does not reliably trigger the browser's own "scroll the
// caret into view" behavior, so a long value stayed scrolled to its start
// with the caret positioned, but not visible, at the end.
describe('EditableText — scrolls the caret into view when placed at the end', () => {
  it('a long autoFocused value scrolls fully right so the end of the text (where the caret is) is visible', () => {
    const scrollWidthSpy = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(500);
    const value = '#very-long-project-name-that-does-not-fit';

    render(<EditableText value={value} onCommit={vi.fn()} autoFocus />);
    const editable = getEditable() as HTMLDivElement;

    expect(editable.scrollLeft).toBe(500);

    scrollWidthSpy.mockRestore();
  });

  it('a short value that already fits is unaffected — scrolling to the end is a no-op when there is nothing to scroll', () => {
    const scrollWidthSpy = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(0);
    render(<EditableText value="short" onCommit={vi.fn()} autoFocus />);
    const editable = getEditable() as HTMLDivElement;

    expect(editable.scrollLeft).toBe(0);

    scrollWidthSpy.mockRestore();
  });

  it('a rejected Enter submit re-scrolls to the end too, not just the initial autoFocus', () => {
    const scrollWidthSpy = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(500);
    const onCommit = vi.fn(() => false);
    render(<EditableText value="Original" onCommit={onCommit} />);

    const editable = getEditable() as HTMLDivElement;
    editable.focus();
    typeText(editable, '#very-long-project-name-that-does-not-fit');
    editable.scrollLeft = 0; // simulate the field having scrolled back to the start while typing
    fireEvent.keyDown(editable, { key: 'Enter' });

    expect(editable.scrollLeft).toBe(500);

    scrollWidthSpy.mockRestore();
  });

  it('does not disturb the caret position itself — still collapsed at the exact end of the text', () => {
    const scrollWidthSpy = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(500);
    const value = '#very-long-project-name-that-does-not-fit';
    render(<EditableText value={value} onCommit={vi.fn()} autoFocus />);

    const selection = window.getSelection();
    expect(selection?.isCollapsed).toBe(true);
    expect(selection?.anchorOffset).toBe(value.length);

    scrollWidthSpy.mockRestore();
  });
});

describe('EditableText scroll offset', () => {
  it('returns a leftover sideways scroll to the start once the typed text fits', () => {
    render(<EditableText value="" onCommit={vi.fn()} className="editable-text--nowrap" />);
    const editable = getEditable();
    Object.defineProperty(editable, 'scrollWidth', { configurable: true, value: 18 });
    Object.defineProperty(editable, 'clientWidth', { configurable: true, value: 18 });
    editable.scrollLeft = 6;

    typeText(editable, 'wq');

    expect(editable.scrollLeft).toBe(0);
  });

  it('keeps the scroll while the text is wider than the box (the caret must stay visible)', () => {
    render(<EditableText value="" onCommit={vi.fn()} className="editable-text--nowrap" />);
    const editable = getEditable();
    Object.defineProperty(editable, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(editable, 'clientWidth', { configurable: true, value: 100 });
    editable.scrollLeft = 200;

    typeText(editable, 'a very long name');

    expect(editable.scrollLeft).toBe(200);
  });
});


describe('EditableText scroll offset on autoFocus', () => {
  it('returns the start to view after mounting in edit mode, once the box has settled wide enough', async () => {
    const original = HTMLElement.prototype.focus;
    // The box is still narrower than its text when focus scrolls it; by the next frame it has its width.
    let settled = false;
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => 80 });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => (settled ? 80 : 60) });
    HTMLElement.prototype.focus = function (this: HTMLElement) {
      original.call(this);
      this.scrollLeft = 20;
    };
    try {
      render(<EditableText value="Clutter" onCommit={vi.fn()} className="editable-text--nowrap" autoFocus />);
      const editable = getEditable();
      editable.scrollLeft = 20;
      settled = true;
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

      expect(editable.scrollLeft).toBe(0);
    } finally {
      HTMLElement.prototype.focus = original;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  });
});

// jsdom has no layout, so Range geometry is stubbed: a text node's offsets 0–9 sit on the first
// visual row (top 0), 10+ on the second (top 20) — a two-row field. Like Chrome, a collapsed range
// anchored on an element (not inside a text node) reports no rects at all.
function stubTwoRowLayout() {
  const rect = (top: number) =>
    ({ top, bottom: top + 20, height: 20, left: 7, right: 7, width: 0, x: 7, y: top }) as DOMRect;
  const original = Range.prototype.getClientRects;
  Range.prototype.getClientRects = function (this: Range) {
    if (!(this.startContainer instanceof Text)) {
      return [] as unknown as DOMRectList;
    }
    return [rect(this.startOffset >= 10 ? 20 : 0)] as unknown as DOMRectList;
  };
  return () => {
    Range.prototype.getClientRects = original;
  };
}

function placeCaret(element: HTMLElement, offset: number) {
  element.focus();
  const range = document.createRange();
  range.setStart(element.firstChild as Text, offset);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('EditableText vertical navigation (onNavigate)', () => {
  const TWO_ROWS = 'aaaaaaaaaabbbbbbbbbb';
  let restoreLayout: () => void;

  afterEach(() => {
    restoreLayout?.();
  });

  function setup(onNavigate: (d: 'up' | 'down', x: number) => boolean) {
    restoreLayout = stubTwoRowLayout();
    render(<EditableText value={TWO_ROWS} onCommit={() => {}} onNavigate={onNavigate} />);
    return getEditable();
  }

  it('ArrowDown on the last row reports a down crossing with the caret x, and cancels the key when handled', () => {
    const onNavigate = vi.fn(() => true);
    const editable = setup(onNavigate);
    placeCaret(editable, 15);

    const notPrevented = fireEvent.keyDown(editable, { key: 'ArrowDown' });

    expect(onNavigate).toHaveBeenCalledWith('down', 7);
    expect(notPrevented).toBe(false);
  });

  it('ArrowUp on the first row reports an up crossing', () => {
    const onNavigate = vi.fn(() => true);
    const editable = setup(onNavigate);
    placeCaret(editable, 3);

    fireEvent.keyDown(editable, { key: 'ArrowUp' });

    expect(onNavigate).toHaveBeenCalledWith('up', 7);
  });

  it('leaves ArrowDown on the first row and ArrowUp on the last row to the browser (moves within the field)', () => {
    const onNavigate = vi.fn(() => true);
    const editable = setup(onNavigate);

    placeCaret(editable, 3);
    expect(fireEvent.keyDown(editable, { key: 'ArrowDown' })).toBe(true);

    placeCaret(editable, 15);
    expect(fireEvent.keyDown(editable, { key: 'ArrowUp' })).toBe(true);

    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('does not cancel the key when nothing took the caret (the handler returns false)', () => {
    const onNavigate = vi.fn(() => false);
    const editable = setup(onNavigate);
    placeCaret(editable, 3);

    expect(fireEvent.keyDown(editable, { key: 'ArrowUp' })).toBe(true);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('ignores modified arrows (selection extension / word movement)', () => {
    const onNavigate = vi.fn(() => true);
    const editable = setup(onNavigate);
    placeCaret(editable, 3);

    for (const modifier of ['shiftKey', 'altKey', 'ctrlKey', 'metaKey']) {
      fireEvent.keyDown(editable, { key: 'ArrowUp', [modifier]: true });
    }

    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('an empty field is on both edges', () => {
    restoreLayout = stubTwoRowLayout();
    const onNavigate = vi.fn((_direction: 'up' | 'down', _x: number) => true);
    render(<EditableText value="" onCommit={() => {}} onNavigate={onNavigate} />);
    const editable = getEditable();
    editable.focus();

    fireEvent.keyDown(editable, { key: 'ArrowUp' });
    fireEvent.keyDown(editable, { key: 'ArrowDown' });

    expect(onNavigate.mock.calls.map(([direction]) => direction)).toEqual(['up', 'down']);
  });

  it('does nothing special without onNavigate', () => {
    restoreLayout = stubTwoRowLayout();
    render(<EditableText value={TWO_ROWS} onCommit={() => {}} />);
    const editable = getEditable();
    placeCaret(editable, 3);

    expect(fireEvent.keyDown(editable, { key: 'ArrowUp' })).toBe(true);
  });

  it('focusAtEdge focuses the field with a collapsed caret inside it', () => {
    restoreLayout = stubTwoRowLayout();
    const ref = createRef<EditableTextHandle>();
    render(<EditableText ref={ref} value={TWO_ROWS} onCommit={() => {}} />);

    act(() => ref.current?.focusAtEdge('bottom', 100));

    const editable = getEditable();
    const selection = window.getSelection()!;
    expect(document.activeElement).toBe(editable);
    expect(selection.isCollapsed).toBe(true);
    expect(editable.contains(selection.getRangeAt(0).startContainer)).toBe(true);
    // No hit-testing in jsdom, so it falls back to the requested edge: the end for 'bottom'.
    expect(selection.getRangeAt(0).startOffset).toBe(TWO_ROWS.length);
  });
});
