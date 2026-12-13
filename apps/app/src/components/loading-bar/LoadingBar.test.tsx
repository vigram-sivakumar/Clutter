// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LoadingBar } from './LoadingBar';

afterEach(cleanup);

describe('LoadingBar', () => {
  it('exposes an accessible indeterminate progress bar without decorative artwork or extra DOM', () => {
    render(<LoadingBar label="Opening Clutter…" />);
    const bar = screen.getByRole('progressbar', { name: 'Opening Clutter…' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveTextContent('');
    expect(bar.children).toHaveLength(0);
  });
  it('uses a theme-aware transform-only animation and a static reduced-motion indicator', () => {
    const css = readFileSync(join(__dirname, 'LoadingBar.css'), 'utf8');
    expect(css).toContain('width: 120px;');
    expect(css).toContain('height: 4px;');
    expect(css).toContain('background: var(--surface-tertiary);');
    expect(css).toContain('background: var(--foreground-tertiary);');
    expect(css).toContain('width: 40%;');
    expect(css).toContain('animation: loading-bar-flow 1.6s ease-in-out infinite alternate;');
    expect(css).toMatch(/@keyframes loading-bar-flow\s*\{\s*from\s*\{\s*transform: translateX\(0\);\s*\}\s*to\s*\{\s*transform: translateX\(150%\);\s*\}\s*\}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.loading-bar::before\s*\{\s*animation: none;/);
    expect(css).not.toContain('gradient-grainy');
  });
});
