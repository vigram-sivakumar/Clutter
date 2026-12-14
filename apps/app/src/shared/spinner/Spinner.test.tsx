// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Spinner } from './Spinner';

afterEach(cleanup);

describe('Spinner', () => {
  it('exposes an accessible indeterminate progress bar with a single decorative, inaccessible SVG ring', () => {
    render(<Spinner label="Opening Clutter…" />);
    const bar = screen.getByRole('progressbar', { name: 'Opening Clutter…' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveTextContent('');
    expect(bar.children).toHaveLength(1);
    const ring = bar.querySelector('svg');
    expect(ring).toHaveAttribute('aria-hidden', 'true');
    expect(ring).toHaveAttribute('focusable', 'false');
    expect(ring).toHaveAttribute('viewBox', '0 0 20 20');
    expect(ring).toHaveAttribute('fill', 'none');
    expect(ring).toHaveAttribute('stroke-width', '2');
    expect(ring?.querySelector('circle')).toHaveAttribute('r', '9');
    expect(ring?.querySelector('path')).toHaveAttribute('stroke-linecap', 'round');
    expect(ring?.querySelector('path')).toHaveAttribute('d', 'M3.636 3.636 A9 9 0 0 1 16.364 3.636');
  });
  it('uses a theme-aware circular spinner with transform-only animation and a static reduced-motion indicator', () => {
    const css = readFileSync(join(__dirname, 'Spinner.css'), 'utf8');
    expect(css).toContain('box-sizing: border-box;');
    expect(css).toContain('width: 20px;');
    expect(css).toContain('height: 20px;');
    expect(css).toMatch(/\.spinner__track\s*\{\s*stroke: var\(--surface-tertiary\);/);
    expect(css).toMatch(/\.spinner__arc\s*\{\s*stroke: var\(--foreground-secondary\);/);
    expect(css).toContain('animation: spinner-spin 850ms linear infinite;');
    expect(css).toMatch(/@keyframes spinner-spin\s*\{\s*to\s*\{\s*transform: rotate\(360deg\);\s*\}\s*\}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.spinner\s*\{\s*animation: none;/);
    expect(css).not.toContain('gradient-grainy');
  });
});
