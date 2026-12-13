// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LoadingBar } from './LoadingBar';

afterEach(cleanup);

describe('LoadingBar', () => {
  it('exposes an accessible indeterminate progress bar with the decorative Clutter logo hidden from assistive technology', () => {
    render(<LoadingBar label="Opening Clutter…" />);
    const bar = screen.getByRole('progressbar', { name: 'Opening Clutter…' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveTextContent('');
    const logo = bar.querySelector('svg');
    expect(logo).toHaveAttribute('viewBox', '0 0 1024 1024');
    expect(logo).toHaveAttribute('aria-hidden', 'true');
    expect(logo).toHaveAttribute('focusable', 'false');
    expect(logo?.querySelector('path')).not.toBeNull();
  });
  it('uses a theme-aware logo with opacity-only motion and an independent startup fade', () => {
    const css = readFileSync(join(__dirname, 'LoadingBar.css'), 'utf8');
    expect(css).toContain('width: var(--space-64);');
    expect(css).toContain('height: var(--space-64);');
    expect(css).toContain('color: var(--foreground-primary);');
    expect(css).toMatch(/\.loading-bar svg path\s*\{\s*fill: currentColor;/);
    expect(css).toMatch(/\.loading-bar svg\s*\{[^}]*animation: loading-bar-breathe 2s ease-in-out infinite;/);
    expect(css).toMatch(/@keyframes loading-bar-breathe\s*\{\s*0%, 100%\s*\{\s*opacity: 0\.3;\s*\}\s*50%\s*\{\s*opacity: 1;\s*\}\s*\}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.loading-bar svg\s*\{\s*animation: none;/);
    expect(css).not.toMatch(/\.loading-bar\s*\{[^}]*animation:/);
    expect(css).not.toContain('gradient-grainy');
  });
});
