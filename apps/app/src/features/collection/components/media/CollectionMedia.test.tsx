// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CollectionMedia } from './CollectionMedia';

afterEach(cleanup);

describe('CollectionMedia', () => {
  it('frames whatever it is given', () => {
    render(
      <CollectionMedia>
        <img alt="" data-testid="inside" />
      </CollectionMedia>
    );

    expect(screen.getByTestId('inside').closest('.collection-media')).not.toBeNull();
  });

  it('without onClick it is a purely visual frame, hidden from assistive tech', () => {
    const { container } = render(<CollectionMedia label="ignored">x</CollectionMedia>);
    const frame = container.firstElementChild!;

    expect(frame.tagName).toBe('DIV');
    expect(frame).toHaveAttribute('aria-hidden', 'true');
    expect(frame).not.toHaveAttribute('aria-label');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('with onClick it is a labelled button', () => {
    let currentTarget: EventTarget | null = null;
    const onClick = vi.fn((event: { currentTarget: EventTarget }) => {
      currentTarget = event.currentTarget;
    });
    render(
      <CollectionMedia onClick={onClick} label="Change cover">
        x
      </CollectionMedia>
    );

    const button = screen.getByRole('button', { name: 'Change cover' });
    expect(button).toHaveClass('collection-media--interactive');
    expect(button).toHaveAttribute('type', 'button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(currentTarget).toBe(button);
  });

  it('inherits the shared outward focus ring without replacing its resting inset edge', () => {
    const css = readFileSync(join(__dirname, 'CollectionMedia.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const base = readFileSync(join(__dirname, '../../../../design-system/styles/base.css'), 'utf8');
    expect(base).toMatch(/button:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) button:focus\s*\{[^}]*outline:\s*2px solid var\(--border-accent\);[^}]*outline-offset:\s*2px;/);
    expect(css).not.toMatch(/outline(?:-offset)?\s*:/);
    expect(css).not.toMatch(/:focus-visible::after/);
    const image = readFileSync(join(__dirname, 'CollectionImage.css'), 'utf8');
    expect(css).toContain('--collection-image-radius: max(0px, calc(var(--collection-media-radius) - var(--collection-media-inset)));');
    expect(image).toMatch(/\.collection-image\s*\{[^}]*border-radius:\s*var\(--collection-image-radius, 0px\);/);
    expect(css).not.toMatch(/\.collection-image\b/);
    expect(css).toMatch(/\.collection-media::after\s*\{[^}]*border-radius:\s*inherit;[^}]*box-shadow:\s*var\(--border-inset-subtle\);/);
    expect(css).toMatch(/\.collection-media--interactive:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\)\s*\{[^}]*background:\s*var\(--surface-hover\);/);
  });

  it('has no size props: the parent sizes it through custom properties (default 20 × 20)', () => {
    const css = readFileSync(join(__dirname, 'CollectionMedia.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

    expect(css).toMatch(/width:\s*var\(--collection-media-width,\s*var\(--space-20\)\)/);
    expect(css).toMatch(/height:\s*var\(--collection-media-height,\s*var\(--space-20\)\)/);
  });
});
