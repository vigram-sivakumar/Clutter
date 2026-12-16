// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlockControlButton, createEmbedControls } from './createBlockControlButton';
import { MORE_ICON } from './embedControlIcons';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('shared embed control group', () => {
  it.each([
    'cm-media-controls', 'cm-pdf-controls', 'cm-note-embed__controls', 'cm-invalid-embed__controls',
  ])('owns the same inert wrapper for %s', className => {
    const group = createEmbedControls([className]);
    expect(group.tagName).toBe('DIV');
    expect(group.classList.contains('cm-embed-controls')).toBe(true);
    expect(group.classList.contains('button-group--raised')).toBe(true);
    expect(group.classList.contains(className)).toBe(true);
    expect(group.classList.contains('cm-embed-controls--always-visible')).toBe(false);
    expect(group.contentEditable).toBe('false');
  });

  it('keeps Create in the same unavailable-card group with permanent visibility', () => {
    const group = createEmbedControls(['cm-invalid-embed__controls'], true);
    expect([...group.classList]).toEqual([
      'button-group--raised', 'cm-embed-controls', 'cm-invalid-embed__controls', 'cm-embed-controls--always-visible',
    ]);
    expect(group.contentEditable).toBe('false');
  });
});

describe('shared document block control', () => {
  it.each([
    ['image/note', ['cm-media-control']],
    ['invalid', ['cm-invalid-embed__control']],
    ['PDF', ['cm-pdf-control']],
    ['fenced code', ['cm-media-control', 'cm-code-block-actions']],
  ] as const)('preserves %s semantics and owns the activation gesture', (_, classNames) => {
    const parent = document.createElement('div');
    const parentMouseDown = vi.fn();
    const parentClick = vi.fn();
    parent.addEventListener('mousedown', parentMouseDown);
    parent.addEventListener('click', parentClick);
    const activate = vi.fn();
    const button = createBlockControlButton(MORE_ICON, 'More actions', activate, { classNames, menu: true });
    parent.append(button);
    document.body.append(parent);
    expect(button.type).toBe('button');
    expect(button.tabIndex).toBe(-1);
    expect(button.getAttribute('aria-label')).toBe('More actions');
    expect(button.title).toBe('More actions');
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect([...button.classList]).toEqual([
      'button', 'button--ghost', 'button--small', 'button--default', ...classNames, 'button--icon',
    ]);
    expect(button.querySelector('.button__content > svg')).not.toBeNull();
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(parentMouseDown).not.toHaveBeenCalled();
    expect(activate).not.toHaveBeenCalled();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(parentClick).not.toHaveBeenCalled();
    expect(activate).toHaveBeenCalledExactlyOnceWith(button);
  });

  it('retains PDF aria-disabled hit-testing and releases its own focus only on successful activation', () => {
    const activate = vi.fn();
    const button = createBlockControlButton(MORE_ICON, 'Next page', activate,
      { classNames: ['cm-pdf-control'], blurAfterActivation: true });
    document.body.append(button);
    button.focus();
    expect(button.hasAttribute('aria-haspopup')).toBe(false);
    expect(button.hasAttribute('aria-expanded')).toBe(false);
    button.setAttribute('aria-disabled', 'true');
    button.click();
    expect(button.disabled).toBe(false);
    expect(activate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
    button.setAttribute('aria-disabled', 'false');
    button.click();
    expect(activate).toHaveBeenCalledExactlyOnceWith(button);
    expect(document.activeElement).not.toBe(button);
  });

  it('does not steal focus from a successor menu or blur the ordinary control', () => {
    const successor = document.createElement('div');
    successor.tabIndex = -1;
    document.body.append(successor);
    const ordinary = createBlockControlButton(MORE_ICON, 'More actions', () => {});
    const pdf = createBlockControlButton(MORE_ICON, 'More actions', () => successor.focus(),
      { classNames: ['cm-pdf-control'], blurAfterActivation: true });
    document.body.append(ordinary, pdf);
    ordinary.focus();
    ordinary.click();
    expect(document.activeElement).toBe(ordinary);
    pdf.focus();
    pdf.click();
    expect(document.activeElement).toBe(successor);
  });
});
