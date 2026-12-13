// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Spinner } from './Spinner';

afterEach(cleanup);

describe('Spinner', () => {
  it('exposes an accessible indeterminate progress bar without decorative artwork or extra DOM', () => {
    render(<Spinner label="Opening Clutter…" />);
    const bar = screen.getByRole('progressbar', { name: 'Opening Clutter…' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveTextContent('');
    expect(bar.children).toHaveLength(0);
  });
  it('uses a theme-aware circular spinner with transform-only animation and a static reduced-motion indicator', () => {
    const css = readFileSync(join(__dirname, 'Spinner.css'), 'utf8');
    expect(css).toContain('box-sizing: border-box;');
    expect(css).toContain('width: 20px;');
    expect(css).toContain('height: 20px;');
    expect(css).toContain('border: 2px solid var(--surface-tertiary);');
    expect(css).toContain('border-top-color: var(--foreground-secondary);');
    expect(css).toContain('border-radius: 50%;');
    expect(css).toContain('animation: spinner-spin 850ms linear infinite;');
    expect(css).toMatch(/@keyframes spinner-spin\s*\{\s*to\s*\{\s*transform: rotate\(360deg\);\s*\}\s*\}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.spinner\s*\{\s*animation: none;/);
    expect(css).not.toContain('gradient-grainy');
  });
});
