// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CollectionCard } from './CollectionCard';
import { CardTitleSection } from './CardTitleSection';

afterEach(cleanup);

const card = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe('CollectionCard — slots', () => {
  it('renders media beside one main section holding the header and the content, and nothing for an absent part', () => {
    const { container } = render(
      <CollectionCard header={<h3>head</h3>} media={<img alt="" data-testid="media" />}>
        <p>body</p>
      </CollectionCard>
    );

    const root = card(container);
    expect(root.querySelector('.collection-card__media [data-testid="media"]')).not.toBeNull();
    expect(root.querySelector('.collection-card__main .collection-card__header')).toHaveTextContent('head');
    expect(root.querySelector('.collection-card__main .collection-card__content')).toHaveTextContent('body');

    cleanup();
    const { container: bare } = render(<CollectionCard header="only" />);
    expect(bare.querySelector('.collection-card__media')).toBeNull();
    expect(bare.querySelector('.collection-card__content')).toBeNull();

    cleanup();
    const { container: mediaOnly } = render(<CollectionCard media="m" />);
    expect(mediaOnly.querySelector('.collection-card__main')).toBeNull();
  });

  it('knows nothing about what a slot holds — any node goes in', () => {
    render(
      <CollectionCard header="h" media={<canvas data-testid="c" />} divider>
        <svg data-testid="s" />
      </CollectionCard>
    );

    expect(screen.getByTestId('c')).toBeInTheDocument();
    expect(screen.getByRole('separator')).toBeInTheDocument();
    expect(screen.getByTestId('s')).toBeInTheDocument();
  });
});

describe('CollectionCard — structure', () => {
  const order = (root: HTMLElement) =>
    [...root.children].map((child) => child.className.replace(/collection-card__(\w+).*/, '$1'));
  const mainOrder = (root: HTMLElement) =>
    [...root.querySelector('.collection-card__main')!.children].map((child) => child.className.split(' ')[0]);

  it('has two top-level parts, media then main — and the main holds header, divider, content in that order', () => {
    const { container } = render(
      <CollectionCard header="h" media="m" divider>
        c
      </CollectionCard>
    );

    expect(order(card(container))).toEqual(['media', 'main']);
    expect(mainOrder(card(container))).toEqual(['collection-card__header', 'collection-card__divider', 'collection-card__content']);
  });

  it('draws the boolean divider only between a header and content', () => {
    const { container, rerender } = render(<CollectionCard header="h" divider />);
    expect(screen.queryByRole('separator')).toBeNull();
    rerender(<CollectionCard divider>c</CollectionCard>);
    expect(screen.queryByRole('separator')).toBeNull();
    rerender(<CollectionCard header="h" divider>c</CollectionCard>);
    expect(screen.getByRole('separator')).toHaveClass('collection-card__divider');
    rerender(<CollectionCard header="h" divider={false}>c</CollectionCard>);
    expect(screen.queryByRole('separator')).toBeNull();
    expect(container.querySelector('.collection-card__content')).toHaveTextContent('c');
    rerender(<CollectionCard header="h" divider />);
    expect(container.querySelector('.collection-card__content')).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
  });

  it('does not create a section for conditional false content and preserves numeric content', () => {
    const { container, rerender } = render(<CollectionCard header="h" divider>{false}</CollectionCard>);
    expect(container.querySelector('.collection-card__content')).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
    rerender(<CollectionCard header="h" divider>{0}</CollectionCard>);
    expect(container.querySelector('.collection-card__content')).toHaveTextContent('0');
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('marks the main section as holding content (it then has no bottom padding and fills the card)', () => {
    const { container, rerender } = render(<CollectionCard header="h" />);
    expect(container.querySelector('.collection-card__main')).not.toHaveClass('collection-card__main--content');

    rerender(<CollectionCard header="h">c</CollectionCard>);
    expect(container.querySelector('.collection-card__main')).toHaveClass('collection-card__main--content');
  });

  it('renders media with no content or artificial height override', () => {
    const { container } = render(<CollectionCard media="m" header="h" aspectRatio="4 / 5" />);
    expect(card(container).querySelector('.collection-card__media')).toHaveTextContent('m');
    expect(card(container).querySelector('.collection-card__content')).toBeNull();
    expect(card(container).style.getPropertyValue('--collection-card-media-height')).toBe('');
  });

  it('renders ordinary content in the shared card without a creation variant', () => {
    const { container } = render(<CollectionCard>+</CollectionCard>);
    expect(card(container)).not.toHaveClass('collection-card--empty');
    expect(container.querySelector('.collection-card__content')).toHaveTextContent('+');
  });

  it('has no layout or tone prop any more', () => {
    const { container } = render(<CollectionCard header="h" />);

    expect(card(container).className).not.toMatch(/tone|layout/);
  });
});

describe('CollectionCard — shape and state', () => {
  it('has a fixed aspect ratio only when given one (a number, or a CSS ratio)', () => {
    const { container, rerender } = render(<CollectionCard header="h" />);
    expect(card(container).style.aspectRatio).toBe('');

    rerender(<CollectionCard header="h" aspectRatio={0.75} />);
    // a bare number is a ratio to 1
    expect(card(container).style.aspectRatio).toBe('0.75 / 1');

    rerender(<CollectionCard header="h" aspectRatio="3 / 4" />);
    expect(card(container).style.aspectRatio).toBe('3 / 4');
  });

  it('fixes only the media ratio while leaving the card and properties at natural height', () => {
    const { container, rerender } = render(<CollectionCard media="preview" mediaAspectRatio="4 / 3" />);
    const root = card(container);
    const media = root.querySelector<HTMLElement>('.collection-card__media')!;
    expect(root).toHaveClass('collection-card--fixed-media');
    expect(root.style.aspectRatio).toBe('');
    expect(media.style.aspectRatio).toBe('4 / 3');
    expect(root.querySelector('.collection-card__main')).toBeNull();
    rerender(<CollectionCard media="preview" mediaAspectRatio="4 / 3" header="properties" />);
    expect(media.style.aspectRatio).toBe('4 / 3');
    expect(root.style.aspectRatio).toBe('');
    expect(root.querySelector('.collection-card__header')).toHaveTextContent('properties');
    rerender(<CollectionCard media="preview" header="properties" aspectRatio="4 / 5" />);
    expect(root).not.toHaveClass('collection-card--fixed-media');
    expect(media.style.aspectRatio).toBe('');
    expect(root.style.aspectRatio).toBe('4 / 5');
  });

  it('keeps a caller style alongside the aspect ratio', () => {
    const { container } = render(<CollectionCard header="h" aspectRatio="4 / 5" style={{ opacity: 0.5 }} />);

    expect(card(container).style.aspectRatio).toBe('4 / 5');
    expect(card(container).style.opacity).toBe('0.5');
  });

  it('marks a selected card', () => {
    const { container, rerender } = render(<CollectionCard header="h" />);
    expect(card(container)).not.toHaveClass('collection-card--selected');

    rerender(<CollectionCard header="h" isSelected />);
    expect(card(container)).toHaveClass('collection-card--selected');
  });

  it('forwards its ref, className and attributes to the card element', () => {
    const ref = { current: null as HTMLDivElement | null };
    const { container } = render(
      <CollectionCard ref={ref} header="h" className="mine" data-id="n1" aria-label="Plan" />
    );

    expect(ref.current).toBe(card(container));
    expect(card(container)).toHaveClass('collection-card', 'mine');
    expect(card(container)).toHaveAttribute('data-id', 'n1');
    expect(card(container)).toHaveAttribute('aria-label', 'Plan');
  });
});

describe('CollectionCard — interaction', () => {
  it('is inert without onClick: no role, no tabIndex, no keyboard activation', () => {
    const { container } = render(<CollectionCard header="h" />);
    const root = card(container);

    expect(root).not.toHaveAttribute('role');
    expect(root).not.toHaveAttribute('tabindex');
    expect(() => fireEvent.keyDown(root, { key: 'Enter' })).not.toThrow();
  });

  it('with onClick it is one focusable button', () => {
    const { container } = render(<CollectionCard header="h" onClick={() => {}} />);

    expect(card(container)).toHaveAttribute('role', 'button');
    expect(card(container)).toHaveAttribute('tabindex', '0');
  });

  it('opens on click and on Enter / Space on the card itself', () => {
    const onClick = vi.fn();
    const { container } = render(<CollectionCard header="h" onClick={onClick} />);

    fireEvent.click(card(container));
    fireEvent.keyDown(card(container), { key: 'Enter' });
    fireEvent.keyDown(card(container), { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('does not open for a key pressed inside a descendant', () => {
    const onClick = vi.fn();
    render(
      <CollectionCard header="h" onClick={onClick}>
        <span data-testid="inner">x</span>
      </CollectionCard>
    );

    fireEvent.keyDown(screen.getByTestId('inner'), { key: 'Enter' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it.each([undefined, '🌊'])('shares one leading slot between the icon or emoji and selection (%s)', (emoji) => {
    const onOpen = vi.fn();
    const onToggle = vi.fn();
    const selection = { id: 'n', label: 'Select Plan', active: false, checked: false, onToggle };
    const { container, rerender } = render(
      <CollectionCard header={(state) => <CardTitleSection icon="note" emoji={emoji} title="Plan" selection={state} />}
        selection={selection} onClick={onOpen} />
    );
    const leading = container.querySelector('.card-title-section__leading .collection-entry__leading--swap')!;
    expect(leading.querySelector(emoji ? '.collection-entry__leading-rest .emoji-icon' : '.collection-entry__leading-rest .app-icon svg')).not.toBeNull();
    const box = screen.getByRole('checkbox', { hidden: true });
    expect(leading.querySelector('.collection-entry__leading-hover')?.contains(box)).toBe(true);
    expect(box).not.toHaveClass('checkbox--filled');
    expect(container.querySelector('.collection-card__selection')).toBeNull();
    fireEvent.click(box);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    rerender(<CollectionCard header={(state) => <CardTitleSection icon="note" emoji={emoji} title="Plan" selection={state} />}
      selection={{ ...selection, checked: true, active: true }} onClick={onOpen} />);
    expect(card(container)).toHaveClass('collection-card--checked', 'collection-card--selecting');
    expect(box).toHaveAttribute('aria-checked', 'true');
  });

  it('selection mode owns nested card controls but not external portal controls', () => {
    const onOpen = vi.fn();
    const onToggle = vi.fn();
    const onNested = vi.fn();
    const onPortal = vi.fn();
    const selection = { id: 'n', label: 'Select Plan', active: true, checked: true, onToggle };
    render(<CollectionCard header="Plan" selection={selection} onClick={onOpen}>
      <button onClick={onNested}>Nested action</button>
      {createPortal(<button onClick={onPortal}>External action</button>, document.body)}
    </CollectionCard>);
    fireEvent.click(screen.getByRole('button', { name: 'External action' }));
    expect(onPortal).toHaveBeenCalledOnce();
    expect(onToggle).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Nested action' }));
    expect(onNested).not.toHaveBeenCalled();
    expect(onToggle).toHaveBeenCalledOnce();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('a nested interactive element keeps its own click and never opens the card', () => {
    const onClick = vi.fn();
    const onNested = vi.fn();
    render(
      <CollectionCard header="h" onClick={onClick}>
        <button type="button" onClick={onNested}>Inner</button>
      </CollectionCard>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Inner' }));
    expect(onNested).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('CollectionCard.css', () => {
  const css = readFileSync(join(__dirname, 'CollectionCard.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('uses the shared opaque card surface in both themes', () => {
    const tokens = readFileSync(join(__dirname, '../../../../design-system/theme.css'), 'utf8');
    expect(tokens).toMatch(/\[data-theme='light'\]\s*\{[^}]*--surface-raised:\s*var\(--neutral-25\);/i);
    expect(tokens).toMatch(/\[data-theme='dark'\]\s*\{[^}]*--surface-raised:\s*var\(--neutral-890\);/i);
    expect(css).toMatch(/\.collection-card\s*\{[^}]*background:\s*var\(--surface-raised\)/);
  });

  it('never uses margin (CLAUDE.md)', () => {
    expect(css).not.toMatch(/\bmargin/);
  });

  it('uses the shared outward 2px keyboard offset, retaining the resting checked inset', () => {
    expect(css).toMatch(/\.collection-card--checked,\s*\.collection-card--checked:is\(:hover, \[data-context-menu-open='true'\]\)\s*\{[^}]*outline-offset:\s*-2px;/);
    expect(css).toMatch(/\.collection-card:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\]\) \.collection-card\[data-collection-navigation-row\]:focus\s*\{[^}]*outline:\s*2px solid var\(--border-accent\);[^}]*outline-offset:\s*2px;/);
    expect(css.indexOf('.collection-card:focus-visible,')).toBeGreaterThan(css.indexOf('.collection-card--checked:is(:hover,'));
  });

  it('preserves outer card and media clipping independently of the shared leading focus slot', () => {
    expect(css).toMatch(/\.collection-card\s*\{[^}]*overflow:\s*hidden;/);
    expect(css).toMatch(/\.collection-card__media\s*\{[^}]*overflow:\s*hidden;/);
  });

  it('only a card that opens something gets the pointer cursor', () => {
    expect(css).toMatch(/\.collection-card\[role='button'\]\s*\{\s*cursor:\s*pointer/);
  });

  it('has no obsolete empty-card presentation', () => {
    expect(css).not.toContain('.collection-card--empty');
  });

  it('only positions the opt-in corner checkbox and decorative ring outside layout', () => {
    const corner = css.match(/\.collection-card__selection\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(corner).toMatch(/position:\s*absolute;[^}]*inset-block-start:\s*var\(--space-8\);[^}]*inset-inline-start:\s*var\(--space-8\);[^}]*z-index:\s*2;[^}]*visibility:\s*var\(--collection-leading-hover-visibility, hidden\);/);
    expect(css.replace(/\.collection-card::after\s*\{[^}]*\}/, '').replace(/\.collection-card__selection\s*\{[^}]*\}/, '')).not.toMatch(/position:\s*absolute/);
    expect(css).toMatch(/\.collection-card::after\s*\{[^}]*inset:\s*0;[^}]*box-shadow:\s*var\(--ring-inner\);[^}]*pointer-events:\s*none;/);
    expect(css).not.toMatch(/gradient/);
  });

  it('tints the existing pointer-inert overlay on hover, keyboard focus or context menu open, not the card background', () => {
    const overlay = css.match(/\.collection-card::after\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(overlay).toMatch(/background:\s*transparent;/);
    expect(overlay).toMatch(/transition:\s*background-color 160ms ease;/);
    expect(css).toMatch(/\.collection-card:not\(\.collection-card--selected\):is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\]\) :where\(\[data-collection-navigation-row\]\):focus, \[data-context-menu-open='true'\]\)::after\s*\{\s*background:\s*rgb\(var\(--state-base\) \/ 1%\);\s*\}/);
    expect(css).not.toMatch(/\.collection-card:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\]\) :where\(\[data-collection-navigation-row\]\):focus, \[data-context-menu-open='true'\]\)\s*\{/);
    expect(css).toMatch(/\.collection-card__header\s*\{[^}]*--collection-actions-layer:\s*2;/);
    const entry = readFileSync(join(__dirname, '../entry/CollectionEntry.css'), 'utf8');
    expect(entry).toMatch(/\.collection-entry__actions\s*\{[^}]*z-index:\s*var\(--collection-actions-layer, auto\);/);
    expect(css).toMatch(/\.collection-card--selected:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\]\) :where\(\[data-collection-navigation-row\]\):focus, \[data-context-menu-open='true'\]\)\s*\{\s*background:\s*var\(--collection-selected-surface\);/);
    expect(css).toMatch(/\.collection-card--checked::after\s*\{\s*box-shadow:\s*none;/);
  });

  it('uses a shared 12px inset and centres the header-only compact card', () => {
    expect(css).toMatch(/\.collection-card__main:only-child:not\(\.collection-card__main--content\)\s*\{[^}]*justify-content:\s*center;[^}]*padding:\s*var\(--space-12\);/);
  });

  it('the main section owns the inset and gap; content has no bottom padding', () => {
    expect(css).toMatch(/\.collection-card__main\s*\{[^}]*padding:\s*var\(--collection-card-inset\)[^}]*gap:\s*var\(--collection-card-inset\)/);
    expect(css).toMatch(/\.collection-card__main--content\s*\{[^}]*padding:\s*var\(--space-12\) var\(--space-12\) 0/);
  });
});

describe('CollectionCard layout contract', () => {
  const css = readFileSync(join(__dirname, 'CollectionCard.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('lets media grow without padding or a caller-supplied height', () => {
    const rule = css.match(/\.collection-card__media\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(rule).toMatch(/flex:\s*1 1 56px/);
    expect(rule).not.toMatch(/\bpadding/);
    expect(css).not.toContain('--collection-card-media-height');
  });

  it('keeps fixed-ratio media from flexing and the card from stretching to row height', () => {
    expect(css).toMatch(/\.collection-card--fixed-media\s*\{\s*align-self:\s*start;/);
    expect(css).toMatch(/\.collection-card--fixed-media > \.collection-card__media\s*\{\s*flex:\s*none;\s*width:\s*100%;/);
  });

  it('keeps the separator inside the padded main section with no spacing of its own', () => {
    const rule = css.match(/\.collection-card__divider\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(rule).toMatch(/height:\s*1px/);
    expect(rule).not.toMatch(/\b(?:margin|padding)/);
  });
});
