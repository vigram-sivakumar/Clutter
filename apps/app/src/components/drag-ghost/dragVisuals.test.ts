// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PointerDragSession } from '@shared/interaction';

import { DRAG_SOURCE_ATTRIBUTE, SNAPSHOT, createDragVisuals, type DragVisuals } from './dragVisuals';

let visuals: DragVisuals;
beforeEach(() => {
  visuals = createDragVisuals();
});
afterEach(() => {
  visuals.dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A rendered item: a bordered, rounded "card" with an id, a role, a focusable button and drag markers inside. */
function item(name: string, rect: Rect): HTMLElement {
  const element = document.createElement('div');
  element.id = `item-${name}`;
  element.setAttribute('role', 'button');
  element.setAttribute('tabindex', '0');
  element.dataset.dragId = name;
  element.dataset.dragKind = 'note';
  element.dataset.dragInsideOnly = 'true';
  element.style.border = '1px solid red';
  element.innerHTML = `<button id="inner-${name}">Open ${name}</button><span>${name}</span>`;
  element.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
  document.body.append(element);
  return element;
}

function makeSession(source: HTMLElement, pointer = { x: 500, y: 400 }, extra: Partial<PointerDragSession> = {}) {
  const listeners = new Set<() => void>();
  const session = {
    source,
    snapshot: source.cloneNode(true) as HTMLElement,
    press: { ...pointer },
    grabOffsetY: 20,
    allowDragOutsideContainer: true,
    pointer: { ...pointer },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ...extra,
  } as PointerDragSession;
  const move = (x: number, y: number) => {
    (session.pointer as { x: number; y: number }).x = x;
    (session.pointer as { x: number; y: number }).y = y;
    listeners.forEach((listener) => listener());
  };
  return { session, move, listening: () => listeners.size };
}

const overlay = () => document.querySelector<HTMLElement>('.drag-visuals');
const ghosts = () => [...document.querySelectorAll<HTMLElement>('.drag-visuals .drag-ghost:not(.drag-ghost--piece)')];
const pieces = () => [...document.querySelectorAll<HTMLElement>('.drag-snapshot .drag-ghost--piece')];
const snapshot = () => document.querySelector<HTMLElement>('.drag-snapshot');
const boxOf = (element: HTMLElement) => {
  const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(element.style.transform)!;
  return { x: Number(m[1]), y: Number(m[2]), width: parseFloat(element.style.width), height: parseFloat(element.style.height) };
};

const A = { left: 100, top: 100, width: 300, height: 40 };
const B = { left: 100, top: 200, width: 300, height: 40 };
const C = { left: 100, top: 300, width: 300, height: 40 };

describe('a single item', () => {
  it('draws one snapshot piece and dims the inert original without changing its DOM or inline style', () => {
    const a = item('a', A);
    const before = a.getAttribute('style');

    visuals.start(makeSession(a).session);

    expect(snapshot()).not.toBeNull();
    expect(ghosts()).toHaveLength(0);
    expect(pieces()).toHaveLength(1);
    expect(document.querySelectorAll('.drag-visuals')).toHaveLength(1);
    expect(a).toHaveAttribute(DRAG_SOURCE_ATTRIBUTE, 'true');
    expect(a.isConnected).toBe(true);
    expect(a).toHaveAttribute('inert');
    expect(a.getBoundingClientRect()).toMatchObject(A);
    expect(a.getAttribute('style')).toBe(before);
    expect(document.querySelector('.drag-snapshot__count')).toBeNull();
  });

  it('the piece is inert and hidden from assistive tech, with no ids, nothing focusable and no drag markers', () => {
    const a = item('a', A);
    visuals.start(makeSession(a).session);

    expect(overlay()).toHaveAttribute('inert');
    expect(overlay()).toHaveAttribute('aria-hidden', 'true');
    const piece = pieces()[0]!;
    expect(piece).toHaveAttribute('inert');
    expect(piece.querySelectorAll('[id], [tabindex], [role]')).toHaveLength(0);
    expect([...piece.querySelectorAll('*')].some((el) => [...el.attributes].some((attr) => attr.name.startsWith('data-drag')))).toBe(false);
    expect(document.querySelectorAll('[id="item-a"]')).toHaveLength(1);
  });

  it('follows the pointer with the same grab offset as a multi-item snapshot', () => {
    const a = item('a', A);
    const { session, move } = makeSession(a, { x: 700, y: 500 });
    visuals.start(session);

    expect(boxOf(snapshot()!)).toEqual({ x: A.left, y: A.top, width: 300, height: 40 });
    move(40, 60);
    expect(boxOf(snapshot()!)).toEqual({ x: 40 - (700 - A.left), y: 60 - (500 - A.top), width: 300, height: 40 });
  });

  it('has no animation of any kind: no frame or timer', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const timers = vi.spyOn(window, 'setTimeout');
    const a = item('a', A);
    const { session, move } = makeSession(a);

    visuals.start(session);
    move(10, 10);
    visuals.dispose();

    expect(raf).not.toHaveBeenCalled();
    expect(timers).not.toHaveBeenCalled();
  });

  it('restores exactly what the original held, and the ghost is gone at once', () => {
    const a = item('a', A);
    a.setAttribute(DRAG_SOURCE_ATTRIBUTE, 'previous');
    a.setAttribute('inert', 'previous');
    visuals.start(makeSession(a).session);
    expect(a).toHaveAttribute('inert', '');

    visuals.dispose();

    expect(overlay()).toBeNull();
    expect(a.getAttribute(DRAG_SOURCE_ATTRIBUTE)).toBe('previous');
    expect(a.getAttribute('inert')).toBe('previous');
  });

  it('a sidebar row follows both axes inside and outside its container', () => {
    const a = item('a', { left: 12, top: 100, width: 236, height: 28 });
    const container = document.createElement('div');
    container.style.overflowY = 'auto';
    container.getBoundingClientRect = () => ({ left: 0, right: 260, top: 0, bottom: 800, width: 260, height: 800, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    container.append(a);
    document.body.append(container);
    const { session, move } = makeSession(a, { x: 100, y: 300 });
    visuals.start(session);

    expect(snapshot()!.style.left).toBe('0px');
    expect(boxOf(snapshot()!)).toEqual({ x: 12, y: 100, width: 236, height: 28 });
    move(200, 340);
    expect(boxOf(snapshot()!)).toEqual({ x: 112, y: 140, width: 236, height: 28 });
    move(400, 300); // out over the page: free follow with grab offset
    expect(boxOf(snapshot()!)).toEqual({ x: 312, y: 100, width: 236, height: 28 });
    move(100, 340);
    expect(boxOf(snapshot()!)).toEqual({ x: 12, y: 140, width: 236, height: 28 });
  });
});

describe('several items — a snapshot of the collection as it is', () => {
  const at = (el: HTMLElement) => ({ left: parseFloat(el.style.left), top: parseFloat(el.style.top), width: parseFloat(el.style.width), height: parseFloat(el.style.height) });

  it('draws ONE layer holding a clone of each selected item — at its own measured place and size — and dims every original', () => {
    const [a, b, c] = [item('a', A), item('b', B), item('c', C)] as const;
    const beforeStyles = [a, b, c].map((el) => el.getAttribute('style'));

    visuals.start(makeSession(a, { x: 700, y: 500 }).session, [b, c]);

    expect(snapshot()).not.toBeNull();
    expect(ghosts()).toHaveLength(0);
    expect(pieces()).toHaveLength(3);
    expect(pieces().map((p) => at(p))).toEqual([
      { left: 0, top: 0, width: 300, height: 40 },
      { left: 0, top: 100, width: 300, height: 40 },
      { left: 0, top: 200, width: 300, height: 40 },
    ]); // exactly the originals' own sizes and distances from one another
    expect([a, b, c].every((el) => el.hasAttribute(DRAG_SOURCE_ATTRIBUTE))).toBe(true);
    expect([a, b, c].every((el) => el.hasAttribute('inert'))).toBe(true);
    expect([a, b, c].map((el) => el.getAttribute('style'))).toEqual(beforeStyles);
    visuals.dispose();
    expect([a, b, c].every((el) => !el.hasAttribute(DRAG_SOURCE_ATTRIBUTE))).toBe(true);
    expect([a, b, c].every((el) => !el.hasAttribute('inert'))).toBe(true);
    expect([a, b, c].map((el) => el.getAttribute('style'))).toEqual(beforeStyles);
  });

  it('keeps the relative positions of a card grid — columns, gaps and rows — without computing any layout', () => {
    // Four "cards" in a 2-column grid: 220 × 300 with a 16px gap, starting at (400, 120).
    const cards = [
      item('c0', { left: 400, top: 120, width: 220, height: 300 }),
      item('c1', { left: 636, top: 120, width: 220, height: 300 }),
      item('c2', { left: 400, top: 436, width: 220, height: 300 }),
      item('c3', { left: 636, top: 436, width: 220, height: 300 }),
    ];

    visuals.start(makeSession(cards[1]!, { x: 700, y: 200 }).session, [cards[0]!, cards[2]!, cards[3]!]);

    const byName = new Map(pieces().map((piece, index) => [index, at(piece)]));
    const rects = [...byName.values()];
    expect(rects).toEqual(
      expect.arrayContaining([
        { left: 0, top: 0, width: 220, height: 300 },
        { left: 236, top: 0, width: 220, height: 300 },
        { left: 0, top: 316, width: 220, height: 300 },
        { left: 236, top: 316, width: 220, height: 300 },
      ])
    );
    expect(parseFloat(snapshot()!.style.width)).toBe(456);
    expect(parseFloat(snapshot()!.style.height)).toBe(616);
  });

  it('unselected neighbours are simply absent (lifted out), so a non-contiguous selection keeps its gaps', () => {
    const [a, c] = [item('a', A), item('c', C)] as const; // b, between them, is not selected

    visuals.start(makeSession(a).session, [c]);

    expect(pieces().map((p) => at(p).top)).toEqual([0, 200]);
    expect(parseFloat(snapshot()!.style.height)).toBe(240);
  });

  it('mirrors a list or table row: its own full width and height, and a grid row\'s columns as the page resolved them', () => {
    const rowA = item('ra', { left: 0, top: 100, width: 1400, height: 36 });
    const rowB = item('rb', { left: 0, top: 136, width: 1400, height: 36 });
    const real = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element, pseudo?: string | null) => {
      const style = real(element, pseudo);
      if (element === rowA || element === rowB) {
        return { ...style, display: 'grid', gridTemplateColumns: '420px 300px 200px 480px' } as unknown as CSSStyleDeclaration;
      }
      return style;
    });

    visuals.start(makeSession(rowA).session, [rowB]);

    expect(pieces().map((p) => at(p))).toEqual([
      { left: 0, top: 0, width: 1400, height: 36 },
      { left: 0, top: 36, width: 1400, height: 36 },
    ]);
    for (const piece of pieces()) {
      const clone = piece.firstElementChild as HTMLElement;
      expect(clone.style.display).toBe('grid');
      expect(clone.style.gridTemplateColumns).toBe('420px 300px 200px 480px');
    }
  });

  it('draws every selected item of a selection of up to ten rows — not an arbitrary three', () => {
    const rows = Array.from({ length: 10 }, (_, i) => item(`r${i}`, { left: 0, top: i * 40, width: 300, height: 36 }));

    visuals.start(makeSession(rows[4]!).session, rows.filter((_, i) => i !== 4), 10);

    expect(SNAPSHOT.maxRows).toBeGreaterThanOrEqual(10);
    expect(pieces()).toHaveLength(10);
    expect(pieces().map((p) => at(p).top)).toEqual(rows.map((_, i) => i * 40));
  });

  it('draws only the first rows of a large selection — the rows ending at the lead\'s own when it is further down', () => {
    const count = SNAPSHOT.maxRows + 5;
    const rows = Array.from({ length: count }, (_, i) => item(`r${i}`, { left: 0, top: i * 40, width: 300, height: 36 }));

    visuals.start(makeSession(rows[0]!).session, rows.slice(1), count);
    expect(pieces()).toHaveLength(SNAPSHOT.maxRows);
    visuals.dispose();

    visuals.start(makeSession(rows[count - 1]!).session, rows.slice(0, count - 1), count);
    expect(pieces()).toHaveLength(SNAPSHOT.maxRows);
    expect(pieces().some((p) => p.textContent === `Open r${count - 1}r${count - 1}`)).toBe(true);
  });

  it('never clones more than `maxItems`, whatever the rows hold, and always draws the lead', () => {
    // A card grid: five items to a row, so the rows bound alone would allow 5 × maxRows clones.
    const perRow = 5;
    const count = perRow * SNAPSHOT.maxRows;
    const cards = Array.from({ length: count }, (_, i) =>
      item(`c${i}`, { left: (i % perRow) * 120, top: Math.floor(i / perRow) * 100, width: 100, height: 90 })
    );
    const lead = cards[count - 1]!; // the very last card: it would be cut off by a plain "first N"

    visuals.start(makeSession(lead).session, cards.slice(0, count - 1), count);

    expect(pieces()).toHaveLength(SNAPSHOT.maxItems);
    expect(pieces().some((p) => p.textContent === `Open c${count - 1}c${count - 1}`)).toBe(true);
  });

  it('states how many items the drag carries in all — the rows drawn are only a sample of a large one', () => {
    const rows = Array.from({ length: 40 }, (_, i) => item(`r${i}`, { left: 0, top: i * 40, width: 300, height: 36 }));
    const badge = () => document.querySelector('.drag-snapshot .drag-snapshot__count');

    visuals.start(makeSession(rows[0]!).session, rows.slice(1), 400); // 400 carried, 40 of them mounted
    expect(pieces().length).toBeLessThan(40);
    expect(badge()).toHaveTextContent('400');
    visuals.dispose();

    visuals.start(makeSession(rows[0]!).session, rows.slice(1, 4)); // no count given: the items that are drawn
    expect(badge()).toHaveTextContent('4');
  });

  it('draws no badge for a single item, and the badge is not an item (no drag markers, not among the pieces)', () => {
    const [a, b] = [item('a', A), item('b', B)] as const;

    visuals.start(makeSession(a).session);
    expect(document.querySelector('.drag-snapshot__count')).toBeNull();
    visuals.dispose();

    visuals.start(makeSession(a).session, [b], 2);
    expect(pieces()).toHaveLength(2);
    expect(pieces().some((p) => p.querySelector('.drag-snapshot__count'))).toBe(false);
    expect(document.querySelector('.drag-snapshot')!.lastElementChild).toHaveClass('drag-snapshot__count');
  });

  it('keeps a table row\'s columns: a SUBGRID row has no tracks to copy, so each cell is pinned where the page measured it', () => {
    const cell = (rect: Rect) => rect;
    const rows = [100, 136].map((top, index) => {
      const row = item(`t${index}`, { left: 0, top, width: 900, height: 32 });
      const cells = [cell({ left: 0, top, width: 600, height: 32 }), cell({ left: 600, top, width: 200, height: 32 }), cell({ left: 800, top, width: 100, height: 32 })];
      row.replaceChildren(
        ...cells.map((rect, i) => {
          const el = document.createElement('div');
          el.textContent = `cell-${index}-${i}`;
          el.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
          return el;
        })
      );
      return row;
    });
    const real = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element, pseudo?: string | null) => {
      const style = real(element, pseudo);
      // What a browser really reports for `grid-template-columns: subgrid`: the keyword, never pixel tracks.
      return rows.includes(element as HTMLElement)
        ? ({ ...style, display: 'grid', gridTemplateColumns: 'subgrid [] [] []' } as unknown as CSSStyleDeclaration)
        : style;
    });

    visuals.start(makeSession(rows[0]!).session, [rows[1]!], 2);

    for (const piece of pieces()) {
      const clone = piece.firstElementChild as HTMLElement;
      expect(clone.style.gridTemplateColumns).toBe(''); // the unusable `subgrid …` string is not copied
      expect(clone.style.display).toBe('block');
      expect([...clone.children].map((c) => at(c as HTMLElement))).toEqual([
        { left: 0, top: 0, width: 600, height: 32 },
        { left: 600, top: 0, width: 200, height: 32 },
        { left: 800, top: 0, width: 100, height: 32 },
      ]);
      expect([...clone.children].every((c) => (c as HTMLElement).style.position === 'absolute')).toBe(true);
    }
  });

  it('is lifted out in place: it starts exactly over the originals and then moves with the pointer as one unit', () => {
    const [a, b] = [item('a', { left: 400, top: 120, width: 220, height: 300 }), item('b', { left: 636, top: 120, width: 220, height: 300 })] as const;
    const { session, move } = makeSession(a, { x: 450, y: 200 }); // grabbed 50, 80 into the first card
    visuals.start(session, [b]);
    const ghost = snapshot()!;

    expect(boxOf(ghost)).toEqual({ x: 400, y: 120, width: 456, height: 300 }); // over the originals: no jump

    move(750, 260);
    expect(boxOf(ghost)).toEqual({ x: 700, y: 180, width: 456, height: 300 }); // the same grip, wherever the pointer goes
    move(0, 0);
    expect(boxOf(ghost)).toMatchObject({ x: -50, y: -80 });
  });

  it('is not clipped by the source container: it lives in the body-level overlay', () => {
    const container = document.createElement('div');
    container.style.overflow = 'hidden';
    document.body.append(container);
    const [a, b] = [item('a', A), item('b', B)] as const;
    container.append(a, b);

    visuals.start(makeSession(a).session, [b]);

    expect(snapshot()!.closest('.drag-visuals')!.parentElement).toBe(document.body);
    expect(container.contains(snapshot())).toBe(false);
  });

  it('the pieces are harmless pictures: inert, no ids, nothing focusable, no drag markers', () => {
    const [a, b] = [item('a', A), item('b', B)] as const;
    visuals.start(makeSession(a).session, [b]);

    for (const piece of pieces()) {
      expect(piece).toHaveAttribute('inert');
      expect(piece.querySelectorAll('[id], [tabindex], [role]')).toHaveLength(0);
      expect([...piece.querySelectorAll('*')].some((el) => [...el.attributes].some((attr) => attr.name.startsWith('data-drag')))).toBe(false);
    }
    expect(document.querySelectorAll('[id="item-a"]')).toHaveLength(1);
  });

  it('an item that is not mounted (virtualised, or gone) is simply not drawn — and one left alone is a single-item drag', () => {
    const [a, b, c] = [item('a', A), item('b', B), item('c', C)] as const;
    b.remove();
    visuals.start(makeSession(a).session, [b, c]);
    expect(pieces()).toHaveLength(2);
    visuals.dispose();

    c.remove();
    visuals.start(makeSession(a).session, [b, c]);
    expect(snapshot()).not.toBeNull();
    expect(pieces()).toHaveLength(1);
    expect(ghosts()).toHaveLength(0);
    expect(a).toHaveAttribute(DRAG_SOURCE_ATTRIBUTE, 'true');
  });
});

describe('ending a drag', () => {
  it('keeps a non-dragged neighbour untouched while every dragged original is inert', () => {
    const [a, b, c] = [item('a', A), item('b', B), item('c', C)] as const;
    visuals.start(makeSession(a).session, [c]);
    expect(a).toHaveAttribute('inert');
    expect(c).toHaveAttribute('inert');
    expect(b).not.toHaveAttribute('inert');
    expect(b).not.toHaveAttribute(DRAG_SOURCE_ATTRIBUTE);
    visuals.dispose();
    expect(a).not.toHaveAttribute('inert');
    expect(c).not.toHaveAttribute('inert');
  });

  it('the ghost is gone at once and nothing is left: no overlay, no pointer subscription, no hiding', () => {
    const a = item('a', A);
    const { session, listening } = makeSession(a);
    visuals.start(session);
    expect(listening()).toBe(1);

    visuals.dispose();

    expect(overlay()).toBeNull();
    expect(listening()).toBe(0);
    expect(a.hasAttribute(DRAG_SOURCE_ATTRIBUTE)).toBe(false);
    expect(a).not.toHaveAttribute('inert');
  });

  it('is idempotent', () => {
    const a = item('a', A);
    visuals.start(makeSession(a).session);

    visuals.dispose();
    visuals.dispose();
    visuals.dispose();

    expect(overlay()).toBeNull();
    expect(a.hasAttribute(DRAG_SOURCE_ATTRIBUTE)).toBe(false);
    expect(a).not.toHaveAttribute('inert');
  });

  it('a new drag ends the last one first: there is only ever one overlay, and the old original is back', () => {
    const [a, b] = [item('a', A), item('b', B)] as const;
    visuals.start(makeSession(a).session);

    visuals.start(makeSession(b).session);

    expect(document.querySelectorAll('.drag-visuals')).toHaveLength(1);
    expect(a.hasAttribute(DRAG_SOURCE_ATTRIBUTE)).toBe(false);
    expect(a).not.toHaveAttribute('inert');
    expect(b).toHaveAttribute(DRAG_SOURCE_ATTRIBUTE, 'true');
    expect(b).toHaveAttribute('inert');
  });
});

describe('the stylesheet', () => {
  const css = readFileSync(join(__dirname, 'DragGhost.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('animates nothing and applies static opacity once to the snapshot', () => {
    expect(css).not.toMatch(/@keyframes/);
    expect(css).not.toMatch(/\banimation\s*:/);
    expect(css).not.toMatch(/\btransition\s*:/);
    const snapshot = css.match(/\.drag-snapshot\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(snapshot).toMatch(/opacity:\s*var\(--opacity-medium\);/);
    const withoutStaticOpacity = css
      .replace(/\[data-drag-source='true'\]\s*\{[^}]*\}/, '')
      .replace(/\.drag-snapshot\s*\{[^}]*\}/, '');
    expect(withoutStaticOpacity).not.toMatch(/(?<![-\w])opacity\s*:/);
  });

  it('uses the shared row and card surfaces without layering a second fill', () => {
    expect(css).toMatch(/\.drag-ghost\s*\{[^}]*background:\s*var\(--surface-tertiary\);/);
    expect(css).toMatch(/\.drag-ghost:has\(> \.collection-card\)\s*\{[^}]*background:\s*var\(--surface-raised\);/);
    expect(css).toMatch(/\.drag-ghost > \*\s*\{[^}]*background-color:\s*transparent !important;/);
  });

  it('the snapshot layer has no fill or shadow of its own — only the lifted items do', () => {
    const rule = css.match(/\.drag-snapshot \{([^}]*)\}/)![1]!;
    expect(rule).not.toMatch(/background|box-shadow/);
  });

  it('does not clip the snapshot layer, so the count badge on its corner is seen', () => {
    const rule = css.match(/\.drag-snapshot \{([^}]*)\}/)![1]!;
    expect(rule).toMatch(/overflow:\s*visible/);
    expect(css).toMatch(/\.drag-snapshot__count \{[^}]*position:\s*absolute/);
  });

  it('shows a row\'s leading icon in the picture while the checkbox that replaces it on the page is hidden', () => {
    expect(css).toMatch(
      /\.drag-ghost \.collection-entry \.collection-entry__leading--swap \.collection-entry__leading-rest \{\s*visibility:\s*visible;/
    );
    expect(css).toMatch(
      /\.drag-ghost \.collection-entry \.collection-entry__leading--swap \.collection-entry__leading-hover \{\s*visibility:\s*hidden;/
    );
    expect(css).toMatch(/\.drag-ghost \.collection-card \.collection-entry__leading--swap \.collection-entry__leading-rest \{\s*visibility:\s*visible;/);
    expect(css).toMatch(/\.drag-ghost \.collection-card \.collection-entry__leading--swap \.collection-entry__leading-hover \{\s*visibility:\s*hidden;/);
  });

  it('dims the original with the shared theme token while preserving layout and pointer transparency', () => {
    const rule = css.match(/\[data-drag-source='true'\]\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/opacity:\s*var\(--opacity-medium\)\s*;/);
    expect(rule).toMatch(/pointer-events:\s*none\s*;/);
    expect(rule).not.toMatch(/visibility\s*:|display\s*:|transform\s*:/);
  });
});
